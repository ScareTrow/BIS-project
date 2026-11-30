"""End-to-end request lifecycle through the website API."""
import pytest

from backend.website import db
from backend.website.models import Application, Notification, User
from backend.website.workflow import REQUEST_TRANSITIONS, RESPONSE_TRANSITIONS
from backend.tests.conftest import create_request, login, make_user


@pytest.fixture
def author(app, test_user):
    return login(app, test_user)


@pytest.fixture
def helper(app, helper_user):
    return login(app, helper_user)


@pytest.fixture
def moderator(app, moderator_user):
    return login(app, moderator_user)


def new_open_request(author, moderator, **fields):
    created = create_request(author, **fields)
    assert created.status_code == 201, created.json
    ref = created.json['public_id']
    assert moderator.post(f'/api/admin/applications/{ref}/approve').status_code == 200
    return ref


def test_transition_tables_are_the_single_source_of_rules():
    assert set(REQUEST_TRANSITIONS) == {'approve', 'reject', 'complete', 'cancel'}
    assert set(RESPONSE_TRANSITIONS) == {'accept', 'decline', 'withdraw'}


def test_new_request_waits_for_moderation_and_is_hidden_from_the_public(app, author, client, moderator):
    created = create_request(author)
    assert created.status_code == 201
    assert created.json['status'] == 'pending'
    ref = created.json['public_id']
    assert client.get('/api/applications').json['total'] == 0
    assert client.get(f'/api/applications/{ref}').status_code == 404
    own = author.get(f'/api/applications/{ref}').json
    assert own['status'] == 'pending' and own['actions'] == ['cancel']
    queue = moderator.get('/api/admin/applications').json['items']
    assert [item['public_id'] for item in queue] == [ref]
    assert moderator.post(f'/api/admin/applications/{ref}/approve').json['application']['status'] == 'open'
    listed = client.get('/api/applications').json
    assert listed['total'] == 1 and listed['items'][0]['category_name'] == 'Продукты'
    assert moderator.get('/api/admin/applications').json['items'] == []


def test_form_validation(author):
    assert create_request(author, description='коротко').status_code == 400
    assert create_request(author, category='medicine').status_code == 400
    assert create_request(author, latitude='200').status_code == 400
    response = author.post('/api/applications', data=dict(category='food', description='Нужна помощь с продуктами',
                           latitude='43.2', longitude='76.9'), content_type='multipart/form-data')
    assert response.status_code == 400 and 'фотограф' in response.json['error']


def test_full_scenario_with_several_helpers(app, author, helper, moderator, test_user, helper_user):
    ref = new_open_request(author, moderator)
    second_user = make_user(app, 'second@example.com', 'Второй')
    second = login(app, second_user)

    assert author.post(f'/api/applications/{ref}/respond').status_code == 403
    assert helper.post(f'/api/applications/{ref}/respond').status_code == 200
    assert helper.post(f'/api/applications/{ref}/respond').status_code == 409
    assert second.post(f'/api/applications/{ref}/respond').status_code == 200

    detail = author.get(f'/api/applications/{ref}').json
    first_id, second_id = [r['id'] for r in detail['responses']]
    assert detail['responses'][0]['responder'].get('phone') is None  # contacts only after accepting
    assert helper.post(f'/api/applications/{ref}/responses/{first_id}/accept').status_code == 403

    # The author accepts both: no slots, no "in progress" status.
    for response_id in (first_id, second_id):
        result = author.post(f'/api/applications/{ref}/responses/{response_id}/accept')
        assert result.status_code == 200
    detail = result.json['application']
    assert detail['status'] == 'open' and detail['accepted_count'] == 2
    assert detail['responses'][0]['responder']['phone'] == '+77007654321'
    assert helper.get(f'/api/applications/{ref}').json['author_contact']['phone'] == '+77001234567'

    # An accepted helper may still back out; the author is told.
    assert second.post(f'/api/applications/{ref}/responses/{second_id}/withdraw').status_code == 200
    with app.app_context():
        kinds = [n.notification_type for n in Notification.query.filter_by(user_id=test_user.id)]
        assert 'response_withdrawn' in kinds and kinds.count('new_response') == 2

    # The request stays on the public map until the author completes it.
    assert app.test_client().get('/api/applications').json['total'] == 1
    completed = author.post(f'/api/applications/{ref}/complete').json['application']
    assert completed['status'] == 'completed'
    statuses = {r['id']: r['status'] for r in completed['responses']}
    assert statuses == {first_id: 'completed', second_id: 'withdrawn'}
    assert app.test_client().get('/api/applications').json['total'] == 0
    assert author.post(f'/api/applications/{ref}/complete').status_code == 409

    # Ratings are optional and only for helpers who completed.
    assert author.post(f'/api/applications/{ref}/responses/{second_id}/rate', json={'score': 5}).status_code == 409
    assert author.post(f'/api/applications/{ref}/responses/{first_id}/rate', json={'score': 6}).status_code == 400
    rated = author.post(f'/api/applications/{ref}/responses/{first_id}/rate', json={'score': 4, 'comment': 'Спасибо!'})
    assert rated.status_code == 200
    assert author.post(f'/api/applications/{ref}/responses/{first_id}/rate', json={'score': 5}).status_code == 409
    profile = app.test_client().get(f'/api/users/{helper_user.id}').json
    assert profile['average_rating'] == 4.0 and profile['rating_count'] == 1
    assert profile['reviews'][0]['comment'] == 'Спасибо!' and profile['helped_count'] == 1


def test_completing_cancels_pending_responses(app, author, helper, moderator):
    ref = new_open_request(author, moderator)
    helper.post(f'/api/applications/{ref}/respond')
    done = author.post(f'/api/applications/{ref}/complete').json['application']
    assert [r['status'] for r in done['responses']] == ['cancelled']


def test_cancel_closes_responses_and_notifies_helpers(app, author, helper, moderator, helper_user):
    ref = new_open_request(author, moderator)
    helper.post(f'/api/applications/{ref}/respond')
    response_id = author.get(f'/api/applications/{ref}').json['responses'][0]['id']
    author.post(f'/api/applications/{ref}/responses/{response_id}/accept')
    assert helper.post(f'/api/applications/{ref}/cancel').status_code == 403
    cancelled = author.post(f'/api/applications/{ref}/cancel').json['application']
    assert cancelled['status'] == 'cancelled' and cancelled['responses'][0]['status'] == 'cancelled'
    assert helper.get(f'/api/applications/{ref}').status_code == 200  # participants keep access
    assert app.test_client().get(f'/api/applications/{ref}').status_code == 404
    with app.app_context():
        assert Notification.query.filter_by(user_id=helper_user.id, notification_type='application_closed').count() == 1


def test_decline_and_no_second_response(author, helper, moderator):
    ref = new_open_request(author, moderator)
    helper.post(f'/api/applications/{ref}/respond')
    response_id = author.get(f'/api/applications/{ref}').json['responses'][0]['id']
    assert author.post(f'/api/applications/{ref}/responses/{response_id}/decline').status_code == 200
    assert author.post(f'/api/applications/{ref}/responses/{response_id}/accept').status_code == 409
    assert helper.post(f'/api/applications/{ref}/respond').status_code == 409
    assert helper.get(f'/api/applications/{ref}').json['my_response']['status'] == 'declined'


def test_reject_requires_reason_and_is_shown_to_author(author, moderator, client):
    ref = create_request(author).json['public_id']
    assert moderator.post(f'/api/admin/applications/{ref}/reject', json={}).status_code == 400
    result = moderator.post(f'/api/admin/applications/{ref}/reject', json={'reason': 'Нет фото проблемы'})
    assert result.json['application']['status'] == 'rejected'
    own = author.get(f'/api/applications/{ref}').json
    assert own['rejection_reason'] == 'Нет фото проблемы' and own['actions'] == []
    assert author.get('/api/profile/applications').json['items'][0]['status'] == 'rejected'


def test_sos_is_public_at_once_but_marked_unreviewed(app, author, moderator, client):
    created = create_request(author, sos=True, description='')
    assert created.status_code == 201 and created.json['status'] == 'open'
    ref = created.json['public_id']
    item = client.get('/api/applications').json['items'][0]
    assert item['is_sos'] and item['priority'] == 'high' and item['sos_reviewed'] is False
    assert item['category'] == 'health'
    queue = moderator.get('/api/admin/applications').json['items']
    assert [i['public_id'] for i in queue] == [ref]
    assert moderator.post(f'/api/admin/applications/{ref}/approve').status_code == 409
    confirmed = moderator.post(f'/api/admin/applications/{ref}/confirm-sos').json['application']
    assert confirmed['sos_reviewed'] is True and confirmed['status'] == 'open'
    assert moderator.get('/api/admin/applications').json['items'] == []


def test_sos_limit(author):
    for _ in range(3):
        assert create_request(author, sos=True).status_code == 201
    assert create_request(author, sos=True).status_code == 429


def test_regular_request_flood_limit(author):
    for _ in range(5):
        assert create_request(author).status_code == 201
    assert create_request(author).status_code == 429


def test_false_call_and_priority(author, moderator, client):
    ref = create_request(author, sos=True).json['public_id']
    assert moderator.post(f'/api/admin/applications/{ref}/priority', json={'priority': 'urgent'}).status_code == 400
    assert moderator.post(f'/api/admin/applications/{ref}/priority', json={'priority': 'normal'}).json['application']['priority'] == 'normal'
    flagged = moderator.post(f'/api/admin/applications/{ref}/mark-false', json={}).json['application']
    assert flagged['status'] == 'rejected' and flagged['is_false_call']
    assert client.get('/api/applications').json['total'] == 0


def test_city_and_category_filters_and_priority_order(app, author, moderator, client):
    first = new_open_request(author, moderator)
    second = new_open_request(author, moderator, category='delivery', description='Доставить коробку в Астану')
    moderator.post(f'/api/admin/applications/{second}/priority', json={'priority': 'high'})
    items = client.get('/api/applications').json['items']
    assert [i['public_id'] for i in items] == [second, first]
    assert client.get('/api/applications?category=delivery').json['total'] == 1
    assert client.get('/api/applications?city=Almaty').json['total'] == 2   # aliases match
    assert client.get('/api/applications?city=Астана').json['total'] == 0
    assert client.get('/api/applications?category=bogus').status_code == 400


def test_blocked_user_cannot_create_or_respond(app, author, helper, moderator, helper_user):
    ref = new_open_request(author, moderator)
    with app.app_context():
        db.session.get(User, helper_user.id).is_blocked = True
        db.session.commit()
    assert helper.post(f'/api/applications/{ref}/respond').status_code == 403
    assert create_request(helper).status_code == 403


def test_guests_see_published_requests_but_must_log_in_to_act(author, moderator, client):
    ref = new_open_request(author, moderator)
    detail = client.get(f'/api/applications/{ref}').json
    assert detail['actions'] == [] and 'author_contact' not in detail and 'responses' not in detail
    assert client.post(f'/api/applications/{ref}/respond').status_code == 401
    assert create_request(client).status_code == 401


def test_contacts_follow_author_consent(app, author, helper, moderator):
    hidden = new_open_request(author, moderator, contact_consent='false')
    shown = new_open_request(author, moderator)
    assert 'author_contact' not in helper.get(f'/api/applications/{hidden}').json
    assert helper.get(f'/api/applications/{shown}').json['author_contact']['phone'] == '+77001234567'


def test_numeric_id_still_resolves(app, author, moderator, client):
    ref = new_open_request(author, moderator)
    with app.app_context():
        number = Application.query.one().id
    assert client.get(f'/api/applications/{number}').json['public_id'] == ref


def test_uploads_follow_request_visibility(app, author, moderator, client):
    ref = create_request(author).json['public_id']
    photo = author.get(f'/api/applications/{ref}').json['photos'][0]
    assert client.get(photo).status_code == 403
    assert author.get(photo).status_code == 200
    moderator.post(f'/api/admin/applications/{ref}/approve')
    assert client.get(photo).status_code == 200
