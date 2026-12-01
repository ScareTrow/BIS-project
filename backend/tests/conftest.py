"""Isolated application fixtures using the production app factory.

Set ASAR_TEST_DATABASE_URL to a dedicated PostgreSQL test database whose name
ends in _test. Its tables are recreated for every test.
"""
import io
import os
import sys
from pathlib import Path

import pytest
from PIL import Image
from werkzeug.security import generate_password_hash

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from backend.website import create_app, db  # noqa: E402
from backend.website.models import User  # noqa: E402

PASSWORD = 'Asar8!River2'


@pytest.fixture(autouse=True)
def _push_request_context():
    # Override pytest-flask's test-wide context: each request gets its own g.
    yield


@pytest.fixture
def app(tmp_path):
    database_url = os.getenv('ASAR_TEST_DATABASE_URL', '')
    if database_url.startswith('postgresql://'):
        database_url = database_url.replace('postgresql://', 'postgresql+psycopg2://', 1)
    from sqlalchemy.engine import make_url
    if not database_url.startswith('postgresql+psycopg2://'):
        raise ValueError('Set ASAR_TEST_DATABASE_URL to a dedicated PostgreSQL test database')
    if not (make_url(database_url).database or '').endswith('_test'):
        raise ValueError('ASAR_TEST_DATABASE_URL must name a disposable database ending in _test')
    app = create_app({
        'TESTING': True, 'SECRET_KEY': 'asar-test-only', 'SQLALCHEMY_DATABASE_URI': database_url,
        'UPLOAD_FOLDER': str(tmp_path / 'uploads'), 'AUTO_CREATE_DATABASE': False,
        'WEB_APP_URL': 'https://asar.example',
    })
    with app.app_context():
        _reset_schema()
        db.create_all()
    yield app
    with app.app_context():
        db.session.remove()
        _reset_schema()


def _reset_schema():
    from sqlalchemy import text
    db.session.remove()
    with db.engine.begin() as connection:
        connection.execute(text('DROP SCHEMA public CASCADE; CREATE SCHEMA public;'))


@pytest.fixture(autouse=True)
def isolate_external_services(monkeypatch):
    # Tests never call the public geocoder or Telegram.
    monkeypatch.setattr('backend.website.api.lookup_place', lambda lat, lon: ('Алматы', 'Алматы, ул. Абая 1'))
    monkeypatch.setattr('backend.telegram_bot.config.Config.TELEGRAM_BOT_TOKEN', None)


@pytest.fixture
def client(app):
    return app.test_client()


def make_user(app, email, first_name='User', **fields):
    with app.app_context():
        user = User(email=email, first_name=first_name,
                    password=generate_password_hash(PASSWORD, method='pbkdf2:sha256'), **fields)
        db.session.add(user)
        db.session.commit()
        db.session.refresh(user)
        db.session.expunge(user)
        return user


@pytest.fixture
def test_user(app):
    return make_user(app, 'test@example.com', 'Тест', last_name='Автор', phone='+77001234567', city='Алматы')


@pytest.fixture
def helper_user(app):
    return make_user(app, 'helper@example.com', 'Помощник', phone='+77007654321')


@pytest.fixture
def admin_user(app):
    return make_user(app, 'admin@example.com', 'Админ', isAdmin=True, is_super_admin=True)


@pytest.fixture
def moderator_user(app):
    return make_user(app, 'moderator@example.com', 'Модератор', isAdmin=True)


def login(app, user):
    client = app.test_client()
    response = client.post('/api/auth/login', json={'email': user.email, 'password': PASSWORD})
    assert response.status_code == 200, response.json
    return client


def png_bytes(color='red'):
    buffer = io.BytesIO()
    Image.new('RGB', (4, 4), color).save(buffer, 'PNG')
    return buffer.getvalue()


def create_request(client, *, urgent=False, **fields):
    data = dict(category='food', description='Нужны продукты для пожилой соседки',
                latitude='43.2220', longitude='76.8512')
    if urgent:
        data['urgent'] = 'true'
    data.update(fields)
    data['photos'] = [(io.BytesIO(png_bytes()), 'photo.png')]
    return client.post('/api/applications', data=data, content_type='multipart/form-data')


def create_offer(client, **fields):
    return create_request(client, kind='offer', category='clothing', description='Отдам детские куртки 5-7 лет', **fields)
