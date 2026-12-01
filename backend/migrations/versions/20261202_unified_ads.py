"""Unified ads: requests («Нужна помощь») and offers («Предлагаю помощь») in one table.

Adds columns only and copies active resource ads into application rows as offers;
the resources table stays untouched, so downgrade removes the copies and the columns.
"""
from alembic import op
import sqlalchemy as sa

revision = '20261202_unified_ads'
down_revision = '20261201_simplified'
branch_labels = None
depends_on = None

OLD_STATUS = "status IN ('pending','open','completed','rejected','cancelled')"
NEW_STATUS = "status IN ('pending','open','in_progress','completed','rejected','cancelled')"
OLD_RESPONSE = "status IN ('pending','accepted','declined','withdrawn','cancelled','completed')"
NEW_RESPONSE = "status IN ('pending','accepted','declined','withdrawn','cancelled','completed','excluded')"


def upgrade():
    op.add_column('application', sa.Column('kind', sa.String(8), server_default='need', nullable=False))
    op.add_column('application', sa.Column('helpers_needed', sa.Integer(), server_default='1', nullable=False))
    op.add_column('application', sa.Column('published_at', sa.DateTime(timezone=True)))
    op.add_column('application', sa.Column('confirmed_at', sa.DateTime(timezone=True)))
    op.add_column('application', sa.Column('reminder_stage', sa.Integer(), server_default='0', nullable=False))
    op.add_column('application', sa.Column('hidden_at', sa.DateTime(timezone=True)))
    op.add_column('application', sa.Column('client_token', sa.String(64)))
    op.add_column('application', sa.Column('migrated_resource_id', sa.Integer()))
    op.create_unique_constraint('uq_application_client_token', 'application', ['client_token'])
    op.create_index('ix_application_kind', 'application', ['kind'])
    op.create_check_constraint('ck_application_kind', 'application', "kind IN ('need','offer')")
    op.create_check_constraint('ck_application_helpers', 'application', 'helpers_needed BETWEEN 1 AND 50')
    op.drop_constraint('ck_application_status', 'application', type_='check')
    op.create_check_constraint('ck_application_status', 'application', NEW_STATUS)
    op.drop_constraint('ck_response_status', 'application_response', type_='check')
    op.create_check_constraint('ck_response_status', 'application_response', NEW_RESPONSE)

    # Open requests start their relevance countdown now, not from an old creation date.
    op.execute("UPDATE application SET published_at = date, confirmed_at = now() WHERE status = 'open'")
    # Open requests keep recruiting: one slot more than already accepted. Closed ones keep their count.
    op.execute("""
        UPDATE application a SET helpers_needed = GREATEST(1, LEAST(50, (
          SELECT count(*) FROM application_response r WHERE r.application_id = a.id AND r.status IN ('accepted','completed'))
          + CASE WHEN a.status = 'open' THEN 1 ELSE 0 END))
    """)

    # Active resource ads become offers. They were public, so they count as reviewed.
    for table in ('application', 'application_media'):
        op.execute(f"SELECT setval(pg_get_serial_sequence('{table}', 'id'), "
                   f"GREATEST((SELECT COALESCE(max(id), 0) FROM {table}), 1))")
    op.execute("""
        INSERT INTO application (public_id, user_id, category, description, latitude, longitude, address, city,
            contact_consent, status, priority, is_sos, is_false_call, created_via, date, moderated_at,
            kind, helpers_needed, published_at, confirmed_at, reminder_stage, migrated_resource_id)
        SELECT gen_random_uuid(), r.owner_id, UPPER(r.category)::applicationcategory,
            LEFT(CASE WHEN COALESCE(TRIM(r.description), '') = '' THEN r.name
                      ELSE r.name || '. ' || r.description END, 1000),
            r.latitude, r.longitude, r.address, r.city, r.contact_consent, 'open', 'normal', false, false, 'web',
            r.created_at, now(), 'offer', 1, r.created_at, now(), 0, r.id
        FROM resources r WHERE r.status = 'active'
    """)
    op.execute("""
        INSERT INTO application_media (application_id, file_path, file_type, uploaded_at)
        SELECT a.id, photo.value,
               CASE WHEN LOWER(photo.value) LIKE '%.png' THEN 'image/png' ELSE 'image/jpeg' END, now()
        FROM application a JOIN resources r ON r.id = a.migrated_resource_id
        CROSS JOIN LATERAL json_array_elements_text(COALESCE(r.photos::json, '[]'::json)) AS photo(value)
    """)
    # Copied ads are no longer listed from the old table.
    op.execute("UPDATE resources SET status = 'removed', removal_reason = 'Перенесено в объявления' "
               "WHERE id IN (SELECT migrated_resource_id FROM application WHERE migrated_resource_id IS NOT NULL)")


def downgrade():
    op.execute("UPDATE resources SET status = 'active', removal_reason = NULL "
               "WHERE id IN (SELECT migrated_resource_id FROM application WHERE migrated_resource_id IS NOT NULL "
               "AND status IN ('open','in_progress'))")
    op.execute('DELETE FROM application_media WHERE application_id IN '
               '(SELECT id FROM application WHERE migrated_resource_id IS NOT NULL)')
    op.execute('DELETE FROM application_response WHERE application_id IN '
               '(SELECT id FROM application WHERE kind = \'offer\')')
    op.execute('DELETE FROM notification WHERE related_application_id IN (SELECT id FROM application WHERE kind = \'offer\')')
    op.execute('DELETE FROM rating WHERE application_id IN (SELECT id FROM application WHERE kind = \'offer\')')
    op.execute("DELETE FROM application WHERE kind = 'offer'")
    op.execute("UPDATE application SET status = 'open' WHERE status = 'in_progress'")
    op.execute("UPDATE application_response SET status = 'withdrawn' WHERE status = 'excluded'")
    op.drop_constraint('ck_response_status', 'application_response', type_='check')
    op.create_check_constraint('ck_response_status', 'application_response', OLD_RESPONSE)
    op.drop_constraint('ck_application_status', 'application', type_='check')
    op.create_check_constraint('ck_application_status', 'application', OLD_STATUS)
    op.drop_constraint('ck_application_helpers', 'application', type_='check')
    op.drop_constraint('ck_application_kind', 'application', type_='check')
    op.drop_index('ix_application_kind', 'application')
    op.drop_constraint('uq_application_client_token', 'application', type_='unique')
    for column in ('migrated_resource_id', 'client_token', 'hidden_at', 'reminder_stage', 'confirmed_at',
                   'published_at', 'helpers_needed', 'kind'):
        op.drop_column('application', column)
