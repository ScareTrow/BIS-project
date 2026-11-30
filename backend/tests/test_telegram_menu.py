"""Help, the Telegram command menu and notice icons stay in step with the code."""
import re
from pathlib import Path
from types import SimpleNamespace

import requests
from aiogram.filters import Command

from backend.telegram_bot.handlers.help import BOT_COMMANDS, HELP_TEXT
from backend.telegram_bot.utils.notifications import EMOJI

WEBSITE = Path(__file__).resolve().parents[1] / 'website'


def registered_commands():
    from backend.telegram_bot.bot import create_dispatcher
    names = set()
    for handler in create_dispatcher().message.handlers:
        for item in handler.filters or []:
            if isinstance(item.callback, Command):
                names.update(str(command) for command in item.callback.commands)
    return names


def test_every_menu_command_has_a_handler_and_is_in_help():
    names = {name for name, _ in BOT_COMMANDS}
    assert names <= registered_commands()
    for name in names:
        assert f'/{name} ' in HELP_TEXT


def test_every_notice_type_has_an_icon():
    source = ''.join((WEBSITE / name).read_text(encoding='utf-8') for name in ('workflow.py', 'admin.py'))
    kinds = set(re.findall(r"'((?:application|response|new|rating|resource)_[a-z_]+)'", source))
    assert kinds, 'notice types were not found'
    assert kinds <= set(EMOJI), kinds - set(EMOJI)


def test_deploy_registers_webhook_and_command_menu(app, monkeypatch):
    calls = []

    def fake_post(url, json=None, timeout=None):
        calls.append((url.rsplit('/', 1)[-1], json))
        return SimpleNamespace(ok=True, json=lambda: {'ok': True})

    monkeypatch.setattr(requests, 'post', fake_post)
    monkeypatch.setenv('RENDER_EXTERNAL_URL', 'https://asar.example')
    app.config.update(TELEGRAM_BOT_TOKEN='100:test', TELEGRAM_WEBHOOK_SECRET='only-telegram')

    result = app.test_cli_runner().invoke(args=['set-telegram-webhook'])
    assert result.exit_code == 0, result.output
    assert [name for name, _ in calls] == ['setWebhook', 'setMyCommands']
    assert calls[1][1]['commands'] == [{'command': n, 'description': d} for n, d in BOT_COMMANDS]


def test_menu_failure_does_not_stop_the_deploy(app, monkeypatch):
    def fake_post(url, json=None, timeout=None):
        if url.endswith('setMyCommands'):
            raise requests.ConnectionError('telegram is down')
        return SimpleNamespace(ok=True, json=lambda: {'ok': True})

    monkeypatch.setattr(requests, 'post', fake_post)
    monkeypatch.setenv('RENDER_EXTERNAL_URL', 'https://asar.example')
    app.config.update(TELEGRAM_BOT_TOKEN='100:test', TELEGRAM_WEBHOOK_SECRET='only-telegram')

    result = app.test_cli_runner().invoke(args=['set-telegram-webhook'])
    assert result.exit_code == 0, result.output
    assert 'Telegram webhook registered.' in result.output
