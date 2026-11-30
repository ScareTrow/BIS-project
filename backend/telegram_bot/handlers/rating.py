"""Manage requests, responses and ratings from Telegram through the shared workflow."""
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message
from werkzeug.exceptions import Forbidden, HTTPException, NotFound

from backend.telegram_bot.utils.database import get_app
from backend.website import db, workflow
from backend.website.models import (
    Application, ApplicationResponse, RequestStatus as S, ResponseStatus as R, User,
)

STATUS_NAMES = {S.PENDING: 'на модерации', S.OPEN: 'открыта', S.COMPLETED: 'завершена',
                S.REJECTED: 'отклонена', S.CANCELLED: 'отменена'}
RESPONSE_NAMES = {R.PENDING: 'ожидает решения', R.ACCEPTED: 'принят', R.DECLINED: 'отклонён',
                  R.WITHDRAWN: 'вы отказались', R.CANCELLED: 'заявка закрыта', R.COMPLETED: 'помощь завершена'}


class RatingStates(StatesGroup):
    waiting_comment = State()


def keyboard(rows):
    return InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(**button) for button in row] for row in rows if row])


def actor(telegram_id):
    user = User.query.filter_by(telegram_id=str(telegram_id)).first()
    if user is None:
        raise Forbidden('Привяжите Telegram через профиль ASAR')
    return user


def rating_buttons(response):
    return [{'text': f'⭐{score}', 'callback_data': f'rate:{response.id}:{score}'} for score in range(1, 6)]


def bound_response(response_id):
    response = db.session.get(ApplicationResponse, response_id)
    if response is None:
        raise NotFound('Отклик не найден')
    return workflow.locked_request(response.application_id), response


def manage_view(application, user):
    """Text and buttons for one of the author's requests."""
    lines = [f'«{workflow.category_name(application)}» · {STATUS_NAMES[application.status]}',
             application.description[:300]]
    rows = []
    for response in application.responses:
        name = response.responder.full_name
        lines.append(f'• {name}: {RESPONSE_NAMES[response.status]}')
        if response.status == R.PENDING and application.status == S.OPEN:
            rows.append([{'text': f'✅ Принять: {name}', 'callback_data': f'resp:accept:{response.id}'},
                         {'text': '❌', 'callback_data': f'resp:decline:{response.id}'}])
    actions = workflow.allowed_actions(application, user)
    if 'complete' in actions:
        rows.append([{'text': '✅ Помощь получена — завершить', 'callback_data': f'done:{application.id}'}])
    if 'cancel' in actions:
        rows.append([{'text': '🚫 Отменить заявку', 'callback_data': f'cancel:{application.id}'}])
    link = workflow.open_button(application)
    if link:
        rows.append(link)
    return '\n'.join(lines), rows


def rating_prompt(application, user):
    unrated = workflow.unrated_responses(application, user.id)
    if not unrated:
        return '✅ Заявка завершена. Спасибо!', []
    first = unrated[0]
    return (f'✅ Заявка завершена. Оцените помощь: {first.responder.full_name} (необязательно)',
            [rating_buttons(first)])


async def cmd_my_requests(message: Message):
    if message.chat.type != 'private':
        return
    with get_app().app_context():
        try:
            user = actor(message.from_user.id)
        except HTTPException as error:
            await message.answer(error.description)
            return
        apps = (Application.query.filter(Application.user_id == user.id, Application.status.in_([S.PENDING, S.OPEN]))
                .order_by(Application.date.desc()).limit(10).all())
        rows = [[{'text': f'{workflow.category_name(a)} · {STATUS_NAMES[a.status]} · '
                          f'{sum(r.status == R.PENDING for r in a.responses)} нов. откл.',
                  'callback_data': f'manage:{a.id}'}] for a in apps]
    if rows:
        await message.answer('Ваши активные заявки:', reply_markup=keyboard(rows))
    else:
        await message.answer('У вас нет активных заявок. Создайте новую кнопкой «📝 Создать заявку».')


async def cmd_my_responses(message: Message):
    if message.chat.type != 'private':
        return
    with get_app().app_context():
        try:
            user = actor(message.from_user.id)
        except HTTPException as error:
            await message.answer(error.description)
            return
        responses = (ApplicationResponse.query.join(Application)
                     .filter(ApplicationResponse.responder_id == user.id,
                             ApplicationResponse.status.in_([R.PENDING, R.ACCEPTED]), Application.status == S.OPEN)
                     .order_by(ApplicationResponse.created_at.desc()).limit(10).all())
        lines, rows = [], []
        for response in responses:
            application = response.application
            lines.append(f'• «{workflow.category_name(application)}»: {RESPONSE_NAMES[response.status]}')
            row = [{'text': f'🙅 Отказаться · {workflow.category_name(application)}',
                    'callback_data': f'withdraw:{response.id}'}]
            rows.append(row)
    if rows:
        await message.answer('Заявки, где вы помогаете:\n' + '\n'.join(lines), reply_markup=keyboard(rows))
    else:
        await message.answer('У вас нет активных откликов. Откликнуться можно на странице заявки на сайте.')


async def cmd_rate(message: Message):
    if message.chat.type != 'private':
        return
    with get_app().app_context():
        user = User.query.filter_by(telegram_id=str(message.from_user.id)).first()
        rows = []
        if user:
            apps = (Application.query.filter_by(user_id=user.id, status=S.COMPLETED)
                    .order_by(Application.closed_at.desc()).limit(20).all())
            for application in apps:
                for response in workflow.unrated_responses(application, user.id):
                    rows.append([{'text': f'{response.responder.full_name} · {workflow.category_name(application)}',
                                  'callback_data': f'review:choose:{response.id}'}])
    if rows:
        await message.answer('Выберите помощника для оценки:', reply_markup=keyboard(rows[:10]))
    else:
        await message.answer('Нет помощи, ожидающей оценки.')


async def handle_request_action(callback: CallbackQuery, state: FSMContext):
    message = callback.message
    if not isinstance(message, Message) or message.chat.type != 'private':
        await callback.answer('Откройте личный чат с ботом.', show_alert=True)
        return
    parts = callback.data.split(':')
    try:
        with get_app().app_context():
            user = actor(callback.from_user.id)
            kind = parts[0]
            if kind == 'manage':
                application = workflow.locked_request(int(parts[1]))
                if application.user_id != user.id:
                    raise Forbidden('Это не ваша заявка')
                text, rows = manage_view(application, user)
                db.session.rollback()
            elif kind == 'resp':
                action = {'accept': 'accept', 'reject': 'decline', 'decline': 'decline'}[parts[1]]
                application, response = bound_response(int(parts[2]))
                workflow.decide(application, response, action, user)
                db.session.commit()
                text, rows = manage_view(application, user)
            elif kind == 'withdraw':
                application, response = bound_response(int(parts[1]))
                workflow.decide(application, response, 'withdraw', user)
                db.session.commit()
                text, rows = 'Вы отказались от участия. Автор заявки получил уведомление.', []
            elif kind in ('done', 'close'):
                application = workflow.locked_request(int(parts[1]))
                workflow.transition(application, 'complete', user)
                db.session.commit()
                text, rows = rating_prompt(application, user)
            elif kind == 'cancel':
                application = workflow.locked_request(int(parts[1]))
                workflow.transition(application, 'cancel', user)
                db.session.commit()
                text, rows = '🚫 Заявка отменена. Помощники получили уведомление.', []
            elif parts[:2] == ['review', 'choose']:
                application, response = bound_response(int(parts[2]))
                if application.user_id != user.id:
                    raise Forbidden('Оценку оставляет автор заявки')
                db.session.rollback()
                text, rows = f'Оцените помощь: {response.responder.full_name}', [rating_buttons(response)]
            elif kind == 'rate':
                response_id, score = int(parts[1]), int(parts[2])
                workflow.parse_rating(score)
                application, response = bound_response(response_id)
                if response not in workflow.unrated_responses(application, user.id) or application.user_id != user.id:
                    raise Forbidden('Этот отклик нельзя оценить')
                db.session.rollback()
                await state.set_data(dict(response_id=response_id, score=score, review_message_id=message.message_id))
                await state.set_state(RatingStates.waiting_comment)
                text = f'Оценка {score}/5. Напишите короткий отзыв или нажмите «Пропустить».'
                rows = [[{'text': 'Пропустить', 'callback_data': f'review:skip:{response_id}'}]]
            elif parts[:2] == ['review', 'skip']:
                data = await state.get_data()
                if data.get('response_id') != int(parts[2]):
                    raise NotFound('Этот запрос отзыва больше не активен')
                text, rows = await submit_review(callback.from_user.id, '', data, state), []
            else:
                raise ValueError
    except HTTPException as error:
        await callback.answer(error.description, show_alert=True)
        return
    except (ValueError, IndexError, KeyError):
        await callback.answer('Действие недоступно.', show_alert=True)
        return
    await callback.answer()
    await message.edit_text(text, reply_markup=keyboard(rows) if rows else None)


async def submit_review(telegram_id, comment, data, state):
    with get_app().app_context():
        user = actor(telegram_id)
        application, response = bound_response(data['response_id'])
        workflow.rate(application, response, user, data.get('score'), comment)
        db.session.commit()
        next_text, _ = rating_prompt(application, user)
    await state.clear()
    return '✅ Оценка сохранена.' + ('' if next_text.endswith('Спасибо!') else ' Остальных помощников можно оценить через /rate.')


async def handle_rating_comment(message: Message, state: FSMContext):
    if message.chat.type != 'private':
        return
    comment = '' if message.text == '/skip' else message.text
    if comment is None:
        await message.answer('Отправьте текст отзыва или нажмите «Пропустить».')
        return
    try:
        text = await submit_review(message.from_user.id, comment, await state.get_data(), state)
    except HTTPException as error:
        await message.answer(error.description)
        return
    await message.answer(text)
