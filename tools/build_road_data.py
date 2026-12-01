"""campus.json과 같은 OSM 원본에서 길의 포장·폭·횡단보도 태그를 꺼낸다.
python3 tools/fetch_osm.py && python3 tools/build_road_data.py
"""

import json
import math
from collections import defaultdict
from pathlib import Path
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / "campus.json").read_text())
LON, LAT = DATA["origin"]
KX = 111320 * math.cos(math.radians(LAT))
KEYS = {
    "surface": "surface",
    "service": "service",
    "footway": "footway",
    "sidewalk": "sidewalk",
    "sidewalk:both": "sidewalkBoth",
    "sidewalk:left": "sidewalkLeft",
    "sidewalk:right": "sidewalkRight",
    "sidewalk:left:surface": "sidewalkLeftSurface",
    "sidewalk:right:surface": "sidewalkRightSurface",
    "cycleway": "cycleway",
    "cycleway:left": "cyclewayLeft",
    "cycleway:right": "cyclewayRight",
    "cycleway:surface": "cyclewaySurface",
    "footway:surface": "footwaySurface",
    "segregated": "segregated",
    "crossing": "crossing",
    "crossing:markings": "markings",
    "lane_markings": "laneMarkings",
    "junction": "junction",
    "covered": "covered",
    "tracktype": "tracktype",
    "incline": "incline",
    "ford": "ford",
    "waterway": "waterway",
}


# KAIST 보행자·차량 시점에서 확인한 색과 차선. 근거는 docs/realism-ground.md에 둔다.
APPEARANCE = {
    # 본관 직선 차로의 폭은 항공영상과 횡단보도의 두 끝점으로 추정했다.
    # 서측 진입부와 하차면이 만나는 OSM 결절점에서 포장색과 갓길 실선/점선이 바뀐다.
    "564397176": {"surface": "forecourt_lane", "width": 5.55, "edge": "cream", "forecourtEnd": [26.5, -16.2]},
    "1524952972": {"surface": "approach_asphalt", "width": 5.55, "edge": "cream"},
    "220224724": {"surface": "red_asphalt", "edge": "yellow"},
    "220229549": {"center": "single", "edge": "white"},
    "426204521": {"center": "double", "edge": "yellow"},
    "1414112792": {"center": "double", "edge": "yellow"},
    "979941424": {"center": "double", "edge": "yellow"},
    "468250683": {"edge": "yellow"},
    "468250686": {"edge": "yellow"},
    "456970374": {"center": "single", "edge": "yellow"},
    "504170442": {"band": "red"},
    "504338795": {"band": "red"},
    "504170461": {"band": "red"},
}
# 동문 중앙분리대의 양 끝은 동·서쪽을 바라본 도로 사진에서 추정했다.
EAST_GATE_MEDIAN = [
    [516.6, -381.0],
    [516.9, -380.7],
    [549.7, -382.15],
    [550.0, -382.45],
    [550.0, -382.95],
    [549.7, -383.15],
    [516.9, -381.7],
    [516.6, -381.5],
]


# 정문 교통섬에서 잔디·포장의 경계와 독립된 두 관목 덩어리의 끝점을 대조했다.
GATE_GARDEN = {
    "p": [
        [229.5, 431.3],
        [231.4, 432.5],
        [245.7, 451.6],
        [245.9, 452.2],
        [245.3, 452.9],
        [242.4, 454.6],
        [241.3, 454.6],
        [240.8, 454.2],
        [228.2, 433.9],
        [228.3, 432.2],
    ],
    "hedges": [
        {"p": [[231.9, 435], [235.1, 440.2]], "width": 2.3, "height": 0.86},
        {"p": [[237.5, 443.7], [241.8, 450.1]], "width": 2.5, "height": 0.92},
    ],
}

# 본관 정면의 하차 공간. 출입구를 따라 휘는 도로와 차도 쪽 가장자리가 만나는 범위.
MAIN_FORECOURT = [
    [23.7, -29],
    [28.3, -28.8],
    [29.7, -31.3],
    [30.7, -33.8],
    [36.7, -38.3],
    [42.2, -41.7],
    [46.8, -42.5],
    [48.5, -44.8],
    [50.7, -44.2],
    [52.2, -46.5],
    [56.7, -45],
    [59.3, -42.7],
    [63.5, -42.5],
    [69.5, -44.3],
    [74.2, -46.2],
    # 주차면 쪽 포장 경계는 직선 차로의 남동쪽 가장자리와 일치한다.
    [74.2, -44.3],
    [66.6, -39.5],
    [46.4, -26.0],
    [30, -15.2],
    [26.8, -18.2],
    [24.8, -23.2],
]
# 현장에서 양쪽 보행 방향의 흰 지브라가 분리된 횡단 지점. 두 줄의 중심선을 각각 기록한다.
PHOTO_CROSSINGS = [
    {"p": [[551.4, -390.3], [555.5, -375.6]], "markings": "zebra", "width": 2.8},
    {"p": [[554.7, -390.3], [558.8, -375.6]], "markings": "zebra", "width": 2.8},
    {"p": [[42.4, -29.9], [45.4, -25.4]], "markings": "zebra", "width": 1.85},
    {"p": [[44.4, -31.2], [47.4, -26.7]], "markings": "zebra", "width": 1.85},
]

# 도로 사진과 항공영상에서 같은 식재를 찾은 두 곳. W4는 OSM 가로수 열 1526237138 중 확인된 구간이다.
PLANTING = [
    {
        "kind": "clipped",
        "p": [
            [-510.3, 56],
            [-473.4, 124.5],
            [-392.5, 274.2],
            [-327.7, 397.2],
            [-276.3, 495.3],
            [-236.9, 569],
        ],
        "spacing": 2.8,
        "height": 1.8,
    },
    {
        "kind": "shrub",
        "p": [[5.3, 4], [9.9, 1.3], [15.5, -2.4], [22.1, -6.1], [34.9, -13.7], [1.4, -16.7]],
        "height": 0.72,
    },
]


def xy(node):
    x = round((float(node.get("lon")) - LON) * KX, 1)
    z = round((LAT - float(node.get("lat"))) * 110574, 1)
    return x, z


def tags(element):
    return {t.get("k"): t.get("v") for t in element.findall("tag")}


def road_key(kind, points):
    # Match JS Math.imul over the road class and integer decimetres of every vertex.
    h = 2166136261
    for char in kind:
        h = ((h ^ ord(char)) * 16777619) & 0xFFFFFFFF
    for point in points:
        for component in point:
            h = ((h ^ round(component * 10)) * 16777619) & 0xFFFFFFFF
    return h


def properties(t):
    result = {out: t[key] for key, out in KEYS.items() if key in t}
    for key, out in [("width", "width"), ("lanes", "lanes"), ("step_count", "stepCount"), ("layer", "layer")]:
        try:
            num = float(t.get(key, "").removesuffix(" m"))
            result[out] = int(num) if num.is_integer() else num
        except ValueError:
            pass
    for key in ("area", "indoor", "bridge", "oneway"):
        if key in t:
            result[key] = t[key] not in ("no", "0", "false")
    if t.get("oneway") == "-1":
        result["direction"] = -1
    return result


def compact(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def groups(mapping):
    profiles = defaultdict(list)
    for key, props in sorted(mapping.items()):
        if props:
            profiles[compact(props)].append(key)
    return "[\n" + ",\n".join("  [" + p + "," + compact(v) + "]" for p, v in profiles.items()) + "\n]"


def area_type(tags):
    return next(
        (tags[k] for k in ("leisure", "natural", "landuse", "amenity") if k in tags),
        "water" if "water" in tags else None,
    )


def ring_key(points):
    # Rings can start anywhere or run in either direction in OSM relations.
    def canonical(seq):
        first = min(range(len(seq)), key=seq.__getitem__)
        return tuple(seq[first:] + seq[:first])

    return min(canonical(points), canonical(points[::-1]))


def closed_rings(segments, outside_closure=None):
    segments = [seg[:] for seg in segments if len(seg) > 1]
    while segments:
        joined = segments.pop()
        while joined[0] != joined[-1]:
            for i, seg in enumerate(segments):
                if joined[-1] in (seg[0], seg[-1]):
                    joined.extend((seg if joined[-1] == seg[0] else seg[::-1])[1:])
                    segments.pop(i)
                    break
                if joined[0] in (seg[0], seg[-1]):
                    joined = (seg if joined[0] == seg[-1] else seg[::-1])[:-1] + joined
                    segments.pop(i)
                    break
            else:
                break
        if len(joined) > 3 and (joined[0] == joined[-1] or (outside_closure and outside_closure(joined))):
            yield joined[:-1]


def contains(point, ring):
    x, z = point
    inside = False
    for (x1, z1), (x2, z2) in zip(ring, ring[1:] + ring[:1]):
        if (z1 > z) != (z2 > z) and x < (x2 - x1) * (z - z1) / (z2 - z1) + x1:
            inside = not inside
    return inside


def land_data(nodes, ways, relations):
    keys = {}
    for a in DATA["a"]:
        if len(a["p"]) >= 3:
            keys[a["t"], ring_key([tuple(p) for p in a["p"]])] = road_key(a["t"], a["p"])
    result = {}

    def store(kind, ids, props, inners=(), appearance=None, river_relation=None):
        ring = [nodes[i][0] for i in ids if i in nodes]
        if len(ring) < 3:
            return
        key = keys.get((kind, ring_key(ring)))
        if key is None:
            return
        info = {k: props[k] for k in ("sport", "surface", "colour", "parking", "water") if k in props}
        if appearance:
            info["appearance"] = appearance
        if river_relation:
            info["osmRelation"] = int(river_relation)
        holes = [p for p in inners if contains(p[0], ring)]
        if holes:
            info["holes"] = holes
        if info:
            result[key] = info

    for wid, (ids, t) in ways.items():
        if ids and ids[0] == ids[-1]:
            store(area_type(t), ids[:-1], t, appearance="e8-parking" if wid == "504338834" else None)
    for relation_id, (members, t) in relations.items():
        kind = area_type(t)
        if t.get("type") != "multipolygon" or not kind:
            continue

        def outside_closure(ids):
            # A river may extend beyond the OSM tile extract. build_campus
            # kept its available shoreline. A closing edge entirely past one
            # side of the game bounds cannot introduce a shoreline in play.
            if ids[0] not in nodes or ids[-1] not in nodes:
                return False
            a, b = nodes[ids[0]][0], nodes[ids[-1]][0]
            return (max(a[0], b[0]) < x0 or min(a[0], b[0]) > x1
                    or max(a[1], b[1]) < z0 or min(a[1], b[1]) > z1)

        def rings(role):
            check = outside_closure if role == "outer" and t.get("water") == "river" else None
            return closed_rings([ways[i][0] for i, r in members if i in ways and r == role], check)

        x0, z0, x1, z1 = DATA["bounds"]
        inners = []
        for ids in rings("inner"):
            points = [nodes[i][0] for i in ids if i in nodes]
            if len(points) > 2 and any(x0 <= x <= x1 and z0 <= z <= z1 for x, z in points):
                inners.append(points)
        for ring in rings("outer"):
            store(kind, ring, t, inners, river_relation=relation_id if t.get("water") == "river" else None)
    return result


def main():
    tiles = sorted((ROOT / "data/raw/osm").glob("t*.osm"))
    cfg = json.loads((ROOT / "tools/site.json").read_text())
    if len(tiles) != math.prod(cfg["tiles"]):
        raise SystemExit("먼저 python3 tools/fetch_osm.py 로 원본 타일을 받으세요.")
    nodes, ways, relations = {}, {}, {}
    for tile in tiles:
        doc = ET.parse(tile).getroot()
        for node in doc.findall("node"):
            nodes[node.get("id")] = xy(node), tags(node)
        for way in doc.findall("way"):
            ways[way.get("id")] = [p.get("ref") for p in way.findall("nd")], tags(way)
        for rel in doc.findall("relation"):
            members = [
                (m.get("ref"), m.get("role") or "outer")
                for m in rel.findall("member")
                if m.get("type") == "way"
            ]
            relations[rel.get("id")] = members, tags(rel)
    land = land_data(nodes, ways, relations)
    expected = {}
    for r in DATA["r"]:
        if r["t"] == "waterway":
            continue
        key = road_key(r["t"], r["p"])
        geometry = (r["t"], [tuple(p) for p in r["p"]])
        if key in expected and expected[key] != geometry:
            raise ValueError("길 해시 충돌")
        expected[key] = geometry
    roads, areas, crossing_nodes, hump_nodes = {}, [], set(), set()
    campus = DATA["campus"]
    trees = sorted(
        p for p, t in nodes.values() if t.get("natural") == "tree" and any(contains(p, r) for r in campus)
    )
    tree_rows, hedges, kerbs = [], [], []
    kerb_nodes = []
    for p, t in sorted(nodes.values(), key=lambda pair: pair[0]):
        if t.get("barrier") == "kerb" and any(contains(p, r) for r in campus):
            data = {"x": p[0], "z": p[1], "kerb": t.get("kerb")}
            if "tactile_paving" in t:
                data["tactile"] = t["tactile_paving"]
            kerb_nodes.append(data)
    for wid in sorted(ways, key=int):
        ids, t = ways[wid]
        p = [nodes[i][0] for i in ids if i in nodes]
        if (t.get("natural") == "tree_row" or t.get("barrier") in ("hedge", "kerb")) and any(
            contains(v, r) for v in p for r in campus
        ):
            if t.get("natural") == "tree_row":
                tree_rows.append(p)
            if t.get("barrier") == "hedge":
                hedges.append({"area": t.get("area") == "yes", "p": p})
            if t.get("barrier") == "kerb":
                feature = {"kerb": t.get("kerb"), "p": p}
                if "tactile_paving" in t:
                    feature["tactile"] = t["tactile_paving"]
                kerbs.append(feature)
        if t.get("area:highway") in ("traffic_island", "footway") and len(p) > 3 and p[0] == p[-1]:
            area = {"t": t["area:highway"], "p": p[:-1]}
            if "surface" in t:
                area["surface"] = t["surface"]
            if wid == "1212428542":
                area["garden"] = GATE_GARDEN
            areas.append(area)
        kind = t.get("highway")
        if not kind or len(p) < 2:
            continue
        key = road_key(kind, p)
        if expected.get(key) == (kind, p):
            roads[key] = properties(t)
            if kind in (
                "service",
                "residential",
                "living_street",
                "unclassified",
                "tertiary",
                "secondary",
                "primary",
            ):
                hump_nodes.update(
                    i
                    for i in ids
                    if i in nodes and nodes[i][1].get("traffic_calming") in ("hump", "bump", "mini_bumps")
                )
            if wid in ("44279311", "61148324", "28889917"):
                # Boardwalks and the parking entrance bridge, measured in the aerial.
                roads[key]["width"] = {"44279311": 4.6, "61148324": 2.9, "28889917": 7.1}[wid]
            if wid == "485818904":
                roads[key]["pondPromenade"] = True
            if wid in APPEARANCE:
                roads[key]["appearance"] = APPEARANCE[wid]
            if wid == "372930593":
                # Cross section verified from three street cameras. The same OSM way loops beyond this straight.
                roads[key]["yellowKerbedSection"] = [[-668.9, -20.2], [-673.5, -41.9], [-679.3, -69.1]]
            crossing_nodes.update(i for i in ids if i in nodes and nodes[i][1].get("highway") == "crossing")

    if len(roads) != len(expected):
        print(
            f"원본과 현재 게임 지도에서 일치하는 길 {len(roads)}/{len(expected)}개. 바뀐 외곽에는 기본 재질을 사용합니다."
        )
    crossings = []
    x0, z0, x1, z1 = DATA["bounds"]
    for node in sorted(crossing_nodes, key=int):
        (x, z), t = nodes[node]
        if x0 <= x <= x1 and z0 <= z <= z1:
            crossings.append({"x": x, "z": z, **properties(t)})
    humps = [
        {"x": nodes[i][0][0], "z": nodes[i][0][1], "kind": nodes[i][1]["traffic_calming"]}
        for i in sorted(hump_nodes, key=int)
        if x0 <= nodes[i][0][0] <= x1 and z0 <= nodes[i][0][1] <= z1
    ]
    areas.extend([{"t": "grass_median", "p": EAST_GATE_MEDIAN}, {"t": "red_apron", "p": MAIN_FORECOURT}])
    lines = [
        "/* © OpenStreetMap contributors, ODbL 1.0. tools/build_road_data.py 생성. */",
        "(() => {",
        "  const roads = new Map();",
        "  for (const [tags, keys] of " + groups(roads) + ") {",
        "    for (const key of keys) roads.set(key, tags);",
        "  }",
        "  const land = new Map();",
        "  for (const [tags, keys] of " + groups(land) + ") {",
        "    for (const key of keys) land.set(key, tags);",
        "  }",
        "  const empty = {};",
        "  function key({t, p}) {",
        "    let hash = 2166136261;",
        "    for (const char of t) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);",
        "    for (const [x, z] of p) {",
        "      hash = Math.imul(hash ^ Math.round(x * 10), 16777619);",
        "      hash = Math.imul(hash ^ Math.round(z * 10), 16777619);",
        "    }",
        "    return hash >>> 0;",
        "  }",
        "  window.KaistRoadData = {",
        "    forRoad(road) { return roads.get(key(road)) || empty; },",
        "    forArea(area) { return land.get(key(area)) || empty; },",
        "    crossings: " + compact(crossings) + ",",
        "    extraCrossings: " + compact(PHOTO_CROSSINGS) + ",",
        "    humps: " + compact(humps) + ",",
        "    areas: " + compact(areas) + ",",
        "    trees: " + compact(trees) + ",",
        "    planting: " + compact(PLANTING) + ",",
        "    treeRows: " + compact(tree_rows) + ",",
        "    hedges: " + compact(hedges) + ",",
        "    kerbs: " + compact(kerbs) + ",",
        "    kerbNodes: " + compact(kerb_nodes),
        "  };",
        "})();",
    ]
    (ROOT / "campus-road-data.js").write_text("\n".join(lines) + "\n")
    print(
        f"{len(roads)}개 길 대조, {sum(bool(p) for p in roads.values())}개 태그, 횡단보도 {len(crossings)}곳, OSM 보도·교통섬 {len(areas) - 2}개와 동문 중앙분리대·본관 하차면."
    )


if __name__ == "__main__":
    main()
