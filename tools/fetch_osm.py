"""OSM 원본(API /map 타일)과 고도 타일(AWS Terrarium z15)을 받는다.
python3 tools/fetch_osm.py      → data/raw/osm/t*.osm, data/raw/campus.osm, data/raw/dem/*.png
overpass는 연결이 자주 끊겨서 api.openstreetmap.org를 작은 타일로 나눠 받는다."""
import urllib.request, time, os, math, json, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CFG = json.load(open(os.path.join(ROOT, 'tools', 'site.json')))
W, S, E, N = CFG['bbox']
NX, NY = CFG.get('tiles', [3, 3])
UA = {'User-Agent': 'CampusRPG-builder/0.1 (educational open-source game)'}
RAW = os.path.join(ROOT, 'data', 'raw')
os.makedirs(os.path.join(RAW, 'osm'), exist_ok=True); os.makedirs(os.path.join(RAW, 'dem'), exist_ok=True)

def get(u, fn):
    if os.path.exists(fn) and os.path.getsize(fn) > 500: return
    for i in range(5):
        try:
            r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=120).read()
            open(fn, 'wb').write(r); print('ok', os.path.relpath(fn, ROOT), len(r)); return
        except Exception as e:
            print('retry', fn, e); time.sleep(3 * (i + 1))
    sys.exit('failed ' + u)

for i in range(NX):
    for j in range(NY):
        w = W + (E - W) * i / NX; e = W + (E - W) * (i + 1) / NX
        s = S + (N - S) * j / NY; n = S + (N - S) * (j + 1) / NY
        get(f'https://api.openstreetmap.org/api/0.6/map?bbox={w:.5f},{s:.5f},{e:.5f},{n:.5f}', os.path.join(RAW, 'osm', f't{i}{j}.osm'))
        time.sleep(1)
if CFG.get('campus_relation'):
    get(f"https://api.openstreetmap.org/api/0.6/relation/{CFG['campus_relation']}/full", os.path.join(RAW, 'campus.osm'))
elif CFG.get('campus_way'):
    get(f"https://api.openstreetmap.org/api/0.6/way/{CFG['campus_way']}/full", os.path.join(RAW, 'campus.osm'))

Z = 15
def tile(lon, lat):
    n = 2 ** Z
    return int((lon + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
x0, y0 = tile(W, N); x1, y1 = tile(E, S)
for x in range(x0, x1 + 1):
    for y in range(y0, y1 + 1):
        get(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png', os.path.join(RAW, 'dem', f'{Z}-{x}-{y}.png'))
