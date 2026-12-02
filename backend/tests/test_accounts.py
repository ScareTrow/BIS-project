"""Accounts, profile, security fixes and moderator/administrator rights."""
import io

import pytest

from backend.website import create_app, db
from backend.website.models import User
from backend.tests.conftest import PASSWORD, login, make_user, png_bytes


def test_signup_needs_only_name_email_and_password(client):
    response = client.post('/api/auth/signup', json={'firstName': 'Айгерим', 'email': 'New@Example.com',
                                                     'password1': 'длинныйпароль', 'password2': 'длинныйпароль'})
    assert response.status_code == 200, response.json
    assert response.json['user']['email'] == 'new@example.com'
    assert client.get('/api/auth/session').json['user']['first_name'] == 'Айгерим'


@pytest.mark.parametrize('payload, message', [
    ({'firstName': 'A', 'email': 'a@b.kz', 'password1': 'password1', 'password2': 'password1'}, 'Имя'),
    ({'firstName': 'Ann', 'email': 'nope', 'password1': 'password1', 'password2': 'password1'}, 'email'),
    ({'firstName': 'Ann', 'email': 'a@b.kz', 'password1': 'short', 'password2': 'short'}, '8'),
    ({'firstName': 'Ann', 'email': 'a@b.kz', 'password1': 'password1', 'password2': 'password2'}, 'совпадают'),
])
def test_signup_validation(client, payload, message):
    response = client.post('/api/auth/signup', json=payload)
    assert response.status_code == 400 and message in response.json['message']


def test_duplicate_email_and_login(client, test_user):
    response = client.post('/api/auth/signup', json={'firstName': 'Ann', 'email': 'TEST@example.com',
                                                     'password1': 'password1', 'password2': 'password1'})
    assert response.status_code == 400
    assert client.post('/api/auth/login', json={'email': test_user.email, 'password': 'wrong'}).status_code == 401
    assert client.post('/api/auth/login', json={'email': test_user.email, 'password': PASSWORD}).status_code == 200
    assert client.post('/api/auth/logout').status_code == 200
    assert client.get('/api/auth/session').status_code == 401


def test_telegram_id_alone_never_logs_in(client, app, test_user):
    with app.app_context():
        db.session.get(User, test_user.id).telegram_id = '555'
        db.session.commit()
    assert client.get('/auth/telegram?telegram_id=555').status_code == 404
    assert client.get('/api/auth/session').status_code == 401


def test_no_default_secret_key(monkeypatch, tmp_path):
    monkeypatch.delenv('SECRET_KEY', raising=False)
    config = {'SQLALCHEMY_DATABASE_URI': 'postgresql+psycopg2://u:p@localhost/x_test',
              'AUTO_CREATE_DATABASE': False, 'UPLOAD_FOLDER': str(tmp_path)}
    first, second = create_app(dict(config)), create_app(dict(config))
    assert first.config['SECRET_KEY'] not in ('default_secret', 'supersecret')
    assert first.config['SECRET_KEY'] != second.config['SECRET_KEY']
    monkeypatch.setenv('ASAR_ENV', 'production')
    with pytest.raises(ValueError):
        create_app(dict(config))


def test_old_html_pages_are_gone(client):
    for path in ('/admin', '/login', '/sign-up', '/home', '/profile/edit', '/api/news', '/api/search'):
        assert client.get(path).status_code == 404


def test_profile_update_phone_city_avatar(app, test_user):
    client = login(app, test_user)
    response = client.post('/api/profile', data={'first_name': 'Тест', 'last_name': '', 'phone': '8 701 111 22 33',
                                                 'city': 'Astana', 'avatar': (io.BytesIO(png_bytes()), 'a.png')},
                           content_type='multipart/form-data')
    assert response.status_code == 200, response.json
    user = response.json['user']
    assert user['phone'] == '+77011112233' and user['city'] == 'Астана' and user['last_name'] is None
    assert app.test_client().get('/api/uploads/' + user['avatar']).status_code == 200
    assert client.post('/api/profile', json={'phone': '123'}).status_code == 400


def test_location_is_optional_and_removable(app, test_user):
    client = login(app, test_user)
    assert client.put('/api/profile/location', json={'latitude': 43.2, 'longitude': 76.9}).json['user']['has_location']
    assert client.put('/api/profile/location', json={'latitude': 'x', 'longitude': 76.9}).status_code == 400
    assert not client.delete('/api/profile/location').json['user']['has_location']


def test_public_profile_needs_login_and_hides_email_and_phone(app, client, test_user, helper_user):
    assert client.get(f'/api/users/{test_user.id}').status_code == 401
    profile = login(app, helper_user).get(f'/api/users/{test_user.id}').json
    assert 'email' not in profile and 'phone' not in profile
    assert profile['average_rating'] is None and profile['rating_count'] == 0


def test_only_administrator_blocks_users(app, test_user, moderator_user, admin_user):
    moderator = login(app, moderator_user)
    admin = login(app, admin_user)
    assert login(app, test_user).get('/api/admin/users').status_code == 403
    assert moderator.get('/api/admin/users').status_code == 200
    assert moderator.post(f'/api/admin/users/{test_user.id}/block', json={'reason': 'спам'}).status_code == 403
    blocked = admin.post(f'/api/admin/users/{test_user.id}/block', json={'reason': 'спам', 'days': 7})
    assert blocked.status_code == 200 and blocked.json['is_blocked']
    assert admin.post(f'/api/admin/users/{admin_user.id}/block', json={'reason': 'сам'}).status_code == 403
    assert admin.post(f'/api/admin/users/{test_user.id}/unblock').json['is_blocked'] is False
    assert admin.post(f'/api/admin/users/{test_user.id}/moderator', json={'enabled': True}).json['isAdmin']


def test_blocked_account_sees_its_block_and_expired_block_is_ignored(app, test_user, admin_user):
    from datetime import timedelta
    from backend.website import workflow
    admin = login(app, admin_user)
    user = login(app, test_user)
    assert user.get('/api/profile').json['user']['blocked'] is None
    admin.post(f'/api/admin/users/{test_user.id}/block', json={'reason': 'Спам', 'days': 3})
    blocked = user.get('/api/profile').json['user']['blocked']
    assert blocked['reason'] == 'Спам' and blocked['until']
    with app.app_context():
        db.session.get(User, test_user.id).blocked_until = workflow.now() - timedelta(minutes=1)
        db.session.commit()
    assert user.get('/api/profile').json['user']['blocked'] is None
    row = next(u for u in admin.get('/api/admin/users').json['items'] if u['id'] == test_user.id)
    assert row['is_blocked'] is False


def test_administrator_deletes_user_with_everything_related(app, test_user, helper_user, moderator_user, admin_user):
    from backend.tests.conftest import create_request
    from backend.website.models import Application, ApplicationResponse, Notification as N, Rating
    author, helper = login(app, test_user), login(app, helper_user)
    moderator, admin = login(app, moderator_user), login(app, admin_user)
    ref = create_request(author).json['public_id']
    moderator.post(f'/api/admin/applications/{ref}/approve')
    other = create_request(helper).json['public_id']
    moderator.post(f'/api/admin/applications/{other}/approve')
    helper.post(f'/api/applications/{ref}/respond')
    author.post(f'/api/applications/{other}/respond')
    author.post(f'/api/applications/{other}/report', json={'reason': 'Мошенничество'})

    assert moderator.post(f'/api/admin/users/{test_user.id}/delete', json={'confirm': test_user.email}).status_code == 403
    assert admin.post(f'/api/admin/users/{admin_user.id}/delete', json={'confirm': admin_user.email}).status_code == 403
    assert admin.post(f'/api/admin/users/{test_user.id}/delete', json={'confirm': 'wrong'}).status_code == 400
    done = admin.post(f'/api/admin/users/{test_user.id}/delete', json={'confirm': test_user.email.upper()})
    assert done.status_code == 200 and done.json['removed']['applications'] == 1
    with app.app_context():
        assert db.session.get(User, test_user.id) is None
        assert Application.query.filter_by(user_id=test_user.id).count() == 0
        assert ApplicationResponse.query.filter_by(responder_id=test_user.id).count() == 0
        assert N.query.filter((N.user_id == test_user.id) | (N.related_user_id == test_user.id)).count() == 0
        assert Rating.query.count() == 0
        assert Application.query.count() == 1   # the helper's own ad stays
    assert helper.get(f'/api/applications/{other}').status_code == 200
    assert author.get('/api/profile').status_code == 401


def test_notifications_read(app, test_user, helper_user, moderator_user):
    from backend.tests.conftest import create_request
    author = login(app, test_user)
    ref = create_request(author).json['public_id']
    login(app, moderator_user).post(f'/api/admin/applications/{ref}/approve')
    data = author.get('/api/notifications').json
    assert data['unread_count'] == 1 and data['notifications'][0]['application_ref'] == ref
    notice = data['notifications'][0]['id']
    assert login(app, helper_user).post(f'/api/notifications/{notice}/read').status_code == 404
    assert author.post(f'/api/notifications/{notice}/read').status_code == 200
    assert author.get('/api/notifications').json['unread_count'] == 0


def test_cross_site_mutations_are_refused(client):
    response = client.post('/api/auth/login', json={}, headers={'Origin': 'https://evil.example'})
    assert response.status_code == 403


def test_meta_lists_six_categories(client):
    meta = client.get('/api/meta').json
    assert [c['code'] for c in meta['categories']] == ['food', 'clothing', 'household', 'delivery', 'health', 'other']
    assert 'Алматы' in meta['cities']


def test_nearby_notice_within_ten_km(app, test_user, moderator_user):
    from backend.tests.conftest import create_request
    near = make_user(app, 'near@example.com', 'Рядом', telegram_id='1', latitude=43.25, longitude=76.85)
    far = make_user(app, 'far@example.com', 'Далеко', telegram_id='2', latitude=51.1, longitude=71.4)
    no_tg = make_user(app, 'notg@example.com', 'Без', latitude=43.25, longitude=76.85)
    ref = create_request(login(app, test_user)).json['public_id']
    login(app, moderator_user).post(f'/api/admin/applications/{ref}/approve')
    from backend.website.models import Notification
    with app.app_context():
        got = {n.user_id for n in Notification.query.filter_by(notification_type='new_request')}
    assert got == {near.id}
    assert far.id not in got and no_tg.id not in got
