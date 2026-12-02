"""Simplified ASAR schema: one request status, plain responses and resource ads."""
import enum
from uuid import uuid4

from flask_login import UserMixin
from sqlalchemy import Enum
from sqlalchemy.sql import func

from . import db


class ApplicationCategory(enum.Enum):
    FOOD = "food"
    CLOTHING = "clothing"
    HOUSEHOLD = "household"
    DELIVERY = "delivery"
    HEALTH = "health"
    OTHER = "other"


CATEGORY_NAMES = {
    'food': 'Продукты',
    'clothing': 'Одежда и вещи',
    'household': 'Бытовая и социальная помощь',
    'delivery': 'Доставка',
    'health': 'Здоровье и безопасность',
    'other': 'Другое',
}


class RequestStatus:
    PENDING = 'pending'          # waiting for moderation, visible to the author and moderators
    OPEN = 'open'                # public: a request recruits helpers, an offer can be reserved
    IN_PROGRESS = 'in_progress'  # recruitment closed / offer reserved; hidden from the public feed
    COMPLETED = 'completed'
    REJECTED = 'rejected'
    CANCELLED = 'cancelled'
    ALL = (PENDING, OPEN, IN_PROGRESS, COMPLETED, REJECTED, CANCELLED)
    LIVE = (OPEN, IN_PROGRESS)
    FINAL = (COMPLETED, REJECTED, CANCELLED)


class Kind:
    NEED = 'need'    # «Нужна помощь»: responses, the author accepts up to helpers_needed
    OFFER = 'offer'  # «Предлагаю помощь»: first come, first served reservation for one recipient
    ALL = (NEED, OFFER)


class ResponseStatus:
    PENDING = 'pending'
    ACCEPTED = 'accepted'
    DECLINED = 'declined'      # the author declined the offer
    WITHDRAWN = 'withdrawn'    # the helper backed out
    CANCELLED = 'cancelled'    # the request was closed before a decision
    COMPLETED = 'completed'
    EXCLUDED = 'excluded'      # the author removed an accepted helper / cancelled a reservation
    ALL = (PENDING, ACCEPTED, DECLINED, WITHDRAWN, CANCELLED, COMPLETED, EXCLUDED)
    LIVE = (PENDING, ACCEPTED)


class Priority:
    NORMAL = 'normal'
    HIGH = 'high'
    ALL = (NORMAL, HIGH)


class User(db.Model, UserMixin):
    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(150), unique=True, nullable=False)
    password = db.Column(db.String(255), nullable=False)
    first_name = db.Column(db.String(150), nullable=False)
    last_name = db.Column(db.String(150))
    phone = db.Column(db.String(32))
    city = db.Column(db.String(150))
    avatar = db.Column(db.String(500))
    # Optional point for "help needed nearby" Telegram notices; never shown publicly.
    latitude = db.Column(db.Float)
    longitude = db.Column(db.Float)

    isAdmin = db.Column(db.Boolean, default=False, nullable=False)          # moderator
    is_super_admin = db.Column(db.Boolean, default=False, nullable=False)   # administrator

    rating_sum = db.Column(db.Integer, default=0, nullable=False)
    rating_count = db.Column(db.Integer, default=0, nullable=False)

    telegram_id = db.Column(db.String(100), unique=True)
    telegram_username = db.Column(db.String(100))

    is_blocked = db.Column(db.Boolean, default=False, nullable=False)
    blocked_until = db.Column(db.DateTime(timezone=True))
    blocked_reason = db.Column(db.String(500))
    created_at = db.Column(db.DateTime(timezone=True), default=func.now(), server_default=func.now(), nullable=False)

    applications = db.relationship('Application', backref='user', lazy=True, foreign_keys='Application.user_id')
    responses = db.relationship('ApplicationResponse', backref='responder', lazy=True)

    @property
    def average_rating(self):
        return round(self.rating_sum / self.rating_count, 2) if self.rating_count else None

    @property
    def full_name(self):
        return ' '.join(filter(None, (self.first_name, self.last_name)))

    def __repr__(self):
        return f'<User {self.id}>'


class Application(db.Model):
    __table_args__ = (
        db.CheckConstraint("status IN ('pending','open','in_progress','completed','rejected','cancelled')",
                           name='ck_application_status'),
        db.CheckConstraint("priority IN ('normal','high')", name='ck_application_priority'),
        db.CheckConstraint("kind IN ('need','offer')", name='ck_application_kind'),
        db.CheckConstraint('helpers_needed BETWEEN 1 AND 50', name='ck_application_helpers'),
    )
    id = db.Column(db.Integer, primary_key=True)
    public_id = db.Column(db.Uuid(), default=uuid4, nullable=False, unique=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id', ondelete='CASCADE'), nullable=False)
    category = db.Column(Enum(ApplicationCategory), nullable=False)
    description = db.Column(db.String(1000), nullable=False)
    latitude = db.Column(db.Float, nullable=False)
    longitude = db.Column(db.Float, nullable=False)
    address = db.Column(db.Text)
    # Delivery only: the point above is where to pick up (A), this one is where to deliver (B).
    dest_latitude = db.Column(db.Float)
    dest_longitude = db.Column(db.Float)
    dest_address = db.Column(db.Text)
    city = db.Column(db.String(200))
    contact_consent = db.Column(db.Boolean, default=False, nullable=False)

    status = db.Column(db.String(16), default=RequestStatus.PENDING, nullable=False, index=True)
    priority = db.Column(db.String(8), default=Priority.NORMAL, nullable=False)   # high = «Срочно»
    kind = db.Column(db.String(8), default=Kind.NEED, server_default=Kind.NEED, nullable=False, index=True)
    helpers_needed = db.Column(db.Integer, default=1, server_default='1', nullable=False)
    # Reminders about relevance: counted from publication or the author's last confirmation.
    published_at = db.Column(db.DateTime(timezone=True))
    confirmed_at = db.Column(db.DateTime(timezone=True))
    reminder_stage = db.Column(db.Integer, default=0, server_default='0', nullable=False)
    hidden_at = db.Column(db.DateTime(timezone=True))   # temporarily hidden as stale; the author can restore
    client_token = db.Column(db.String(64), unique=True)   # one submission per form, against double sends
    migrated_resource_id = db.Column(db.Integer)
    is_sos = db.Column(db.Boolean, default=False, nullable=False)
    is_false_call = db.Column(db.Boolean, default=False, nullable=False)
    rejection_reason = db.Column(db.String(1000))
    created_via = db.Column(db.String(16), default='web', nullable=False)

    date = db.Column(db.DateTime(timezone=True), default=func.now(), nullable=False)
    moderator_id = db.Column(db.Integer, db.ForeignKey('user.id'))
    moderated_at = db.Column(db.DateTime(timezone=True))
    closed_at = db.Column(db.DateTime(timezone=True))

    media_files = db.relationship('ApplicationMedia', backref='application', lazy=True,
                                  cascade='all, delete-orphan', order_by='ApplicationMedia.id')
    responses = db.relationship('ApplicationResponse', backref='application', lazy=True,
                                cascade='all, delete-orphan', order_by='ApplicationResponse.id')
    ratings = db.relationship('Rating', backref='application', lazy=True, cascade='all, delete-orphan')

    def __repr__(self):
        return f'<Application {self.id} {self.status}>'


class ApplicationMedia(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    application_id = db.Column(db.Integer, db.ForeignKey('application.id'), nullable=False)
    file_path = db.Column(db.String(500), nullable=False)
    file_type = db.Column(db.String(50), nullable=False)
    uploaded_at = db.Column(db.DateTime(timezone=True), default=func.now(), nullable=False)


class ApplicationResponse(db.Model):
    __table_args__ = (
        db.UniqueConstraint('application_id', 'responder_id', name='uq_response_volunteer'),
        db.CheckConstraint("status IN ('pending','accepted','declined','withdrawn','cancelled','completed','excluded')",
                           name='ck_response_status'),
    )
    id = db.Column(db.Integer, primary_key=True)
    application_id = db.Column(db.Integer, db.ForeignKey('application.id'), nullable=False)
    responder_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    status = db.Column(db.String(16), default=ResponseStatus.PENDING, nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), default=func.now(), nullable=False)
    updated_at = db.Column(db.DateTime(timezone=True), default=func.now(), onupdate=func.now(), nullable=False)


class Rating(db.Model):
    __table_args__ = (
        db.UniqueConstraint('application_id', 'rater_id', 'rated_id', name='uq_rating_response_pair'),
        db.CheckConstraint('rating_value BETWEEN 1 AND 5', name='ck_rating_value'),
    )
    id = db.Column(db.Integer, primary_key=True)
    rater_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    rated_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    application_id = db.Column(db.Integer, db.ForeignKey('application.id'), nullable=False)
    rating_value = db.Column(db.Integer, nullable=False)
    comment = db.Column(db.String(1000))
    is_hidden = db.Column(db.Boolean, default=False, nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), default=func.now(), nullable=False)

    rater = db.relationship('User', foreign_keys=[rater_id])
    rated = db.relationship('User', foreign_keys=[rated_id])


class Notification(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id', ondelete='CASCADE'), nullable=False)
    title = db.Column(db.String(200), nullable=False)
    message = db.Column(db.String(1000), nullable=False)
    notification_type = db.Column(db.String(50), nullable=False)
    is_read = db.Column(db.Boolean, default=False, nullable=False)
    related_application_id = db.Column(db.Integer, db.ForeignKey('application.id'))
    related_user_id = db.Column(db.Integer, db.ForeignKey('user.id'))
    created_at = db.Column(db.DateTime(timezone=True), default=func.now(), nullable=False)

    user = db.relationship('User', foreign_keys=[user_id],
                           backref=db.backref('notifications', cascade='all, delete-orphan'))
    related_application = db.relationship('Application', foreign_keys=[related_application_id])


class ResourceStatus:
    ACTIVE = 'active'
    REMOVED = 'removed'             # the owner took it down
    TAKEN_DOWN = 'taken_down'       # a moderator removed a rule-breaking ad
    ALL = (ACTIVE, REMOVED, TAKEN_DOWN)


class Resource(db.Model):
    """A free offer of help or things. Published immediately, no reservations or quantities."""
    __tablename__ = 'resources'
    __table_args__ = (
        db.CheckConstraint("status IN ('active','removed','taken_down')", name='ck_resource_status'),
        db.CheckConstraint('latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180',
                           name='ck_resource_coordinates'),
    )
    id = db.Column(db.Integer, primary_key=True)
    owner_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    category = db.Column(db.String(32), nullable=False)
    name = db.Column(db.String(160), nullable=False)
    description = db.Column(db.Text)
    address = db.Column(db.Text)
    city = db.Column(db.String(200))
    latitude = db.Column(db.Float, nullable=False)
    longitude = db.Column(db.Float, nullable=False)
    photos = db.Column(db.JSON)
    contact_consent = db.Column(db.Boolean, default=False, nullable=False)
    status = db.Column(db.String(16), default=ResourceStatus.ACTIVE, nullable=False, index=True)
    removal_reason = db.Column(db.String(1000))
    created_at = db.Column(db.DateTime(timezone=True), default=func.now(), nullable=False)
    updated_at = db.Column(db.DateTime(timezone=True), default=func.now(), onupdate=func.now(), nullable=False)

    owner = db.relationship('User')


class TelegramLinkToken(db.Model):
    token_hash = db.Column(db.String(64), primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id', ondelete='CASCADE'), nullable=False, unique=True)
    expires_at = db.Column(db.DateTime(timezone=True), nullable=False)


class TelegramConversation(db.Model):
    key = db.Column(db.String(64), primary_key=True)
    state = db.Column(db.String(255))
    data = db.Column(db.JSON, nullable=False, default=dict)


class TelegramUpdateReceipt(db.Model):
    bot_id = db.Column(db.BigInteger, primary_key=True)
    update_id = db.Column(db.BigInteger, primary_key=True)
