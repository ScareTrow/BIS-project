from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, InlineKeyboardButton, KeyboardButton, Message, ReplyKeyboardMarkup
from aiogram.utils.keyboard import InlineKeyboardBuilder

from backend.telegram_bot.middleware.auth import require_auth
from backend.telegram_bot.states import ApplicationStates

KINDS = {
    'need': '🙏 Нужна помощь',
    'offer': '🤝 Предлагаю помощь',
}

BOT_CATEGORIES = {
    'food': '🛒 Продукты',
    'clothing': '👕 Одежда и вещи',
    'household': '🔧 Бытовая и социальная помощь',
    'delivery': '🚚 Доставка',
    'health': '💊 Здоровье и безопасность',
    'other': '📦 Другое',
}


URGENT_BUTTON = '🚨 Срочная заявка'
PHONE_BUTTON = '📱 Отправить мой номер'
PHONE_CANCEL = '⬅️ Отмена'


async def ask_phone_first(message: Message, state: FSMContext, user, then: str):
    """Accepted helpers call the author, so an ad needs a phone; ask once, then continue where the user started."""
    if (user.phone or '').strip():
        return False
    await state.clear()
    await state.update_data(after_phone=then)
    await state.set_state(ApplicationStates.waiting_phone)
    await message.answer(
        'Перед созданием объявления укажите номер телефона: по нему с вами свяжется принятый помощник. '
        'Нажмите кнопку ниже или напишите номер в формате +7 7XX XXX XX XX.',
        reply_markup=ReplyKeyboardMarkup(keyboard=[[KeyboardButton(text=PHONE_BUTTON, request_contact=True)],
                                                   [KeyboardButton(text=PHONE_CANCEL)]],
                                         resize_keyboard=True, one_time_keyboard=True))
    return True


async def process_phone(message: Message, state: FSMContext):
    from werkzeug.exceptions import HTTPException
    from backend.website import db
    from backend.website.api import normalize_phone
    from backend.website.models import User
    from backend.telegram_bot.handlers.start import main_keyboard
    from backend.telegram_bot.utils.database import get_app
    user = await require_auth(message, state)
    if not user:
        return
    contact = getattr(message, 'contact', None)
    if contact is None and (message.text or '').strip() == PHONE_CANCEL:
        await state.clear()
        await message.answer('Создание объявления отменено.', reply_markup=main_keyboard())
        return
    if contact is not None and contact.user_id and contact.user_id != message.from_user.id:
        await message.answer('Отправьте свой номер кнопкой «Отправить мой номер».')
        return
    try:
        phone = normalize_phone(contact.phone_number if contact is not None else message.text)
    except HTTPException as error:
        await message.answer(error.description)
        return
    if not phone:
        await message.answer('Напишите номер в формате +7 7XX XXX XX XX или нажмите кнопку ниже.')
        return
    from contextlib import nullcontext
    from flask import has_app_context
    with nullcontext() if has_app_context() else get_app().app_context():
        db.session.get(User, user.id).phone = phone
        db.session.commit()
    then = (await state.get_data()).get('after_phone')
    await state.clear()
    await message.answer(f'Телефон {phone} сохранён в профиле.', reply_markup=main_keyboard())
    await (cmd_urgent if then == 'urgent' else cmd_create)(message, state)


async def cmd_urgent(message: Message, state: FSMContext):
    """"Срочная заявка": a need marked urgent right away, so only the category is asked."""
    user = await require_auth(message, state)
    if not user:
        return
    if message.chat.type != 'private':
        await message.answer('Откройте личный чат с ботом, чтобы создать заявку.')
        return
    if await ask_phone_first(message, state, user, 'urgent'):
        return
    await state.clear()
    prompt = await message.answer(f'{URGENT_BUTTON}\n\nВыберите категорию:', reply_markup=category_keyboard())
    await state.update_data(kind='need', urgent=True, category_message_id=prompt.message_id)
    await state.set_state(ApplicationStates.waiting_category)


async def cmd_create(message: Message, state: FSMContext):
    user = await require_auth(message, state)
    if not user:
        return
    if message.chat.type != 'private':
        await message.answer('Откройте личный чат с ботом, чтобы создать заявку.')
        return
    if await ask_phone_first(message, state, user, 'create'):
        return
    await state.clear()
    keyboard = InlineKeyboardBuilder()
    for code, label in KINDS.items():
        keyboard.button(text=label, callback_data=f'cat:{code}')
    keyboard.adjust(1)
    keyboard.row(InlineKeyboardButton(text='⬅️ Отмена', callback_data='cat:cancel'))
    prompt = await message.answer('Что вы хотите разместить?', reply_markup=keyboard.as_markup())
    await state.update_data(category_message_id=prompt.message_id)
    await state.set_state(ApplicationStates.waiting_category)


def category_keyboard():
    keyboard = InlineKeyboardBuilder()
    for code, label in BOT_CATEGORIES.items():
        keyboard.button(text=label, callback_data=f'cat:{code}')
    keyboard.adjust(1)
    keyboard.row(InlineKeyboardButton(text='⬅️ Отмена', callback_data='cat:cancel'))
    return keyboard.as_markup()


async def select_category(callback: CallbackQuery, state: FSMContext):
    from backend.telegram_bot.utils.database import get_user_by_telegram_id
    source = callback.message
    data = await state.get_data()
    if (not isinstance(source, Message) or source.chat.type != 'private'
            or data.get('category_message_id') != source.message_id
            or await state.get_state() != ApplicationStates.waiting_category.state
            or not get_user_by_telegram_id(str(callback.from_user.id))):
        await callback.answer('Этот выбор больше недоступен.', show_alert=True)
        return
    code = callback.data.split(':', 1)[1]
    if code == 'cancel':
        await state.clear()
        await callback.answer()
        await source.edit_text('Создание объявления отменено.')
        return
    if code in KINDS:
        await state.update_data(kind=code)
        await callback.answer()
        await source.edit_text(f'{KINDS[code]}\n\nВыберите категорию:', reply_markup=category_keyboard())
        return
    if code not in BOT_CATEGORIES:
        await callback.answer('Неизвестная категория.', show_alert=True)
        return
    await state.update_data(category=code)
    await state.set_state(ApplicationStates.waiting_description)
    await callback.answer()
    await source.edit_text(
        f'Категория: {BOT_CATEGORIES[code]}\n\n'
        'Опишите, что нужно. Можно сразу приложить фото.'
    )


async def prompt_category(message: Message):
    await message.answer('Выберите вариант кнопкой в сообщении выше.')
