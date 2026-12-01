/* 캠퍼스 지표. 광역 피복, OSM 면 경계, 미터 단위의 근거리 표면을 겹친다. */
(() => {
  "use strict";
  // 바탕색과 초지, 흙/낙엽, 물의 혼합 비율. 나머지는 광물성 포장이다.
  const lawn = ["#828f56", "#ff0000"],
    woodland = ["#5f6749", "#00ff00"];
  const plaza = ["#a5a098", "#000000"],
    asphalt = ["#626464", "#000000"];
  const pond = ["#536e6b", "#0000ff"],
    earth = ["#98876a", "#00c000"];
  const surfaces = {
    farmland: ["#928d5b", "#c44000"],
    orchard: woodland,
    park: lawn,
    garden: lawn,
    recreation_ground: lawn,
    village_green: lawn,
    meadow: ["#91915f", "#db2400"],
    grassland: ["#566d42", "#cf3000"],
    grass: lawn,
    forest: woodland,
    wood: woodland,
    shrubbery: woodland,
    scrub: woodland,
    cemetery: lawn,
    construction: earth,
    bare_rock: ["#918c81", "#002700"],
    outdoor_seating: plaza,
    bicycle_parking: plaza,
    parking: asphalt,
    playground: earth,
    track: ["#a25b4b", "#000000"],
    pitch: ["#68804e", "#f60000"],
    reservoir: pond,
    basin: pond,
    water: pond,
    swimming_pool: ["#63929e", "#0000ff"]
  };
  const northAthletics = (a) => a.t === "sports_centre" && a.n === "북측 운동장 (N13)";
  function areaSurface(area, info) {
    // 개별 종목 경계 사이와 야구 외야에도 인조 잔디가 이어진다.
    if (northAthletics(area)) return ["#59764e", "#ff0000"];
    if (area.t === "parking") {
      if (info.appearance === "e8-parking") return ["#a39f9a", "#000000"];
      if (info.parking === "underground" || info.parking === "multi-storey") return;
      if (["paving_stones", "sett", "concrete"].includes(info.surface)) return plaza;
      if (["gravel", "fine_gravel", "unpaved"].includes(info.surface)) return earth;
    }
    if (area.t === "pitch") {
      if (info.surface === "sand" || info.surface === "clay") return ["#ac9679", "#006000"];
      if (info.sport === "soccer" || info.sport === "futsal") return ["#59764e", "#ff0000"];
      if (info.sport === "tennis") return ["#678879", "#000000"];
      if (info.sport === "basketball") return ["#987768", "#000000"];
    }
    return surfaces[area.t];
  }
  // 선의 좌우 끝을 DEM 삼각면에 맞춘다. 경기장 흰 선은 지도 비트맵 확대와 독립적이다.
  function drawGroundLines(K, D) {
    const T = K.T,
      verts = [],
      indices = [],
      [x0, z0, x1, z1] = D.bounds;
    const sx = (D.hm.n - 1) / (x1 - x0),
      sz = (D.hm.n - 1) / (z1 - z0);
    function line(a, b, width = 0.11) {
      const dx = b[0] - a[0],
        dz = b[1] - a[1],
        len = Math.hypot(dx, dz);
      if (len < 0.01) return;
      const t = [0, 1],
        nx = (-dz / len) * width * 0.5,
        nz = (dx / len) * width * 0.5;
      const ax = (a[0] - x0) * sx,
        az = (a[1] - z0) * sz;
      for (const [v, delta] of [
        [ax, dx * sx],
        [az, dz * sz],
        [ax + az, dx * sx + dz * sz]
      ]) {
        for (let edge = Math.floor(Math.min(v, v + delta)) + 1; edge < Math.max(v, v + delta); edge++)
          t.push((edge - v) / delta);
      }
      t.sort((u, v) => u - v);
      let last = -1;
      for (const u of t) {
        const x = a[0] + u * dx,
          z = a[1] + u * dz,
          idx = verts.length / 3;
        for (const s of [-1, 1]) verts.push(x + s * nx, K.hAt(x + s * nx, z + s * nz) + 0.022, z + s * nz);
        if (last >= 0) indices.push(last, last + 1, idx, idx, last + 1, idx + 1);
        last = idx;
      }
    }
    const area = (p) =>
      Math.abs(
        p.reduce((v, q, i) => {
          const r = p[(i + 1) % p.length];
          return v + q[0] * r[1] - q[1] * r[0];
        }, 0)
      ) * 0.5;
    // 외곽의 각 모서리를 따라 투영해 회전된 코트의 실제 장축을 찾는다.
    function footprint(p) {
      let chosen;
      for (let i = 0; i < p.length; i++) {
        const a = p[i],
          b = p[(i + 1) % p.length],
          dx = b[0] - a[0],
          dz = b[1] - a[1],
          len = Math.hypot(dx, dz);
        if (len < 1) continue;
        const u = dx / len,
          v = dz / len;
        const xs = p.map((q) => q[0] * u + q[1] * v),
          zs = p.map((q) => -q[0] * v + q[1] * u);
        const lo = Math.min(...xs),
          hi = Math.max(...xs),
          top = Math.min(...zs),
          bottom = Math.max(...zs);
        const w = hi - lo,
          h = bottom - top,
          box = w * h;
        if (chosen && chosen.box <= box) continue;
        const mx = (lo + hi) / 2,
          mz = (top + bottom) / 2;
        chosen = {
          box,
          halfW: Math.min(w, h) / 2,
          halfL: Math.max(w, h) / 2,
          point: (x, z) =>
            w < h
              ? [(mx + x) * u - (mz + z) * v, (mx + x) * v + (mz + z) * u]
              : [(mx + z) * u - (mz - x) * v, (mx + z) * v + (mz - x) * u]
        };
      }
      return chosen;
    }
    function court(a, info) {
      const reg = {
        tennis: [10.97, 23.77],
        basketball: [15, 28],
        soccer: [68, 105],
        futsal: [20, 40],
        badminton: [6.1, 13.4],
        volleyball: [9, 18]
      }[info.sport];
      if (!reg) return;
      const f = footprint(a.p);
      if (!f || area(a.p) < f.box * 0.85) return;
      // 단일 코트의 외곽으로 보이는 시설만 표시한다. 여러 면이 한 폴리곤인 경우 개수를 추정하지 않는다.
      if (f.halfW > reg[0] * 0.91 || f.halfL > reg[1] * 0.82 || f.halfW < reg[0] * 0.27 || f.halfL < reg[1] * 0.29)
        return;
      const w = Math.min(f.halfW - 0.08, reg[0] / 2),
        l = Math.min(f.halfL - 0.08, reg[1] / 2);
      const stroke = (x, z, u, v) => line(f.point(x, z), f.point(u, v), info.sport === "soccer" ? 0.15 : 0.095);
      const rect = (x, z, u, v) => {
        stroke(x, z, u, z);
        stroke(u, z, u, v);
        stroke(u, v, x, v);
        stroke(x, v, x, z);
      };
      const arc = (x, z, r, from = 0, to = Math.PI * 2) => {
        const n = Math.ceil(((to - from) * r) / 1.2);
        for (let i = 0; i < n; i++) {
          const t = from + ((to - from) * i) / n,
            q = from + ((to - from) * (i + 1)) / n;
          stroke(x + r * Math.cos(t), z + r * Math.sin(t), x + r * Math.cos(q), z + r * Math.sin(q));
        }
      };
      rect(-w, -l, w, l);
      if (info.sport === "tennis") {
        const singles = w * 0.75,
          service = (l * 6.4) / 11.885;
        for (const side of [-1, 1]) {
          stroke(side * singles, -l, side * singles, l);
          stroke(-singles, side * service, singles, side * service);
        }
        stroke(0, -service, 0, service);
      } else {
        stroke(-w, 0, w, 0);
        if (info.sport === "soccer") {
          const radius = Math.min(9.15, w * 0.29);
          arc(0, 0, radius);
          stroke(-0.09, 0, 0.09, 0);
          for (const side of [-1, 1]) {
            const spot = side * (l - Math.min(11, l * 0.24));
            stroke(-0.09, spot, 0.09, spot);
            const angle = Math.asin(Math.min(1, (Math.min(16.5, l * 0.35) - Math.min(11, l * 0.24)) / radius));
            const start = side < 0 ? angle : Math.PI + angle;
            arc(0, spot, radius, start, start + Math.PI - 2 * angle);
          }
          for (const side of [-1, 1])
            for (const [depth, half] of [
              [16.5, 20.16],
              [5.5, 9.16]
            ]) {
              const box = Math.min(half, w * 0.81),
                end = side * l,
                front = end - side * Math.min(depth, l * 0.35);
              stroke(-box, end, -box, front);
              stroke(-box, front, box, front);
              stroke(box, front, box, end);
            }
        } else if (info.sport === "basketball") {
          arc(0, 0, Math.min(1.8, w * 0.26));
          for (const side of [-1, 1]) {
            const end = side * l,
              y = end - side * 5.8;
            stroke(-2.45, end, -2.45, y);
            stroke(-2.45, y, 2.45, y);
            stroke(2.45, y, 2.45, end);
            arc(0, y, 1.8, side > 0 ? Math.PI : 0, side > 0 ? 2 * Math.PI : Math.PI);
          }
        } else if (info.sport === "futsal") {
          arc(0, 0, Math.min(3, w * 0.32));
        } else if (info.sport === "volleyball") {
          for (const side of [-1, 1]) stroke(-w, side * 3, w, side * 3);
        } else if (info.sport === "badminton") {
          for (const side of [-1, 1]) {
            stroke(-w, side * 1.98, w, side * 1.98);
            stroke(0, side * 1.98, 0, side * l);
          }
        }
      }
    }
    function nearestPoint(p, a, b) {
      const dx = b[0] - a[0],
        dz = b[1] - a[1],
        u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
      return [a[0] + u * dx, a[1] + u * dz];
    }
    for (const a of D.a) {
      const info = window.KaistRoadData.forArea(a);
      if (a.t === "pitch") court(a, info);
      if (a.t === "track" && info.holes?.length) {
        const inner = info.holes[0],
          p = a.p;
        const outer = inner.map((q) =>
          p
            .map((v, i) => nearestPoint(q, v, p[(i + 1) % p.length]))
            .reduce((a, b) => (Math.hypot(q[0] - a[0], q[1] - a[1]) < Math.hypot(q[0] - b[0], q[1] - b[1]) ? a : b))
        );
        const widths = outer.map((v, i) => Math.hypot(v[0] - inner[i][0], v[1] - inner[i][1])).sort((a, b) => a - b);
        const lanes = Math.max(1, Math.round(widths[Math.floor(widths.length * 0.5)] / 1.22));
        for (let j = 0; j <= lanes; j++) {
          const ring = inner.map((q, i) => q.map((v, k) => v + ((outer[i][k] - v) * j) / lanes));
          for (let i = 0; i < ring.length; i++) line(ring[i], ring[(i + 1) % ring.length], 0.095);
        }
      }
      // E8 학생회관 앞 주차마당의 굽은 1열 구획. OSM 양쪽 테두리 안쪽에만 선을 그린다.
      if (info.appearance === "e8-parking") {
        const outer = a.p.slice(1, 15),
          inner = a.p.slice(15).concat([a.p[0]]);
        let carry = 1.25;
        for (let i = 1; i < outer.length; i++) {
          const p = outer[i - 1],
            q = outer[i],
            len = Math.hypot(q[0] - p[0], q[1] - p[1]);
          for (; carry < len; carry += 2.55) {
            const at = p.map((v, k) => v + ((q[k] - v) * carry) / len);
            const end = inner
              .slice(1)
              .map((v, j) => nearestPoint(at, v, inner[j]))
              .reduce((a, b) =>
                Math.hypot(at[0] - a[0], at[1] - a[1]) < Math.hypot(at[0] - b[0], at[1] - b[1]) ? a : b
              );
            line(at, end, 0.12);
          }
          carry -= len;
        }
      }
    }
    if (!indices.length) return;
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
    geo.setIndex(indices);
    const mat = new T.MeshBasicMaterial({
      color: "#dedbd0",
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });
    const mesh = new T.Mesh(geo, mat);
    mesh.name = "ground-markings";
    K.scene.add(mesh);
  }
  // 주차장과 수면처럼 선명한 경계가 있는 넓은 면은 필지 외곽과 내륜을 직접 삼각분할한다.
  const vectorKinds = new Set([
    "parking",
    "bicycle_parking",
    "outdoor_seating",
    "track",
    "pitch",
    "reservoir",
    "basin",
    "water",
    "swimming_pool"
  ]);
  // E8 동쪽의 OSM 주차면은 차가 서는 부채꼴만 포함한다. 항공사진상 같은 블록이
  // 바깥 주차선부터 회차로와 동쪽 진입부 사이로 이어지며 중앙에는 작은 화단이 있다.
  const e8Island = Array.from({ length: 16 }, (_, i) => {
    const angle = (i * Math.PI) / 8;
    return [51.3 + 2.06 * Math.cos(angle), 280.9 + 2.36 * Math.sin(angle)];
  });
  function parcelRings(a, info) {
    if (info.appearance === "e8-parking") {
      const apron = a.p.slice(1, 15).concat([
        [62.8, 286.1],
        [68.7, 280.9],
        [73.8, 278.2],
        [78.5, 271.4],
        [73.8, 268.1],
        [67.2, 270.6],
        [61.2, 271.8],
        [55.5, 271.4],
        [49.2, 269.2]
      ]);
      return [apron, [e8Island]];
    }
    return [a.p, info.holes || []];
  }
  function hardSurfaces(K, areas, material) {
    const T = K.T,
      p = [],
      rgb = [],
      weights = [],
      indices = [];
    const color = new T.Color();
    function append(ring) {
      let clean = ring.filter((v, i) => i === 0 || Math.hypot(v[0] - ring[i - 1][0], v[1] - ring[i - 1][1]) > 0.005);
      if (clean.length > 1 && Math.hypot(clean.at(-1)[0] - clean[0][0], clean.at(-1)[1] - clean[0][1]) < 0.005)
        clean.pop();
      return clean.map((q) => new T.Vector2(...q));
    }
    for (const a of areas) {
      if (!vectorKinds.has(a.t) || a.t === "water") continue;
      const info = window.KaistRoadData.forArea(a),
        style = areaSurface(a, info);
      if (!style) continue;
      const [outer, inner] = parcelRings(a, info);
      const shape = append(outer),
        holes = inner.map(append).filter((r) => r.length >= 3);
      if (shape.length < 3) continue;
      const faces = T.ShapeUtils.triangulateShape(shape, holes),
        points = shape.concat(...holes);
      const tint = color.set(style[0]),
        vmask = parseInt(style[1].slice(1), 16);
      const block = info.appearance === "e8-parking" || ["paving_stones", "sett"].includes(info.surface);
      // 북측 운동장(N13). 항공사진과 겹치는 두 경기면만 교대 잔디 띠와 흙 내야로 표시한다.
      const northField = a.t === "pitch" && a.p.every(([x, z]) => x >= -110 && x < 0 && z >= -305 && z <= -200);
      const northSoccer = northField && info.sport === "soccer",
        northBaseball = northField && info.sport === "baseball";
      for (const face of faces)
        K.drapeGround(
          face.map((i) => [points[i].x, points[i].y]),
          (cell) => {
            const start = p.length / 3;
            if (cell.length < 3) return;
            for (const [x, z] of cell) {
              p.push(x, K.hAt(x, z), z);
              rgb.push(tint.r, tint.g, tint.b);
              // 특수 경기면에서는 기존 속성의 앞 두 값으로 미터 단위 경기장 좌표를 보낸다.
              if (northSoccer) weights.push(z + 0.017 * x, 0, 0, -1);
              else if (northBaseball) weights.push(x + 89, z + 280.8, 0, -2);
              else weights.push((vmask >> 16) / 255, ((vmask >> 8) & 255) / 255, (vmask & 255) / 255, block ? 1 : 0);
            }
            for (let i = 1; i < cell.length - 1; i++) {
              const [o, u, v] = [cell[0], cell[i], cell[i + 1]],
                cross = (u[0] - o[0]) * (v[1] - o[1]) - (u[1] - o[1]) * (v[0] - o[0]);
              if (Math.abs(cross) > 1e-8)
                indices.push(start, start + (cross > 0 ? i + 1 : i), start + (cross > 0 ? i : i + 1));
            }
          }
        );
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(p, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
    geo.setAttribute("landCover", new T.Float32BufferAttribute(weights, 4));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new T.Mesh(geo, material);
    mesh.receiveShadow = true;
    mesh.name = "ground-parcels";
    mesh.renderOrder = -1;
    K.scene.add(mesh);
  }
  // 갑천의 자연 초지는 짧게 깎은 캠퍼스 잔디와 달리, 물길 방향으로
  // 짙은 관목과 밝은 풀밭이 이어진다. 마스크와 별도로 미터 단위 지표색만 바꾼다.
  function floodplainGrass(pen, sx, sz) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 192;
    const ctx = canvas.getContext("2d"), grid = new Float32Array(32 * 32);
    let seed = 5869;
    for (let i = 0; i < grid.length; i++)
      grid[i] = ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    function noise(x, y, cols, rows) {
      const sample = (u, v) => grid[(u & (cols - 1)) + (v & (rows - 1)) * 32];
      const a = Math.floor(x), b = Math.floor(y);
      const u = x - a, v = y - b, t = u * u * (3 - 2 * u), s = v * v * (3 - 2 * v);
      return (1 - s) * ((1 - t) * sample(a, b) + t * sample(a + 1, b)) +
        s * ((1 - t) * sample(a, b + 1) + t * sample(a + 1, b + 1));
    }
    const pixels = ctx.createImageData(192, 192);
    for (let y = 0; y < 192; y++) for (let x = 0; x < 192; x++) {
      // Both diagonal coordinates wrap at the texture edges. Vegetation bands
      // follow the NE–SW channel, with shorter clearings breaking them up.
      const across = (x + y) / 12, along = (x - y) / 48;
      const v = .46 * noise(across, along, 16, 4) + .40 * noise(x / 24, y / 24, 8, 8)
        + .14 * noise(x / 3, y / 3, 32, 32);
      const i = (y * 192 + x) * 4;
      pixels.data[i] = 43 + 60 * v;
      pixels.data[i + 1] = 66 + 59 * v;
      pixels.data[i + 2] = 36 + 39 * v;
      pixels.data[i + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
    const pattern = pen.createPattern(canvas, "repeat");
    pattern.setTransform(new DOMMatrix().scale(sx, sz));
    return pattern;
  }
  window.KaistCampusGround = function (K, D, geometry, waterBodies) {
    const T = K.T,
      [x0, z0, x1, z1] = D.bounds,
      w = K.mobile ? 1024 : 2048,
      h = Math.round((w * (z1 - z0)) / (x1 - x0));
    const canvas = () => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      return c;
    };
    const overview = canvas(),
      mask = canvas();
    const overviewPen = overview.getContext("2d"),
      maskPen = mask.getContext("2d");
    const sx = w / (x1 - x0),
      sz = h / (z1 - z0);
    const riverGrass = floodplainGrass(overviewPen, sx, sz);
    const riverbankNodes = new Set(waterBodies.filter(b => b.name === "갑천" || b.name === "유성천")
      .flatMap(b => b.outer.map(p => p.join(","))));
    const floodParks = new Set(D.a.filter(a => a.t === "recreation_ground" &&
      a.p.some(p => riverbankNodes.has(p.join(",")))));
    const order = Object.keys(surfaces);
    const areas = D.a
      .filter((a) => surfaces[a.t] || northAthletics(a))
      .sort((a, b) => order.indexOf(a.t) - order.indexOf(b.t));
    function path(rings) {
      const outline = new Path2D();
      for (const ring of rings) {
        if (!ring.length) continue;
        outline.moveTo((ring[0][0] - x0) * sx, (ring[0][1] - z0) * sz);
        for (let i = 1; i < ring.length; i++) outline.lineTo((ring[i][0] - x0) * sx, (ring[i][1] - z0) * sz);
        outline.closePath();
      }
      return outline;
    }
    function paint(mapped, weights) {
      for (const [ctx, image, background] of [
        [overviewPen, mapped, "#929075"],
        [maskPen, weights, "#b62200"]
      ]) {
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, w, h);
        if (image) ctx.drawImage(image, 0, 0, w, h);
      }
      // Grassy floodbanks visible beside the low-water channels. The mapped
      // paths, sports grounds and individual land-cover parcels override this.
      for (const body of waterBodies) {
        if (!["탄동천","갑천","유성천"].includes(body.name)) continue;
        const outline=path([body.outer,...body.holes]);
        for(const [pen,style] of [[overviewPen,"#808b5a"],[maskPen,"#ef1000"]]) {
          pen.strokeStyle=style;pen.lineJoin="round";
          pen.lineWidth=(body.name==="탄동천"?15:9)*sx;
          pen.stroke(outline);
        }
      }
      for (const a of areas) {
        const info = window.KaistRoadData.forArea(a),
          style = areaSurface(a, info);
        if (!style) continue;
        const holes = info.holes || [],
          ring = path([a.p, ...holes]);
        if (!vectorKinds.has(a.t)) {
          overviewPen.fillStyle = a.t === "grassland" ? riverGrass : style[0];
          overviewPen.fill(ring, "evenodd");
          if (floodParks.has(a)) {
            overviewPen.globalAlpha = .72;
            overviewPen.fillStyle = riverGrass;
            overviewPen.fill(ring, "evenodd");
            overviewPen.globalAlpha = 1;
          }
          maskPen.fillStyle = style[1];
          maskPen.fill(ring, "evenodd");
        }
        if (info.appearance === "e8-parking") {
          const island = path([e8Island]);
          overviewPen.fillStyle = lawn[0];
          overviewPen.fill(island);
          maskPen.fillStyle = lawn[1];
          maskPen.fill(island);
        }
        if (info.water === "pond" && holes.length) {
          const islands = path(holes);
          overviewPen.fillStyle = woodland[0];
          overviewPen.fill(islands);
          maskPen.fillStyle = woodland[1];
          maskPen.fill(islands);
        }
      }
      // Pale, unmarked earth court between the east bank paths (aerial survey).
      const earthCourt = path([[[528,598],[611,543],[640,580],[556,642]]]);
      overviewPen.fillStyle = "#baa886";
      overviewPen.fill(earthCourt);
      maskPen.fillStyle = "#00ed00";
      maskPen.fill(earthCourt);
    }
    paint();
    const map = new T.CanvasTexture(overview),
      coverage = new T.CanvasTexture(mask);
    const anisotropy = Math.min(8, K.renderer.capabilities.getMaxAnisotropy());
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = coverage.anisotropy = anisotropy;
    K.groundCanvas = overview;
    K.groundTexture = map;
    K.toTex = (x, z) => [(x - x0) * sx, (z - z0) * sz];
    function fallback(rgb) {
      const tex = new T.DataTexture(new Uint8Array([...rgb, 255]), 1, 1);
      tex.needsUpdate = true;
      return { value: tex };
    }
    const lawnMap = fallback([110, 96, 62]),
      soilMap = fallback([161, 128, 87]);
    // 같은 지표의 큰 DEM 삼각형과 더 작은 필지 조각 사이에서 깊이 반올림으로 생기는 깜빡임 방지.
    const mat = new T.MeshStandardMaterial({
      map,
      roughness: 0.93,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 4
    });
    const parcels = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.93,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });
    for (const surfaceMaterial of [mat, parcels]) {
      const vector = surfaceMaterial === parcels;
      surfaceMaterial.customProgramCacheKey = () => (vector ? "land-parcel" : "land-base");
      surfaceMaterial.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, { surfaceCover: { value: coverage }, lawnMap, soilMap });
        shader.vertexShader =
          "varying vec2 groundXZ;\n" +
          shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\ngroundXZ=position.xz;");
        if (vector) {
          shader.vertexShader =
            "attribute vec4 landCover; varying vec4 landWeight;\n" +
            shader.vertexShader.replace("#include <color_vertex>", "#include <color_vertex>\nlandWeight=landCover;");
          shader.fragmentShader = "varying vec4 landWeight;\n" + shader.fragmentShader;
        }
        shader.fragmentShader =
          "varying vec2 groundXZ; uniform sampler2D lawnMap, soilMap, surfaceCover;\n" + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <color_fragment>",
          `#include <color_fragment>
        vec3 cov=${vector ? "landWeight.rgb" : "texture2D(surfaceCover,vMapUv).rgb"};
        vec2 pos=groundXZ;
        // 타일 결 방향은 여러 미터에 걸쳐 바꿔 잔디와 낙엽 무늬의 반복을 줄인다.
        vec2 turned=mat2(.8,-.6,.6,.8)*pos;
        float blend=smoothstep(-.68,.68,sin(pos.x*.29+sin(pos.y*.21))*.7+sin(pos.y*.37)*.5);
        vec3 grass=mix(texture2D(lawnMap,pos/2.51).rgb,texture2D(lawnMap,turned/2.87+.37).rgb,blend);
        vec3 soil=mix(texture2D(soilMap,pos/2.14).rgb,texture2D(soilMap,turned/2.55).rgb,blend);
        vec3 grassDetail=grass/vec3(.431,.377,.243), soilDetail=soil/vec3(.631,.501,.343);
        ${
          vector
            ? `if(landWeight.a<-.5){
          cov=vec3(1.,0.,0.);
          if(landWeight.a< -1.5){
            // 항공사진의 약 27m 베이스 간격, 2m 폭 주로와 베이스 주위·마운드의 흙 원.
            vec2 field=landWeight.rg;
            vec2 corner=abs(field)-vec2(13.3,13.2);
            float wear=.24*sin(field.x*1.8)*cos(field.y*1.3);
            float bases=length(corner)-4.45+wear, mound=length(field+vec2(1.6,.4))-5.1+wear;
            float path=abs(max(corner.x,corner.y))-1.05;
            float aa=max(.12,fwidth(bases)*.6);
            float baseSoil=1.-smoothstep(-aa,aa,min(bases,mound));
            float soil=max(baseSoil,1.-smoothstep(-aa,aa,path));
            diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.35,.145,.072),vec3(.56,.35,.17),baseSoil),soil);
            cov=mix(cov,vec3(0.,.73,0.),soil);
          }else{
            // 남북 경기장의 길이를 따라 4m 안팎의 명암 띠가 반복된다.
            float wave=cos(landWeight.r*.7854);
            float visible=1.-smoothstep(.5,2.5,fwidth(landWeight.r)*.7854);
            diffuseColor.rgb*=1.+.095*visible*(2.*smoothstep(-.2,.2,wave)-1.);
          }
        }`
            : ""
        }
        float urban=max(0.,1.-cov.r-cov.g-cov.b);
        float grain=texture2D(soilMap,turned/.65).g/.501;
        ${
          vector
            ? `if(landWeight.a>.5){
          vec2 block=mat2(.94,-.342,.342,.94)*pos/vec2(.21,.105);
          vec2 footprint=max(fwidth(block),vec2(.001));block.x+=.5*mod(floor(block.y),2.);
          vec2 joint=abs(fract(block+.5)-.5);
          vec2 seam=1.-smoothstep(vec2(0.),vec2(.018,.038)+footprint*.5,joint);
          float visible=1.-smoothstep(.18,.95,max(footprint.x,footprint.y));
          float mottling=texture2D(soilMap,(mod(floor(block),193.)+.5)/193.).g-.50;
          diffuseColor.rgb*=1.+visible*(mottling*.34-max(seam.x,seam.y)*.38);
        }`
            : ""
        }
        float broad=.5*sin(pos.x*.17+sin(pos.y*.13))+.5*sin(dot(pos,vec2(.077,.085)));
        diffuseColor.rgb *= clamp(vec3(1.)+(grassDetail-1.)*cov.r*.88+(soilDetail-1.)*cov.g*.73
          +vec3((grain-1.)*.17*urban+broad*.092*(cov.r+cov.g)),.44,1.8);
        float ripples=sin(dot(pos,vec2(2.3,7.6))+.9*sin(pos.x*2.15))*sin(pos.y*1.83+pos.x*.53);
        ripples*=1.-smoothstep(.5,2.9,fwidth(dot(pos,vec2(2.3,7.6))));
        diffuseColor.rgb*=1.+cov.b*ripples*.065;`
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `
        float grazing=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);
        outgoingLight=mix(outgoingLight,vec3(.32,.46,.53),cov.b*(.08+.37*grazing+.035*ripples));
        #include <opaque_fragment>`
        );
      };
    }
    const ground = new T.Mesh(geometry, mat);
    ground.name = "ground";
    ground.receiveShadow = true;
    ground.renderOrder = -2;
    K.scene.add(ground);
    K.ground = ground;
    window.KaistCampusWater.draw(K,waterBodies);
    hardSurfaces(K, areas, parcels);
    drawGroundLines(K, D);

    // 저해상도 위성 분류는 OSM이 표면을 명시하지 않은 구역에만 남는다.
    const seedCover = async () => {
      const image = new Image();
      image.src = "content/ground/cover.png";
      await image.decode();
      const small = () => {
        const c = document.createElement("canvas");
        c.width = image.width;
        c.height = image.height;
        return c;
      };
      const base = small(),
        weights = small(),
        ctx = base.getContext("2d"),
        wc = weights.getContext("2d");
      ctx.drawImage(image, 0, 0);
      const src = ctx.getImageData(0, 0, image.width, image.height),
        colors = ctx.createImageData(image.width, image.height);
      const mix = wc.createImageData(image.width, image.height);
      for (let i = 0; i < src.data.length; i += 4) {
        const tree = src.data[i] / 255,
          grass = src.data[i + 1] / 255,
          paved = src.data[i + 2] / 255;
        const bare = Math.max(0, 1 - tree - grass - paved);
        colors.data[i] = tree * 97 + grass * 137 + paved * 153 + bare * 149;
        colors.data[i + 1] = tree * 109 + grass * 145 + paved * 148 + bare * 137;
        colors.data[i + 2] = tree * 72 + grass * 90 + paved * 137 + bare * 105;
        colors.data[i + 3] = 255;
        mix.data[i] = grass * 255;
        mix.data[i + 1] = (tree + 0.52 * bare) * 255;
        mix.data[i + 3] = 255;
      }
      ctx.putImageData(colors, 0, 0);
      wc.putImageData(mix, 0, 0);
      paint(base, weights);
      map.needsUpdate = coverage.needsUpdate = true;
    };
    const loader = new T.TextureLoader();
    async function detail(file, slot) {
      const texture = await loader.loadAsync("content/ground/" + file + ".jpg");
      texture.wrapS = texture.wrapT = T.RepeatWrapping;
      texture.anisotropy = anisotropy;
      slot.value.dispose();
      slot.value = texture;
    }
    // 세부 재질은 첫 게임 화면을 띄운 뒤 가져온다. 기본 재질은 저속 연결에서도 그려진다.
    ground.userData.ready = new Promise((resolve) => {
      const load = () => resolve(Promise.allSettled([seedCover(), detail("grass", lawnMap), detail("soil", soilMap)]));
      if (window.requestIdleCallback) requestIdleCallback(load, { timeout: 800 });
      else setTimeout(load, 0);
    });
  };
})();
