from flask import Flask, jsonify, request
from flask_sqlalchemy import SQLAlchemy
from flask_cors import CORS
from werkzeug.exceptions import RequestEntityTooLarge
from werkzeug.exceptions import HTTPException
import os
from urllib.parse import quote_plus
from dotenv import load_dotenv
from flask_login import LoginManager
from flask_migrate import Migrate


db = SQLAlchemy()
migrate = Migrate()
load_dotenv()


def create_app(test_config=None):
    import os
    backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    instance_path = os.path.join(backend_dir, 'instance')
    app = Flask(__name__, instance_path=instance_path)

    production = os.getenv('ASAR_ENV') == 'production'
    app.config.update(
        AUTO_CREATE_DATABASE=os.getenv('AUTO_CREATE_DATABASE', str(not production)).lower() == 'true',
        SESSION_COOKIE_SECURE=production,
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE='Lax',
        SUPABASE_URL=os.getenv('SUPABASE_URL', ''),
        SUPABASE_SECRET_KEY=os.getenv('SUPABASE_SECRET_KEY', ''),
        SUPABASE_STORAGE_BUCKET=os.getenv('SUPABASE_STORAGE_BUCKET', 'asar-files'),
        TELEGRAM_BOT_TOKEN=os.getenv('TELEGRAM_BOT_TOKEN', ''),
        TELEGRAM_WEBHOOK_SECRET=os.getenv('TELEGRAM_WEBHOOK_SECRET', ''),
        WEB_APP_URL=os.getenv('WEB_APP_URL', 'http://localhost:3000'),
        GEOCODER_URL=os.getenv('GEOCODER_URL', 'https://nominatim.openstreetmap.org'),
    )
    # No shared fallback: a known default key lets anyone forge session cookies.
    app.config['SECRET_KEY'] = os.getenv('SECRET_KEY') or (test_config or {}).get('SECRET_KEY')
    if not app.config['SECRET_KEY']:
        if production:
            raise ValueError('Set SECRET_KEY (at least 32 characters) for production.')
        import secrets
        app.config['SECRET_KEY'] = secrets.token_hex(32)
        print('SECRET_KEY is not set: using a random key, sessions reset on restart.')
    if production:
        if len(app.config['SECRET_KEY']) < 32:
            raise ValueError('Production SECRET_KEY must contain at least 32 characters.')
        if not all(app.config[name] for name in ('SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'SUPABASE_STORAGE_BUCKET')):
            raise ValueError('Configure private Supabase Storage before deploying.')
        from werkzeug.middleware.proxy_fix import ProxyFix
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)
        app.config['SQLALCHEMY_ENGINE_OPTIONS'] = {
            'pool_pre_ping': True, 'pool_size': 3, 'max_overflow': 2,
            'connect_args': {'sslmode': 'require', 'connect_timeout': 10},
        }
    
    db_user = os.getenv('DB_USER')
    db_password = os.getenv('DB_PASSWORD')
    db_host = os.getenv('DB_HOST', 'localhost')
    db_port = os.getenv('DB_PORT', '5432')
    db_name = os.getenv('DB_NAME', 'asar_db')
    
    if test_config and test_config.get('SQLALCHEMY_DATABASE_URI'):
        app.config['SQLALCHEMY_DATABASE_URI'] = test_config['SQLALCHEMY_DATABASE_URI']
    else:
        if not db_user or not db_password:
            raise ValueError('Set DB_USER and DB_PASSWORD in your local .env file.')
        app.config['SQLALCHEMY_DATABASE_URI'] = (
            f'postgresql+psycopg2://{quote_plus(db_user)}:{quote_plus(db_password)}'
            f'@{db_host}:{db_port}/{db_name}'
        )

    app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
    app.config['UPLOAD_FOLDER'] = os.path.join(app.instance_path, 'uploads')
    app.config['MAX_CONTENT_LENGTH'] = 100 * 1024 * 1024
    
    if test_config:
        app.config.update(test_config)
    os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

    allowed_origins = [app.config['WEB_APP_URL'].rstrip('/')] if production else [
        'http://localhost:3000', 'http://localhost:3001', 'http://127.0.0.1:3000', 'http://127.0.0.1:3001'
    ]
    CORS(app,
         origins=allowed_origins,
         supports_credentials=True,
         allow_headers=['Content-Type', 'Authorization'],
         methods=['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'])
    from .request_protection import register_request_protection
    register_request_protection(app, set(allowed_origins))

    db.init_app(app)
    migrate.init_app(app, db, directory=os.path.join(backend_dir, 'migrations'))

    from .auth import auth
    from .api import api
    from .resources import resources
    from .admin import admin
    from .telegram_link import telegram_link
    from .geocoding import locations
    for blueprint in (auth, api, resources, admin, telegram_link, locations):
        app.register_blueprint(blueprint)
    from .deployment import register_deployment
    register_deployment(app)

    from .models import User

    if app.config.get('AUTO_CREATE_DATABASE', True):
        create_database(app)

    login_manager = LoginManager()
    login_msg = 'Пожалуйста, войдите в систему для доступа'
    login_manager.login_message = login_msg
    login_manager.login_message_category = 'info'
    login_manager.init_app(app)

    @login_manager.unauthorized_handler
    def unauthorized():
        if request.path.startswith('/api/'):
            return jsonify({'error': 'Authentication required'}), 401
        return jsonify({'error': 'Authentication required'}), 401

    @login_manager.user_loader
    def load_user(user_id):
        return db.session.get(User, int(user_id))
    
    @app.errorhandler(RequestEntityTooLarge)
    def handle_request_entity_too_large(e):
        if request.path.startswith('/api/'):
            return jsonify({
                'error': 'Размер загружаемых файлов слишком большой. Пожалуйста, уменьшите размер файлов или загрузите меньше файлов.',
                'max_size': '100 МБ'
            }), 413
        return 'Файл слишком большой', 413

    @app.errorhandler(HTTPException)
    def api_http_error(error):
        if request.path.startswith('/api/'):
            return jsonify(error=error.description), error.code
        return error
    
    return app


def create_database(app):
    """Local convenience: create missing tables. Deployments use migrations."""
    with app.app_context():
        from sqlalchemy import inspect
        existing = set(inspect(db.engine).get_table_names())
        if 'alembic_version' in existing:
            return
        if 'application' in existing:
            columns = {c['name'] for c in inspect(db.engine).get_columns('application')}
            if 'is_resolved' in columns:
                print('Old ASAR schema detected: run  flask --app main:app db upgrade')
                return
        db.create_all()
