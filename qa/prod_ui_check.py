"""UI smoke check on prod: screenshots + console errors. Usage: python3 prod_ui_check.py"""
import json, os, re
from playwright.sync_api import sync_playwright

BASE = 'https://asar-one.vercel.app'
PW = os.environ['ASAR_PW']
OUT = 'shots'
os.makedirs(OUT, exist_ok=True)
report = []


def watch(page, tag):
    def on_console(msg):
        if msg.type == 'error':
            report.append(dict(page=tag, kind='console', text=msg.text[:300]))
    def on_response(resp):
        if resp.status >= 400 and 'tile.openstreetmap' not in resp.url:
            report.append(dict(page=tag, kind='http', text=f'{resp.status} {resp.url[:200]}'))
    page.on('console', on_console)
    page.on('pageerror', lambda e: report.append(dict(page=tag, kind='pageerror', text=str(e)[:300])))
    page.on('response', on_response)


def shot(page, name):
    page.wait_for_timeout(1500)
    page.screenshot(path=f'{OUT}/{name}.png', full_page=False)


def login(ctx, email):
    r = ctx.request.post(BASE + '/api/auth/login', data=json.dumps(dict(email=email, password=PW)),
                         headers={'Content-Type': 'application/json', 'Origin': BASE})
    assert r.ok, r.text()


def run(viewport, suffix, email, admin=False):
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport=viewport, locale='ru-RU', geolocation={'latitude': 43.238, 'longitude': 76.945},
                            permissions=['geolocation'])
        page = ctx.new_page()
        watch(page, 'guest' + suffix)
        page.goto(BASE + '/', wait_until='networkidle'); shot(page, f'01-home-guest{suffix}')
        try:
            page.get_by_role('button', name='О проекте').click(); shot(page, f'02-about{suffix}')
            page.keyboard.press('Escape')
        except Exception as e:
            report.append(dict(page='about' + suffix, kind='step', text=str(e)[:200]))
        page.goto(BASE + '/login', wait_until='networkidle'); shot(page, f'03-login{suffix}')
        page.goto(BASE + '/sign-up', wait_until='networkidle'); shot(page, f'04-signup{suffix}')
        login(ctx, email)
        page.goto(BASE + '/', wait_until='networkidle'); shot(page, f'05-home-user{suffix}')
        ads = page.request.get(BASE + '/api/applications?city=all').json()['items']
        if ads:
            page.goto(BASE + '/?ad=' + ads[0]['public_id'], wait_until='networkidle'); shot(page, f'06-ad-open{suffix}')
            delivery = [a for a in ads if a['category'] == 'delivery']
            if delivery:
                page.goto(BASE + '/?ad=' + delivery[0]['public_id'], wait_until='networkidle'); shot(page, f'07-ad-delivery{suffix}')
            page.goto(BASE + f"/users/{ads[0]['creator']['id']}", wait_until='networkidle'); shot(page, f'08-public-profile{suffix}')
        # map view toggle (best effort)
        page.goto(BASE + '/', wait_until='networkidle')
        for name in ('Карта', 'На карте'):
            loc = page.get_by_role('button', name=re.compile(name))
            if loc.count():
                try:
                    loc.first.click(); shot(page, f'09-map{suffix}'); break
                except Exception as e:
                    report.append(dict(page='map' + suffix, kind='step', text=str(e)[:200]))
        # create wizard first steps
        page.goto(BASE + '/?create=1', wait_until='networkidle'); shot(page, f'10-create-kind{suffix}')
        try:
            page.get_by_text('Нужна помощь', exact=False).first.click(); shot(page, f'11-create-step1{suffix}')
            page.get_by_role('button', name='Далее').click(); shot(page, f'12-create-validation{suffix}')
        except Exception as e:
            report.append(dict(page='create' + suffix, kind='step', text=str(e)[:200]))
        for path, name in (('/profile', '13-profile'), ('/notifications', '14-notifications')):
            page.goto(BASE + path, wait_until='networkidle'); shot(page, name + suffix)
        if admin:
            for path, name in (('/admin', '15-admin'), ('/admin/applications', '16-admin-apps'), ('/admin/users', '17-admin-users')):
                page.goto(BASE + path, wait_until='networkidle'); shot(page, name + suffix)
        b.close()


run({'width': 1366, 'height': 860}, '-desktop', 'qa.admin.asar@example.com', admin=True)
run({'width': 390, 'height': 844}, '-mobile', 'qa.author.asar@example.com')
json.dump(report, open('ui_report.json', 'w'), ensure_ascii=False, indent=1)
print(json.dumps(report, ensure_ascii=False, indent=1))
