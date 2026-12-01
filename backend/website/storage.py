"""Store uploads locally during development or in private Supabase Storage."""
import threading
import time
from pathlib import Path
from urllib.parse import quote

import requests
from flask import current_app, redirect, send_from_directory
from werkzeug.exceptions import BadRequest, ServiceUnavailable

from . import db


def _object_path(filename):
    if not filename or '/' in filename or '\\' in filename or filename in ('.', '..'):
        raise BadRequest('Некорректное имя файла')
    bucket = quote(current_app.config['SUPABASE_STORAGE_BUCKET'], safe='')
    return f'{bucket}/{quote(filename, safe="")}'


def _request(method, path, **kwargs):
    key = current_app.config['SUPABASE_SECRET_KEY']
    headers = {'apikey': key, 'Authorization': f'Bearer {key}'}
    headers.update(kwargs.pop('headers', {}))
    try:
        response = requests.request(method,
            current_app.config['SUPABASE_URL'].rstrip('/') + '/storage/v1/' + path,
            headers=headers, timeout=30, **kwargs)
    except requests.RequestException:
        raise ServiceUnavailable('Хранилище файлов временно недоступно') from None
    if not response.ok:
        if method == 'DELETE' and response.status_code == 404:
            return response
        current_app.logger.error('Storage request failed: HTTP %s', response.status_code)
        raise ServiceUnavailable('Не удалось обработать файл в хранилище')
    return response


def save_upload(file, filename, content_type):
    # A rollback removes even an upload whose response was lost in transit.
    db.session.info.setdefault('new_uploads', []).append(filename)
    if current_app.config.get('SUPABASE_URL'):
        _request('POST', 'object/' + _object_path(filename), data=file.stream,
                 headers={'Content-Type': content_type, 'x-upsert': 'false', 'cache-control': 'max-age=31536000'})
    else:
        folder = Path(current_app.config['UPLOAD_FOLDER'])
        folder.mkdir(parents=True, exist_ok=True)
        file.save(folder / filename)


def delete_upload(filename):
    if current_app.config.get('SUPABASE_URL'):
        _request('DELETE', 'object/' + quote(current_app.config['SUPABASE_STORAGE_BUCKET'], safe=''),
                 json={'prefixes': [filename]})
    else:
        _object_path(filename)
        (Path(current_app.config['UPLOAD_FOLDER']) / filename).unlink(missing_ok=True)


# Signed links live an hour; one link is reused for 50 minutes so the browser can cache the photo
# instead of asking Storage for a new signature on every view.
SIGNED_TTL = 3600
REUSE_FOR = 3000
BROWSER_CACHE = 1800
_signed = {}
_signed_lock = threading.Lock()


def _signed_url(filename):
    now = time.monotonic()
    with _signed_lock:
        cached = _signed.get(filename)
        if cached and cached[0] and cached[1] > now:
            return cached[0]
    response = _request('POST', 'object/sign/' + _object_path(filename), json={'expiresIn': SIGNED_TTL})
    signed_path = response.json()['signedURL']
    prefix = '' if signed_path.startswith('/storage/v1/') else '/storage/v1'
    url = current_app.config['SUPABASE_URL'].rstrip('/') + prefix + signed_path
    with _signed_lock:
        if len(_signed) > 5000:
            _signed.clear()
        _signed[filename] = (url, now + REUSE_FOR)
    return url


def upload_exists(filename):
    """Whether a stored file exists (used for previews that older photos do not have)."""
    if not current_app.config.get('SUPABASE_URL'):
        _object_path(filename)
        return (Path(current_app.config['UPLOAD_FOLDER']) / filename).is_file()
    now = time.monotonic()
    with _signed_lock:
        cached = _signed.get(filename)
        if cached and cached[1] > now:
            return cached[0] is not None
    try:
        _signed_url(filename)
        return True
    except ServiceUnavailable:
        with _signed_lock:
            _signed[filename] = (None, now + REUSE_FOR)
        return False


def serve_upload(filename):
    if not current_app.config.get('SUPABASE_URL'):
        response = send_from_directory(current_app.config['UPLOAD_FOLDER'], filename, max_age=BROWSER_CACHE)
        response.headers['Cache-Control'] = f'private, max-age={BROWSER_CACHE}'
        return response
    result = redirect(_signed_url(filename))
    result.headers['Cache-Control'] = f'private, max-age={BROWSER_CACHE}'
    return result
