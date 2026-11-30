# 지도와 지면 그래픽 출처

| 게임 자료 | 제작자와 원본 | 게임에서 사용한 내용 |
| --- | --- | --- |
| 건물·길·보행로·경기장·수면 외곽 | © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright) | 게임 좌표로 변환한 중심선, 다각형, 교통·포장·식재 태그 |
| 기본 표고 | [Mapzen Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) | 게임 범위의 표고 격자. 수면과 운동장을 수평으로 잡고 진입로 단면을 보정 |
| 토지 피복 | Zanaga et al. (2022), [ESA WorldCover 10 m 2021 v200](https://doi.org/10.5281/zenodo.7254221), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | N36E126 타일에서 지도 범위를 잘라 수목·초지·시가지를 재분류하고 경계를 완화한 `cover.png` |
| 수관 높이 | Meta and World Resources Institute (2026), [Version 2 High Resolution Canopy Height Maps](https://registry.opendata.aws/dataforgood-fb-forestsv2/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Source imagery for CHM © 2016 Vantor. 2026-12-01 열람 | 게임 범위의 높이 분포에서 수관 꼭대기와 폭을 추정한 `canopy.js`. 게임 건물·차도와 겹치는 위치는 걸러낸다 |
| 차도 골재 | Charlotte Baglioni, [Asphalt 07](https://polyhaven.com/a/asphalt_07), [CC0](https://polyhaven.com/license) | 실측 2.5m 단위 포장 사진을 회색조로 변환하고 명암을 조정한 768 × 768 JPEG `asphalt.jpg`. 구간별 아스팔트 색에 입힌다 |
| 잔디 표면 | Charlotte Baglioni, [Grass Ground](https://polyhaven.com/a/grass_ground), [CC0](https://polyhaven.com/license) | 원본 색상 사진을 768 × 768 JPEG로 축소한 `grass.jpg`. 한 타일 약 2.51m |
| 흙·낙엽 표면 | eye-candy.xyz, [Forest Floor](https://polyhaven.com/a/forest_floor), [CC0](https://polyhaven.com/license) | 원본 색상 사진을 768 × 768 JPEG로 축소한 `soil.jpg`. 한 타일 약 2.14m |

© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. [자료와 표기 안내](https://esa-worldcover.org/en/data-access)

원본 OSM에서 포장 자료를 추출하려면 `python3 tools/fetch_osm.py`, `python3 tools/build_road_data.py` 순서로 실행한다. Python에 rasterio, Pillow, NumPy를 설치하면 `tools/build_ground_cover.py`로 피복 이미지를, `tools/build_tree_canopy.py`로 수관 위치를 다시 만들 수 있다. 수관 생성에는 Node.js와 생성된 OSM 자료도 사용한다.

건물 외관, 동문, 도로와 식재 형태를 확인한 현장 사진의 출처는 [동측](realism-east.md), [북측](realism-north.md), [서측](realism-west.md), [부속동](realism-annex.md), [도로·지면](realism-ground.md)에 정리했다.
