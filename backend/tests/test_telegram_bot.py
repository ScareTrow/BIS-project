"""The bot drives the same workflow as the website."""
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from aiogram.types import Message

from backend.website import db
from backend.website.models import Application, ApplicationResponse, Rating, User
from backend.telegram_bot.handlers import rating, start
from backend.tests.conftest import create_request, login


class FakeState:
    def __init__(self):
        self.data, self.state = {}, None

    async def get_data(self):
        return dict(self.data)

    async def set_data(self, data):
        self.data = dict(data)

    async def update_data(self, **data):
        self.data.update(data)

    async def set_state(self, state=None):
        self.state = getattr(state, 'state', state)

    async def get_state(self):
        return self.state

    async def clear(self):
        self.data, self.state = {}, None


def callback(telegram_id, data):
    message = Message.model_construct(message_id=10, chat=SimpleNamespace(type='private'))
    object.__setattr__(message, 'edit_text', AsyncMock())
    return SimpleNamespace(data=data, from_user=SimpleNamespace(id=telegram_id), message=message, answer=AsyncMock())


def chat_message(telegram_id, text=''):
    return SimpleNamespace(text=text, chat=SimpleNamespace(type='private'),
                           from_user=SimpleNamespace(id=telegram_id, username='u'), answer=AsyncMock())


@pytest.fixture
def linked(app, test_user, helper_user, moderator_user):
    with app.app_context():
        db.session.get(User, test_user.id).telegram_id = '100'
        db.session.get(User, helper_user.id).telegram_id = '200'
        db.session.commit()
    author = login(app, test_user)
    ref = create_request(author).json['public_id']
    login(app, moderator_user).post(f'/api/admin/applications/{ref}/approve')
    login(app, helper_user).post(f'/api/applications/{ref}/respond')
    with app.app_context():
        return Application.query.one().id, ApplicationResponse.query.one().id


@pytest.mark.asyncio
async def test_author_accepts_completes_and_rates_in_telegram(app, linked):
    app_id, response_id = linked
    state = FakeState()
    with app.app_context():
        stranger = callback(200, f'resp:accept:{response_id}')
        await rating.handle_request_action(stranger, state)
        assert 'только автор' in stranger.answer.call_args.args[0]

        accept = callback(100, f'resp:accept:{response_id}')
        await rating.handle_request_action(accept, state)
        db.session.expire_all()
        assert db.session.get(ApplicationResponse, response_id).status == 'accepted'

        done = callback(100, f'done:{app_id}')
        await rating.handle_request_action(done, state)
        db.session.expire_all()
        assert db.session.get(Application, app_id).status == 'completed'
        assert 'Оцените помощь' in done.message.edit_text.call_args.args[0]

        await rating.handle_request_action(callback(100, f'rate:{response_id}:5'), state)
        assert state.state == rating.RatingStates.waiting_comment.state
        await rating.handle_rating_comment(chat_message(100, 'Отлично помог'), state)
        db.session.expire_all()
        saved = Rating.query.one()
        assert (saved.rating_value, saved.comment) == (5, 'Отлично помог')


@pytest.mark.asyncio
async def test_helper_withdraws_and_author_cancels(app, linked):
    app_id, response_id = linked
    state = FakeState()
    with app.app_context():
        await rating.handle_request_action(callback(200, f'withdraw:{response_id}'), state)
        db.session.expire_all()
        assert db.session.get(ApplicationResponse, response_id).status == 'withdrawn'
        await rating.handle_request_action(callback(100, f'cancel:{app_id}'), state)
        db.session.expire_all()
        assert db.session.get(Application, app_id).status == 'cancelled'


@pytest.mark.asyncio
async def test_my_requests_lists_manage_buttons(app, linked):
    with app.app_context():
        message = chat_message(100)
        await rating.cmd_my_requests(message)
        markup = message.answer.call_args.kwargs['reply_markup']
        assert markup.inline_keyboard[0][0].callback_data.startswith('manage:')
        helper_message = chat_message(200)
        await rating.cmd_my_responses(helper_message)
        assert 'withdraw:' in helper_message.answer.call_args.kwargs['reply_markup'].inline_keyboard[0][0].callback_data


@pytest.mark.asyncio
async def test_start_greets_linked_user(app, linked):
    with app.app_context():
        message = chat_message(100, '/start')
        await start.cmd_start(message)
        assert 'Привет, Тест Автор' in message.answer.call_args.args[0]


@pytest.mark.asyncio
async def test_live_location_keeps_alert_point_current(app, test_user):
    from backend.telegram_bot.handlers import common
    with app.app_context():
        account = db.session.get(User, test_user.id)
        account.telegram_id = '300'
        db.session.commit()

    def live(lat, lon):
        return SimpleNamespace(from_user=SimpleNamespace(id=300), location=SimpleNamespace(latitude=lat, longitude=lon))

    with app.app_context():
        # Geolocation disabled on the site: live updates are ignored.
        await common.update_live_location(live(43.25, 76.95))
        assert db.session.get(User, test_user.id).latitude is None
        account = db.session.get(User, test_user.id)
        account.latitude, account.longitude = 43.2, 76.9
        db.session.commit()
        await common.update_live_location(live(43.2001, 76.9001))  # ~14 m: jitter, skipped
        db.session.expire_all()
        assert db.session.get(User, test_user.id).latitude == 43.2
        await common.update_live_location(live(43.25, 76.95))
        db.session.expire_all()
        account = db.session.get(User, test_user.id)
        assert (account.latitude, account.longitude) == (43.25, 76.95)


class FakeBot:
    async def get_file(self, file_id):
        return SimpleNamespace(file_size=100, file_path='x')

    async def download_file(self, path, destination):
        from backend.tests.conftest import png_bytes
        destination.write(png_bytes())


@pytest.mark.asyncio
@pytest.mark.parametrize('kind,urgent', [('need', True), ('offer', False)])
async def test_create_ad_in_telegram(app, test_user, kind, urgent):
    from backend.telegram_bot.handlers import common
    from backend.telegram_bot.states import ApplicationStates
    with app.app_context():
        db.session.get(User, test_user.id).telegram_id = '100'
        db.session.commit()
    state = FakeState()
    await state.set_data(dict(kind=kind, category='food', description='Нужны продукты для соседки',
                              photo_file_id='f', photo_filename='p.png'))
    message = chat_message(100)
    message.location = SimpleNamespace(latitude=43.22, longitude=76.85)
    message.bot = FakeBot()
    with app.app_context():
        await common.process_location(message, state)
        if kind == 'need':
            assert state.state == ApplicationStates.waiting_urgency.state
            choice = SimpleNamespace(data='urg:1', from_user=SimpleNamespace(id=100), answer=AsyncMock(),
                                     bot=FakeBot(), message=SimpleNamespace(answer=AsyncMock()))
            await common.select_urgency(choice, state)
            reply = choice.message.answer.call_args.args[0]
        else:
            reply = message.answer.call_args.args[0]
        db.session.expire_all()
        created = Application.query.one()
        assert (created.kind, created.priority == 'high', created.created_via) == (kind, urgent, 'telegram')
        assert created.status == ('open' if urgent else 'pending')
        assert ('опубликована' in reply) is urgent


@pytest.mark.asyncio
async def test_urgent_button_creates_urgent_request_without_photo(app, test_user):
    from backend.telegram_bot.handlers import common, create
    from backend.telegram_bot.states import ApplicationStates
    with app.app_context():
        db.session.get(User, test_user.id).telegram_id = '100'
        db.session.commit()
    state = FakeState()
    message = chat_message(100, create.URGENT_BUTTON)
    message.answer = AsyncMock(return_value=SimpleNamespace(message_id=7))
    with app.app_context():
        await create.cmd_urgent(message, state)
    assert state.state == ApplicationStates.waiting_category.state
    assert (state.data['kind'], state.data['urgent']) == ('need', True)
    await state.update_data(category='food', description='Нужны продукты для соседки')
    location = chat_message(100)
    location.location = SimpleNamespace(latitude=43.22, longitude=76.85)
    location.bot = FakeBot()
    with app.app_context():
        await common.process_location(location, state)   # no urgency question, no photo
        db.session.expire_all()
        created = Application.query.one()
        assert (created.priority, created.status, created.media_files) == ('high', 'open', [])


@pytest.mark.asyncio
async def test_offer_reservation_managed_in_telegram(app, test_user, helper_user, moderator_user):
    from backend.tests.conftest import create_offer
    with app.app_context():
        db.session.get(User, test_user.id).telegram_id = '100'
        db.session.commit()
    ref = create_offer(login(app, test_user)).json['public_id']
    login(app, moderator_user).post(f'/api/admin/applications/{ref}/approve')
    login(app, helper_user).post(f'/api/applications/{ref}/reserve')
    state = FakeState()
    with app.app_context():
        app_id, response_id = Application.query.one().id, ApplicationResponse.query.one().id
        manage = callback(100, f'manage:{app_id}')
        await rating.handle_request_action(manage, state)
        text = manage.message.edit_text.call_args.args[0]
        assert 'Забронировал(а): Помощник, +77007654321' in text
        await rating.handle_request_action(callback(100, f'exclude:{response_id}'), state)
        db.session.expire_all()
        assert db.session.get(Application, app_id).status == 'open'
        await rating.handle_request_action(callback(100, f'keep:{app_id}'), state)
        await rating.handle_request_action(callback(100, f'cancel:{app_id}'), state)
        db.session.expire_all()
        assert db.session.get(Application, app_id).status == 'cancelled'


@pytest.mark.asyncio
async def test_bot_asks_for_phone_before_creating(app):
    from backend.telegram_bot.handlers import create
    from backend.telegram_bot.states import ApplicationStates
    from backend.tests.conftest import make_user
    user = make_user(app, 'nophone@example.com', 'Безтелефона', telegram_id='300')
    state = FakeState()
    message = chat_message(300, '📝 Создать объявление')
    message.answer = AsyncMock(return_value=SimpleNamespace(message_id=7))
    with app.app_context():
        await create.cmd_urgent(message, state)
    assert state.state == ApplicationStates.waiting_phone.state
    assert message.answer.call_args.kwargs['reply_markup'].keyboard[0][0].request_contact
    shared = chat_message(300)
    shared.contact = SimpleNamespace(user_id=300, phone_number='77011234567')
    shared.answer = AsyncMock(return_value=SimpleNamespace(message_id=8))
    with app.app_context():
        await create.process_phone(shared, state)
        assert db.session.get(User, user.id).phone == '+77011234567'
    # Back to where the user started: the urgent request asks for the category.
    assert state.state == ApplicationStates.waiting_category.state
    assert (state.data['kind'], state.data['urgent']) == ('need', True)
