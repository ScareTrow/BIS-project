"""Moderation queue, request decisions, resource take-downs and account blocks."""
from datetime import timedelta
from functools import wraps

from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required
from sqlalchemy import case, or_
from werkzeug.exceptions import BadRequest, Conflict, Forbidden, NotFound

from . import db, workflow
from .api import find_application, form_or_json, ok, page_args, serialize
from .auth import session_user
from .models import Application, Priority, RequestStatus as S, Resource, ResourceStatus, User
from .notifications import create_notification
from .resources import serialize_resource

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


def unreviewed_sos():
    return (Application.is_sos.is_(True)) & (Application.status == S.OPEN) & (Application.moderated_at.is_(None))


@admin.get('/api/admin/counts')
@moderator_required
def counts():
    return jsonify(pending=Application.query.filter_by(status=S.PENDING).count(),
                   unreviewed_sos=Application.query.filter(unreviewed_sos()).count())


@admin.get('/api/admin/applications')
@moderator_required
def applications():
    status = request.args.get('status', 'queue')
    limit, offset = page_args(100, 200)
    query = Application.query
    if status == 'queue':
        query = query.filter(or_(Application.status == S.PENDING, unreviewed_sos()))
    elif status in S.ALL:
        query = query.filter(Application.status == status)
    elif status != 'all':
        raise BadRequest('Неизвестный статус')
    text = request.args.get('q', '').strip()
    if text:
        query = query.filter(Application.description.ilike(f'%{text[:100]}%'))
    order = case((Application.is_sos.is_(True), 0), (Application.priority == Priority.HIGH, 1), else_=2)
    query = query.order_by(order, Application.date.asc() if status == 'queue' else Application.date.desc())
    total = query.count()
    return jsonify(total=total, items=[serialize(a, current_user, detail=True) for a in query.limit(limit).offset(offset)])


@admin.post('/api/admin/applications/<reference>/<action>')
@moderator_required
def decide(reference, action):
    application = workflow.locked_request(find_application(reference).id)
    data = form_or_json()
    if action == 'approve':
        workflow.transition(application, 'approve', current_user)
    elif action == 'reject':
        workflow.transition(application, 'reject', current_user, reason=data.get('reason'))
    elif action == 'mark-false':
        workflow.mark_false(application, current_user, data.get('reason'))
    elif action == 'confirm-sos':
        workflow.confirm_sos(application, current_user)
    elif action == 'priority':
        workflow.set_priority(application, current_user, data.get('priority'))
    else:
        raise NotFound()
    return ok(application, current_user)


@admin.get('/api/admin/resources')
@moderator_required
def resources():
    status = request.args.get('status', ResourceStatus.ACTIVE)
    query = Resource.query
    if status in ResourceStatus.ALL:
        query = query.filter_by(status=status)
    return jsonify(items=[serialize_resource(r, current_user) for r in query.order_by(Resource.created_at.desc()).limit(300)])


@admin.post('/api/admin/resources/<int:resource_id>/take-down')
@moderator_required
def take_down(resource_id):
    resource = Resource.query.filter_by(id=resource_id).with_for_update().first()
    if resource is None:
        raise NotFound('Объявление не найдено')
    if resource.status != ResourceStatus.ACTIVE:
        raise Conflict('Объявление уже снято')
    reason = workflow.clean_text(form_or_json().get('reason'), 'Причина', 3, 1000)
    resource.status, resource.removal_reason = ResourceStatus.TAKEN_DOWN, reason
    create_notification(resource.owner_id, 'Объявление снято',
                        f'Модератор снял объявление «{resource.name}». Причина: {reason}', 'resource_taken_down')
    db.session.commit()
    return jsonify(serialize_resource(resource, current_user))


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
