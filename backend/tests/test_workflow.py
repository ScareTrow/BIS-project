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
    assert set(REQUEST_TRANSITIONS) == {'approve', 'reject', 'complete', 'cancel', 'close_recruitment', 'reopen'}
    assert set(RESPONSE_TRANSITIONS) == {'accept', 'decline', 'withdraw', 'exclude'}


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
    # Photos are optional: an ad without them is accepted and has an empty gallery.
    assert response.status_code == 201, response.json
    assert author.get(f"/api/applications/{response.json['public_id']}").json['photos'] == []


def test_full_scenario_with_several_helpers(app, author, helper, moderator, test_user, helper_user):
    ref = new_open_request(author, moderator, helpers_needed='2')
    second_user = make_user(app, 'second@example.com', 'Второй')
    second = login(app, second_user)
    third = login(app, make_user(app, 'third@example.com', 'Третий'))

    assert author.post(f'/api/applications/{ref}/respond').status_code == 403
    assert helper.post(f'/api/applications/{ref}/respond').status_code == 200
    assert helper.post(f'/api/applications/{ref}/respond').status_code == 409
    assert second.post(f'/api/applications/{ref}/respond').status_code == 200
    assert third.post(f'/api/applications/{ref}/respond').status_code == 200
    public = app.test_client().get(f'/api/applications/{ref}').json
    assert 'response_count' not in public and public['accepted_count'] == 0 and public['helpers_needed'] == 2

    detail = author.get(f'/api/applications/{ref}').json
    first_id, second_id, third_id = [r['id'] for r in detail['responses']]
    assert detail['responses'][0]['responder'].get('phone') is None  # contacts only after accepting
    assert 'author_contact' not in helper.get(f'/api/applications/{ref}').json
    assert helper.post(f'/api/applications/{ref}/responses/{first_id}/accept').status_code == 403

    accepted = author.post(f'/api/applications/{ref}/responses/{first_id}/accept').json['application']
    assert accepted['status'] == 'open' and accepted['accepted_count'] == 1
    assert author.post(f'/api/applications/{ref}/helpers', json={'helpers_needed': 0}).status_code == 400
    # Reaching the needed number closes recruitment automatically.
    result = author.post(f'/api/applications/{ref}/responses/{second_id}/accept').json['application']
    assert result['status'] == 'in_progress' and result['accepted_count'] == 2
    assert result['responses'][0]['responder']['phone'] == '+77007654321'
    assert helper.get(f'/api/applications/{ref}').json['author_contact']['phone'] == '+77001234567'
    assert app.test_client().get('/api/applications').json['total'] == 0
    assert app.test_client().get(f'/api/applications/{ref}').status_code == 404
    assert author.post(f'/api/applications/{ref}/responses/{third_id}/accept').status_code == 409
    assert author.post(f'/api/applications/{ref}/helpers', json={'helpers_needed': 3}).status_code == 409

    # An accepted helper backs out: recruitment stays closed, the author chooses.
    assert second.post(f'/api/applications/{ref}/responses/{second_id}/withdraw').status_code == 200
    detail = author.get(f'/api/applications/{ref}').json
    assert detail['status'] == 'in_progress' and 'reopen' in detail['actions']
    with app.app_context():
        kinds = [n.notification_type for n in Notification.query.filter_by(user_id=test_user.id)]
        assert 'response_withdrawn' in kinds and kinds.count('new_response') == 3
    reopened = author.post(f'/api/applications/{ref}/reopen').json['application']
    assert reopened['status'] == 'open' and reopened['accepted_count'] == 1
    assert app.test_client().get('/api/applications').json['total'] == 1
    assert author.post(f'/api/applications/{ref}/close-recruitment').json['application']['status'] == 'in_progress'

    completed = author.post(f'/api/applications/{ref}/complete').json['application']
    assert completed['status'] == 'completed'
    statuses = {r['id']: r['status'] for r in completed['responses']}
    assert statuses == {first_id: 'completed', second_id: 'withdrawn', third_id: 'cancelled'}
    assert author.post(f'/api/applications/{ref}/complete').status_code == 409

    # Ratings are optional and only for helpers who completed.
    assert author.post(f'/api/applications/{ref}/responses/{second_id}/rate', json={'score': 5}).status_code == 409
    assert author.post(f'/api/applications/{ref}/responses/{first_id}/rate', json={'score': 6}).status_code == 400
    rated = author.post(f'/api/applications/{ref}/responses/{first_id}/rate', json={'score': 4, 'comment': 'Спасибо!'})
    assert rated.status_code == 200
    assert author.post(f'/api/applications/{ref}/responses/{first_id}/rate', json={'score': 5}).status_code == 409
    profile = second.get(f'/api/users/{helper_user.id}').json
    assert profile['average_rating'] == 4.0 and profile['rating_count'] == 1
    assert profile['reviews'][0]['comment'] == 'Спасибо!' and profile['helped_count'] == 1


def test_author_excludes_helper_and_changes_count(app, author, helper, moderator, helper_user):
    ref = new_open_request(author, moderator, helpers_needed='3')
    helper.post(f'/api/applications/{ref}/respond')
    response_id = author.get(f'/api/applications/{ref}').json['responses'][0]['id']
    author.post(f'/api/applications/{ref}/responses/{response_id}/accept')
    assert author.post(f'/api/applications/{ref}/helpers', json={'helpers_needed': 2}).json['application']['helpers_needed'] == 2
    excluded = author.post(f'/api/applications/{ref}/responses/{response_id}/exclude').json['application']
    assert excluded['status'] == 'open' and excluded['accepted_count'] == 0
    assert excluded['responses'][0]['status'] == 'excluded'
    # Lowering the count to the number already accepted closes recruitment.
    assert author.post(f'/api/applications/{ref}/helpers', json={'helpers_needed': 1}).json['application']['status'] == 'open'
    with app.app_context():
        assert Notification.query.filter_by(user_id=helper_user.id, notification_type='response_excluded').count() == 1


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


def test_urgent_request_is_public_at_once_and_queued_first(app, author, moderator, client, helper):
    normal = create_request(author).json['public_id']
    created = create_request(author, urgent=True)
    assert created.status_code == 201 and created.json['status'] == 'open'
    ref = created.json['public_id']
    item = client.get('/api/applications').json['items'][0]
    assert item['urgent'] is True and item['priority'] == 'high' and 'reviewed' not in item
    assert helper.post(f'/api/applications/{ref}/respond').status_code == 200
    queue = moderator.get('/api/admin/applications').json['items']
    assert [i['public_id'] for i in queue] == [ref, normal]
    assert queue[0]['status'] == 'open' and 'reviewed' not in queue[0]
    # No «Проверено» step for urgent requests: only reject / mark false.
    assert 'approve' not in queue[0]['actions'] and 'mark_false' in queue[0]['actions']
    assert moderator.post(f'/api/admin/applications/{ref}/approve').status_code == 409
    assert moderator.get('/api/admin/counts').json['pending'] == 1


def test_rejecting_a_public_urgent_request_tells_helpers(app, author, moderator, client, helper, helper_user):
    ref = create_request(author, urgent=True).json['public_id']
    helper.post(f'/api/applications/{ref}/respond')
    rejected = moderator.post(f'/api/admin/applications/{ref}/reject', json={'reason': 'Реклама'}).json['application']
    assert rejected['status'] == 'rejected'
    assert client.get('/api/applications').json['total'] == 0
    with app.app_context():
        assert Notification.query.filter_by(user_id=helper_user.id, notification_type='application_closed').count() == 1


def test_urgent_limit(author):
    for _ in range(3):
        assert create_request(author, urgent=True).status_code == 201
    assert create_request(author, urgent=True).status_code == 429


def test_regular_request_flood_limit(author):
    for _ in range(5):
        assert create_request(author).status_code == 201
    assert create_request(author).status_code == 429


def test_same_form_is_saved_once(author):
    first = create_request(author, client_token='draft-1')
    again = create_request(author, client_token='draft-1')
    assert first.status_code == 201 and again.status_code == 200
    assert again.json['public_id'] == first.json['public_id']
    assert len(author.get('/api/profile/applications').json['items']) == 1


def test_delivery_needs_points_a_and_b(author, moderator, client):
    missing = create_request(author, category='delivery', description='Отвезти посылку на вокзал')
    assert missing.status_code == 400 and 'точка Б' in missing.json['error']
    ref = new_open_request(author, moderator, category='delivery', description='Отвезти посылку на вокзал',
                           dest_latitude='43.2551', dest_longitude='76.9126', dest_address='Вокзал Алматы-2, Алматы')
    own = author.get(f'/api/applications/{ref}').json
    assert own['destination'] == dict(latitude=43.2551, longitude=76.9126, address='Вокзал Алматы-2, Алматы')
    guest = client.get(f'/api/applications/{ref}').json
    assert guest['destination'] is None and guest['latitude'] is None and guest['longitude'] is None
    # Other categories ignore a second point.
    food = new_open_request(author, moderator, dest_latitude='43.2551', dest_longitude='76.9126')
    assert author.get(f'/api/applications/{food}').json['destination'] is None


def test_false_call(author, moderator, client):
    ref = create_request(author, urgent=True).json['public_id']
    flagged = moderator.post(f'/api/admin/applications/{ref}/mark-false', json={}).json['application']
    assert flagged['status'] == 'rejected' and flagged['is_false_call']
    assert client.get('/api/applications').json['total'] == 0


def test_city_category_kind_and_order_filters(app, author, moderator, client):
    first = new_open_request(author, moderator)
    second = new_open_request(author, moderator, category='delivery', description='Доставить коробку в Астану',
                              dest_latitude='43.25', dest_longitude='76.95')
    urgent = create_request(author, urgent=True, category='health', description='Срочно нужны лекарства').json['public_id']
    items = client.get('/api/applications').json['items']
    assert [i['public_id'] for i in items] == [urgent, second, first]   # newest first
    assert [i['public_id'] for i in client.get('/api/applications?sort=old').json['items']] == [first, second, urgent]
    assert client.get('/api/applications?category=delivery').json['total'] == 1
    assert client.get('/api/applications?urgent=1').json['total'] == 1
    assert client.get('/api/applications?kind=offer').json['total'] == 0
    assert client.get('/api/applications?city=Almaty').json['total'] == 3   # aliases match
    assert client.get('/api/applications?city=Астана').json['total'] == 0
    assert client.get('/api/applications?category=bogus').status_code == 400


def test_blocked_user_cannot_create_or_respond(app, author, helper, moderator, helper_user):
    ref = new_open_request(author, moderator)
    with app.app_context():
        db.session.get(User, helper_user.id).is_blocked = True
        db.session.commit()
    detail = helper.get(f'/api/applications/{ref}').json
    assert 'respond' not in detail['actions'] and 'report' not in detail['actions']
    assert helper.post(f'/api/applications/{ref}/respond').status_code == 403
    assert helper.post(f'/api/applications/{ref}/report', json={'reason': 'Мошенничество'}).status_code == 403
    assert create_request(helper).status_code == 403


def test_guests_see_published_requests_but_must_log_in_to_act(author, moderator, client):
    ref = new_open_request(author, moderator)
    detail = client.get(f'/api/applications/{ref}').json
    assert detail['actions'] == [] and 'author_contact' not in detail and 'responses' not in detail
    assert client.post(f'/api/applications/{ref}/respond').status_code == 401
    assert create_request(client).status_code == 401


def test_guests_get_approximate_location(author, moderator, client, helper):
    ref = new_open_request(author, moderator, latitude='43.22234', longitude='76.85127')
    guest = client.get(f'/api/applications/{ref}').json
    assert guest['latitude'] == 43.22 and guest['address'] is None and guest['city'] == 'Алматы'
    signed_in = helper.get(f'/api/applications/{ref}').json
    assert signed_in['latitude'] == 43.22234 and signed_in['address'] == 'Алматы, ул. Абая 1'


def test_report_reaches_moderators_once(app, author, helper, moderator, moderator_user):
    ref = new_open_request(author, moderator)
    assert helper.post(f'/api/applications/{ref}/report', json={'reason': 'Мошенничество'}).status_code == 200
    assert helper.post(f'/api/applications/{ref}/report', json={'reason': 'Мошенничество'}).status_code == 409
    assert author.post(f'/api/applications/{ref}/report', json={'reason': 'Сам на себя'}).status_code == 400
    with app.app_context():
        assert Notification.query.filter_by(user_id=moderator_user.id, notification_type='ad_report').count() == 1
    assert helper.get(f'/api/applications/{ref}').json['reported'] is True
    assert author.get(f'/api/applications/{ref}').json.get('reported') is None
    reports = moderator.get(f'/api/applications/{ref}').json['reports']
    assert len(reports) == 1 and reports[0]['reason'] == 'Мошенничество' and reports[0]['reporter'] is not None
    listed = moderator.get('/api/admin/applications?status=reported').json
    assert listed['total'] == 1 and listed['items'][0]['reports'][0]['reason'] == 'Мошенничество'
    assert moderator.get('/api/admin/counts').json['reported'] == 1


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


def test_other_category(author, client):
    created = create_request(author, urgent=True, category='other', description='Нужно помочь с чем-то необычным')
    assert created.status_code == 201
    assert client.get('/api/applications?category=other').json['items'][0]['category_name'] == 'Другое'
    assert 'other' in [c['code'] for c in client.get('/api/meta').json['categories']]


def test_author_needs_a_phone_before_creating(app, moderator_user):
    user = make_user(app, 'nophone@example.com', 'Безтелефона')
    client = login(app, user)
    response = create_request(client)
    assert response.status_code == 400 and 'телефон' in response.json['error'].lower()
    assert client.post('/api/profile', json={'phone': '8 700 111 22 33'}).json['user']['phone'] == '+77001112233'
    assert create_request(client).status_code == 201
