"""Public JSON API: requests, responses, ratings, profiles and notifications."""
from flask import Blueprint, current_app, jsonify, request
from flask_login import current_user, login_required
from sqlalchemy import case, or_
from sqlalchemy.orm import selectinload
from werkzeug.exceptions import BadRequest, Conflict, Forbidden, HTTPException, NotFound

from . import db, images
from .auth import session_user
from .models import (
    Application, ApplicationCategory, ApplicationMedia, ApplicationResponse, CATEGORY_NAMES, Kind, Notification,
    Priority, Rating, RequestStatus as S, ResponseStatus as R, Resource, ResourceStatus, User,
)
from .regions import CITY_NAMES, canonical_city, filter_city
from .notifications import create_notification
from .storage import delete_upload, save_upload, serve_upload, upload_exists
from .validation import UploadValidationError, validate_upload
from . import workflow

api = Blueprint('api', __name__)


@api.app_errorhandler(UploadValidationError)
def upload_error(error):
    db.session.rollback()
    return jsonify(error=str(error)), error.status_code


# ---------------------------------------------------------------- helpers

def viewer():
    return current_user if current_user.is_authenticated else None


def form_or_json():
    if request.is_json:
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            raise BadRequest('Некорректный запрос')
        return data
    return request.form


def truthy(value):
    return value is True or str(value).lower() in ('1', 'true', 'on', 'yes')


def page_args(default=50, maximum=500):
    try:
        limit = min(max(int(request.args.get('limit', default)), 1), maximum)
        offset = max(int(request.args.get('offset', 0)), 0)
    except ValueError:
        raise BadRequest('Некорректные параметры страницы') from None
    return limit, offset


def lookup_place(latitude, longitude):
    """City/address for a point; never blocks creation if the geocoder is down."""
    from .geocoding import lookup
    try:
        data = lookup('reverse', format='jsonv2', lat=latitude, lon=longitude, zoom=18, addressdetails=1)
    except HTTPException:
        return None, None
    address = data.get('address', {})
    city = address.get('city') or address.get('town') or address.get('village')
    return (canonical_city(city) if city else None), data.get('display_name')


def person(user, *, with_phone=False):
    if user is None:
        return None
    result = dict(id=user.id, first_name=user.first_name, last_name=user.last_name, avatar=user.avatar,
                  average_rating=user.average_rating, rating_count=user.rating_count)
    if with_phone:
        result['phone'] = user.phone
    return result


def can_view(application, user):
    if workflow.is_public(application):
        return True
    if user is None:
        return False
    return (user.id == application.user_id or workflow.is_moderator(user)
            or any(r.responder_id == user.id for r in application.responses))


def participant(application, user):
    """Accepted helper of a request, or the recipient who reserved an offer."""
    return user is not None and any(
        r.responder_id == user.id and r.status in (R.ACCEPTED, R.COMPLETED) for r in application.responses)


def short_address(address):
    parts = [part.strip() for part in (address or '').split(',') if part.strip()]
    return ', '.join(parts[:2]) or None


def serialize(application, user=None, *, detail=False):
    own = user is not None and user.id == application.user_id
    moderator = workflow.is_moderator(user)
    insider = own or moderator or participant(application, user)
    accepted_count = sum(r.status in (R.ACCEPTED, R.COMPLETED) for r in application.responses)
    latitude, longitude = application.latitude, application.longitude
    if user is None:
        # Guests see an approximate point (about 1 km) and only the city; delivery ads show no place at all.
        if application.category == ApplicationCategory.DELIVERY:
            latitude = longitude = None
        else:
            latitude, longitude = round(latitude, 2), round(longitude, 2)
    destination = None
    if user is not None and application.dest_latitude is not None and application.dest_longitude is not None:
        destination = dict(
            latitude=application.dest_latitude, longitude=application.dest_longitude,
            address=application.dest_address if insider else short_address(application.dest_address))
    data = dict(
        id=application.id, public_id=str(application.public_id), kind=application.kind,
        category=application.category.value, category_name=CATEGORY_NAMES[application.category.value],
        description=application.description, latitude=latitude, longitude=longitude,
        address=(application.address if insider else short_address(application.address)) if user else None,
        destination=destination,
        city=application.city, status=application.status, urgent=workflow.is_urgent(application),
        priority=application.priority, is_sos=application.is_sos,
        helpers_needed=application.helpers_needed, accepted_count=accepted_count,
        hidden=application.hidden_at is not None,
        date=(application.published_at or application.date).isoformat() if application.date else None,
        photos=[f'/api/uploads/{m.file_path}' for m in application.media_files if m.file_type.startswith('image/')],
        creator=person(application.user), is_own=own,
    )
    if own or moderator:
        data['response_count'] = sum(r.status in (R.PENDING, R.ACCEPTED, R.COMPLETED) for r in application.responses)
        data['new_responses'] = sum(r.status == R.PENDING for r in application.responses)
        ends = workflow.expires_at(application)
        data['expires_at'] = ends.isoformat() if ends else None
        data['renewable'] = workflow.renewable(application)
        data['created_at'] = application.date.isoformat() if application.date else None
    if not detail:
        return data
    mine = next((r for r in application.responses if user is not None and r.responder_id == user.id), None)
    blocked = workflow.block_state(user) is not None
    data.update(
        closed_at=application.closed_at.isoformat() if application.closed_at else None,
        my_response=dict(id=mine.id, status=mine.status,
                         can_rate=not blocked and bool(workflow.unrated_responses(application, user.id)) and mine.status == R.COMPLETED
                         and workflow.is_offer(application)) if mine else None,
        actions=workflow.allowed_actions(application, user),
    )
    if user is not None and not own:
        data['reported'] = report_notifications(application, user.id).first() is not None
    if moderator:
        data['reports'] = complaints(application)
    # Contacts only for the people who agreed to help each other: accepted helpers / the recipient.
    if user is not None and not own and (moderator or participant(application, user)):
        data['author_contact'] = dict(phone=application.user.phone)
    if own or moderator:
        rated = {(r.rater_id, r.rated_id) for r in application.ratings}
        data['rejection_reason'] = application.rejection_reason
        data['is_false_call'] = application.is_false_call
        data['responses'] = [dict(
            id=r.id, status=r.status, created_at=r.created_at.isoformat(),
            responder=person(r.responder, with_phone=r.status in (R.ACCEPTED, R.COMPLETED)),
            rated=workflow.rating_pair(application, r) in rated,
            can_rate=own and not blocked and r in workflow.unrated_responses(application, user.id),
        ) for r in application.responses]
    return data


def report_notifications(application, reporter_id=None):
    query = Notification.query.filter_by(related_application_id=application.id, notification_type='ad_report')
    if reporter_id is not None:
        query = query.filter_by(related_user_id=reporter_id)
    return query


def complaints(application):
    """Complaints about the ad, one per reporter (each moderator got a copy of the same complaint)."""
    seen, result = set(), []
    prefix = f'{workflow.title(application)}: '
    for item in report_notifications(application).order_by(Notification.created_at.desc()):
        if item.related_user_id in seen:
            continue
        seen.add(item.related_user_id)
        reason = item.message[len(prefix):] if item.message.startswith(prefix) else item.message.partition(': ')[2] or item.message
        reporter = db.session.get(User, item.related_user_id) if item.related_user_id else None
        result.append(dict(reporter=person(reporter), reason=reason, created_at=item.created_at.isoformat()))
    return result


def find_application(reference):
    """Accept the public UUID or the numeric id; hide what the viewer may not see."""
    query = Application.query.options(selectinload(Application.responses), selectinload(Application.media_files))
    application = None
    if reference.isdigit() and len(reference) <= 10:
        application = query.filter_by(id=int(reference)).first()
    else:
        try:
            from uuid import UUID
            application = query.filter_by(public_id=UUID(reference)).first()
        except ValueError:
            pass
    if application is None or not can_view(application, viewer()):
        raise NotFound('Объявление больше недоступно')
    return application


def locked(reference):
    return workflow.locked_request(find_application(reference).id)


def ok(application, user):
    db.session.commit()
    db.session.refresh(application)
    return jsonify(success=True, application=serialize(application, user, detail=True))


def public_requests():
    query = Application.query.filter(Application.status == S.OPEN, Application.hidden_at.is_(None))
    city = request.args.get('city', '').strip()
    if city and city != 'all':
        query = filter_city(query, Application.city, city)
    category = request.args.get('category', '').strip()
    if category and category != 'all':
        query = query.filter(Application.category == workflow.parse_category(category))
    kind = request.args.get('kind', '').strip()
    if kind and kind != 'all':
        query = query.filter(Application.kind == workflow.parse_kind(kind))
    if truthy(request.args.get('urgent')):
        query = query.filter(Application.kind == Kind.NEED, Application.priority == Priority.HIGH)
    order = Application.published_at.asc() if request.args.get('sort') == 'old' else Application.published_at.desc()
    return query.order_by(order.nulls_last(), Application.id.desc())


# ---------------------------------------------------------------- ads

@api.get('/api/applications')
def list_applications():
    """Public ads of a city. The feed and the map share this one list, so filters match exactly."""
    limit, offset = page_args(500, 1000)
    query = public_requests().options(selectinload(Application.media_files), selectinload(Application.responses),
                                      selectinload(Application.user))
    total = query.count()
    items = [serialize(a, viewer()) for a in query.limit(limit).offset(offset)]
    return jsonify(items=items, total=total)


@api.post('/api/applications')
@login_required
def create_application():
    data = request.form
    latitude, longitude = workflow.parse_point(data.get('latitude'), data.get('longitude'))
    token = data.get('client_token')
    if token and Application.query.filter_by(client_token=token[:64], user_id=current_user.id).first():
        application = Application.query.filter_by(client_token=token[:64]).first()
        return jsonify(success=True, id=application.id, public_id=str(application.public_id),
                       status=application.status, kind=application.kind, repeated=True), 200
    city, full_address = lookup_place(latitude, longitude)
    destination = None
    if data.get('category') == 'delivery':
        # Delivery: the main point is where from (A); where to (B) is required too.
        if not data.get('dest_latitude') or not data.get('dest_longitude'):
            raise BadRequest('Укажите на карте, куда доставить (точка Б)')
        dest_latitude, dest_longitude = workflow.parse_point(data.get('dest_latitude'), data.get('dest_longitude'))
        destination = dict(latitude=dest_latitude, longitude=dest_longitude,
                           address=data.get('dest_address') or lookup_place(dest_latitude, dest_longitude)[1])
    application = workflow.create_request(
        current_user.id, kind=data.get('kind'), category=data.get('category'), description=data.get('description'),
        latitude=latitude, longitude=longitude, photos=request.files.getlist('photos'),
        address=data.get('address') or full_address, city=city or canonical_city(data.get('city', '')) or None,
        helpers_needed=data.get('helpers_needed'), urgent=truthy(data.get('urgent')), client_token=token,
        destination=destination)
    db.session.commit()
    return jsonify(success=True, id=application.id, public_id=str(application.public_id),
                   status=application.status, kind=application.kind), 201


@api.get('/api/applications/<reference>')
def get_application(reference):
    return jsonify(serialize(find_application(reference), viewer(), detail=True))


AUTHOR_ACTIONS = {
    'complete': 'complete', 'cancel': 'cancel', 'close-recruitment': 'close_recruitment', 'reopen': 'reopen',
}


@api.post('/api/applications/<reference>/<action>')
@login_required
def author_action(reference, action):
    application = locked(reference)
    data = form_or_json() if request.data or request.form else {}
    if action in AUTHOR_ACTIONS:
        workflow.transition(application, AUTHOR_ACTIONS[action], current_user)
    elif action in ('respond', 'reserve'):
        workflow.respond(application, current_user.id)
    elif action == 'helpers':
        workflow.set_helpers(application, current_user, data.get('helpers_needed'))
    elif action in ('confirm', 'extend'):
        workflow.confirm(application, current_user)
    elif action == 'restore':
        workflow.restore(application, current_user)
    elif action == 'report':
        report(application, data.get('reason'))
    else:
        raise NotFound()
    return ok(application, current_user)


def report(application, reason):
    """A complaint goes to every moderator; repeated complaints by one user are ignored."""
    reporter = workflow.active_user(current_user.id)
    if reporter.id == application.user_id:
        raise BadRequest('Нельзя пожаловаться на своё объявление')
    reason = workflow.clean_text(reason, 'Причина', 3, 500)
    if report_notifications(application, reporter.id).first() is not None:
        raise Conflict('Вы уже отправили жалобу на это объявление')
    moderators = User.query.filter(or_(User.isAdmin.is_(True), User.is_super_admin.is_(True))).all()
    for moderator in moderators:
        create_notification(moderator.id, 'Жалоба на объявление', f'{workflow.title(application)}: {reason}',
                            'ad_report', application.id, related_user_id=reporter.id, send_telegram=False)


@api.post('/api/applications/<reference>/responses/<int:response_id>/<action>')
@login_required
def decide_response(reference, response_id, action):
    application = locked(reference)
    response = workflow.request_response(application, response_id)
    if action == 'rate':
        data = form_or_json()
        workflow.rate(application, response, current_user, data.get('score'), data.get('comment'))
    elif action in workflow.RESPONSE_TRANSITIONS:
        workflow.decide(application, response, action, current_user)
    else:
        raise NotFound()
    return ok(application, current_user)


# ---------------------------------------------------------------- profile

@api.get('/api/profile')
@login_required
def get_profile():
    return jsonify(user=session_user(current_user))


@api.post('/api/profile')
@login_required
def update_profile():
    data = request.form if request.form or request.files else form_or_json()
    user = current_user
    if 'first_name' in data:
        user.first_name = workflow.clean_text(data.get('first_name'), 'Имя', 2, 150)
    if 'last_name' in data:
        user.last_name = workflow.clean_text(data.get('last_name'), 'Фамилия', 0, 150, required=False) or None
    if 'phone' in data:
        user.phone = normalize_phone(data.get('phone'))
    if 'city' in data:
        user.city = canonical_city(workflow.clean_text(data.get('city'), 'Город', 0, 150, required=False)) or None
    old_avatar = user.avatar
    avatar = request.files.get('avatar')
    if avatar and avatar.filename:
        validate_upload(avatar)
        from pathlib import Path
        from uuid import uuid4
        extension = Path(avatar.filename).suffix.lower()
        filename = f'avatar_{user.id}_{uuid4().hex}{extension}'
        save_upload(avatar, filename, 'image/png' if extension == '.png' else 'image/jpeg')
        user.avatar = filename
    elif truthy(data.get('remove_avatar')):
        user.avatar = None
    if old_avatar and old_avatar != user.avatar:
        db.session.info.setdefault('retired_uploads', []).append(old_avatar)
    db.session.commit()
    return jsonify(success=True, user=session_user(user))


def normalize_phone(value):
    value = (value or '').strip()
    if not value:
        return None
    digits = ''.join(ch for ch in value if ch.isdigit())
    if len(digits) == 11 and digits[0] in '78':
        return '+7' + digits[1:]
    if len(digits) == 10 and digits[0] == '7':
        return '+7' + digits
    raise BadRequest('Телефон в формате +7 XXX XXX XX XX')


@api.route('/api/profile/location', methods=['PUT', 'DELETE'])
@login_required
def profile_location():
    if request.method == 'DELETE':
        current_user.latitude = current_user.longitude = None
    else:
        data = form_or_json()
        current_user.latitude, current_user.longitude = workflow.parse_point(data.get('latitude'), data.get('longitude'))
    db.session.commit()
    return jsonify(success=True, user=session_user(current_user))


@api.get('/api/profile/applications')
@login_required
def my_applications():
    query = Application.query.filter_by(user_id=current_user.id).order_by(Application.date.desc())
    return jsonify(items=[serialize(a, current_user, detail=True) for a in query.limit(200)])


@api.get('/api/profile/responses')
@login_required
def my_responses():
    rows = (ApplicationResponse.query.filter_by(responder_id=current_user.id)
            .order_by(ApplicationResponse.created_at.desc()).limit(200).all())
    return jsonify(items=[dict(response=dict(id=r.id, status=r.status, created_at=r.created_at.isoformat()),
                               application=serialize(r.application, current_user)) for r in rows])


@api.get('/api/users/<int:user_id>')
@login_required
def public_profile(user_id):
    user = db.session.get(User, user_id)
    if user is None:
        raise NotFound('Пользователь не найден')
    reviews = (Rating.query.filter_by(rated_id=user.id, is_hidden=False)
               .order_by(Rating.created_at.desc()).limit(50).all())
    helped = (ApplicationResponse.query.join(Application)
              .filter(ApplicationResponse.responder_id == user.id, ApplicationResponse.status == R.COMPLETED,
                      Application.kind == Kind.NEED).count())
    return jsonify(dict(person(user), city=user.city, helped_count=helped, reviews=[dict(
        id=r.id, rating_value=r.rating_value, comment=r.comment, created_at=r.created_at.isoformat(),
        rater=dict(id=r.rater.id, first_name=r.rater.first_name)) for r in reviews]))


# ---------------------------------------------------------------- notifications

@api.get('/api/notifications')
@login_required
def notifications():
    rows = (Notification.query.filter_by(user_id=current_user.id)
            .order_by(Notification.created_at.desc()).limit(50).all())
    unread = Notification.query.filter_by(user_id=current_user.id, is_read=False).count()
    return jsonify(unread_count=unread, notifications=[dict(
        id=n.id, title=n.title, message=n.message, notification_type=n.notification_type, is_read=n.is_read,
        created_at=n.created_at.isoformat(),
        application_ref=str(n.related_application.public_id) if n.related_application else None,
    ) for n in rows])


@api.post('/api/notifications/<int:notification_id>/read')
@login_required
def read_notification(notification_id):
    notice = Notification.query.filter_by(id=notification_id, user_id=current_user.id).first_or_404()
    notice.is_read = True
    db.session.commit()
    return jsonify(success=True)


@api.post('/api/notifications/read-all')
@login_required
def read_all_notifications():
    Notification.query.filter_by(user_id=current_user.id, is_read=False).update({'is_read': True})
    db.session.commit()
    return jsonify(success=True)


# ---------------------------------------------------------------- misc

@api.get('/api/meta')
def meta():
    return jsonify(categories=[dict(code=c.value, name=CATEGORY_NAMES[c.value]) for c in ApplicationCategory],
                   cities=[names[0] for names in CITY_NAMES])


@api.get('/api/telegram-bot-info')
def telegram_bot_info():
    from .telegram_link import bot_url
    url = bot_url()
    return jsonify(username=url.rsplit('/', 1)[-1], bot_url=url)


@api.get('/api/uploads/<filename>')
def uploaded_file(filename):
    user = viewer()
    if User.query.filter_by(avatar=filename).first():
        return serve_upload(filename)
    media = ApplicationMedia.query.filter_by(file_path=filename).first()
    if media is not None:
        application = media.application
        private = not media.file_type.startswith('image/')   # legacy verification PDFs
        if not can_view(application, user) or (private and not (
                user and (user.id == application.user_id or workflow.is_moderator(user)))):
            raise Forbidden('Доступ запрещён')
        if request.args.get('size') == 'thumb' and not private:
            thumb = images.thumb_name(filename)
            if upload_exists(thumb):   # photos uploaded before previews existed have none
                return serve_upload(thumb)
        return serve_upload(filename)
    resource = Resource.query.filter(Resource.photos.isnot(None)).filter(
        db.cast(Resource.photos, db.Text).contains(f'"{filename}"')).first()
    if resource is not None and filename in (resource.photos or []):
        if resource.status != ResourceStatus.ACTIVE and not (
                user and (user.id == resource.owner_id or workflow.is_moderator(user))):
            raise Forbidden('Доступ запрещён')
        return serve_upload(filename)
    raise NotFound('Файл не найден')
