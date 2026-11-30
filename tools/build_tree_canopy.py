"""KAIST 주변 CHMv2 수관 높이에서 게임의 나무 위치·높이·수관 폭을 근사한다.

pip install rasterio pillow numpy
python3 tools/build_tree_canopy.py
"""

import json
import math
import subprocess
from collections import defaultdict
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image, ImageDraw, ImageFilter
from rasterio.enums import Resampling
from rasterio.warp import transform_bounds
from rasterio.windows import from_bounds

ROOT = Path(__file__).resolve().parents[1]
TILE = (
    "https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/"
    "dinov3_global_chm_v2_ml3/chm/1321121010.tif"
)
data = json.loads((ROOT / "campus.json").read_text())
lon, lat = data["origin"]
x0, z0, x1, z1 = data["bounds"]
mx = 111320 * math.cos(math.radians(lat))
bbox = lon + x0 / mx, lat - z1 / 110574, lon + x1 / mx, lat - z0 / 110574
cols, rows = round(x1 - x0), round(z1 - z0)
with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif"):
    with rasterio.open(TILE) as src:
        window = from_bounds(*transform_bounds("EPSG:4326", src.crs, *bbox), src.transform)
        heights = src.read(1, window=window, out_shape=(rows, cols), resampling=Resampling.bilinear)

# OSM 실외 주차장/구장 및 건물과 포개지는 위성영상의 이전 식재는 배제한다.
allowed = Image.new("L", (cols, rows), 255)
pen = ImageDraw.Draw(allowed)


def polygon(ring, fill):
    pen.polygon([(x - x0, z - z0) for x, z in ring], fill=fill)


for b in data["b"]:
    polygon(b["p"], 0)
for a in data["a"]:
    if a["t"] in ("pitch", "track", "parking", "water", "basin", "reservoir", "swimming_pool"):
        polygon(a["p"], 0)
# 오리연못 섬처럼 바깥 고리 안에 실제 육지가 있는 곳을 보존한다.
# 수면 복원에 쓰는 동일 OSM 관계 자료에서 안쪽 경계를 읽는다.
holes = json.loads(
    subprocess.check_output(
        [
            "node",
            "-e",
            """
global.window=global; require('./campus-road-data.js');
console.log(JSON.stringify(require('./campus.json').a.filter(a=>a.t==='water')
    .flatMap(a=>KaistRoadData.forArea(a).holes||[])));
""",
        ],
        cwd=ROOT,
    )
)
for ring in holes:
    polygon(ring, 255)

image = Image.fromarray(heights).filter(ImageFilter.GaussianBlur(1.15))
smooth = np.asarray(image)
tops = (
    (smooth >= 4) & (smooth == np.asarray(image.filter(ImageFilter.MaxFilter(7)))) & (np.asarray(allowed) > 0)
)
zs, xs = np.nonzero(tops)
# 평평한 한 수관에서 검출된 여러 픽셀은 가장 높은 한 곳으로 합친다.
order = np.argsort(-smooth[zs, xs].astype("int16"), kind="stable")
grid = defaultdict(list)
crowns = []
for i in order:
    x, z = int(xs[i]), int(zs[i])
    cell_x, cell_z = x // 10, z // 10
    h = int(heights[z, x])
    if h < 4:
        continue
    spacing = min(9.0, max(4.0, h * 0.56))
    if any(
        (x - u) ** 2 + (z - v) ** 2 < spacing**2
        for a in range(cell_x - 1, cell_x + 2)
        for b in range(cell_z - 1, cell_z + 2)
        for u, v in grid[a, b]
    ):
        continue
    # 8방향에서 수관 가장자리까지의 거리로 폭을 추정한다. 이어진 수관은 높이에 비례해 제한한다.
    radii = []
    for theta in range(0, 360, 45):
        u, v = math.cos(math.radians(theta)), math.sin(math.radians(theta))
        for r in range(1, min(12, round(h * 0.65)) + 1):
            j, t = round(x + r * u), round(z + r * v)
            if not (0 <= j < cols and 0 <= t < rows) or smooth[t, j] < max(2, h * 0.56):
                break
        radii.append(r)
    width = max(3, round(2 * np.median(radii)))
    crowns.append(
        [round(x0 + (x + 0.5) * (x1 - x0) / cols), round(z0 + (z + 0.5) * (z1 - z0) / rows), h, width]
    )
    grid[cell_x, cell_z].append((x, z))

crowns.sort(key=lambda tree: (tree[1], tree[0]))
rows = [
    ",".join(json.dumps(t, separators=(",", ":")) for t in crowns[i : i + 16])
    for i in range(0, len(crowns), 16)
]
(ROOT / "content/ground/canopy.js").write_text(
    "/* WRI & Meta CHMv2 · docs/CREDITS.md */\nwindow.KaistCanopy=[\n" + ",\n".join(rows) + "\n];\n"
)
print(len(crowns), "canopy peaks")
