"""Delivery ads: a second point, where to deliver (B). The existing point is where from (A).

Adds nullable columns only, so downgrade simply drops them.
"""
from alembic import op
import sqlalchemy as sa

revision = '20261203_delivery_route'
down_revision = '20261202_unified_ads'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('application', sa.Column('dest_latitude', sa.Float()))
    op.add_column('application', sa.Column('dest_longitude', sa.Float()))
    op.add_column('application', sa.Column('dest_address', sa.Text()))


def downgrade():
    op.drop_column('application', 'dest_address')
    op.drop_column('application', 'dest_longitude')
    op.drop_column('application', 'dest_latitude')
