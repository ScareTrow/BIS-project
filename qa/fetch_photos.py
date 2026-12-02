"""Find CC-licensed photos on Wikimedia Commons and download 1024px versions."""
import json, sys, requests
H = {'User-Agent': 'asar-qa-photo-fetch/1.0'}
QUERIES = {
    'clothing': 'children winter jacket clothes',
    'food': 'potatoes onions sack',
    'dog': 'Pembroke Welsh Corgi red',
    'moving': 'moving boxes cardboard apartment',
    'jars': 'pickled cucumbers jars',
    'tools': 'tool box hand tools',
}
out = {}
for key, q in QUERIES.items():
    r = requests.get('https://commons.wikimedia.org/w/api.php', headers=H, timeout=30, params=dict(
        action='query', generator='search', gsrsearch=f'filetype:bitmap {q}', gsrnamespace=6, gsrlimit=8,
        prop='imageinfo', iiprop='url|extmetadata|size', iiurlwidth=1024, format='json'))
    pages = sorted(r.json().get('query', {}).get('pages', {}).values(), key=lambda p: p.get('index', 99))
    out[key] = []
    for i, p in enumerate(pages[:6]):
        info = p['imageinfo'][0]
        lic = info.get('extmetadata', {}).get('LicenseShortName', {}).get('value', '')
        url = info.get('thumburl') or info['url']
        fn = f'img/{key}_{i}.jpg'
        img = requests.get(url, headers=H, timeout=60)
        open(fn, 'wb').write(img.content)
        out[key].append(dict(file=fn, title=p['title'], license=lic, w=info.get('width'), h=info.get('height')))
json.dump(out, open('img/index.json', 'w'), ensure_ascii=False, indent=1)
print(json.dumps(out, ensure_ascii=False, indent=1))
