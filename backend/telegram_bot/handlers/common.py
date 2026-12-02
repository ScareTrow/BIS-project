import io
import logging

from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, Message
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
        await message.answer('Приложите фото JPEG/PNG до 10 МБ, если хотите (необязательно). '
                             'Или сразу отправьте геолокацию (📎 → Геопозиция).')


async def process_photo(message: Message, state: FSMContext):
    if not await require_auth(message, state):
        return
    if not (message.photo or message.document):
        # Photos are optional: any text here skips them.
        await state.set_state(ApplicationStates.waiting_location)
        await message.answer('Без фото. Отправьте геолокацию: текущую или выбранную вручную (📎 → Геопозиция).')
        return
    if await remember_photo(message, state):
        await state.set_state(ApplicationStates.waiting_location)
        await message.answer('Фото получено. Отправьте геолокацию: текущую или выбранную вручную (📎 → Геопозиция).')


URGENCY_KEYBOARD = [[{'text': '🕊 Не срочно', 'callback_data': 'urg:0'},
                     {'text': '🔴 Срочно', 'callback_data': 'urg:1'}]]


async def process_location(message: Message, state: FSMContext):
    user = await require_auth(message, state)
    if not user:
        return
    data = await state.get_data()
    await state.update_data(latitude=message.location.latitude, longitude=message.location.longitude)
    if data.get('kind') == 'offer' or data.get('urgent') is True:
        # Offers have no urgency; an urgent request chose it with the "Срочная заявка" button.
        await finish(message.bot, message.answer, user, state)
        return
    from backend.telegram_bot.handlers.rating import keyboard
    await state.set_state(ApplicationStates.waiting_urgency)
    await message.answer('Насколько срочно? Срочная заявка сразу появится в ленте и будет проверена модератором '
                         'в первую очередь.', reply_markup=keyboard(URGENCY_KEYBOARD))


async def select_urgency(callback: CallbackQuery, state: FSMContext):
    user = await require_auth(callback, state)
    if not user:
        await callback.answer()
        return
    if await state.get_state() != ApplicationStates.waiting_urgency.state:
        await callback.answer('Этот выбор больше недоступен.', show_alert=True)
        return
    await state.update_data(urgent=callback.data == 'urg:1')
    await callback.answer()
    if isinstance(callback.message, Message):
        await callback.message.edit_reply_markup(reply_markup=None)
    await finish(callback.bot if getattr(callback, 'bot', None) else callback.message.bot,
                 callback.message.answer, user, state)


async def finish(bot, reply, user, state):
    data = await state.get_data()
    app = create_app()
    with app.app_context():
        try:
            photos = []
            if data.get('photo_file_id'):
                file = await bot.get_file(data['photo_file_id'])
                if file.file_size and file.file_size > MAX_FILE_BYTES:
                    raise ValueError('Файл слишком большой (максимум 10 МБ)')
                content = io.BytesIO()
                await bot.download_file(file.file_path, destination=content)
                content.seek(0)
                photos.append(FileStorage(stream=content, filename=data.get('photo_filename', 'photo.jpg')))
            from backend.website.api import lookup_place
            latitude, longitude = workflow.parse_point(data.get('latitude'), data.get('longitude'))
            city, address = lookup_place(latitude, longitude)
            application = workflow.create_request(
                user.id, kind=data.get('kind') or 'need', category=data.get('category'),
                description=data.get('description', ''), latitude=latitude, longitude=longitude, photos=photos,
                address=address, city=city, urgent=bool(data.get('urgent')), via='telegram')
            db.session.commit()
            buttons = workflow.open_button(application)
            urgent = workflow.is_urgent(application)
        except (ValueError, HTTPException) as error:
            db.session.rollback()
            await reply(error.description if isinstance(error, HTTPException) else str(error))
            return
        except Exception:
            db.session.rollback()
            logger.exception('Unable to create Telegram ad')
            await reply('Не удалось сохранить объявление. Попробуйте ещё раз.')
            return
    await state.clear()
    from backend.telegram_bot.handlers.rating import keyboard
    await reply('Срочная заявка опубликована в ленте и на карте, модератор проверит её в первую очередь. '
                'Пользователям рядом отправлено оповещение.' if urgent else
                'Объявление отправлено на модерацию. Мы сообщим, когда оно будет опубликовано.',
                reply_markup=keyboard([buttons]) if buttons else None)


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
