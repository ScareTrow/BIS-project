"""Resource ads: free offers that go live at once. The owner or a moderator takes them down."""
from pathlib import Path
from uuid import uuid4

from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required
from werkzeug.exceptions import Conflict, Forbidden, NotFound

from . import db, workflow
from .api import lookup_place, person, truthy
from .models import CATEGORY_NAMES, Resource, ResourceStatus
from .regions import canonical_city, filter_city
from .storage import save_upload
from .validation import MAX_PHOTOS, UploadValidationError, validate_upload

resources = Blueprint('resources', __name__)


def serialize_resource(resource, user=None):
    own = user is not None and user.id == resource.owner_id
    data = dict(
        id=resource.id, name=resource.name, category=resource.category,
        category_name=CATEGORY_NAMES.get(resource.category, resource.category),
        description=resource.description, address=resource.address, city=resource.city,
        latitude=resource.latitude, longitude=resource.longitude, status=resource.status,
        photos=[f'/api/uploads/{name}' for name in (resource.photos or [])],
        created_at=resource.created_at.isoformat() if resource.created_at else None,
        owner=person(resource.owner), is_own=own,
    )
    if user is not None and (own or resource.contact_consent or workflow.is_moderator(user)):
        data['owner_contact'] = dict(phone=resource.owner.phone)
    if own or workflow.is_moderator(user):
        data['removal_reason'] = resource.removal_reason
    return data


def _viewer():
    return current_user if current_user.is_authenticated else None


@resources.get('/api/resources')
def list_resources():
    query = Resource.query.filter_by(status=ResourceStatus.ACTIVE)
    city = request.args.get('city', '').strip()
    if city and city != 'all':
        query = filter_city(query, Resource.city, city)
    category = request.args.get('category', '').strip()
    if category and category != 'all':
        query = query.filter_by(category=workflow.parse_category(category).value)
    return jsonify(items=[serialize_resource(r, _viewer()) for r in query.order_by(Resource.created_at.desc()).limit(500)])


@resources.post('/api/resources')
@login_required
def create_resource():
    data = request.form
    owner = workflow.active_user(current_user.id)
    latitude, longitude = workflow.parse_point(data.get('latitude'), data.get('longitude'))
    photos = [f for f in request.files.getlist('photos') if f and f.filename]
    if len(photos) > MAX_PHOTOS:
        raise UploadValidationError('Не более 3 фотографий')
    for photo in photos:
        validate_upload(photo)
    city, full_address = lookup_place(latitude, longitude)
    resource = Resource(
        owner_id=owner.id, category=workflow.parse_category(data.get('category')).value,
        name=workflow.clean_text(data.get('name'), 'Название', 3, 160),
        description=workflow.clean_text(data.get('description'), 'Описание', 0, 1000, required=False) or None,
        address=(data.get('address') or full_address or '')[:1000] or None,
        city=city or canonical_city(data.get('city', '')) or owner.city,
        latitude=latitude, longitude=longitude, contact_consent=truthy(data.get('contact_consent')),
        status=ResourceStatus.ACTIVE,
    )
    db.session.add(resource)
    db.session.flush()
    names = []
    for photo in photos:
        extension = Path(photo.filename).suffix.lower()
        name = f'resource_{resource.id}_{uuid4().hex}{extension}'
        save_upload(photo, name, 'image/png' if extension == '.png' else 'image/jpeg')
        names.append(name)
    resource.photos = names
    db.session.commit()
    return jsonify(serialize_resource(resource, current_user)), 201


@resources.get('/api/resources/mine')
@login_required
def my_resources():
    query = Resource.query.filter_by(owner_id=current_user.id).order_by(Resource.created_at.desc())
    return jsonify(items=[serialize_resource(r, current_user) for r in query])


@resources.get('/api/resources/<int:resource_id>')
def get_resource(resource_id):
    resource = db.session.get(Resource, resource_id)
    user = _viewer()
    if resource is None or (resource.status != ResourceStatus.ACTIVE and not (
            user and (user.id == resource.owner_id or workflow.is_moderator(user)))):
        raise NotFound('Объявление не найдено')
    return jsonify(serialize_resource(resource, user))


@resources.post('/api/resources/<int:resource_id>/remove')
@login_required
def remove_resource(resource_id):
    resource = Resource.query.filter_by(id=resource_id).with_for_update().first()
    if resource is None:
        raise NotFound('Объявление не найдено')
    if resource.owner_id != current_user.id:
        raise Forbidden('Снять объявление может только владелец')
    if resource.status != ResourceStatus.ACTIVE:
        raise Conflict('Объявление уже снято')
    resource.status = ResourceStatus.REMOVED
    db.session.commit()
    return jsonify(serialize_resource(resource, current_user))
