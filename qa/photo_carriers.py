"""Create temporary ads that carry photos (media rows are then moved to seed ads)."""
import json, os, uuid, requests
BASE = 'https://asar-one.vercel.app'
PW = os.environ['ASAR_PW']
PLAN = [  # (account, seed ad id, files)
    ('qa.helper.asar@example.com', 51, ['img/dog_0.jpg']),
    ('qa.helper.asar@example.com', 50, ['img/potato_1.jpg', 'img/jars_5.jpg']),
    ('qa.admin.asar@example.com', 47, ['img/tools_0.jpg']),
    ('qa.admin.asar@example.com', 49, ['img/boxes_1.jpg', 'img/boxes_0.jpg']),
]
out = []
for email, seed, files in PLAN:
    s = requests.Session(); s.headers['Origin'] = BASE
    assert s.post(BASE + '/api/auth/login', json=dict(email=email, password=PW)).ok
    data = dict(kind='offer', category='other', description='Временное объявление для переноса фото.',
                latitude='51.1282', longitude='71.4304', client_token=uuid.uuid4().hex)
    r = s.post(BASE + '/api/applications', data=data,
               files=[('photos', (os.path.basename(f), open(f, 'rb'), 'image/jpeg')) for f in files], timeout=180)
    out.append(dict(seed=seed, carrier=r.json().get('id'), status=r.status_code, err=r.text[:200] if not r.ok else ''))
print(json.dumps(out))
