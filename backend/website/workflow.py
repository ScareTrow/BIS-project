"""The one place that decides what may happen to an ad («Нужна помощь» / «Предлагаю помощь») and its responses.

Both the website API and the Telegram bot call these functions, so the rules
cannot drift apart. Every rule is a row in a transition table:

    action -> (allowed source statuses, target status, who may do it)

Callers lock the request row (``locked_request``) before calling, then commit.
Errors are werkzeug HTTP exceptions; the bot shows ``error.description``.
"""
import math
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

from sqlalchemy import func
from werkzeug.datastructures import FileStorage
from werkzeug.exceptions import BadRequest, Conflict, Forbidden, NotFound, TooManyRequests

from . import db
from .models import (
    Application, ApplicationCategory, ApplicationMedia, ApplicationResponse, CATEGORY_NAMES, Kind,
    Priority, Rating, RequestStatus as S, ResponseStatus as R, User,
)
from .notifications import create_notification
from . import images
from .storage import save_upload
from .validation import coordinates, validate_photos

NEARBY_RADIUS_KM = 10
URGENT_PER_HOUR = 3
ADS_PER_HOUR = 5
DESCRIPTION_MIN, DESCRIPTION_MAX = 10, 1000
MAX_HELPERS = 50

AUTHOR, MODERATOR = 'author', 'moderator'

# action: (from statuses, to status, actor)
REQUEST_TRANSITIONS = {
    'approve': ({S.PENDING}, S.OPEN, MODERATOR),
    'reject': ({S.PENDING, S.OPEN, S.IN_PROGRESS}, S.REJECTED, MODERATOR),
    'close_recruitment': ({S.OPEN}, S.IN_PROGRESS, AUTHOR),    # «Закрыть набор помощников», requests only
    'reopen': ({S.IN_PROGRESS}, S.OPEN, AUTHOR),               # «Возобновить набор», requests only
    'complete': ({S.OPEN, S.IN_PROGRESS}, S.COMPLETED, AUTHOR),
    'cancel': ({S.PENDING, S.OPEN, S.IN_PROGRESS}, S.CANCELLED, AUTHOR),
}

HELPER = 'helper'
RESPONSE_TRANSITIONS = {
    'accept': ({R.PENDING}, R.ACCEPTED, AUTHOR),
    'decline': ({R.PENDING}, R.DECLINED, AUTHOR),
    'withdraw': ({R.PENDING, R.ACCEPTED}, R.WITHDRAWN, HELPER),
    'exclude': ({R.ACCEPTED}, R.EXCLUDED, AUTHOR),
}

# What happens to live responses when the ad reaches a final status.
CLOSING_RESPONSES = {
    S.COMPLETED: {R.ACCEPTED: R.COMPLETED, R.PENDING: R.CANCELLED},
    S.CANCELLED: {R.ACCEPTED: R.CANCELLED, R.PENDING: R.CANCELLED},
    S.REJECTED: {R.ACCEPTED: R.CANCELLED, R.PENDING: R.CANCELLED},
}

# Relevance reminders, hours since publication or the author's last confirmation.
# An open ad is published for 72 h; at 48 h the author is told it expires in a day, at 72 h it is hidden.
# Stage numbers stay 3/4 so ads that already got the old 6 h / 24 h reminders continue correctly.
PUBLICATION_HOURS = 72
EXTEND_WINDOW_HOURS = 24
OPEN_REMINDERS = ((3, PUBLICATION_HOURS - EXTEND_WINDOW_HOURS), (4, PUBLICATION_HOURS))
WORK_REMINDERS = ((1, 6), (2, 24))


def now():
    return datetime.now(timezone.utc)


def is_moderator(user):
    return bool(user and getattr(user, 'is_authenticated', True) and (user.isAdmin or user.is_super_admin))


def is_offer(application):
    return application.kind == Kind.OFFER


def is_urgent(application):
    return application.kind == Kind.NEED and (application.priority == Priority.HIGH or application.is_sos)


def is_public(application):
    """Listed in the feed and on the map: open and not hidden as stale."""
    return application.status == S.OPEN and application.hidden_at is None


def category_name(application):
    return CATEGORY_NAMES[application.category.value]


def title(application):
    return f'{"Предложение" if is_offer(application) else "Заявка"} «{category_name(application)}»'


def link(application):
    from flask import current_app
    return f"{current_app.config.get('WEB_APP_URL', '').rstrip('/')}/?ad={application.public_id}"


def open_button(application):
    url = link(application)
    host = url.split('//', 1)[-1].split('/', 1)[0].split(':', 1)[0]
    if url.startswith(('http://', 'https://')) and host not in ('', 'localhost', '127.0.0.1'):
        return [{'text': '🔗 Открыть объявление', 'url': url}]
    return []


def accepted(application):
    return [r for r in application.responses if r.status == R.ACCEPTED]


def holder(application):
    """The recipient who reserved an offer."""
    return next(iter(accepted(application)), None)


def expires_at(application):
    """When an open ad leaves the feed unless the author extends it."""
    if application.status != S.OPEN or application.hidden_at is not None or application.confirmed_at is None:
        return None
    since = application.confirmed_at
    if since.tzinfo is None:
        since = since.replace(tzinfo=timezone.utc)
    return since + timedelta(hours=PUBLICATION_HOURS)


def renewable(application):
    """Open ads passed moderation: regular ones were approved, urgent ones are published without a review step."""
    return application.status == S.OPEN


def extendable(application, moment=None):
    """«Продлить»: a published ad in its last day."""
    ends = expires_at(application)
    return (renewable(application) and ends is not None
            and ends - (moment or now()) <= timedelta(hours=EXTEND_WINDOW_HOURS))


def restart_clock(application):
    application.confirmed_at = now()
    application.reminder_stage = 0


# ---------------------------------------------------------------- validation

_UNSAFE = re.compile(r'<script|javascript:|on\w+\s*=|<iframe|<object|<embed', re.IGNORECASE)


def clean_text(value, field, minimum, maximum, required=True):
    if value is None:
        value = ''
    if not isinstance(value, str):
        raise BadRequest(f'{field}: ожидается текст')
    value = value.strip()
    if not value and not required:
        return ''
    if len(value) < minimum:
        raise BadRequest(f'{field}: минимум {minimum} символов')
    if len(value) > maximum:
        raise BadRequest(f'{field}: максимум {maximum} символов')
    if _UNSAFE.search(value):
        raise BadRequest(f'{field} содержит недопустимые элементы')
    return value


def parse_category(value):
    try:
        return ApplicationCategory(value)
    except ValueError:
        raise BadRequest('Выберите одну из пяти категорий') from None


def parse_point(latitude, longitude):
    try:
        return coordinates(latitude, longitude)
    except ValueError:
        raise BadRequest('Выберите точку на карте') from None


BLOCKED_MAY = ('complete', 'cancel')


def block_state(user):
    """The account's current block as {'until', 'reason'}, or None. An expired block no longer counts."""
    if not getattr(user, "is_blocked", False):
        return None
    until = user.blocked_until
    if until and until.tzinfo is None:
        until = until.replace(tzinfo=timezone.utc)
    if until is not None and until <= now():
        return None
    return {'until': until.isoformat() if until else None, 'reason': user.blocked_reason}


def block_message(state):
    text = 'Ваш аккаунт заблокирован'
    if state['until']:
        text += ' до ' + datetime.fromisoformat(state['until']).strftime('%d.%m.%Y')
    else:
        text += ' бессрочно'
    if state['reason']:
        text += '. Причина: ' + state['reason']
    return text


def ensure_active(user):
    """Blocked accounts may only close what they already have (cancel, complete, withdraw)."""
    state = block_state(user)
    if state:
        raise Forbidden(block_message(state))
    return user


def active_user(user_id):
    """Lock the account row; serializes concurrent request creation per user."""
    return ensure_active(User.query.filter_by(id=user_id).with_for_update().one())


# ---------------------------------------------------------------- creation

def parse_kind(value):
    value = value or Kind.NEED
    if value not in Kind.ALL:
        raise BadRequest('Тип объявления: «Нужна помощь» или «Предлагаю помощь»')
    return value


def parse_helpers(value, minimum=1):
    try:
        number = int(value if value not in (None, '') else 1)
    except (TypeError, ValueError):
        raise BadRequest('Количество помощников: целое число') from None
    if not minimum <= number <= MAX_HELPERS:
        raise BadRequest(f'Количество помощников: от {minimum} до {MAX_HELPERS}')
    return number


PHONE_REQUIRED = 'Укажите номер телефона в профиле, чтобы с вами могли связаться'


def create_request(user_id, *, category, description, latitude, longitude, photos, kind=Kind.NEED,
                   address=None, city=None, helpers_needed=1, urgent=False, client_token=None,
                   contact_consent=False, via='web', destination=None):
    """Create an ad. Urgent requests go public at once and wait for review; everything else is premoderated."""
    user = active_user(user_id)
    if not (user.phone or '').strip():
        # Whoever is accepted must be able to call the author.
        raise BadRequest(PHONE_REQUIRED)
    kind = parse_kind(kind)
    token = (client_token or '').strip()[:64] or None
    if token:
        existing = Application.query.filter_by(client_token=token).first()
        if existing is not None:
            if existing.user_id != user.id:
                raise Conflict('Повторите отправку')
            return existing
    latitude, longitude = parse_point(latitude, longitude)
    description = clean_text(description, 'Описание', DESCRIPTION_MIN, DESCRIPTION_MAX)
    category = parse_category(category)
    validate_photos(photos)
    # Delivery from the site needs both points: where from (A) and where to (B).
    dest_latitude = dest_longitude = dest_address = None
    if category == ApplicationCategory.DELIVERY and destination is not None:
        try:
            dest_latitude, dest_longitude = coordinates(destination.get('latitude'), destination.get('longitude'))
        except ValueError:
            raise BadRequest('Укажите на карте, куда доставить (точка Б)') from None
        dest_address = (destination.get('address') or '').strip()[:1000] or None
    if kind == Kind.OFFER:
        helpers_needed, urgent = 1, False
    else:
        helpers_needed, urgent = parse_helpers(helpers_needed), bool(urgent)
    hour_ago = now() - timedelta(hours=1)
    recent = Application.query.filter(Application.user_id == user.id, Application.date > hour_ago)
    if urgent and recent.filter(Application.priority == Priority.HIGH).count() >= URGENT_PER_HOUR:
        raise TooManyRequests('Не более 3 срочных заявок за час')
    if not urgent and recent.filter(Application.priority == Priority.NORMAL).count() >= ADS_PER_HOUR:
        raise TooManyRequests('Не более 5 объявлений за час')

    application = Application(
        user_id=user.id, kind=kind, category=category, description=description,
        latitude=latitude, longitude=longitude, address=(address or '').strip()[:1000] or None,
        dest_latitude=dest_latitude, dest_longitude=dest_longitude, dest_address=dest_address,
        city=city or user.city, contact_consent=bool(contact_consent), created_via=via,
        is_sos=False, status=S.OPEN if urgent else S.PENDING, helpers_needed=helpers_needed,
        priority=Priority.HIGH if urgent else Priority.NORMAL, client_token=token,
    )
    if urgent:
        application.published_at = now()
        restart_clock(application)
    db.session.add(application)
    db.session.flush()
    for photo in photos:
        filename = f'app_{application.id}_{uuid4().hex}.jpg'
        full, thumb = images.optimize(photo.stream)
        save_upload(FileStorage(stream=full, filename=filename), filename, 'image/jpeg')
        save_upload(FileStorage(stream=thumb, filename=filename), images.thumb_name(filename), 'image/jpeg')
        db.session.add(ApplicationMedia(application_id=application.id, file_path=filename, file_type='image/jpeg'))
    if urgent:
        notify_nearby(application)
    return application


# ---------------------------------------------------------------- locking / lookup

def locked_request(app_id):
    application = Application.query.filter_by(id=app_id).with_for_update().populate_existing().first()
    if application is None:
        raise NotFound('Объявление больше недоступно')
    return application


def request_response(application, response_id):
    response = ApplicationResponse.query.filter_by(id=response_id, application_id=application.id).first()
    if response is None:
        raise NotFound('Отклик не найден')
    return response


# ---------------------------------------------------------------- what a user may do

def allowed_actions(application, user):
    """Actions the UI may offer this user; the server re-checks each one."""
    if not user or not getattr(user, 'is_authenticated', False):
        return []
    actions = []
    own = user.id == application.user_id
    for action, (sources, _target, actor) in REQUEST_TRANSITIONS.items():
        if application.status not in sources:
            continue
        if actor == AUTHOR and own and _author_may(application, action):
            actions.append(action)
        if actor == MODERATOR and is_moderator(user):
            actions.append(action)
    if own and application.status == S.OPEN and not is_offer(application) and application.hidden_at is None:
        actions.append('set_helpers')
    if own and application.status == S.IN_PROGRESS:
        actions.append('confirm')
    if own and extendable(application):
        actions.append('extend')
    if own and application.hidden_at is not None and renewable(application):
        actions.append('restore')
    if is_moderator(user) and application.status not in S.FINAL:
        actions.append('mark_false')
    if can_respond(application, user):
        actions.append('reserve' if is_offer(application) else 'respond')
    if not own and application.status not in S.FINAL:
        actions.append('report')
    if block_state(user):
        actions = [a for a in actions if a in BLOCKED_MAY]
    return actions


def _author_may(application, action):
    offer = is_offer(application)
    if action in ('close_recruitment', 'reopen'):
        if offer:
            return False
        if action == 'reopen':
            return len(accepted(application)) < application.helpers_needed
        return application.hidden_at is None
    if action == 'complete' and offer:
        return application.status == S.IN_PROGRESS
    return True


# ---------------------------------------------------------------- ad transitions

def transition(application, action, actor, *, reason=None):
    try:
        sources, target, role = REQUEST_TRANSITIONS[action]
    except KeyError:
        raise BadRequest('Неизвестное действие') from None
    if role == AUTHOR and actor.id != application.user_id:
        raise Forbidden('Действие доступно только автору объявления')
    if role == MODERATOR and not is_moderator(actor):
        raise Forbidden('Действие доступно только модератору')
    if role == AUTHOR and action not in ('complete', 'cancel'):
        ensure_active(actor)
    if application.status not in sources:
        raise Conflict('Объявление уже в другом состоянии. Обновите страницу.')
    if role == AUTHOR and not _author_may(application, action):
        if action == 'reopen':
            raise Conflict('Все места уже заняты: увеличьте количество помощников')
        raise Conflict('Это действие сейчас недоступно')
    if action == 'reject':
        reason = clean_text(reason, 'Причина', 3, 1000)
        application.rejection_reason = reason

    previous = application.status
    application.status = target
    if role == MODERATOR:
        application.moderator_id = actor.id
        application.moderated_at = now()
    if action in ('approve', 'reopen'):
        application.published_at = application.published_at or now()
        application.hidden_at = None
    if action in ('approve', 'reopen', 'close_recruitment'):
        restart_clock(application)
    if target in S.FINAL:
        application.closed_at = now()
        close_responses(application, target)
    notify_transition(application, action, previous)
    return application


def approve(application, actor):
    """Publish a premoderated ad. Urgent requests are public at once and have no «Проверено» step."""
    if not is_moderator(actor):
        raise Forbidden('Действие доступно только модератору')
    if application.status != S.PENDING:
        raise Conflict('Объявление уже опубликовано или закрыто')
    return transition(application, 'approve', actor)


def mark_false(application, actor, reason=None):
    if application.status in S.FINAL:
        raise Conflict('Объявление уже закрыто')
    application.is_false_call = True
    return transition(application, 'reject', actor, reason=reason or 'Ложное объявление')


def require_author(application, actor):
    if actor.id != application.user_id:
        raise Forbidden('Действие доступно только автору объявления')


def set_helpers(application, actor, number):
    """Change how many helpers a request needs while recruiting; never below those already accepted."""
    require_author(application, actor)
    ensure_active(actor)
    if is_offer(application):
        raise Conflict('У предложения всегда один получатель')
    if application.status != S.OPEN:
        raise Conflict('Количество можно менять, пока набор открыт')
    taken = len(accepted(application))
    number = parse_helpers(number)
    if number < taken:
        raise Conflict(f'Уже принято помощников: {taken}. Укажите не меньше.')
    application.helpers_needed = number
    if taken >= number:
        close_recruitment_automatically(application)
    return application


def confirm(application, actor):
    """«Ещё актуально» / «Ещё в работе»: restarts the reminder countdown."""
    require_author(application, actor)
    ensure_active(actor)
    if application.status not in S.LIVE or application.hidden_at is not None:
        raise Conflict('Объявление уже закрыто или скрыто')
    if application.status == S.OPEN and not renewable(application):
        raise Conflict('Объявление ещё не опубликовано')
    restart_clock(application)
    return application


def restore(application, actor):
    """Publish again an ad that was hidden as stale; responses and accepted helpers stay."""
    require_author(application, actor)
    ensure_active(actor)
    if application.hidden_at is None or application.status != S.OPEN:
        raise Conflict('Объявление не скрыто')
    if not renewable(application):
        raise Conflict('Объявление уже закрыто')
    application.hidden_at = None
    restart_clock(application)
    return application


def close_recruitment_automatically(application):
    application.status = S.IN_PROGRESS
    restart_clock(application)
    notify(application.user_id, 'Набор помощников закрыт',
           f'{title(application)}: набрано помощников — {application.helpers_needed}. '
           'Заявка скрыта из ленты, свяжитесь с помощниками. После помощи завершите заявку.',
           'recruitment_closed', application)


def close_responses(application, target):
    changes = CLOSING_RESPONSES[target]
    for response in application.responses:
        new_status = changes.get(response.status)
        if new_status is None:
            continue
        response.status = new_status
        if target == S.COMPLETED and new_status == R.COMPLETED:
            notify(response.responder_id, 'Объявление завершено',
                   f'{title(application)} завершено автором. Спасибо!', 'application_completed', application)
        elif target == S.REJECTED:
            notify(response.responder_id, 'Объявление снято модератором',
                   f'{title(application)} отклонено модератором, ваш отклик больше не нужен.',
                   'application_closed', application)
        else:
            notify(response.responder_id, 'Объявление закрыто',
                   f'{title(application)} закрыто автором, ваш отклик больше не нужен.',
                   'application_closed', application)


def notify_transition(application, action, previous):
    if action == 'approve':
        notify(application.user_id, 'Объявление опубликовано',
               f'{title(application)} прошло проверку и опубликовано в ленте и на карте.',
               'application_approved', application)
        if not is_offer(application):
            notify_nearby(application)
    elif action == 'reject':
        notify(application.user_id, 'Объявление отклонено',
               f'{title(application)} отклонено модератором. Причина: {application.rejection_reason}',
               'application_rejected', application)


def notify(user_id, title_text, message, kind, application, buttons=None, related_user_id=None):
    rows = list(buttons or [])
    link_row = open_button(application)
    if link_row:
        rows.append(link_row)
    create_notification(user_id, title_text, message, kind, application.id, related_user_id=related_user_id,
                        telegram_buttons=rows or None)


# ---------------------------------------------------------------- responses and reservations

def can_respond(application, user):
    if not is_public(application) or user.id == application.user_id:
        return False
    mine = next((r for r in application.responses if r.responder_id == user.id), None)
    return mine is None or (is_offer(application) and mine.status == R.WITHDRAWN)


def respond(application, user_id):
    """«Откликнуться» on a request, or «Получить помощь»: reserve an offer for yourself."""
    helper = active_user(user_id)
    if application.user_id == helper.id:
        raise Forbidden('Нельзя откликнуться на своё объявление')
    if not is_public(application):
        raise Conflict('Объявление больше недоступно' if not is_offer(application)
                       else 'Предложение уже забронировали или сняли')
    existing = ApplicationResponse.query.filter_by(application_id=application.id, responder_id=helper.id).first()
    if is_offer(application):
        if existing is not None and existing.status != R.WITHDRAWN:
            raise Conflict('Вы уже бронировали это предложение')
        if accepted(application):
            raise Conflict('Предложение уже забронировали')
        response = existing or ApplicationResponse(application_id=application.id, responder_id=helper.id)
        response.status = R.ACCEPTED
        db.session.add(response)
        db.session.flush()
        application.status = S.IN_PROGRESS
        restart_clock(application)
        notify(application.user_id, 'Предложение забронировано',
               f'{helper.full_name} хочет получить помощь по объявлению «{category_name(application)}». '
               'Контакты получателя доступны в объявлении. Договоритесь и закройте объявление.',
               'offer_reserved', application, related_user_id=helper.id)
        return response
    if existing is not None:
        raise Conflict('Вы уже откликались на эту заявку')
    response = ApplicationResponse(application_id=application.id, responder_id=helper.id, status=R.PENDING)
    db.session.add(response)
    db.session.flush()
    notify(application.user_id, 'Новый отклик',
           f'{helper.full_name} готов помочь по заявке «{category_name(application)}».',
           'new_response', application, related_user_id=helper.id,
           buttons=[[{'text': '✅ Принять', 'callback_data': f'resp:accept:{response.id}'},
                     {'text': '❌ Отклонить', 'callback_data': f'resp:decline:{response.id}'}]])
    return response


def decide(application, response, action, actor):
    try:
        sources, target, role = RESPONSE_TRANSITIONS[action]
    except KeyError:
        raise BadRequest('Неизвестное действие') from None
    if role == AUTHOR and actor.id != application.user_id:
        raise Forbidden('Управлять откликами может только автор объявления')
    if role == HELPER and actor.id != response.responder_id:
        raise Forbidden('Отказаться может только сам участник')
    if application.status not in S.LIVE:
        raise Conflict('Объявление уже закрыто')
    if response.status not in sources:
        raise Conflict('Отклик уже обработан')
    offer = is_offer(application)
    if action == 'accept':
        if offer:
            raise Conflict('Предложение бронируется без подтверждения')
        if application.status != S.OPEN:
            raise Conflict('Набор закрыт. Возобновите набор, чтобы принять помощника.')
        if len(accepted(application)) >= application.helpers_needed:
            raise Conflict('Все места уже заняты')
    if action == 'accept':
        ensure_active(actor)
    was_accepted = response.status == R.ACCEPTED
    response.status = target
    name = category_name(application)
    if action == 'accept':
        notify(response.responder_id, 'Отклик принят',
               f'Автор заявки «{name}» принял вашу помощь. Контакты автора доступны в заявке.',
               'response_accepted', application)
        if len(accepted(application)) >= application.helpers_needed:
            close_recruitment_automatically(application)
    elif action == 'decline':
        notify(response.responder_id, 'Отклик отклонён',
               f'Автор заявки «{name}» отклонил ваш отклик.', 'response_declined', application)
    elif offer:
        # A released or cancelled reservation puts the offer back in the feed, without new moderation.
        if application.status == S.IN_PROGRESS:
            application.status = S.OPEN
            restart_clock(application)
        if action == 'withdraw':
            notify(application.user_id, 'Бронь отменена',
                   f'{response.responder.full_name} отказался от предложения «{name}». Оно снова доступно всем.',
                   'reservation_released', application, related_user_id=response.responder_id)
        else:
            notify(response.responder_id, 'Бронь отменена',
                   f'Автор предложения «{name}» отменил вашу бронь.', 'reservation_cancelled', application)
    else:
        if action == 'withdraw':
            text = f'{response.responder.full_name} больше не может помочь по заявке «{name}».'
            notify_kind = 'response_withdrawn'
        else:
            text = f'Вы исключили помощника из заявки «{name}».'
            notify_kind = 'helper_excluded'
            notify(response.responder_id, 'Вы исключены из заявки',
                   f'Автор заявки «{name}» исключил вас из помощников.', 'response_excluded', application)
        if was_accepted and application.status == S.IN_PROGRESS:
            buttons = [[{'text': '▶️ Продолжить с текущими', 'callback_data': f'keep:{application.id}'},
                        {'text': '🔄 Возобновить набор', 'callback_data': f'reopen:{application.id}'}]]
            notify(application.user_id, 'Помощник выбыл', text + ' Продолжить с имеющимися помощниками '
                   'или возобновить набор?', notify_kind, application, buttons=buttons,
                   related_user_id=response.responder_id)
        elif action == 'withdraw':
            notify(application.user_id, 'Помощник отказался', text, notify_kind, application,
                   related_user_id=response.responder_id)
    return response


# ---------------------------------------------------------------- ratings

def parse_rating(score, comment=None):
    if isinstance(score, bool) or not isinstance(score, int) or not 1 <= score <= 5:
        raise BadRequest('Оценка должна быть от 1 до 5')
    return score, clean_text(comment, 'Отзыв', 0, 1000, required=False)


def rating_pair(application, response):
    """(rater, rated): the author rates helpers; for an offer the recipient rates the author."""
    if is_offer(application):
        return response.responder_id, application.user_id
    return application.user_id, response.responder_id


def rate(application, response, actor, score, comment=None):
    score, comment = parse_rating(score, comment)
    rater_id, rated_id = rating_pair(application, response)
    if actor.id != rater_id:
        raise Forbidden('Оценку оставляет получатель помощи')
    ensure_active(actor)
    if application.status != S.COMPLETED or response.status != R.COMPLETED:
        raise Conflict('Оценить можно только после завершения')
    rated = User.query.filter_by(id=rated_id).with_for_update().one()
    if Rating.query.filter_by(application_id=application.id, rater_id=actor.id, rated_id=rated.id).first():
        raise Conflict('Вы уже оставили оценку')
    rating = Rating(application_id=application.id, rater_id=actor.id, rated_id=rated.id,
                    rating_value=score, comment=comment or None)
    db.session.add(rating)
    db.session.flush()
    refresh_rating(rated)
    notify(rated.id, 'Новая оценка', f'Вашу помощь ({title(application)}) оценили на {score}/5.',
           'rating_received', application)
    return rating


def refresh_rating(user):
    total, count = db.session.query(func.coalesce(func.sum(Rating.rating_value), 0), func.count(Rating.id)).filter(
        Rating.rated_id == user.id, Rating.is_hidden.is_(False)).one()
    user.rating_sum, user.rating_count = int(total), int(count)


def unrated_responses(application, actor_id):
    """Completed responses the actor can still rate."""
    rated = {(r.rater_id, r.rated_id) for r in Rating.query.filter_by(application_id=application.id)}
    result = []
    for response in application.responses:
        if response.status != R.COMPLETED:
            continue
        pair = rating_pair(application, response)
        if pair[0] == actor_id and pair not in rated:
            result.append(response)
    return result


# ---------------------------------------------------------------- relevance reminders

def run_reminders(moment=None):
    """Send due relevance reminders and hide stale open ads. Idempotent: stages only move forward."""
    moment = moment or now()
    count = 0
    live = Application.query.filter(Application.status.in_(S.LIVE), Application.hidden_at.is_(None),
                                    Application.confirmed_at.isnot(None)).all()
    for application in live:
        since = application.confirmed_at
        if since.tzinfo is None:
            since = since.replace(tzinfo=timezone.utc)
        hours = (moment - since).total_seconds() / 3600
        steps = OPEN_REMINDERS if application.status == S.OPEN else WORK_REMINDERS
        due = [stage for stage, after in steps if hours >= after and stage > application.reminder_stage]
        if not due:
            continue
        stage = max(due)
        application.reminder_stage = stage
        send_reminder(application, stage)
        count += 1
    return count


def send_reminder(application, stage):
    ref = application.id
    offer = is_offer(application)
    if application.status == S.OPEN:
        if stage == 4:
            application.hidden_at = now()
            notify(application.user_id, 'Срок публикации истёк',
                   f'{title(application)}: срок публикации истёк, объявление скрыто из ленты и с карты. '
                   'Отклики сохранены. Активировать его можно в Профиль → Мои объявления → Неактивные.',
                   'ad_hidden', application, buttons=[[{'text': '♻️ Активировать', 'callback_data': f'keep:{ref}'}]])
            return
        buttons = [[{'text': '⏳ Продлить', 'callback_data': f'keep:{ref}'},
                    ({'text': '🚫 Снять', 'callback_data': f'cancel:{ref}'} if offer else
                     {'text': '⏹ Закрыть набор помощников', 'callback_data': f'closerec:{ref}'})]]
        notify(application.user_id, 'Срок публикации скоро истечёт',
               f'{title(application)}: срок публикации истекает через 24 часа. '
               'Продлить можно в Профиль → Мои объявления.', 'relevance_reminder', application, buttons=buttons)
    elif offer:
        notify(application.user_id, 'Передали помощь?',
               f'{title(application)} забронировано. Если договорились — закройте объявление, '
               'если получатель не отвечает — отмените бронь.', 'work_reminder', application,
               buttons=[[{'text': '✅ Закрыть объявление', 'callback_data': f'done:{ref}'}]])
    else:
        notify(application.user_id, 'Вам уже оказали помощь?', f'{title(application)} в работе. Вам уже оказали помощь?',
               'work_reminder', application,
               buttons=[[{'text': '⏳ Ещё в работе', 'callback_data': f'keep:{ref}'},
                         {'text': '✅ Отметить помощь полученной', 'callback_data': f'done:{ref}'}]])


# ---------------------------------------------------------------- nearby notices

def distance_km(lat1, lon1, lat2, lon2):
    lat1, lon1, lat2, lon2 = map(math.radians, (lat1, lon1, lat2, lon2))
    a = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(min(1, a)))


def notify_nearby(application):
    """Tell Telegram-linked users (urgent requests first, at once) with a saved point within 10 km about a newly public request."""
    from .models import Notification
    candidates = User.query.filter(
        User.id != application.user_id, User.is_blocked.is_(False), User.telegram_id.isnot(None),
        User.latitude.isnot(None), User.longitude.isnot(None)).all()
    for user in candidates:
        distance = distance_km(application.latitude, application.longitude, user.latitude, user.longitude)
        if distance > NEARBY_RADIUS_KM:
            continue
        if Notification.query.filter_by(user_id=user.id, related_application_id=application.id,
                                        notification_type='new_request').first():
            continue
        heading = 'Срочно: рядом нужна помощь' if is_urgent(application) else 'Рядом нужна помощь'
        notify(user.id, heading, f'{category_name(application)} · {distance:.1f} км\n{application.description[:150]}',
               'new_request', application)
