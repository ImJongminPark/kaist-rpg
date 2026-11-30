"""data/raw 의 OSM과 고도 타일로 게임 지도 campus.json 을 만든다.
python3 tools/build_campus.py   (먼저 tools/fetch_osm.py)

좌표: 원점(site.json origin) 기준 미터, x = 동쪽(+), z = 남쪽(+). 높이는 해발 m(게임은 BASE를 빼서 쓴다).
출력 스키마는 관악 RPG(gwanak-rpg)의 campus.json 과 같다:
  origin [lon,lat], bounds [x0,z0,x1,z1], hm {n, v[n*n] 북서→동쪽, 줄은 남쪽으로},
  b 건물 [{n 이름, en 영어, d 건물 번호(E3, N1), fl 층, h 높이m, hs 높이 출처, p 바닥 다각형, c 중심, k 종류, in 캠퍼스 안?, mat, col, rcol}],
  r 길 [{t highway, n, p, tu 터널}], a 면 [{t, n, p}], poi [{t, n, en, c}], campus [다각형...], attr 출처 표기."""
import json, math, re, glob, os, collections
import xml.etree.ElementTree as ET
from PIL import Image
import numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'data', 'raw')
CFG = json.load(open(os.path.join(ROOT, 'tools', 'site.json')))
LON0, LAT0 = CFG['origin']; W, S, E, N = CFG['bbox']
KX = 111320 * math.cos(math.radians(LAT0)); KY = 110574
def P(lon, lat): return [round((lon - LON0) * KX, 1), round(-(lat - LAT0) * KY, 1)]

nodes = {}; ways = {}; rels = {}
for fn in sorted(glob.glob(os.path.join(RAW, 'osm', 't*.osm'))) + glob.glob(os.path.join(RAW, 'campus.osm')):
    r = ET.parse(fn).getroot()
    for n in r.iter('node'):
        nodes[n.get('id')] = (float(n.get('lon')), float(n.get('lat')), {t.get('k'): t.get('v') for t in n.findall('tag')})
    for w in r.iter('way'):
        ways[w.get('id')] = ([nd.get('ref') for nd in w.findall('nd')], {t.get('k'): t.get('v') for t in w.findall('tag')})
    for rl in r.iter('relation'):
        rels[rl.get('id')] = ([(m.get('type'), m.get('ref'), m.get('role')) for m in rl.findall('member')], {t.get('k'): t.get('v') for t in rl.findall('tag')})
print('osm', len(nodes), len(ways), len(rels))
def coords(ids): return [nodes[i][:2] for i in ids if i in nodes]
def rings(rel):
    segs = [ways[ref][0][:] for t, ref, role in rel[0] if t == 'way' and role in ('outer', '') and ref in ways]
    out = []
    while segs:
        cur = segs.pop(0); changed = True
        while cur[0] != cur[-1] and changed:
            changed = False
            for i, s in enumerate(segs):
                if s[0] == cur[-1]: cur += s[1:]; segs.pop(i); changed = True; break
                if s[-1] == cur[-1]: cur += s[::-1][1:]; segs.pop(i); changed = True; break
                if s[-1] == cur[0]: cur = s + cur[1:]; segs.pop(i); changed = True; break
                if s[0] == cur[0]: cur = s[::-1] + cur[1:]; segs.pop(i); changed = True; break
        if len(cur) > 3: out.append(cur)
    return out

# ── 고도: Terrarium z15 타일을 쌍선형 보간
tiles = {}
for f in glob.glob(os.path.join(RAW, 'dem', '*.png')):
    z, x, y = map(int, re.findall(r'(\d+)-(\d+)-(\d+)', os.path.basename(f))[0])
    a = np.asarray(Image.open(f).convert('RGB')).astype(float)
    tiles[(x, y)] = a[:, :, 0] * 256 + a[:, :, 1] + a[:, :, 2] / 256 - 32768
def elev(lon, lat):
    n = 2 ** 15; fx = (lon + 180) / 360 * n; fy = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    tx, ty = int(fx), int(fy); px = (fx - tx) * 256; py = (fy - ty) * 256
    t = tiles[(tx, ty)]; i, j = min(254, int(py)), min(254, int(px)); u, v = px - int(px), py - int(py)
    return t[i, j] * (1 - u) * (1 - v) + t[i, j + 1] * u * (1 - v) + t[i + 1, j] * (1 - u) * v + t[i + 1, j + 1] * u * v
x0, z0 = P(W, N); x1, z1 = P(E, S)
G = CFG.get('grid', 160)
HA = np.array([[elev(W + (E - W) * c / G, N + (S - N) * r / G) for c in range(G + 1)] for r in range(G + 1)])
# Terrarium 타일에는 가끔 구멍(-100m 같은 튀는 값)이 있다: 3x3 중앙값과 15m 넘게 다르면 중앙값으로
pad = np.pad(HA, 1, mode='edge'); med = np.median(np.stack([pad[i:i + G + 1, j:j + G + 1] for i in range(3) for j in range(3)]), axis=0)
spk = np.abs(HA - med) > 15; HA[spk] = med[spk]; print('dem spikes fixed', int(spk.sum()))
hm = [round(float(v), 1) for v in HA.flatten()]

# ── 캠퍼스 경계
cb = None
if CFG.get('campus_relation') and str(CFG['campus_relation']) in rels:
    cb = [[P(*c) for c in coords(r)] for r in rings(rels[str(CFG['campus_relation'])])]
elif CFG.get('campus_way') and str(CFG['campus_way']) in ways:
    cb = [[P(*c) for c in coords(ways[str(CFG['campus_way'])][0])]]
def pip(x, z, poly):
    ins = False; j = len(poly) - 1
    for i in range(len(poly)):
        xi, zi = poly[i]; xj, zj = poly[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi + 1e-12) + xi: ins = not ins
        j = i
    return ins
def incampus(x, z): return any(pip(x, z, r) for r in cb) if cb else True

# ── 건물 종류(게임 쓰임새). 학교마다 이 정규식만 고치면 된다
KIND = [('dorm', r'생활관|기숙사|[가-힣]{1,3}관 \((W4|N1[3-9]|S[0-9]|E[0-9]-?)|다솜관|나들관|여울관|사랑관|소망관|성실관|진리관|아름관|신뢰관|지혜관|미르관|나래관|희망관|세종관|문지관|화암관|갈릴레이관|인터내셔널|dormitory'),
        ('food', r'식당|카페|베이커리|cafeteria|restaurant|cafe|교직원회관|회관 #'),
        ('library', r'도서관|학술문화관|library'),
        ('club', r'학생회관|스포츠|체육|노천극장|대강당|sports|강당'),
        ('admin', r'본관|행정|admin'),
        ('lab', r'연구|센터|실험|분석|공장|기계실|창고|처리장|institute|center|lab')]
def kind(name, tags):
    if tags.get('building') in ('dormitory',): return 'dorm'
    for k, rx in KIND:
        if re.search(rx, name or '', re.I): return k
    return 'lecture'
REF = re.compile(r'\s*\(?\s*([NEWS]\d+(?:-\d+)?)\s*\)?\s*$')
def split_name(tags):
    n = tags.get('name') or ''; d = tags.get('ref')
    m = REF.search(n)
    if m: d = d or m.group(1); n = n[:m.start()].strip()
    return n, d

bs = []
def addb(ringids, tags, wid=None):
    cs = coords(ringids)
    if len(cs) < 3: return
    pts = [P(*c) for c in cs]
    if pts[0] == pts[-1]: pts = pts[:-1]
    cx = sum(q[0] for q in pts) / len(pts); cz = sum(q[1] for q in pts) / len(pts)
    if not (x0 < cx < x1 and z0 < cz < z1): return
    n, d = split_name(tags)
    try: lv = float(tags.get('building:levels'))
    except Exception: lv = None
    try: h = float(re.sub('[^0-9.]', '', tags.get('height', '')) or 'x')
    except Exception: h = None
    area = abs(sum(pts[i][0] * pts[i - 1][1] - pts[i - 1][0] * pts[i][1] for i in range(len(pts)))) / 2
    ins = incampus(cx, cz); k = kind(n + ' ' + (tags.get('name:en') or ''), tags)
    bk = tags.get('building')
    dflt = {'dorm': 6, 'food': 2, 'club': 3}.get(k, 4) if ins else 3
    if area < 200: dflt = 2
    if bk in ('house', 'detached', 'shed', 'garage', 'kiosk', 'toilets', 'roof', 'container'): dflt = 1
    if bk == 'apartments': dflt = 15
    if h: fl = lv or max(1, round(h / 3.7)); hs = 'height'
    elif lv: fl = lv; h = fl * 3.8 + 1.2; hs = 'levels'
    else: fl = dflt; h = fl * 3.7 + 1; hs = 'default'
    en = tags.get('name:en')
    if en: en = REF.sub('', en).strip() or None
    bs.append({'n': n, 'd': d, 'en': en, 'fl': int(fl), 'h': round(h, 1), 'hs': hs, 'p': pts,
               'c': [round(cx, 1), round(cz, 1)], 'k': k, 'in': ins, 'mat': tags.get('building:material'),
               'col': tags.get('building:colour'), 'rcol': tags.get('roof:colour'), 'osm': int(wid) if wid else None})
for wid, (ids, tags) in ways.items():
    if 'building' in tags and tags['building'] != 'no' and ids[0] == ids[-1]: addb(ids, tags, wid)
for rid, rel in rels.items():
    t = rel[1]
    if 'building' in t and t.get('type') == 'multipolygon':
        rr = rings(rel)
        if rr: addb(rr[0], t)
# 같은 건물이 여러 타일에 겹쳐 들어온 것 제거(같은 way)
seen = set(); out_b = []
for b in bs:
    key = b['osm'] or tuple(b['c'])
    if key in seen: continue
    seen.add(key); out_b.append(b)
# 안정된 순서: 저장 파일이 건물 번호(인덱스)를 쓰므로 osm id 순으로 고정
out_b.sort(key=lambda b: (b['osm'] or 0, b['c']))

rs = []; ar = []; po = []
AREA_KEYS = ('leisure', 'natural', 'landuse', 'amenity', 'water', 'waterway')
for wid, (ids, tags) in ways.items():
    if 'highway' in tags:
        cs = coords(ids)
        if len(cs) < 2: continue
        rs.append({'t': tags['highway'], 'n': tags.get('name'), 'p': [P(*c) for c in cs],
                   'tu': 1 if tags.get('tunnel') in ('yes', 'building_passage') else 0})
    elif tags.get('waterway') in ('stream', 'river', 'canal', 'ditch'):
        cs = coords(ids)
        if len(cs) >= 2: rs.append({'t': 'waterway', 'n': tags.get('name'), 'p': [P(*c) for c in cs], 'tu': 0})
    elif ids[0] == ids[-1] and 'building' not in tags and any(k in tags for k in AREA_KEYS):
        t = tags.get('leisure') or tags.get('natural') or tags.get('landuse') or tags.get('amenity') or ('water' if 'water' in tags else None)
        if t: ar.append({'t': t, 'n': tags.get('name'), 'p': [P(*c) for c in coords(ids)[:-1]]})
for rid, rel in rels.items():
    t = rel[1]
    if t.get('type') == 'multipolygon' and 'building' not in t and any(k in t for k in AREA_KEYS):
        for r in rings(rel):
            ar.append({'t': t.get('leisure') or t.get('natural') or t.get('landuse') or t.get('amenity'), 'n': t.get('name'), 'p': [P(*c) for c in coords(r)[:-1]]})
rs.sort(key=lambda r: (r['t'], r['p'][0])); ar.sort(key=lambda a: (a['t'] or '', a['p'][0] if a['p'] else [0, 0]))
for nid, (lon, lat, tags) in nodes.items():
    if not tags: continue
    t = tags.get('amenity') or tags.get('highway') or tags.get('shop') or tags.get('tourism') or tags.get('public_transport') or tags.get('leisure')
    if not t or not (W < lon < E and S < lat < N): continue
    po.append({'t': t, 'n': tags.get('name'), 'en': tags.get('name:en'), 'c': P(lon, lat)})
po.sort(key=lambda p: (p['t'], p['c']))
out = {'site': CFG['name'], 'site_en': CFG.get('name_en'), 'origin': [LON0, LAT0], 'bounds': [x0, z0, x1, z1],
       'hm': {'n': G + 1, 'v': hm}, 'b': out_b, 'r': rs, 'a': ar, 'poi': po, 'campus': cb,
       'attr': 'Map data © OpenStreetMap contributors (ODbL 1.0). Elevation: Mapzen Terrain Tiles on AWS (SRTM/NASA and others).'}
def compact(v):
    if isinstance(v, float) and v != 0 and v.is_integer(): return int(v)
    if isinstance(v, list): return [compact(x) for x in v]
    if isinstance(v, dict): return {k: compact(x) for k, x in v.items() if x is not None}
    return v
json.dump(compact(out), open(os.path.join(ROOT, 'campus.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('buildings', len(out_b), 'in campus', sum(b['in'] for b in out_b), 'named', sum(1 for b in out_b if b['n']), 'numbered', sum(1 for b in out_b if b['d']))
print('roads', len(rs), 'areas', len(ar), 'poi', len(po), 'bounds', [x0, z0, x1, z1], 'elev', min(hm), max(hm))
print(collections.Counter(b['k'] for b in out_b if b['in']))
print('size', os.path.getsize(os.path.join(ROOT, 'campus.json')))
