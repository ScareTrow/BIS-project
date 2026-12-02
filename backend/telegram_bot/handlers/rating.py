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

STATUS_NAMES = {S.PENDING: 'на модерации', S.OPEN: 'идёт набор', S.IN_PROGRESS: 'в работе', S.COMPLETED: 'завершено',
                S.REJECTED: 'отклонено', S.CANCELLED: 'отменено'}
OFFER_STATUS_NAMES = dict(STATUS_NAMES, **{S.OPEN: 'доступно', S.IN_PROGRESS: 'забронировано'})
RESPONSE_NAMES = {R.PENDING: 'ожидает решения', R.ACCEPTED: 'принят', R.DECLINED: 'отклонён',
                  R.WITHDRAWN: 'отказался', R.CANCELLED: 'объявление закрыто', R.COMPLETED: 'помощь завершена',
                  R.EXCLUDED: 'исключён автором'}


def status_name(application):
    if application.hidden_at is not None:
        return 'срок публикации истёк'
    return (OFFER_STATUS_NAMES if workflow.is_offer(application) else STATUS_NAMES)[application.status]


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
    """Text and buttons for one of the author's ads."""
    offer = workflow.is_offer(application)
    lines = [f'{workflow.title(application)} · {status_name(application)}', application.description[:300]]
    if not offer:
        lines.append(f'Принято {len(workflow.accepted(application))} из {application.helpers_needed} помощников')
    rows = []
    for response in application.responses:
        name = response.responder.full_name
        if offer:
            if response.status == R.ACCEPTED:
                phone = response.responder.phone or 'телефон не указан'
                lines.append(f'• Забронировал(а): {name}, {phone}')
                rows.append([{'text': f'↩️ Отменить бронь: {name}', 'callback_data': f'exclude:{response.id}'}])
            continue
        lines.append(f'• {name}: {RESPONSE_NAMES[response.status]}')
        if response.status == R.PENDING and application.status == S.OPEN:
            rows.append([{'text': f'✅ Принять: {name}', 'callback_data': f'resp:accept:{response.id}'},
                         {'text': '❌', 'callback_data': f'resp:decline:{response.id}'}])
        if response.status == R.ACCEPTED:
            rows.append([{'text': f'🚷 Исключить: {name}', 'callback_data': f'exclude:{response.id}'}])
    actions = workflow.allowed_actions(application, user)
    if 'close_recruitment' in actions:
        rows.append([{'text': '⏹ Закрыть набор помощников', 'callback_data': f'closerec:{application.id}'}])
    if 'reopen' in actions:
        rows.append([{'text': '🔄 Возобновить набор', 'callback_data': f'reopen:{application.id}'}])
    if 'restore' in actions:
        rows.append([{'text': '♻️ Активировать', 'callback_data': f'keep:{application.id}'}])
    if 'extend' in actions:
        rows.append([{'text': '⏳ Продлить на 72 ч', 'callback_data': f'keep:{application.id}'}])
    if 'complete' in actions:
        rows.append([{'text': '✅ Закрыть объявление' if offer else '✅ Отметить помощь полученной',
                      'callback_data': f'done:{application.id}'}])
    if 'cancel' in actions:
        rows.append([{'text': '🚫 Отменить объявление', 'callback_data': f'cancel:{application.id}'}])
    link = workflow.open_button(application)
    if link:
        rows.append(link)
    return '\n'.join(lines), rows


def rated_name(application, response):
    return application.user.full_name if workflow.is_offer(application) else response.responder.full_name


def rating_prompt(application, user):
    unrated = workflow.unrated_responses(application, user.id)
    if not unrated:
        return '✅ Объявление завершено. Спасибо!', []
    first = unrated[0]
    return (f'✅ Объявление завершено. Оцените помощь: {rated_name(application, first)} (необязательно)',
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
        apps = (Application.query.filter(Application.user_id == user.id,
                                         Application.status.in_([S.PENDING, S.OPEN, S.IN_PROGRESS]))
                .order_by(Application.date.desc()).limit(10).all())
        rows = [[{'text': f'{"🤝" if workflow.is_offer(a) else "🙏"} {workflow.category_name(a)} · {status_name(a)}'
                          + (f' · {sum(r.status == R.PENDING for r in a.responses)} нов. откл.'
                             if not workflow.is_offer(a) else ''),
                  'callback_data': f'manage:{a.id}'}] for a in apps]
    if rows:
        await message.answer('Ваши активные объявления:', reply_markup=keyboard(rows))
    else:
        await message.answer('У вас нет активных объявлений. Создайте новое кнопкой «📝 Создать объявление».')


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
                             ApplicationResponse.status.in_([R.PENDING, R.ACCEPTED]),
                             Application.status.in_([S.OPEN, S.IN_PROGRESS]))
                     .order_by(ApplicationResponse.created_at.desc()).limit(10).all())
        lines, rows = [], []
        for response in responses:
            application = response.application
            if workflow.is_offer(application):
                lines.append(f'• Бронь: «{workflow.category_name(application)}», {application.user.full_name}, '
                             f'{application.user.phone or "телефон не указан"}')
            else:
                lines.append(f'• «{workflow.category_name(application)}»: {RESPONSE_NAMES[response.status]}')
            row = [{'text': f'🙅 Отказаться · {workflow.category_name(application)}',
                    'callback_data': f'withdraw:{response.id}'}]
            rows.append(row)
    if rows:
        await message.answer('Где вы участвуете:\n' + '\n'.join(lines), reply_markup=keyboard(rows))
    else:
        await message.answer('У вас нет активных откликов и броней. Откликнуться можно в ленте на сайте.')


async def cmd_rate(message: Message):
    if message.chat.type != 'private':
        return
    with get_app().app_context():
        user = User.query.filter_by(telegram_id=str(message.from_user.id)).first()
        rows = []
        if user:
            apps = (Application.query.filter(Application.status == S.COMPLETED, db.or_(
                        Application.user_id == user.id,
                        Application.responses.any(ApplicationResponse.responder_id == user.id)))
                    .order_by(Application.closed_at.desc()).limit(20).all())
            for application in apps:
                for response in workflow.unrated_responses(application, user.id):
                    rows.append([{'text': f'{rated_name(application, response)} · {workflow.category_name(application)}',
                                  'callback_data': f'review:choose:{response.id}'}])
    if rows:
        await message.answer('Кого оценить:', reply_markup=keyboard(rows[:10]))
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
                text, rows = 'Вы отказались от участия. Автор получил уведомление.', []
            elif kind == 'exclude':
                application, response = bound_response(int(parts[1]))
                workflow.decide(application, response, 'exclude', user)
                db.session.commit()
                text, rows = manage_view(application, user)
            elif kind == 'keep':
                application = workflow.locked_request(int(parts[1]))
                if application.hidden_at is not None:
                    workflow.restore(application, user)
                    note = '♻️ Объявление снова в ленте на 72 часа.'
                else:
                    workflow.confirm(application, user)
                    note = ('⏳ Срок публикации продлён на 72 часа.' if application.status == S.OPEN
                            else '✅ Отметили, что заявка ещё в работе.')
                db.session.commit()
                text, rows = manage_view(application, user)
                text = note + '\n\n' + text
            elif kind in ('closerec', 'reopen'):
                application = workflow.locked_request(int(parts[1]))
                workflow.transition(application, 'close_recruitment' if kind == 'closerec' else 'reopen', user)
                db.session.commit()
                text, rows = manage_view(application, user)
            elif kind in ('done', 'close'):
                application = workflow.locked_request(int(parts[1]))
                workflow.transition(application, 'complete', user)
                db.session.commit()
                text, rows = rating_prompt(application, user)
            elif kind == 'cancel':
                application = workflow.locked_request(int(parts[1]))
                workflow.transition(application, 'cancel', user)
                db.session.commit()
                text, rows = '🚫 Объявление отменено. Участники получили уведомление.', []
            elif parts[:2] == ['review', 'choose']:
                application, response = bound_response(int(parts[2]))
                if response not in workflow.unrated_responses(application, user.id):
                    raise Forbidden('Этот отклик нельзя оценить')
                db.session.rollback()
                text, rows = f'Оцените: {rated_name(application, response)}', [rating_buttons(response)]
            elif kind == 'rate':
                response_id, score = int(parts[1]), int(parts[2])
                workflow.parse_rating(score)
                application, response = bound_response(response_id)
                if response not in workflow.unrated_responses(application, user.id):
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
