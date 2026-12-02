"""ASAR prod flow check. Usage: python3 flow.py <phase>  (accounts | seed | flow | cleanup)"""
import json, sys, time, uuid, os
import requests

BASE = 'https://asar-one.vercel.app'
STATE = 'state.json'
PW = os.environ['ASAR_PW']
st = json.load(open(STATE)) if os.path.exists(STATE) else {}
results = st.setdefault('results', [])


def save():
    json.dump(st, open(STATE, 'w'), ensure_ascii=False, indent=1)


def sess(email=None):
    s = requests.Session()
    s.headers['Origin'] = BASE
    if email:
        r = s.post(BASE + '/api/auth/login', json=dict(email=email, password=PW), timeout=60)
        assert r.ok, (email, r.status_code, r.text[:200])
    return s


def check(name, cond, detail=''):
    results.append(dict(name=name, ok=bool(cond), detail=str(detail)[:400]))
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else '  -> ' + str(detail)[:400]), flush=True)
    save()
    return cond


def signup(email, first, last=None, phone=None):
    s = requests.Session(); s.headers['Origin'] = BASE
    for _ in range(5):
        r = s.post(BASE + '/api/auth/signup', json=dict(email=email, firstName=first, password1=PW, password2=PW), timeout=60)
        if r.status_code != 429:
            break
        time.sleep(int(r.headers.get('Retry-After', 30)) + 1)
    if r.status_code == 400 and 'существует' in r.text:
        s = sess(email)
    else:
        assert r.ok, (email, r.status_code, r.text[:300])
    data = {'first_name': first}
    if last: data['last_name'] = last
    if phone: data['phone'] = phone
    data['city'] = 'Алматы'
    r = s.post(BASE + '/api/profile', json=data, timeout=60)
    assert r.ok, r.text[:300]
    return r.json()['user']['id']


SEED_USERS = [
    ('aigerim.saparova@example.com', 'Айгерим', 'Сапарова'),
    ('erlan.zhumabekov@example.com', 'Ерлан', 'Жумабеков'),
    ('dinara.akhmetova@example.com', 'Динара', 'Ахметова'),
    ('timur.kassymov@example.com', 'Тимур', 'Касымов'),
    ('saule.nurlanova@example.com', 'Сауле', 'Нурланова'),
    ('assel.bekova@example.com', 'Асель', 'Бекова'),
    ('nurlan.abenov@example.com', 'Нурлан', 'Абенов'),
    ('madina.ospanova@example.com', 'Мадина', 'Оспанова'),
]
QA = {
    'admin': ('qa.admin.asar@example.com', 'QA Админ'),
    'author': ('qa.author.asar@example.com', 'QA Автор'),
    'helper': ('qa.helper.asar@example.com', 'QA Помощник'),
    'helper2': ('qa.helper2.asar@example.com', 'QA Помощник Два'),
}

SEED_ADS = [
    dict(kind='need', category='food', lat=43.2148, lon=76.8693, helpers=1, urgent=True,
         description='Надо отнести продукты бабушке. Живёт одна в мкр Орбита-1, сама в магазин уже не ходит. '
                     'Список небольшой: хлеб, молоко, крупы, фрукты. Деньги отдам при встрече или переводом. '
                     'Удобно в субботу до обеда.'),
    dict(kind='offer', category='clothing', lat=43.2386, lon=76.8762,
         description='Отдам бесплатно детскую зимнюю одежду на мальчика 5–7 лет: пуховик, два комбинезона, шапки. '
                     'Всё чистое, в хорошем состоянии. Самовывоз в районе Тастака. Кому надо - пишите.'),
    dict(kind='need', category='delivery', lat=43.2400, lon=76.9046, dest=(43.2275, 76.8575), helpers=1,
         description='Нужна помощь с доставкой. Купила маме лекарства в аптеке на Абая – Розыбакиева, а сама до вечера '
                     'на работе. Нужно забрать один лёгкий пакет и отвезти в мкр Жетысу-2. Желательно сегодня до 19:00. '
                     'Точку встречи можно согласовать в чате.'),
    dict(kind='offer', category='household', lat=43.2220, lon=76.9150,
         description='Могу бесплатно помочь пожилым людям с мелким ремонтом: повесить полку, поменять смеситель или розетку, '
                     'собрать мебель. Свой инструмент есть. По выходным, Бостандыкский и Алмалинский районы.'),
    dict(kind='need', category='health', lat=43.2380, lon=76.9300, helpers=3, urgent=True,
         description='Срочно нужны доноры крови для папы, группа II+ (вторая положительная). Операция завтра утром. '
                     'Сдать кровь нужно в Центре крови на имя пациента до 12:00. Нужно 3 человека, данные пациента '
                     'скину после отклика.'),
    dict(kind='need', category='household', lat=43.2370, lon=76.8290, helpers=3,
         description='Нужны 2–3 человека помочь с переездом в субботу. Вещей немного: диван, холодильник и коробки. '
                     '4 этаж без лифта, мкр Аксай-4. Машина будет, нужны только руки. Угощу пиццей :)'),
    dict(kind='offer', category='food', lat=43.2337, lon=76.9545,
         description='Отдам продукты: 5 кг картошки, 3 кг лука и несколько банок домашних закаток (огурцы, лечо). '
                     'Уезжаем надолго, жалко выбрасывать. Самовывоз, мкр Самал-2, вечером после 18:00.'),
    dict(kind='need', category='other', lat=43.2600, lon=76.9700, helpers=5,
         description='Потерялась собака — рыжий корги, отзывается на «Бублик», в красном ошейнике. Убежал вчера вечером '
                     'возле парка Горького. Нужна помощь с поисками и расклейкой объявлений в районе Медеуского. '
                     'Если видели — напишите, пожалуйста!'),
]
# The urgent food one is a typo guard: only the blood donors and the lost dog are urgent.
SEED_ADS[0]['urgent'] = False
SEED_ADS[7]['urgent'] = True

ASTANA = (51.1282, 71.4304)


def create(s, kind, category, description, lat, lon, helpers=1, urgent=False, dest=None, photo=None):
    data = dict(kind=kind, category=category, description=description, latitude=str(lat), longitude=str(lon),
                helpers_needed=str(helpers), urgent='false', client_token=uuid.uuid4().hex)
    # urgent is applied later via SQL for seeds; for QA we pass it through
    if urgent == 'api':
        data['urgent'] = 'true'
    if dest:
        data['dest_latitude'], data['dest_longitude'] = str(dest[0]), str(dest[1])
    files = [('photos', ('p.jpg', photo, 'image/jpeg'))] if photo else None
    return s.post(BASE + '/api/applications', data=data, files=files, timeout=120)


def phase_accounts():
    st['seed_users'] = {e: signup(e, f, l) for e, f, l in SEED_USERS}
    st['qa'] = {k: signup(e, n) for k, (e, n) in QA.items()}
    print(json.dumps({'seed': st['seed_users'], 'qa': st['qa']}))
    save()


def phase_seed():
    ids = []
    for (email, _, _), ad in zip(SEED_USERS, SEED_ADS):
        s = sess(email)
        r = create(s, ad['kind'], ad['category'], ad['description'], ad['lat'], ad['lon'], ad.get('helpers', 1),
                   dest=ad.get('dest'))
        assert r.status_code == 201, (email, r.status_code, r.text[:300])
        ids.append(dict(id=r.json()['id'], urgent=bool(ad.get('urgent'))))
    st['seed_ads'] = ids
    print(json.dumps(ids))
    save()


def j(r):
    try:
        return r.json()
    except Exception:
        return {'raw': r.text[:300]}


def phase_flow():
    A, H, H2, M = (sess(QA[k][0]) for k in ('author', 'helper', 'helper2', 'admin'))
    guest = requests.Session(); guest.headers['Origin'] = BASE
    # --- auth
    r = guest.post(BASE + '/api/auth/login', json=dict(email=QA['author'][0], password='wrong-pass-123'))
    check('auth: неверный пароль -> 401', r.status_code == 401, r.status_code)
    r = guest.post(BASE + '/api/auth/signup', json=dict(email=QA['author'][0], firstName='X', password1=PW, password2=PW))
    check('auth: повторная регистрация того же email -> 400', r.status_code == 400, r.text[:200])
    r = guest.get(BASE + '/api/auth/session')
    check('auth: сессия гостя -> 401', r.status_code == 401, r.status_code)
    r = A.get(BASE + '/api/auth/session')
    check('auth: сессия автора', r.ok and r.json()['user']['email'] == QA['author'][0], r.text[:200])
    # --- profile
    r = A.post(BASE + '/api/profile', json=dict(first_name='QA Автор', last_name='Проверка', phone='8 700 000 00 01', city='Алматы'))
    check('профиль: редактирование имени/телефона/города', r.ok and r.json()['user']['phone'] == '+77000000001', r.text[:200])
    r = A.post(BASE + '/api/profile', json=dict(phone='123'))
    check('профиль: неверный телефон -> 400', r.status_code == 400, r.status_code)
    r = H.post(BASE + '/api/profile', json=dict(phone='+7 700 000 00 02'))
    r = A.put(BASE + '/api/profile/location', json=dict(latitude=ASTANA[0] + 0.5, longitude=ASTANA[1] + 0.5))
    check('профиль: сохранить точку для уведомлений', r.ok and r.json()['user']['has_location'], r.text[:200])
    r = A.delete(BASE + '/api/profile/location')
    check('профиль: удалить точку', r.ok and not r.json()['user']['has_location'], r.text[:200])
    r = H.get(BASE + f"/api/users/{st['qa']['author']}")
    check('профиль: публичный профиль другого пользователя', r.ok and 'reviews' in r.json(), r.text[:200])
    r = guest.get(BASE + f"/api/users/{st['qa']['author']}")
    check('профиль: публичный профиль гостю закрыт (401)', r.status_code == 401, r.status_code)

    # --- need with two helpers
    lat, lon = ASTANA
    r = create(A, 'need', 'food', 'Проверка: нужно помочь донести продукты до квартиры, 3 этаж.', lat, lon, helpers=2)
    check('заявка: создание -> pending', r.status_code == 201 and r.json()['status'] == 'pending', r.text[:300])
    need = r.json()['public_id']
    r = H.get(BASE + f'/api/applications/{need}')
    check('заявка: до модерации не видна другим (404)', r.status_code == 404, r.status_code)
    r = M.get(BASE + '/api/admin/counts')
    check('админ: счётчик очереди', r.ok and r.json()['pending'] >= 1, r.text[:200])
    r = M.get(BASE + '/api/admin/applications?status=queue')
    check('админ: заявка в очереди модерации', r.ok and any(i['public_id'] == need for i in r.json()['items']), r.text[:200])
    r = H.post(BASE + f'/api/admin/applications/{need}/approve')
    check('админ: не-модератор не может одобрить (403/404)', r.status_code in (403, 404), r.status_code)
    r = M.post(BASE + f'/api/admin/applications/{need}/approve')
    check('админ: одобрить -> open', r.ok and r.json()['application']['status'] == 'open', r.text[:300])
    r = guest.get(BASE + '/api/applications?city=Астана')
    items = r.json().get('items', []) if r.ok else []
    mine = [i for i in items if i['public_id'] == need]
    check('лента: одобренная заявка видна гостю', bool(mine), r.text[:200])
    if mine:
        check('лента: гость видит примерную точку и без адреса', mine[0]['address'] is None and
              mine[0]['latitude'] == round(lat, 2), mine[0])
    r = guest.get(BASE + f'/api/applications/{need}')
    check('объявление: гость открывает по ссылке', r.ok and r.json()['actions'] == [], r.text[:200])
    r = H.get(BASE + f'/api/applications/{need}')
    check('объявление: помощнику доступно «Откликнуться» и «Пожаловаться»', r.ok and 'respond' in r.json()['actions'] and 'report' in r.json()['actions'], r.json().get('actions'))
    check('объявление: помощник не видит телефон автора до принятия', 'author_contact' not in r.json(), r.json().get('author_contact'))
    r = A.post(BASE + f'/api/applications/{need}/respond')
    check('отклик: на своё объявление нельзя', r.status_code in (403, 409), r.status_code)
    r = H.post(BASE + f'/api/applications/{need}/respond')
    check('отклик: помощник откликнулся', r.ok, r.text[:200])
    r = H.post(BASE + f'/api/applications/{need}/respond')
    check('отклик: повторный отклик -> 409', r.status_code == 409, r.status_code)
    r = H2.post(BASE + f'/api/applications/{need}/respond')
    check('отклик: второй помощник откликнулся', r.ok, r.text[:200])
    r = A.get(BASE + '/api/notifications')
    check('уведомления: автор получил «Новый отклик»', r.ok and any(n['notification_type'] == 'new_response' for n in r.json()['notifications']), r.text[:200])
    d = A.get(BASE + f'/api/applications/{need}').json()
    resp = {x['responder']['id']: x for x in d['responses']}
    h1, h2 = resp[st['qa']['helper']]['id'], resp[st['qa']['helper2']]['id']
    check('отклики: телефон помощника скрыт до принятия', 'phone' not in resp[st['qa']['helper']]['responder'], resp[st['qa']['helper']])
    r = A.post(BASE + f'/api/applications/{need}/responses/{h1}/accept')
    a = r.json().get('application', {})
    check('отклик: принять первого помощника', r.ok and a.get('accepted_count') == 1 and a['status'] == 'open', r.text[:300])
    r = H.get(BASE + f'/api/applications/{need}')
    check('контакты: принятый помощник видит телефон автора', r.json().get('author_contact', {}).get('phone') == '+77000000001', r.json().get('author_contact'))
    r = A.post(BASE + f'/api/applications/{need}/helpers', json=dict(helpers_needed=0))
    check('кол-во помощников: 0 -> 400/409', r.status_code in (400, 409), r.status_code)
    r = A.post(BASE + f'/api/applications/{need}/responses/{h2}/accept')
    a = r.json().get('application', {})
    check('набор: после второго принятого набор закрывается сам (in_progress)', r.ok and a.get('status') == 'in_progress', r.text[:300])
    r = guest.get(BASE + '/api/applications?city=Астана')
    check('лента: заявка в работе пропала из ленты', not any(i['public_id'] == need for i in r.json()['items']))
    r = H2.post(BASE + f'/api/applications/{need}/responses/{h2}/withdraw')
    check('отклик: принятый помощник отказался', r.ok and r.json()['application']['status'] == 'in_progress', r.text[:300])
    r = A.post(BASE + f'/api/applications/{need}/reopen')
    check('набор: возобновить набор -> open', r.ok and r.json()['application']['status'] == 'open', r.text[:300])
    r = A.post(BASE + f'/api/applications/{need}/close-recruitment')
    check('набор: закрыть набор вручную -> in_progress', r.ok and r.json()['application']['status'] == 'in_progress', r.text[:300])
    r = A.post(BASE + f'/api/applications/{need}/confirm')
    check('«Ещё в работе»', r.ok, r.text[:200])
    r = A.post(BASE + f'/api/applications/{need}/complete')
    a = r.json().get('application', {})
    check('завершение: «Отметить помощь полученной» -> completed', r.ok and a.get('status') == 'completed', r.text[:300])
    r = H.post(BASE + f'/api/applications/{need}/responses/{h1}/rate', json=dict(score=5, comment='x'))
    check('оценка: помощник не может оценить автора заявки (403)', r.status_code == 403, r.status_code)
    r = A.post(BASE + f'/api/applications/{need}/responses/{h1}/rate', json=dict(score=5, comment='Спасибо, всё быстро!'))
    check('оценка: автор оценил помощника', r.ok, r.text[:200])
    r = A.post(BASE + f'/api/applications/{need}/responses/{h1}/rate', json=dict(score=4))
    check('оценка: повторная оценка -> 409', r.status_code == 409, r.status_code)
    r = A.post(BASE + f'/api/applications/{need}/responses/{h2}/rate', json=dict(score=5))
    check('оценка: отказавшегося помощника оценить нельзя', r.status_code == 409, r.status_code)
    r = H2.get(BASE + f"/api/users/{st['qa']['helper']}")
    check('рейтинг: отзыв виден в публичном профиле, helped_count=1', r.ok and r.json()['rating_count'] == 1 and r.json()['helped_count'] == 1, r.text[:300])
    r = H.get(BASE + '/api/profile/responses')
    check('профиль: «Мои отклики» показывает завершённый отклик', r.ok and any(x['response']['status'] == 'completed' for x in r.json()['items']), r.text[:200])

    # --- offer
    r = create(A, 'offer', 'clothing', 'Проверка: отдам куртку размер L, самовывоз.', lat, lon)
    offer = r.json()['public_id']
    check('предложение: создание -> pending', r.status_code == 201 and r.json()['status'] == 'pending', r.text[:200])
    M.post(BASE + f'/api/admin/applications/{offer}/approve')
    r = H.post(BASE + f'/api/applications/{offer}/reserve')
    a = r.json().get('application', {})
    check('предложение: «Получить помощь» бронирует сразу (in_progress)', r.ok and a.get('status') == 'in_progress', r.text[:300])
    r = H2.post(BASE + f'/api/applications/{offer}/reserve')
    check('предложение: второй человек не может забронировать (409)', r.status_code == 409, r.status_code)
    mineid = H.get(BASE + f'/api/applications/{offer}').json()['my_response']['id']
    r = H.post(BASE + f'/api/applications/{offer}/responses/{mineid}/withdraw')
    check('предложение: получатель отменил бронь -> снова open', r.ok and r.json()['application']['status'] == 'open', r.text[:300])
    r = H.post(BASE + f'/api/applications/{offer}/reserve')
    check('предложение: повторная бронь после отмены разрешена', r.ok, r.text[:200])
    d = A.get(BASE + f'/api/applications/{offer}').json()
    check('предложение: автор видит телефон получателя', any(x['responder'].get('phone') for x in d['responses'] if x['status'] == 'accepted'), d['responses'])
    r = A.post(BASE + f'/api/applications/{offer}/responses/{mineid}/exclude')
    check('предложение: автор отменил бронь -> open', r.ok and r.json()['application']['status'] == 'open', r.text[:300])
    r = H2.post(BASE + f'/api/applications/{offer}/reserve')
    r = A.post(BASE + f'/api/applications/{offer}/complete')
    check('предложение: «Закрыть объявление» -> completed', r.ok and r.json()['application']['status'] == 'completed', r.text[:300])
    d2 = H2.get(BASE + f'/api/applications/{offer}').json()
    check('предложение: получатель может оценить автора', d2.get('my_response', {}).get('can_rate') is True, d2.get('my_response'))
    r = H2.post(BASE + f"/api/applications/{offer}/responses/{d2['my_response']['id']}/rate", json=dict(score=4, comment='Куртка отличная'))
    check('предложение: получатель оценил автора', r.ok, r.text[:200])

    # --- delivery
    r = create(H, 'need', 'delivery', 'Проверка: отвезти пакет с документами в соседний район.', lat, lon)
    check('доставка: без точки Б -> 400', r.status_code == 400, r.text[:200])
    r = create(H, 'need', 'delivery', 'Проверка: отвезти пакет с документами в соседний район.', lat, lon, dest=(lat + 0.02, lon + 0.02))
    check('доставка: с точками А и Б -> 201', r.status_code == 201, r.text[:200])
    dl = r.json().get('public_id')
    if dl:
        M.post(BASE + f'/api/admin/applications/{dl}/approve')
        g = guest.get(BASE + f'/api/applications/{dl}').json()
        check('доставка: гость не видит точек', g.get('latitude') is None and g.get('destination') is None, g)
        u = H2.get(BASE + f'/api/applications/{dl}').json()
        check('доставка: вошедший видит точку Б', u.get('destination') is not None, u.get('destination'))
        r = H.post(BASE + f'/api/applications/{dl}/cancel')
        check('отмена: автор отменил объявление -> cancelled', r.ok and r.json()['application']['status'] == 'cancelled', r.text[:200])

    # --- urgent + false + report + reject
    r = create(H2, 'need', 'health', 'Проверка: срочно нужен тонометр на час, у бабушки давление.', lat, lon, urgent='api')
    check('срочная: публикуется сразу (open)', r.status_code == 201 and r.json()['status'] == 'open', r.text[:200])
    ur = r.json().get('public_id')
    q = M.get(BASE + '/api/admin/applications?status=queue').json()
    check('срочная: висит в очереди модерации', any(i['public_id'] == ur for i in q['items']))
    r = guest.get(BASE + '/api/applications?city=Астана&urgent=1')
    check('лента: фильтр «Срочные»', any(i['public_id'] == ur for i in r.json()['items']))
    r = H.post(BASE + f'/api/applications/{ur}/report', json=dict(reason='Похоже на спам'))
    check('жалоба: отправлена', r.ok and r.json()['application'].get('reported') is True, r.text[:200])
    r = H.post(BASE + f'/api/applications/{ur}/report', json=dict(reason='Ещё раз'))
    check('жалоба: повторная -> 409', r.status_code == 409, r.status_code)
    r = M.get(BASE + '/api/admin/applications?status=reported')
    check('админ: фильтр «С жалобами»', any(i['public_id'] == ur for i in r.json()['items']))
    r = M.get(BASE + f'/api/applications/{ur}')
    check('админ: жалоба видна в карточке', len(r.json().get('reports', [])) == 1, r.json().get('reports'))
    r = M.get(BASE + '/api/notifications')
    check('уведомления: модератор получил жалобу', any(n['notification_type'] == 'ad_report' for n in r.json()['notifications']))
    r = M.post(BASE + f'/api/admin/applications/{ur}/mark-false', json=dict(reason='Ложный вызов (проверка)'))
    check('админ: пометить как ложную -> rejected', r.ok and r.json()['application']['status'] == 'rejected' and r.json()['application']['is_false_call'], r.text[:200])
    r = M.get(BASE + '/api/admin/users?q=qa.helper2')
    check('админ: в профиле автора засчитан ложный вызов', any(u['false_calls'] == 1 for u in r.json()['items']), r.text[:300])

    r = create(H2, 'offer', 'other', 'Проверка: могу посидеть с котом пару дней.', lat, lon)
    rj = r.json().get('public_id')
    r = M.post(BASE + f'/api/admin/applications/{rj}/reject', json=dict(reason='x'))
    check('админ: отклонить без причины (<3 симв.) -> 400', r.status_code == 400, r.status_code)
    r = M.post(BASE + f'/api/admin/applications/{rj}/reject', json=dict(reason='Недостаточно описания'))
    check('админ: отклонить с причиной', r.ok and r.json()['application']['status'] == 'rejected', r.text[:200])
    n = H2.get(BASE + '/api/notifications').json()
    check('уведомления: автор получил причину отклонения', any('Недостаточно описания' in x['message'] for x in n['notifications']))
    r = H2.post(BASE + '/api/notifications/read-all')
    check('уведомления: прочитать все', r.ok and H2.get(BASE + '/api/notifications').json()['unread_count'] == 0)

    # --- extend / restore (time-shifted via SQL afterwards)
    r = create(A, 'need', 'household', 'Проверка: помочь повесить шторы, нужна стремянка.', lat, lon)
    ext = r.json()['public_id']; st['ext_ad'] = r.json()['id']
    M.post(BASE + f'/api/admin/applications/{ext}/approve')
    d = A.get(BASE + f'/api/applications/{ext}').json()
    check('продление: в первые 48 ч «Продлить» недоступно', 'extend' not in d['actions'], d['actions'])
    r = create(H, 'offer', 'household', 'Проверка: отдам стремянку, самовывоз.', lat, lon)
    st['hid_ad'] = r.json()['id']; st['hid_pub'] = r.json()['public_id']
    M.post(BASE + f"/api/admin/applications/{st['hid_pub']}/approve")
    st['ext_pub'] = ext

    # --- telegram link
    r = A.post(BASE + '/api/telegram/link')
    check('Telegram: ссылка на привязку бота выдаётся', r.ok and 't.me/' in r.json().get('bot_url', ''), r.text[:200])
    r = guest.get(BASE + '/api/telegram-bot-info')
    check('Telegram: информация о боте', r.ok, r.text[:200])
    save()


def phase_flow2():
    """After SQL shifted ext_ad's confirmed_at back 50h and set hid_ad hidden."""
    A, H, H2, M = (sess(QA[k][0]) for k in ('author', 'helper', 'helper2', 'admin'))
    d = A.get(BASE + f"/api/applications/{st['ext_pub']}").json()
    check('продление: в последние 24 ч доступно «Продлить»', 'extend' in d['actions'], d['actions'])
    r = A.post(BASE + f"/api/applications/{st['ext_pub']}/extend")
    ok = r.ok and r.json()['application']['expires_at']
    check('продление: «Продлить» сбрасывает срок на 72 ч', bool(ok), r.text[:200])
    p = H.get(BASE + '/api/profile/applications').json()['items']
    hid = [x for x in p if x['id'] == st['hid_ad']]
    check('скрытое: в профиле помечено как скрытое и можно «Активировать»', hid and hid[0]['hidden'] and 'restore' in hid[0]['actions'], hid[:1])
    r = M.get(BASE + '/api/admin/applications?status=hidden')
    check('админ: фильтр «Скрытые»', any(i['id'] == st['hid_ad'] for i in r.json()['items']))
    r = H.post(BASE + f"/api/applications/{st['hid_pub']}/restore")
    check('скрытое: «Активировать» возвращает в ленту', r.ok and not r.json()['application']['hidden'], r.text[:200])

    # --- admin users: block / unblock / moderator / delete
    hid2 = st['qa']['helper2']
    r = M.get(BASE + '/api/admin/users?q=qa.')
    check('админ: поиск пользователей', r.ok and len(r.json()['items']) >= 4, r.text[:200])
    r = M.post(BASE + f'/api/admin/users/{hid2}/block', json=dict(reason='Спам (проверка)', days=1))
    check('админ: блок на 1 день', r.ok and r.json()['is_blocked'], r.text[:200])
    s = H2.get(BASE + '/api/auth/session').json()['user']
    check('блок: в сессии виден блок (для баннера)', bool(s.get('blocked')), s.get('blocked'))
    r = create(H2, 'need', 'food', 'Проверка блокировки: создать заявку нельзя.', 51.1282, 71.4304)
    check('блок: заблокированный не может создать объявление (403)', r.status_code == 403, r.status_code)
    r = H2.post(BASE + f"/api/applications/{st['ext_pub']}/respond")
    check('блок: заблокированный не может откликнуться (403)', r.status_code == 403, r.status_code)
    r = M.post(BASE + f'/api/admin/users/{hid2}/unblock')
    check('админ: разблокировать', r.ok and not r.json()['is_blocked'], r.text[:200])
    r = M.post(BASE + f'/api/admin/users/{hid2}/moderator', json=dict(enabled=True))
    check('админ: выдать права модератора', r.ok and r.json()['isAdmin'], r.text[:200])
    r = H2.get(BASE + '/api/admin/counts')
    check('модератор: получил доступ к админке', r.ok, r.status_code)
    r = H2.post(BASE + f"/api/admin/users/{st['qa']['helper']}/block", json=dict(reason='тест', days=1))
    check('модератор: не может блокировать (только администратор) 403', r.status_code == 403, r.status_code)
    M.post(BASE + f'/api/admin/users/{hid2}/moderator', json=dict(enabled=False))
    r = M.post(BASE + f'/api/admin/users/{hid2}/delete', json=dict(confirm='wrong@example.com'))
    check('удаление: неверный email подтверждения -> 400', r.status_code == 400, r.status_code)
    save()


def phase_cleanup():
    M = sess(QA['admin'][0])
    for key in ('author', 'helper', 'helper2'):
        uid = st['qa'][key]
        r = M.post(BASE + f'/api/admin/users/{uid}/delete', json=dict(confirm=QA[key][0]))
        check(f'удаление пользователя {key} со всеми данными', r.ok, r.text[:300])
    save()


if __name__ == '__main__':
    {'accounts': phase_accounts, 'seed': phase_seed, 'flow': phase_flow, 'flow2': phase_flow2,
     'cleanup': phase_cleanup}[sys.argv[1]]()
