"""ESA WorldCover의 게임 지도 범위를 잘라 OSM 면 사이의 배경 피복을 만든다.

준비: pip install rasterio pillow numpy
실행: python3 tools/build_ground_cover.py
"""

import json
import math
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image, ImageFilter
from rasterio.enums import Resampling
from rasterio.windows import from_bounds

ROOT = Path(__file__).resolve().parents[1]
TILE = (
    "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
    "ESA_WorldCover_10m_2021_v200_N36E126_Map.tif"
)
site = json.loads((ROOT / "tools/site.json").read_text())
x0, z0, x1, z1 = json.loads((ROOT / "campus.json").read_text())["bounds"]
lon, lat = site["origin"]
mx = 111320 * math.cos(math.radians(lat))
bbox = (lon + x0 / mx, lat - z1 / 110574, lon + x1 / mx, lat - z0 / 110574)
# R: 수목 / G: 초지 / B: 시가지. 좁은 길과 수면의 상세 경계는 OSM으로 덮어쓴다.
with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif"):
    with rasterio.open(TILE) as src:
        window = from_bounds(*bbox, transform=src.transform)
        cover = src.read(
            1,
            window=window,
            out_shape=(round((z1 - z0) / 6), round((x1 - x0) / 6)),
            resampling=Resampling.nearest,
        )

channels = np.stack([np.isin(cover, [10, 20]), np.isin(cover, [30, 40, 90, 95, 100]), cover == 50], axis=-1)
image = Image.fromarray(channels.astype("uint8") * 255).filter(ImageFilter.GaussianBlur(0.85))
image.quantize(64, dither=Image.Dither.NONE).save(ROOT / "content/ground/cover.png", optimize=True)
