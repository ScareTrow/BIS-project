"""Sixth ad category «Другое» (other).

PostgreSQL cannot drop an enum value, so downgrade moves such ads to «Бытовая и социальная помощь»
and leaves the unused value in the type.
"""
from alembic import op

revision = '20261204_category_other'
down_revision = '20261203_delivery_route'
branch_labels = None
depends_on = None


def upgrade():
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE applicationcategory ADD VALUE IF NOT EXISTS 'OTHER'")


def downgrade():
    op.execute("UPDATE application SET category = 'HOUSEHOLD' WHERE category = 'OTHER'")
