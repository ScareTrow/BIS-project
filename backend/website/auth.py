"""Email/password accounts. Signup asks only for a name, email and password."""
import re

from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required, login_user, logout_user
from werkzeug.security import check_password_hash, generate_password_hash

from . import db
from .models import User

auth = Blueprint('auth', __name__)

EMAIL = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')


def session_user(user):
    from .workflow import block_state
    return {
        'id': user.id, 'email': user.email, 'first_name': user.first_name, 'last_name': user.last_name,
        'phone': user.phone, 'city': user.city, 'avatar': user.avatar,
        'isAdmin': bool(user.isAdmin or user.is_super_admin), 'is_super_admin': user.is_super_admin,
        'telegram_linked': bool(user.telegram_id), 'telegram_username': user.telegram_username,
        'has_location': user.latitude is not None,
        'average_rating': user.average_rating, 'rating_count': user.rating_count,
        'blocked': block_state(user),
    }


def validate_signup(email, first_name, password1, password2):
    if not EMAIL.match(email) or len(email) > 150:
        return 'Введите корректный email'
    if not 2 <= len(first_name) <= 150:
        return 'Имя: от 2 до 150 символов'
    if password1 != password2:
        return 'Пароли не совпадают'
    if not 8 <= len(password1) <= 128:
        return 'Пароль: от 8 до 128 символов'
    if User.query.filter(db.func.lower(User.email) == email.lower()).first():
        return 'Пользователь с такой почтой уже существует'
    return None


def _payload():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


@auth.post('/api/auth/signup')
def api_signup():
    data = _payload()
    email = str(data.get('email', '')).strip().lower()
    first_name = str(data.get('firstName', data.get('first_name', ''))).strip()
    password1, password2 = str(data.get('password1', '')), str(data.get('password2', ''))
    error = validate_signup(email, first_name, password1, password2)
    if error:
        return jsonify(success=False, message=error, error=error), 400
    user = User(email=email, first_name=first_name,
                password=generate_password_hash(password1, method='pbkdf2:sha256'))
    db.session.add(user)
    db.session.commit()
    login_user(user, remember=True)
    return jsonify(success=True, user=session_user(user))


@auth.post('/api/auth/login')
def api_login():
    data = _payload()
    email = str(data.get('email', '')).strip().lower()
    password = str(data.get('password', ''))
    user = User.query.filter(db.func.lower(User.email) == email).first()
    if not user or not check_password_hash(user.password, password):
        return jsonify(success=False, message='Неверный email или пароль', error='Неверный email или пароль'), 401
    login_user(user, remember=True)
    return jsonify(success=True, user=session_user(user))


@auth.post('/api/auth/logout')
def api_logout():
    if current_user.is_authenticated:
        logout_user()
    return jsonify(success=True)


@auth.get('/api/auth/session')
@login_required
def api_session():
    return jsonify(user=session_user(current_user))
