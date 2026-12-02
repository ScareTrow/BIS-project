"""The simplification migration converts a database from the previous release."""
from pathlib import Path

from sqlalchemy import text

from backend.website import db

OLD_SCHEMA = Path(__file__).parent / 'fixtures' / 'schema_20261126.sql'

OLD_DATA = """
INSERT INTO alembic_version VALUES ('20261126_application_cleanup');
INSERT INTO "user"(id,email,password,first_name,"isAdmin",is_super_admin,rating_sum,rating_count,city_hidden,
                   capability_onboarding_seen,is_blocked,social_links) VALUES
 (1,'a@x.kz','h','A',false,false,5,1,false,false,false,'{"phone":"+77001112233"}'),
 (2,'b@x.kz','h','B',false,false,5,1,false,false,false,'not json');
INSERT INTO volunteer_preferences(user_id,is_available,latitude,longitude,updated_at) VALUES (2,true,43.2,76.9,now());
INSERT INTO application(id,public_id,description,priority_source,created_via,latitude,longitude,category,date,
    moderation_status,is_sos,sos_count,is_resolved,is_false_call,priority,user_id,expires_at) VALUES
 (1,gen_random_uuid(),'need food','user_normal','web',43.2,76.9,'FOOD',now(),'APPROVED',false,0,false,false,0,1,null),
 (2,gen_random_uuid(),'sos','user_sos','web',43.2,76.9,'EMERGENCY',now(),'APPROVED',true,0,false,false,5,1,null),
 (3,gen_random_uuid(),'done','user_normal','web',43.2,76.9,'SHELTER',now(),'APPROVED',false,0,true,false,1,1,null),
 (4,gen_random_uuid(),'pending','user_normal','web',43.2,76.9,'MEDICINE',now(),'PENDING',false,0,false,false,0,1,null),
 (5,gen_random_uuid(),'expired','user_normal','web',43.2,76.9,'VOLUNTEERING',now(),'APPROVED',false,0,false,false,0,1,
    now() - interval '1 day'),
 (6,gen_random_uuid(),'false','user_normal','web',43.2,76.9,'DELIVERY',now(),'APPROVED',false,0,false,true,0,1,null);
INSERT INTO application_response(application_id,responder_id,status,created_at) VALUES
 (1,2,'ACCEPTED',now()),(3,2,'ACCEPTED',now()),(5,2,'PENDING',now());
INSERT INTO rating(rater_id,rated_id,application_id,rating_value,is_hidden,created_at) VALUES (1,2,3,4,false,now());
INSERT INTO moderation_actions(application_id,admin_id,action,reason,created_at) VALUES (6,1,'mark_false','фейк',now());
INSERT INTO resources(owner_id,category,city,name,moderation_status,latitude,longitude,availability,created_at,updated_at)
VALUES (1,'medicine','Алматы','Аптечка','pending',43.2,76.9,'available',now(),now()),
       (1,'food','Алматы','Хлеб','rejected',43.2,76.9,'available',now(),now());
INSERT INTO news(title,content,news_type,author_id,created_at,updated_at,is_published) VALUES ('t','c','info',1,now(),now(),true);
"""


def test_previous_release_database_is_converted(app):
    with app.app_context():
        db.session.remove()
        with db.engine.begin() as connection:
            connection.execute(text('DROP SCHEMA public CASCADE; CREATE SCHEMA public;'))
            connection.exec_driver_sql(OLD_SCHEMA.read_text())
            connection.exec_driver_sql(OLD_DATA)
    result = app.test_cli_runner().invoke(args=['prepare-deploy'])
    assert result.exit_code == 0, result.output
    with app.app_context():
        q = lambda sql: db.session.execute(text(sql)).all()
        assert q("SELECT id, status, priority, category::text FROM application WHERE kind = 'need' ORDER BY id") == [
            (1, 'open', 'normal', 'FOOD'), (2, 'open', 'high', 'HEALTH'), (3, 'completed', 'normal', 'HOUSEHOLD'),
            (4, 'pending', 'normal', 'HEALTH'), (5, 'cancelled', 'normal', 'HOUSEHOLD'), (6, 'rejected', 'normal', 'DELIVERY')]
        assert q('SELECT rejection_reason FROM application WHERE id = 6') == [('фейк',)]
        assert q('SELECT application_id, status FROM application_response ORDER BY application_id') == [
            (1, 'accepted'), (3, 'completed'), (5, 'cancelled')]
        assert q('SELECT id, phone, latitude, rating_sum, rating_count FROM "user" ORDER BY id') == [
            (1, '+77001112233', None, 0, 0), (2, None, 43.2, 4, 1)]
        # Active resource ads became offers; the old rows stay for a downgrade.
        assert q('SELECT category, status FROM resources ORDER BY id') == [('health', 'removed'), ('food', 'taken_down')]
        assert q("SELECT kind, status, category::text, description, helpers_needed FROM application WHERE kind = 'offer'") == [
            ('offer', 'open', 'HEALTH', 'Аптечка', 1)]
        assert q('SELECT id, helpers_needed FROM application WHERE id IN (1, 3) ORDER BY id') == [(1, 2), (3, 1)]
        tables = {row[0] for row in q("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")}
        assert not tables & {'news', 'capabilities', 'contributions', 'triage_rules', 'resource_confirmations'}
        assert q('SELECT version_num FROM alembic_version') == [('20261204_category_other',)]
    # The converted data works through the new API.
    client = app.test_client()
    assert client.get('/api/applications').json['total'] == 3
    assert client.get('/api/applications?kind=offer').json['items'][0]['description'] == 'Аптечка'


def test_unified_ads_migration_downgrades(app):
    test_previous_release_database_is_converted(app)
    from flask_migrate import downgrade, upgrade
    with app.app_context():
        db.session.remove()
        downgrade(revision='20261201_simplified')
        q = lambda sql: db.session.execute(text(sql)).all()
        assert q('SELECT category, status FROM resources ORDER BY id') == [('health', 'active'), ('food', 'taken_down')]
        assert q('SELECT count(*) FROM application') == [(6,)]
        db.session.remove()
        upgrade()
        assert q("SELECT count(*) FROM application WHERE kind = 'offer'") == [(1,)]
