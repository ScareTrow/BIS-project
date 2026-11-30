"""The one place that decides what may happen to a request and its responses.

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
from werkzeug.exceptions import BadRequest, Conflict, Forbidden, NotFound, TooManyRequests

from . import db
from .models import (
    Application, ApplicationCategory, ApplicationMedia, ApplicationResponse, CATEGORY_NAMES,
    Priority, Rating, RequestStatus as S, ResponseStatus as R, User,
)
from .notifications import create_notification
from .storage import save_upload
from .validation import coordinates, validate_photos

NEARBY_RADIUS_KM = 10
SOS_PER_HOUR = 3
REQUESTS_PER_HOUR = 5
DESCRIPTION_MIN, DESCRIPTION_MAX = 10, 1000

AUTHOR, MODERATOR = 'author', 'moderator'

# action: (from statuses, to status, actor)
REQUEST_TRANSITIONS = {
    'approve': ({S.PENDING}, S.OPEN, MODERATOR),
    'reject': ({S.PENDING, S.OPEN}, S.REJECTED, MODERATOR),
    'complete': ({S.OPEN}, S.COMPLETED, AUTHOR),
    'cancel': ({S.PENDING, S.OPEN}, S.CANCELLED, AUTHOR),
}

HELPER = 'helper'
RESPONSE_TRANSITIONS = {
    'accept': ({R.PENDING}, R.ACCEPTED, AUTHOR),
    'decline': ({R.PENDING}, R.DECLINED, AUTHOR),
    'withdraw': ({R.PENDING, R.ACCEPTED}, R.WITHDRAWN, HELPER),
}

# What happens to live responses when the request reaches a final status.
CLOSING_RESPONSES = {
    S.COMPLETED: {R.ACCEPTED: R.COMPLETED, R.PENDING: R.CANCELLED},
    S.CANCELLED: {R.ACCEPTED: R.CANCELLED, R.PENDING: R.CANCELLED},
    S.REJECTED: {R.ACCEPTED: R.CANCELLED, R.PENDING: R.CANCELLED},
}


def now():
    return datetime.now(timezone.utc)


def is_moderator(user):
    return bool(user and getattr(user, 'is_authenticated', True) and (user.isAdmin or user.is_super_admin))


def category_name(application):
    return CATEGORY_NAMES[application.category.value]


def link(application):
    from flask import current_app
    return f"{current_app.config.get('WEB_APP_URL', '').rstrip('/')}/applications/{application.public_id}"


def open_button(application):
    url = link(application)
    host = url.split('//', 1)[-1].split('/', 1)[0].split(':', 1)[0]
    if url.startswith(('http://', 'https://')) and host not in ('', 'localhost', '127.0.0.1'):
        return [{'text': '🔗 Открыть заявку', 'url': url}]
    return []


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


def active_user(user_id):
    """Lock the account row; serializes concurrent request creation per user."""
    user = User.query.filter_by(id=user_id).with_for_update().one()
    until = user.blocked_until
    if until and until.tzinfo is None:
        until = until.replace(tzinfo=timezone.utc)
    if user.is_blocked and (until is None or until > now()):
        raise Forbidden('Ваш аккаунт заблокирован')
    return user


# ---------------------------------------------------------------- creation

def create_request(user_id, *, category, description, latitude, longitude, photos,
                   address=None, city=None, contact_consent=False, sos=False, via='web'):
    """Create a request. SOS is published at once (TSIS US-10); others wait for moderation."""
    user = active_user(user_id)
    latitude, longitude = parse_point(latitude, longitude)
    if sos:
        description = clean_text(description, 'Описание', 0, DESCRIPTION_MAX, required=False) or 'SOS — экстренная ситуация'
        category = ApplicationCategory.HEALTH
    else:
        description = clean_text(description, 'Описание', DESCRIPTION_MIN, DESCRIPTION_MAX)
        category = parse_category(category)
    validate_photos(photos)
    hour_ago = now() - timedelta(hours=1)
    recent = Application.query.filter(Application.user_id == user.id, Application.date > hour_ago,
                                      Application.is_sos.is_(sos)).count()
    if sos and recent >= SOS_PER_HOUR:
        raise TooManyRequests('Не более 3 SOS за час')
    if not sos and recent >= REQUESTS_PER_HOUR:
        raise TooManyRequests('Не более 5 заявок за час')

    application = Application(
        user_id=user.id, category=category, description=description,
        latitude=latitude, longitude=longitude, address=(address or '').strip()[:1000] or None,
        city=city or user.city, contact_consent=bool(contact_consent), created_via=via,
        is_sos=sos, status=S.OPEN if sos else S.PENDING,
        priority=Priority.HIGH if sos else Priority.NORMAL,
    )
    db.session.add(application)
    db.session.flush()
    for photo in photos:
        extension = Path(photo.filename).suffix.lower()
        filename = f'app_{application.id}_{uuid4().hex}{extension}'
        content_type = 'image/png' if extension == '.png' else 'image/jpeg'
        save_upload(photo, filename, content_type)
        db.session.add(ApplicationMedia(application_id=application.id, file_path=filename, file_type=content_type))
    if sos:
        notify_nearby(application)
    return application


# ---------------------------------------------------------------- locking / lookup

def locked_request(app_id):
    application = Application.query.filter_by(id=app_id).with_for_update().first()
    if application is None:
        raise NotFound('Заявка не найдена')
    return application


def request_response(application, response_id):
    response = ApplicationResponse.query.filter_by(id=response_id, application_id=application.id).first()
    if response is None:
        raise NotFound('Отклик не найден')
    return response


# ---------------------------------------------------------------- request transitions

def allowed_actions(application, user):
    """Actions the UI may offer this user; the server re-checks each one."""
    if not user or not getattr(user, 'is_authenticated', False):
        return []
    actions = []
    for action, (sources, _target, actor) in REQUEST_TRANSITIONS.items():
        if application.status not in sources:
            continue
        if actor == AUTHOR and user.id == application.user_id:
            actions.append(action)
        if actor == MODERATOR and is_moderator(user):
            actions.append(action)
    if is_moderator(user) and application.is_sos and application.status == S.OPEN and application.moderated_at is None:
        actions.append('confirm_sos')
    if is_moderator(user) and application.status not in S.FINAL:
        actions.extend(['set_priority', 'mark_false'])
    if can_respond(application, user):
        actions.append('respond')
    return actions


def transition(application, action, actor, *, reason=None):
    try:
        sources, target, role = REQUEST_TRANSITIONS[action]
    except KeyError:
        raise BadRequest('Неизвестное действие') from None
    if role == AUTHOR and actor.id != application.user_id:
        raise Forbidden('Действие доступно только автору заявки')
    if role == MODERATOR and not is_moderator(actor):
        raise Forbidden('Действие доступно только модератору')
    if application.status not in sources:
        raise Conflict('Заявка уже в другом статусе. Обновите страницу.')
    if action == 'reject':
        reason = clean_text(reason, 'Причина', 3, 1000)
        application.rejection_reason = reason

    previous = application.status
    application.status = target
    if role == MODERATOR:
        application.moderator_id = actor.id
        application.moderated_at = now()
    if target in S.FINAL:
        application.closed_at = now()
        close_responses(application, target)
    notify_transition(application, action, previous)
    return application


def confirm_sos(application, actor):
    """A moderator has looked at an SOS that went live without review."""
    if not is_moderator(actor):
        raise Forbidden('Действие доступно только модератору')
    if not application.is_sos or application.status != S.OPEN or application.moderated_at is not None:
        raise Conflict('SOS уже проверен или закрыт')
    application.moderator_id = actor.id
    application.moderated_at = now()


def mark_false(application, actor, reason=None):
    if application.status in S.FINAL:
        raise Conflict('Заявка уже закрыта')
    application.is_false_call = True
    return transition(application, 'reject', actor, reason=reason or 'Ложная заявка')


def set_priority(application, actor, priority):
    if not is_moderator(actor):
        raise Forbidden('Действие доступно только модератору')
    if priority not in Priority.ALL:
        raise BadRequest('Приоритет: normal или high')
    if application.status in S.FINAL:
        raise Conflict('Заявка уже закрыта')
    application.priority = priority


def close_responses(application, target):
    changes = CLOSING_RESPONSES[target]
    for response in application.responses:
        new_status = changes.get(response.status)
        if new_status is None:
            continue
        response.status = new_status
        if target == S.COMPLETED and new_status == R.COMPLETED:
            notify(response.responder_id, 'Заявка завершена',
                   f'Автор завершил заявку «{category_name(application)}». Спасибо за помощь!',
                   'application_completed', application)
        else:
            notify(response.responder_id, 'Заявка закрыта',
                   f'Заявка «{category_name(application)}» закрыта автором или модератором, ваш отклик больше не нужен.',
                   'application_closed', application)


def notify_transition(application, action, previous):
    name = category_name(application)
    if action == 'approve':
        notify(application.user_id, 'Заявка одобрена',
               f'Ваша заявка «{name}» прошла проверку и опубликована на карте.', 'application_approved', application)
        notify_nearby(application)
    elif action == 'reject':
        notify(application.user_id, 'Заявка отклонена',
               f'Заявка «{name}» отклонена модератором. Причина: {application.rejection_reason}',
               'application_rejected', application)


def notify(user_id, title, message, kind, application, buttons=None, related_user_id=None):
    rows = list(buttons or [])
    link_row = open_button(application)
    if link_row:
        rows.append(link_row)
    create_notification(user_id, title, message, kind, application.id, related_user_id=related_user_id,
                        telegram_buttons=rows or None)


# ---------------------------------------------------------------- responses

def can_respond(application, user):
    return (application.status == S.OPEN and user.id != application.user_id
            and not any(r.responder_id == user.id for r in application.responses))


def respond(application, user_id):
    helper = active_user(user_id)
    if application.user_id == helper.id:
        raise Forbidden('Нельзя откликнуться на свою заявку')
    if application.status != S.OPEN:
        raise Conflict('Заявка не принимает отклики')
    if ApplicationResponse.query.filter_by(application_id=application.id, responder_id=helper.id).first():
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
        raise Forbidden('Управлять откликами может только автор заявки')
    if role == HELPER and actor.id != response.responder_id:
        raise Forbidden('Отказаться может только сам помощник')
    if application.status != S.OPEN:
        raise Conflict('Заявка уже закрыта')
    if response.status not in sources:
        raise Conflict('Отклик уже обработан')
    response.status = target
    name = category_name(application)
    if action == 'accept':
        notify(response.responder_id, 'Отклик принят',
               f'Автор заявки «{name}» принял вашу помощь. Контакты автора доступны в заявке.',
               'response_accepted', application)
    elif action == 'decline':
        notify(response.responder_id, 'Отклик отклонён',
               f'Автор заявки «{name}» отклонил ваш отклик.', 'response_declined', application)
    else:
        notify(application.user_id, 'Помощник отказался',
               f'{response.responder.full_name} больше не может помочь по заявке «{name}».',
               'response_withdrawn', application, related_user_id=response.responder_id)
    return response


# ---------------------------------------------------------------- ratings

def parse_rating(score, comment=None):
    if isinstance(score, bool) or not isinstance(score, int) or not 1 <= score <= 5:
        raise BadRequest('Оценка должна быть от 1 до 5')
    return score, clean_text(comment, 'Отзыв', 0, 1000, required=False)


def rate(application, response, actor, score, comment=None):
    score, comment = parse_rating(score, comment)
    if actor.id != application.user_id:
        raise Forbidden('Оценку оставляет автор заявки')
    if application.status != S.COMPLETED or response.status != R.COMPLETED:
        raise Conflict('Оценить можно только помощь по завершённой заявке')
    helper = User.query.filter_by(id=response.responder_id).with_for_update().one()
    if Rating.query.filter_by(application_id=application.id, rater_id=actor.id, rated_id=helper.id).first():
        raise Conflict('Вы уже оценили этого помощника')
    rating = Rating(application_id=application.id, rater_id=actor.id, rated_id=helper.id,
                    rating_value=score, comment=comment or None)
    db.session.add(rating)
    db.session.flush()
    refresh_rating(helper)
    notify(helper.id, 'Новая оценка', f'Ваша помощь по заявке «{category_name(application)}» оценена на {score}/5.',
           'rating_received', application)
    return rating


def refresh_rating(user):
    total, count = db.session.query(func.coalesce(func.sum(Rating.rating_value), 0), func.count(Rating.id)).filter(
        Rating.rated_id == user.id, Rating.is_hidden.is_(False)).one()
    user.rating_sum, user.rating_count = int(total), int(count)


def unrated_responses(application, actor_id):
    rated = {r.rated_id for r in Rating.query.filter_by(application_id=application.id, rater_id=actor_id)}
    return [r for r in application.responses if r.status == R.COMPLETED and r.responder_id not in rated]


# ---------------------------------------------------------------- nearby notices

def distance_km(lat1, lon1, lat2, lon2):
    lat1, lon1, lat2, lon2 = map(math.radians, (lat1, lon1, lat2, lon2))
    a = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(min(1, a)))


def notify_nearby(application):
    """Tell Telegram-linked users with a saved point within 10 km about a newly public request."""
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
        title = 'SOS: рядом нужна помощь' if application.is_sos else 'Рядом нужна помощь'
        notify(user.id, title, f'{category_name(application)} · {distance:.1f} км\n{application.description[:150]}',
               'new_request', application)
