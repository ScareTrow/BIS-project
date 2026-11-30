import io
import logging

from aiogram.fsm.context import FSMContext
from aiogram.types import Message
from werkzeug.datastructures import FileStorage
from werkzeug.exceptions import HTTPException

from backend.website import db, workflow
from backend.website.models import User
from backend.website.validation import MAX_FILE_BYTES
from backend.telegram_bot.utils.database import get_app as create_app
from backend.telegram_bot.middleware.auth import require_auth
from backend.telegram_bot.states import ApplicationStates

logger = logging.getLogger(__name__)


def photo_reference(message):
    if message.photo:
        photo = message.photo[-1]
        return photo.file_id, 'photo.jpg', photo.file_size
    document = message.document
    if document and document.file_name and document.file_name.lower().endswith(('.jpg', '.jpeg', '.jfif', '.png')):
        return document.file_id, document.file_name, document.file_size
    return None


async def remember_photo(message, state):
    photo = photo_reference(message)
    if not photo:
        await message.answer('Отправьте фотографию JPEG/PNG, до 10 МБ')
        return False
    if photo[2] and photo[2] > MAX_FILE_BYTES:
        await message.answer('Файл слишком большой (максимум 10 МБ)')
        return False
    await state.update_data(photo_file_id=photo[0], photo_filename=photo[1])
    return True


async def process_description(message: Message, state: FSMContext):
    if not await require_auth(message, state):
        return
    description = ((message.caption if message.photo or message.document else message.text) or '').strip()
    try:
        description = workflow.clean_text(description, 'Описание', workflow.DESCRIPTION_MIN, workflow.DESCRIPTION_MAX)
    except HTTPException as error:
        await message.answer(error.description)
        return
    await state.update_data(description=description)
    if message.photo or message.document:
        if not await remember_photo(message, state):
            return
        await state.set_state(ApplicationStates.waiting_location)
        await message.answer('Описание и фото получены. Отправьте геолокацию заявки (📎 → Геопозиция).')
    else:
        await state.set_state(ApplicationStates.waiting_photo)
        await message.answer('Теперь отправьте фотографию JPEG/PNG, до 10 МБ.')


async def process_photo(message: Message, state: FSMContext):
    if not await require_auth(message, state):
        return
    if await remember_photo(message, state):
        data = await state.get_data()
        await state.set_state(ApplicationStates.waiting_sos_location if data.get('sos_mode') else ApplicationStates.waiting_location)
        await message.answer('Фото получено. Отправьте геолокацию: текущую или выбранную вручную (📎 → Геопозиция).')


async def create_at_location(message, state, *, sos):
    user = await require_auth(message, state)
    if not user:
        return
    data = await state.get_data()
    if not data.get('photo_file_id'):
        await state.update_data(sos_mode=sos)
        await state.set_state(ApplicationStates.waiting_photo)
        await message.answer('Для заявки нужна фотография JPEG/PNG, до 10 МБ.')
        return
    app = create_app()
    with app.app_context():
        try:
            file = await message.bot.get_file(data['photo_file_id'])
            if file.file_size and file.file_size > MAX_FILE_BYTES:
                raise ValueError('Файл слишком большой (максимум 10 МБ)')
            content = io.BytesIO()
            await message.bot.download_file(file.file_path, destination=content)
            content.seek(0)
            photo = FileStorage(stream=content, filename=data.get('photo_filename', 'photo.jpg'))
            from backend.website.api import lookup_place
            latitude, longitude = workflow.parse_point(message.location.latitude, message.location.longitude)
            city, address = lookup_place(latitude, longitude)
            application = workflow.create_request(
                user.id, category=data.get('category'), description=data.get('description', ''),
                latitude=latitude, longitude=longitude, photos=[photo], address=address, city=city,
                sos=sos, via='telegram')
            db.session.commit()
            buttons = workflow.open_button(application)
        except (ValueError, HTTPException) as error:
            db.session.rollback()
            await message.answer(error.description if isinstance(error, HTTPException) else str(error))
            return
        except Exception:
            db.session.rollback()
            logger.exception('Unable to create Telegram request')
            await message.answer('Не удалось сохранить заявку. Попробуйте ещё раз.')
            return
    await state.clear()
    from backend.telegram_bot.handlers.rating import keyboard
    await message.answer(
        'SOS сразу опубликован на карте, ближайшим пользователям отправлено оповещение. '
        'ASAR не заменяет службу 112: при угрозе жизни звоните 112.' if sos else
        'Заявка создана и ожидает проверки модератором. Мы сообщим о решении.',
        reply_markup=keyboard([buttons]) if buttons else None)


async def process_location(message: Message, state: FSMContext):
    await create_at_location(message, state, sos=False)


async def process_sos_location(message: Message, state: FSMContext):
    await create_at_location(message, state, sos=True)


async def save_volunteer_location(message: Message, state: FSMContext):
    user = await require_auth(message, state)
    if not user:
        return
    with create_app().app_context():
        account = db.session.get(User, user.id)
        account.latitude, account.longitude = workflow.parse_point(message.location.latitude, message.location.longitude)
        db.session.commit()
    await state.clear()
    live = bool(getattr(message.location, 'live_period', None))
    await message.answer('Геолокация включена. Вы будете получать новые заявки в радиусе 10 км'
                         + (' — точка обновляется, пока идёт трансляция геопозиции.' if live else '.')
                         + ' Отключить можно в профиле на сайте.')


# Live location moves often; skip writes for jitter under this distance (metres).
LIVE_MIN_MOVE_M = 100


async def update_live_location(message: Message):
    """Telegram live location arrives as edits of the shared message; keep the alert point current.

    Only for linked accounts that still have geolocation enabled: disabling on the site stops updates.
    """
    location = getattr(message, 'location', None)
    if location is None or message.from_user is None:
        return
    with create_app().app_context():
        account = User.query.filter_by(telegram_id=str(message.from_user.id)).first()
        if account is None or account.latitude is None or account.longitude is None:
            return
        latitude, longitude = workflow.parse_point(location.latitude, location.longitude)
        if workflow.distance_km(account.latitude, account.longitude, latitude, longitude) * 1000 < LIVE_MIN_MOVE_M:
            return
        account.latitude, account.longitude = latitude, longitude
        db.session.commit()
