"""Offers («Предлагаю помощь»): premoderation, first-come reservation; relevance reminders."""
from datetime import timedelta

import pytest

from backend.website import db, workflow
from backend.website.models import Application, Notification
from backend.tests.conftest import create_offer, create_request, login, make_user


@pytest.fixture
def owner(app, test_user):
    return login(app, test_user)


@pytest.fixture
def taker(app, helper_user):
    return login(app, helper_user)


@pytest.fixture
def moderator(app, moderator_user):
    return login(app, moderator_user)


def published_offer(owner, moderator):
    created = create_offer(owner)
    assert created.status_code == 201, created.json
    assert created.json['status'] == 'pending' and created.json['kind'] == 'offer'
    ref = created.json['public_id']
    assert moderator.post(f'/api/admin/applications/{ref}/approve').status_code == 200
    return ref


def test_offer_is_premoderated_and_has_no_urgency_or_helpers(owner, moderator, client):
    created = create_offer(owner, urgent='true', helpers_needed='5')
    assert created.status_code == 201 and created.json['status'] == 'pending'
    ref = created.json['public_id']
    assert client.get('/api/applications').json['total'] == 0
    moderator.post(f'/api/admin/applications/{ref}/approve')
    item = client.get('/api/applications?kind=offer').json['items'][0]
    assert item['kind'] == 'offer' and item['urgent'] is False and item['helpers_needed'] == 1
    assert client.get('/api/applications?kind=need').json['total'] == 0


def test_first_come_reservation_and_release(app, owner, taker, moderator, client, test_user, helper_user):
    ref = published_offer(owner, moderator)
    late = login(app, make_user(app, 'late@example.com', 'Поздний'))
    assert 'reserve' in taker.get(f'/api/applications/{ref}').json['actions']
    reserved = taker.post(f'/api/applications/{ref}/reserve').json['application']
    assert reserved['status'] == 'in_progress' and reserved['my_response']['status'] == 'accepted'
    assert reserved['author_contact']['phone'] == '+77001234567'
    # Nobody else can take it; it leaves the feed.
    assert late.post(f'/api/applications/{ref}/reserve').status_code == 404
    assert client.get('/api/applications').json['total'] == 0
    detail = owner.get(f'/api/applications/{ref}').json
    assert detail['responses'][0]['responder']['phone'] == '+77007654321'
    assert 'complete' in detail['actions']
    with app.app_context():
        assert Notification.query.filter_by(user_id=test_user.id, notification_type='offer_reserved').count() == 1

    # The recipient changes their mind: the offer is back for everyone, no new moderation.
    response_id = detail['responses'][0]['id']
    released = taker.post(f'/api/applications/{ref}/responses/{response_id}/withdraw').json['application']
    assert released['status'] == 'open'
    assert client.get('/api/applications').json['total'] == 1
    # The owner cancels someone else's reservation the same way.
    late.post(f'/api/applications/{ref}/reserve')
    late_id = [r for r in owner.get(f'/api/applications/{ref}').json['responses'] if r['status'] == 'accepted'][0]['id']
    assert owner.post(f'/api/applications/{ref}/responses/{late_id}/exclude').json['application']['status'] == 'open'
    # The first recipient may reserve again and the owner closes the ad.
    assert taker.post(f'/api/applications/{ref}/reserve').status_code == 200
    closed = owner.post(f'/api/applications/{ref}/complete').json['application']
    assert closed['status'] == 'completed'
    # For an offer the recipient rates the owner.
    mine = taker.get(f'/api/applications/{ref}').json['my_response']
    assert mine['status'] == 'completed' and mine['can_rate'] is True
    assert owner.post(f"/api/applications/{ref}/responses/{mine['id']}/rate", json={'score': 5}).status_code == 403
    assert taker.post(f"/api/applications/{ref}/responses/{mine['id']}/rate", json={'score': 5}).status_code == 200
    assert taker.get(f'/api/users/{test_user.id}').json['rating_count'] == 1


def test_offer_cannot_be_completed_before_reservation(owner, moderator):
    ref = published_offer(owner, moderator)
    assert 'complete' not in owner.get(f'/api/applications/{ref}').json['actions']
    assert owner.post(f'/api/applications/{ref}/complete').status_code == 409
    assert owner.post(f'/api/applications/{ref}/cancel').json['application']['status'] == 'cancelled'


def age(app, ref, hours):
    with app.app_context():
        application = Application.query.filter_by(public_id=ref).one()
        application.confirmed_at = workflow.now() - timedelta(hours=hours)
        db.session.commit()


def sweep(app):
    with app.app_context():
        count = workflow.run_reminders()
        db.session.commit()
        return count


def reminders(app, user_id):
    with app.app_context():
        return [n.title for n in Notification.query.filter_by(user_id=user_id)
                .filter(Notification.notification_type.in_(['relevance_reminder', 'work_reminder', 'ad_hidden']))
                .order_by(Notification.id)]


def test_open_request_expires_and_is_activated_from_profile(app, owner, moderator, client, test_user):
    ref = create_request(owner, urgent=True).json['public_id']
    assert sweep(app) == 0
    age(app, ref, 30)
    assert sweep(app) == 0                        # no early «ещё актуально?» pings any more
    age(app, ref, 49)
    assert sweep(app) == 1 and sweep(app) == 0
    assert reminders(app, test_user.id) == ['Срок публикации скоро истечёт']
    # Not reviewed yet: the author cannot extend it.
    assert 'extend' not in owner.get(f'/api/applications/{ref}').json['actions']
    assert owner.post(f'/api/applications/{ref}/extend').status_code == 409
    moderator.post(f'/api/admin/applications/{ref}/approve')
    mine = owner.get('/api/profile/applications').json['items'][0]
    assert mine['renewable'] is True and mine['expires_at']
    detail = owner.get(f'/api/applications/{ref}').json
    assert 'extend' in detail['actions'] and 'confirm' not in detail['actions']
    # «Продлить» restarts the 72 h publication.
    assert owner.post(f'/api/applications/{ref}/extend').status_code == 200
    assert 'extend' not in owner.get(f'/api/applications/{ref}').json['actions']
    age(app, ref, 73)
    sweep(app)
    assert reminders(app, test_user.id)[-1] == 'Срок публикации истёк'
    assert client.get('/api/applications').json['total'] == 0
    detail = owner.get(f'/api/applications/{ref}').json
    assert detail['hidden'] is True and detail['actions'][:1] != ['respond'] and 'restore' in detail['actions']
    assert owner.post(f'/api/applications/{ref}/restore').json['application']['hidden'] is False
    assert client.get('/api/applications').json['total'] == 1


def test_unreviewed_expired_request_waits_for_moderator(app, owner, moderator):
    ref = create_request(owner, urgent=True).json['public_id']
    age(app, ref, 73)
    sweep(app)
    assert 'restore' not in owner.get(f'/api/applications/{ref}').json['actions']
    assert owner.post(f'/api/applications/{ref}/restore').status_code == 409
    moderator.post(f'/api/admin/applications/{ref}/approve')
    assert 'restore' in owner.get(f'/api/applications/{ref}').json['actions']


def test_work_reminders_never_close_automatically(app, owner, taker, moderator, test_user):
    ref = published_offer(owner, moderator)
    taker.post(f'/api/applications/{ref}/reserve')
    age(app, ref, 30)
    sweep(app)
    age(app, ref, 300)
    sweep(app)
    assert reminders(app, test_user.id) == ['Передали помощь?']
    assert owner.get(f'/api/applications/{ref}').json['status'] == 'in_progress'


def test_pending_ads_get_no_reminders(app, owner):
    ref = create_request(owner).json['public_id']
    with app.app_context():
        application = Application.query.filter_by(public_id=ref).one()
        assert application.confirmed_at is None
    assert sweep(app) == 0
