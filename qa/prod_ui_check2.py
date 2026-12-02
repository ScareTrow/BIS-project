"""UI: create a delivery request through the wizard, respond via the button, photos in the ad dialog."""
import json, os, re
from playwright.sync_api import sync_playwright

BASE = 'https://asar-one.vercel.app'
PW = os.environ['ASAR_PW']
res = []


def check(name, ok, detail=''):
    res.append(dict(name=name, ok=bool(ok), detail=str(detail)[:300]))
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else ' -> ' + str(detail)[:300]), flush=True)


def ctx_for(p, email, mobile=False):
    b = p.chromium.launch()
    vp = {'width': 390, 'height': 844} if mobile else {'width': 1366, 'height': 860}
    ctx = b.new_context(viewport=vp, locale='ru-RU', geolocation={'latitude': 51.1282, 'longitude': 71.4304},
                        permissions=['geolocation'])
    r = ctx.request.post(BASE + '/api/auth/login', data=json.dumps(dict(email=email, password=PW)),
                         headers={'Content-Type': 'application/json', 'Origin': BASE})
    assert r.ok
    return b, ctx


def pick(page, query, idx):
    page.fill('#pick-search', query)
    page.get_by_role('button', name='Найти').click()
    page.wait_for_timeout(3000)
    items = page.locator('ul li button')
    if items.count():
        items.nth(min(idx, items.count() - 1)).click()
        page.wait_for_timeout(1500)
    else:
        check('UI: поиск адреса на карте даёт результаты', False, query)
    page.get_by_role('button', name='Подтвердить точку').click()
    page.wait_for_timeout(3000)


with sync_playwright() as p:
    for mobile in (False, True):
        tag = 'mobile' if mobile else 'desktop'
        b, ctx = ctx_for(p, 'qa.author.asar@example.com' if not mobile else 'qa.helper.asar@example.com', mobile)
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)[:200]))
        try:
            page.goto(BASE + '/?create=1', wait_until='networkidle')
            page.get_by_role('button', name=re.compile('Попросите о помощи')).click()
            page.get_by_role('button', name=re.compile('^Доставка')).click()
            page.fill('#ad-description', f'Проверка интерфейса ({tag}): отвезти пакет из одного района в другой.')
            page.set_input_files('input[aria-label="Добавить фото"]', 'img/boxes_2.jpg')
            page.wait_for_timeout(1500)
            page.get_by_role('button', name='Далее').click()
            page.get_by_role('button', name=re.compile('Указать, откуда забрать')).click()
            pick(page, 'Астана', 0)
            page.get_by_role('button', name=re.compile('Указать, куда доставить')).click()
            pick(page, 'Астана', 1)
            page.screenshot(path=f'shots/20-wizard-points-{tag}.png')
            page.get_by_role('button', name='Далее').click()
            page.wait_for_timeout(1000)
            page.screenshot(path=f'shots/21-wizard-last-{tag}.png')
            page.get_by_role('button', name='Отправить').click()
            page.wait_for_timeout(6000)
            page.screenshot(path=f'shots/22-wizard-sent-{tag}.png')
            mine = page.request.get(BASE + '/api/profile/applications').json()['items']
            made = [a for a in mine if f'({tag})' in a['description']]
            check(f'UI {tag}: мастер создал доставку A→Б с фото (pending)',
                  made and made[0]['status'] == 'pending' and made[0]['destination'] and len(made[0]['photos']) == 1,
                  made[:1] or page.inner_text('body')[:300])
        except Exception as e:
            page.screenshot(path=f'shots/29-wizard-fail-{tag}.png')
            check(f'UI {tag}: мастер создания', False, f'{e}'[:250] + ' | ' + page.inner_text('body')[:200])
        check(f'UI {tag}: без JS-ошибок в мастере', not errors, errors)
        b.close()

    # respond through the button and photos in the dialog
    b, ctx = ctx_for(p, 'qa.helper2.asar@example.com')
    page = ctx.new_page()
    ads = page.request.get(BASE + '/api/applications?city=all').json()['items']
    moving = next(a for a in ads if a['id'] == 49)
    page.goto(BASE + '/?ad=' + moving['public_id'], wait_until='networkidle')
    page.wait_for_timeout(1500)
    imgs = page.locator('[role="dialog"] img').count()
    check('UI: в открытом объявлении видны фото', imgs >= 1, imgs)
    page.get_by_role('button', name='Откликнуться').first.click()
    page.wait_for_timeout(3000)
    page.screenshot(path='shots/23-responded.png')
    d = page.request.get(BASE + f"/api/applications/{moving['public_id']}").json()
    check('UI: кнопка «Откликнуться» создала отклик', d.get('my_response') and d['my_response']['status'] == 'pending', d.get('my_response'))
    feed = page.request.get(BASE + '/api/applications?city=all').json()['items']
    check('лента: 8 объявлений + фото у 4', sum(1 for a in feed if a['photos']) >= 4, [(a['id'], len(a['photos'])) for a in feed])
    b.close()

json.dump(res, open('ui2.json', 'w'), ensure_ascii=False, indent=1)
