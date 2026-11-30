"""Resource ads go live at once; owners and moderators take them down."""
import io

from backend.tests.conftest import login, png_bytes


def post_resource(client, photos=1, **fields):
    data = dict(name='Детская одежда', category='clothing', description='Куртки 5-7 лет',
                latitude='43.25', longitude='76.9', contact_consent='true')
    data.update(fields)
    if photos:
        data['photos'] = [(io.BytesIO(png_bytes()), f'p{i}.png') for i in range(photos)]
    return client.post('/api/resources', data=data, content_type='multipart/form-data')


def test_resource_is_published_without_moderation(app, test_user, helper_user, client):
    owner = login(app, test_user)
    created = post_resource(owner, photos=0)
    assert created.status_code == 201, created.json
    assert created.json['status'] == 'active' and created.json['city'] == 'Алматы'
    listed = client.get('/api/resources').json['items']
    assert [r['id'] for r in listed] == [created.json['id']]
    assert 'owner_contact' not in listed[0]   # guests see no contacts
    assert login(app, helper_user).get('/api/resources').json['items'][0]['owner_contact']['phone'] == '+77001234567'
    assert client.get('/api/resources?category=food').json['items'] == []


def test_resource_validation(app, test_user):
    owner = login(app, test_user)
    assert post_resource(owner, name='ab').status_code == 400
    assert post_resource(owner, category='shelter').status_code == 400
    assert post_resource(owner, photos=4).status_code == 400
    assert app.test_client().post('/api/resources', data={}).status_code == 401


def test_owner_removes_and_moderator_takes_down(app, test_user, helper_user, moderator_user, client):
    owner = login(app, test_user)
    first = post_resource(owner).json
    second = post_resource(owner).json
    photo = first['photos'][0]
    assert client.get(photo).status_code == 200
    assert login(app, helper_user).post(f"/api/resources/{first['id']}/remove").status_code == 403
    assert owner.post(f"/api/resources/{first['id']}/remove").json['status'] == 'removed'
    assert client.get(photo).status_code == 403
    assert owner.get(photo).status_code == 200
    moderator = login(app, moderator_user)
    assert moderator.post(f"/api/admin/resources/{second['id']}/take-down", json={}).status_code == 400
    taken = moderator.post(f"/api/admin/resources/{second['id']}/take-down", json={'reason': 'Спам'})
    assert taken.json['status'] == 'taken_down'
    assert client.get('/api/resources').json['items'] == []
    mine = owner.get('/api/resources/mine').json['items']
    assert {r['status'] for r in mine} == {'removed', 'taken_down'}
    assert owner.get('/api/notifications').json['notifications'][0]['notification_type'] == 'resource_taken_down'
