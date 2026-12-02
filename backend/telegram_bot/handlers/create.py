from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, InlineKeyboardButton, Message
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
}


URGENT_BUTTON = '🚨 Срочная заявка'


async def cmd_urgent(message: Message, state: FSMContext):
    """"Срочная заявка": a need marked urgent right away, so only the category is asked."""
    if not await require_auth(message, state):
        return
    if message.chat.type != 'private':
        await message.answer('Откройте личный чат с ботом, чтобы создать заявку.')
        return
    await state.clear()
    prompt = await message.answer(f'{URGENT_BUTTON}\n\nВыберите категорию:', reply_markup=category_keyboard())
    await state.update_data(kind='need', urgent=True, category_message_id=prompt.message_id)
    await state.set_state(ApplicationStates.waiting_category)


async def cmd_create(message: Message, state: FSMContext):
    if not await require_auth(message, state):
        return
    if message.chat.type != 'private':
        await message.answer('Откройте личный чат с ботом, чтобы создать заявку.')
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
        'Отправьте описание длиной от 10 до 1000 символов. '
        'Затем, если хотите, приложите фото JPEG/PNG до 10 МБ и отправьте геолокацию. '
        'После отправки редактирование будет недоступно.'
    )


async def prompt_category(message: Message):
    await message.answer('Выберите вариант кнопкой в сообщении выше.')
