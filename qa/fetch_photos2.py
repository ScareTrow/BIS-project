"""Second pass: more queries + contact sheet."""
import json, requests
from PIL import Image, ImageDraw
H = {'User-Agent': 'asar-qa-photo-fetch/1.0'}
Q = {'clothes': 'children clothes pile', 'jacket': 'winter down jacket', 'boxes': 'cardboard boxes moving',
     'potato': 'potatoes in a bag', 'blood': 'blood donation'}
idx = json.load(open('img/index.json'))
for key, q in Q.items():
    r = requests.get('https://commons.wikimedia.org/w/api.php', headers=H, timeout=30, params=dict(
        action='query', generator='search', gsrsearch=f'filetype:bitmap {q}', gsrnamespace=6, gsrlimit=6,
        prop='imageinfo', iiprop='url|extmetadata', iiurlwidth=1024, format='json'))
    pages = sorted(r.json().get('query', {}).get('pages', {}).values(), key=lambda p: p.get('index', 99))
    idx[key] = []
    for i, p in enumerate(pages[:6]):
        info = p['imageinfo'][0]
        fn = f'img/{key}_{i}.jpg'
        open(fn, 'wb').write(requests.get(info.get('thumburl') or info['url'], headers=H, timeout=60).content)
        idx[key].append(dict(file=fn, title=p['title'],
                             license=info.get('extmetadata', {}).get('LicenseShortName', {}).get('value', '')))
json.dump(idx, open('img/index.json', 'w'), ensure_ascii=False, indent=1)
keys = ['dog', 'jars', 'tools', 'moving', 'clothes', 'jacket', 'boxes', 'potato', 'food', 'clothing', 'blood']
rows = [k for k in keys if k in idx]
W = 160
sheet = Image.new('RGB', (W * 6, W * len(rows)), 'white')
d = ImageDraw.Draw(sheet)
for y, k in enumerate(rows):
    for x, item in enumerate(idx[k][:6]):
        try:
            im = Image.open(item['file']).convert('RGB'); im.thumbnail((W - 4, W - 16))
            sheet.paste(im, (x * W + 2, y * W + 14))
        except Exception:
            pass
        d.text((x * W + 2, y * W), f'{k}_{x}', fill='red')
sheet.save('img/sheet.jpg', quality=60)
print(rows)
