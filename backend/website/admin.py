"""Moderation queue, ad decisions and account blocks."""
from datetime import timedelta
from functools import wraps

from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required
from sqlalchemy import case, or_
from werkzeug.exceptions import BadRequest, Conflict, Forbidden, NotFound

from . import db, workflow
from .api import find_application, form_or_json, ok, page_args, serialize
from .auth import session_user
from .models import Application, Kind, Notification, Priority, RequestStatus as S, User
from .notifications import create_notification

admin = Blueprint('admin', __name__)


def moderator_required(view):
    @wraps(view)
    @login_required
    def wrapper(*args, **kwargs):
        if not workflow.is_moderator(current_user):
            raise Forbidden('Доступно только модераторам')
        return view(*args, **kwargs)
    return wrapper


def administrator_required(view):
    @wraps(view)
    @login_required
    def wrapper(*args, **kwargs):
        if not current_user.is_super_admin:
            raise Forbidden('Доступно только администратору')
        return view(*args, **kwargs)
    return wrapper


def urgent_open():
    """Urgent requests still collecting helpers: listed in the queue so moderators can reject them or mark them false."""
    return (Application.status == S.OPEN) & or_(Application.priority == Priority.HIGH, Application.is_sos.is_(True)) & (Application.kind == Kind.NEED)


def reported():
    """Ads somebody complained about."""
    ids = db.session.query(Notification.related_application_id).filter(Notification.notification_type == 'ad_report')
    return Application.id.in_(ids)


@admin.get('/api/admin/counts')
@moderator_required
def counts():
    return jsonify(pending=Application.query.filter_by(status=S.PENDING).count(),
                   reported=Application.query.filter(reported(), Application.status.notin_(S.FINAL)).count())


@admin.get('/api/admin/applications')
@moderator_required
def applications():
    status = request.args.get('status', 'queue')
    limit, offset = page_args(100, 200)
    query = Application.query
    if status == 'queue':
        query = query.filter(or_(Application.status == S.PENDING, urgent_open()))
    elif status == 'hidden':
        query = query.filter(Application.hidden_at.isnot(None), Application.status == S.OPEN)
    elif status == 'reported':
        query = query.filter(reported())
    elif status in S.ALL:
        query = query.filter(Application.status == status)
    elif status != 'all':
        raise BadRequest('Неизвестный статус')
    kind = request.args.get('kind', '')
    if kind in Kind.ALL:
        query = query.filter(Application.kind == kind)
    text = request.args.get('q', '').strip()
    if text:
        query = query.filter(Application.description.ilike(f'%{text[:100]}%'))
    if status == 'queue':
        # Urgent first, then ads waiting for publication; the oldest first inside each level.
        urgent = case((Application.priority == Priority.HIGH, 0), else_=1)
        query = query.order_by(urgent, Application.date.asc())
    else:
        query = query.order_by(Application.date.desc())
    total = query.count()
    return jsonify(total=total, items=[serialize(a, current_user, detail=True) for a in query.limit(limit).offset(offset)])


@admin.post('/api/admin/applications/<reference>/<action>')
@moderator_required
def decide(reference, action):
    application = workflow.locked_request(find_application(reference).id)
    data = form_or_json() if request.data or request.form else {}
    if action == 'approve':
        workflow.approve(application, current_user)
    elif action == 'reject':
        workflow.transition(application, 'reject', current_user, reason=data.get('reason'))
    elif action == 'mark-false':
        workflow.mark_false(application, current_user, data.get('reason'))
    else:
        raise NotFound()
    return ok(application, current_user)


def user_row(user):
    return dict(session_user(user), email=user.email, is_blocked=user.is_blocked,
                blocked_until=user.blocked_until.isoformat() if user.blocked_until else None,
                blocked_reason=user.blocked_reason,
                created_at=user.created_at.isoformat() if user.created_at else None,
                applications=Application.query.filter_by(user_id=user.id).count(),
                false_calls=Application.query.filter_by(user_id=user.id, is_false_call=True).count())


@admin.get('/api/admin/users')
@moderator_required
def users():
    query = User.query
    text = request.args.get('q', '').strip()
    if text:
        query = query.filter(or_(User.email.ilike(f'%{text[:100]}%'), User.first_name.ilike(f'%{text[:100]}%')))
    return jsonify(items=[user_row(u) for u in query.order_by(User.id.desc()).limit(300)])


def target_user(user_id):
    user = User.query.filter_by(id=user_id).with_for_update().first()
    if user is None:
        raise NotFound('Пользователь не найден')
    if user.id == current_user.id or user.is_super_admin:
        raise Forbidden('Нельзя изменить этот аккаунт')
    return user


@admin.post('/api/admin/users/<int:user_id>/block')
@administrator_required
def block(user_id):
    user = target_user(user_id)
    data = form_or_json()
    reason = workflow.clean_text(data.get('reason'), 'Причина', 3, 500)
    try:
        days = int(data.get('days') or 0)
    except (TypeError, ValueError):
        raise BadRequest('Срок блокировки: число дней') from None
    if days < 0 or days > 3650:
        raise BadRequest('Срок блокировки: от 0 (бессрочно) до 3650 дней')
    user.is_blocked, user.blocked_reason = True, reason
    user.blocked_until = workflow.now() + timedelta(days=days) if days else None
    db.session.commit()
    return jsonify(user_row(user))


@admin.post('/api/admin/users/<int:user_id>/unblock')
@administrator_required
def unblock(user_id):
    user = target_user(user_id)
    user.is_blocked, user.blocked_until, user.blocked_reason = False, None, None
    db.session.commit()
    return jsonify(user_row(user))


@admin.post('/api/admin/users/<int:user_id>/moderator')
@administrator_required
def set_moderator(user_id):
    user = target_user(user_id)
    user.isAdmin = bool(form_or_json().get('enabled', True))
    db.session.commit()
    return jsonify(user_row(user))
