"""Simplified ASAR: one request status, five categories, resource ads without moderation.

Converts existing data instead of dropping it:
- request flags (moderation_status, is_resolved, is_false_call, expires_at) -> status
- 9 categories -> 5, priority 0..5 -> normal/high
- phone moves from social_links JSON to user.phone, notice location from
  volunteer_preferences to user.latitude/longitude, ratings are recomputed
  without the fake default 5/1
- resources keep their rows; anything not rejected or unavailable stays active
Tables of removed features (news, capabilities, needs, contributions, triage,
resource confirmations, moderation log, notes, name history) are dropped.

PostgreSQL only. Downgrade is not supported: restore a backup instead.
"""
import json

from alembic import op
import sqlalchemy as sa

revision = '20261201_simplified'
down_revision = '20261126_application_cleanup'
branch_labels = None
depends_on = None

CATEGORY_MAP = {
    'FOOD': 'FOOD', 'CLOTHING': 'CLOTHING', 'DELIVERY': 'DELIVERY',
    'HOUSEHOLD': 'HOUSEHOLD', 'SHELTER': 'HOUSEHOLD', 'VOLUNTEERING': 'HOUSEHOLD', 'SOCIAL_PROJECT': 'HOUSEHOLD',
    'MEDICINE': 'HEALTH', 'EMERGENCY': 'HEALTH',
}


def has_table(name):
    return name in sa.inspect(op.get_bind()).get_table_names()


def columns(table):
    return {c['name'] for c in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade():
    bind = op.get_bind()

    # ------------------------------------------------------------ user
    op.add_column('user', sa.Column('phone', sa.String(32)))
    op.add_column('user', sa.Column('latitude', sa.Float()))
    op.add_column('user', sa.Column('longitude', sa.Float()))
    op.add_column('user', sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    if 'social_links' in columns('user'):
        for user_id, links in bind.execute(sa.text('SELECT id, social_links FROM "user" WHERE social_links IS NOT NULL')):
            try:
                phone = json.loads(links).get('phone')
            except (ValueError, TypeError, AttributeError):
                continue
            if isinstance(phone, str) and phone.strip():
                bind.execute(sa.text('UPDATE "user" SET phone = :phone WHERE id = :id'),
                             dict(phone=phone.strip()[:32], id=user_id))
    if has_table('volunteer_preferences'):
        op.execute('UPDATE "user" u SET latitude = v.latitude, longitude = v.longitude '
                   'FROM volunteer_preferences v WHERE v.user_id = u.id AND v.latitude IS NOT NULL')
    op.execute('UPDATE "user" u SET rating_sum = COALESCE(r.total, 0), rating_count = COALESCE(r.cnt, 0) FROM ('
               'SELECT u2.id, SUM(rt.rating_value) AS total, COUNT(rt.id) AS cnt FROM "user" u2 '
               'LEFT JOIN rating rt ON rt.rated_id = u2.id AND rt.is_hidden = false GROUP BY u2.id) r WHERE r.id = u.id')
    for column in ('badge', 'city_hidden', 'capability_onboarding_seen', 'social_links'):
        if column in columns('user'):
            op.drop_column('user', column)

    # ------------------------------------------------------------ application
    op.add_column('application', sa.Column('new_status', sa.String(16)))
    op.add_column('application', sa.Column('new_priority', sa.String(8)))
    op.add_column('application', sa.Column('rejection_reason', sa.String(1000)))
    op.add_column('application', sa.Column('contact_consent', sa.Boolean(), server_default=sa.false(), nullable=False))
    op.add_column('application', sa.Column('closed_at', sa.DateTime(timezone=True)))
    op.execute("""
        UPDATE application SET
          new_status = CASE
            WHEN is_false_call OR moderation_status = 'REJECTED' THEN 'rejected'
            WHEN moderation_status = 'PENDING' THEN 'pending'
            WHEN is_resolved THEN 'completed'
            WHEN expires_at IS NOT NULL AND expires_at < now() THEN 'cancelled'
            ELSE 'open' END,
          new_priority = CASE WHEN is_sos OR priority >= 3 THEN 'high' ELSE 'normal' END,
          closed_at = COALESCE(resolved_at, CASE WHEN expires_at < now() THEN expires_at END)
    """)
    if has_table('moderation_actions'):
        op.execute("""
            UPDATE application a SET rejection_reason = LEFT(m.reason, 1000) FROM (
              SELECT DISTINCT ON (application_id) application_id, reason FROM moderation_actions
              WHERE action IN ('reject', 'mark_false') AND reason IS NOT NULL
              ORDER BY application_id, created_at DESC) m
            WHERE m.application_id = a.id AND a.new_status = 'rejected'
        """)
    # Contact details were shown to accepted helpers before; keep that, nothing wider.
    op.execute('ALTER TYPE applicationcategory RENAME TO applicationcategory_old')
    op.execute("CREATE TYPE applicationcategory AS ENUM ('FOOD', 'CLOTHING', 'HOUSEHOLD', 'DELIVERY', 'HEALTH')")
    mapping = ' '.join(f"WHEN '{old}' THEN '{new}'" for old, new in CATEGORY_MAP.items())
    op.execute(f'ALTER TABLE application ALTER COLUMN category TYPE applicationcategory '
               f'USING (CASE category::text {mapping} END)::applicationcategory')
    op.execute('DROP TYPE applicationcategory_old')
    op.execute('ALTER TABLE application ALTER COLUMN description TYPE varchar(1000) USING LEFT(description, 1000)')
    for column in ('status', 'priority', 'needed_help', 'delivery_details', 'priority_source', 'expires_at',
                   'moderation_status', 'sos_count', 'is_resolved', 'resolved_at', 'region'):
        if column in columns('application'):
            op.drop_column('application', column)
    op.alter_column('application', 'new_status', new_column_name='status', nullable=False, server_default='pending')
    op.alter_column('application', 'new_priority', new_column_name='priority', nullable=False, server_default='normal')
    op.create_index('ix_application_status', 'application', ['status'])
    op.create_check_constraint('ck_application_status', 'application',
                               "status IN ('pending','open','completed','rejected','cancelled')")
    op.create_check_constraint('ck_application_priority', 'application', "priority IN ('normal','high')")
    op.execute('DROP TYPE IF EXISTS moderationstatus')

    # ------------------------------------------------------------ responses
    for table in ('contributions',):
        if has_table(table):
            op.drop_table(table)
    op.execute('ALTER TABLE application_response ALTER COLUMN status TYPE varchar(16) USING LOWER(status::text)')
    op.execute('DROP TYPE IF EXISTS responsestatus')
    op.add_column('application_response', sa.Column('updated_at', sa.DateTime(timezone=True),
                                                    server_default=sa.func.now(), nullable=False))
    # Responses of requests that are already closed cannot stay live.
    op.execute("""
        UPDATE application_response r SET status = 'cancelled' FROM application a
        WHERE a.id = r.application_id AND a.status IN ('rejected', 'cancelled') AND r.status IN ('pending', 'accepted')
    """)
    op.execute("""
        UPDATE application_response r SET status = CASE r.status WHEN 'accepted' THEN 'completed' ELSE 'cancelled' END
        FROM application a WHERE a.id = r.application_id AND a.status = 'completed' AND r.status IN ('pending', 'accepted')
    """)
    op.create_check_constraint('ck_response_status', 'application_response',
                               "status IN ('pending','accepted','declined','withdrawn','cancelled','completed')")
    if 'uq_response_application' in {c['name'] for c in sa.inspect(bind).get_unique_constraints('application_response')}:
        op.drop_constraint('uq_response_application', 'application_response', type_='unique')

    op.execute('UPDATE rating SET rating_value = LEAST(GREATEST(rating_value, 1), 5)')
    op.create_check_constraint('ck_rating_value', 'rating', 'rating_value BETWEEN 1 AND 5')

    # ------------------------------------------------------------ resources
    if has_table('resource_confirmations'):
        op.drop_table('resource_confirmations')
    op.add_column('resources', sa.Column('status', sa.String(16), server_default='active', nullable=False))
    op.add_column('resources', sa.Column('removal_reason', sa.String(1000)))
    op.add_column('resources', sa.Column('contact_consent', sa.Boolean(), server_default=sa.false(), nullable=False))
    op.execute("""
        UPDATE resources SET
          status = CASE WHEN moderation_status = 'rejected' THEN 'taken_down'
                        WHEN availability <> 'available' THEN 'removed' ELSE 'active' END,
          removal_reason = rejection_reason
    """)
    resource_map = {old.lower(): new.lower() for old, new in CATEGORY_MAP.items()}
    mapping = ' '.join(f"WHEN '{old}' THEN '{new}'" for old, new in resource_map.items())
    op.execute(f"UPDATE resources SET category = CASE category {mapping} ELSE 'household' END")
    for name in ('ck_resource_availability', 'ck_resource_moderation_status'):
        op.execute(f'ALTER TABLE resources DROP CONSTRAINT IF EXISTS {name}')
    for column in ('moderation_status', 'rejection_reason', 'availability', 'last_confirmed_at'):
        op.drop_column('resources', column)
    op.alter_column('resources', 'city', nullable=True)
    op.create_index('ix_resources_status', 'resources', ['status'])
    op.create_check_constraint('ck_resource_status', 'resources', "status IN ('active','removed','taken_down')")

    # ------------------------------------------------------------ removed features
    for table in ('application_capabilities', 'user_capabilities', 'capabilities', 'application_needs',
                  'volunteer_preferences', 'triage_rules', 'moderation_actions', 'news', 'note',
                  'name_change_history'):
        if has_table(table):
            op.drop_table(table)


def downgrade():
    raise NotImplementedError('Restore the pre-migration backup to return to the old schema.')
