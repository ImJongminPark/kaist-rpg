/* 캠퍼스 원본 DEM 격자에서 운동장, 호수, 실제로 확인한 진입부의 지표를 정리한다. 단위 m. */
(() => {
  "use strict";
  const clip = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

  // THREE.PlaneGeometry는 북동점과 남서점을 이은 대각선에서 한 칸을 나눈다.
  function sample(values, side, u, v) {
    const x = clip(u, 0, side - 1),
      z = clip(v, 0, side - 1);
    const col = Math.min(side - 2, Math.floor(x)),
      row = Math.min(side - 2, Math.floor(z));
    const fx = x - col,
      fz = z - row,
      i = row * side + col;
    if (fx + fz <= 1) return values[i] * (1 - fx - fz) + values[i + 1] * fx + values[i + side] * fz;
    return values[i + side + 1] * (fx + fz - 1) + values[i + 1] * (1 - fz) + values[i + side] * (1 - fx);
  }

  // 내부는 0, 외부는 가장 가까운 변까지의 수평 거리.
  function outsideDistance(x, z, ring, signed = false) {
    let inside = false,
      closest = Infinity;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, az] = ring[j],
        [bx, bz] = ring[i],
        dx = bx - ax,
        dz = bz - az;
      if (az > z !== bz > z && x < ax + (dx * (z - az)) / dz) inside = !inside;
      const t = clip(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const ex = x - ax - t * dx,
        ez = z - az - t * dz;
      closest = Math.min(closest, ex * ex + ez * ez);
    }
    return inside ? (signed ? -Math.sqrt(closest) : 0) : Math.sqrt(closest);
  }

  window.KaistTerrainGrades = function (data) {
    const [x0, z0, x1, z1] = data.bounds,
      side = data.hm.n;
    const dx = (x1 - x0) / (side - 1),
      dz = (z1 - z0) / (side - 1);
    let base = Infinity;
    for (const h of data.hm.v) base = Math.min(base, h);
    base = Math.floor(base);
    const source = Float32Array.from(data.hm.v, (h) => h - base),
      heights = source.slice();
    const read = (values, x, z) => sample(values, side, (x - x0) / dx, (z - z0) / dz);
    const raw = (x, z) => read(source, x, z),
      hAt = (x, z) => read(heights, x, z);
    const cell = Math.hypot(dx, dz);

    function grade(rings, getLevel, shoulder, feather) {
      const points = rings.flat(),
        reach = shoulder + feather;
      const minX = Math.min(...points.map((p) => p[0])) - reach,
        maxX = Math.max(...points.map((p) => p[0])) + reach;
      const minZ = Math.min(...points.map((p) => p[1])) - reach,
        maxZ = Math.max(...points.map((p) => p[1])) + reach;
      const left = Math.max(0, Math.floor((minX - x0) / dx)),
        right = Math.min(side - 1, Math.ceil((maxX - x0) / dx));
      const top = Math.max(0, Math.floor((minZ - z0) / dz)),
        bottom = Math.min(side - 1, Math.ceil((maxZ - z0) / dz));
      for (let r = top; r <= bottom; r++)
        for (let c = left; c <= right; c++) {
          const x = x0 + c * dx,
            z = z0 + r * dz;
          let distance = Infinity;
          for (const ring of rings) distance = Math.min(distance, outsideDistance(x, z, ring));
          if (distance >= reach) continue;
          const t = clip((distance - shoulder) / feather, 0, 1);
          const weight = 1 - t * t * (3 - 2 * t),
            i = r * side + c;
          heights[i] += (getLevel(x, z) - heights[i]) * weight;
        }
    }

    // 12m DEM의 수목/옥상 표고가 들어간 가장자리는 주변 지표의 중앙값에서 완만히 연결한다.
    function medianTerrain(rings) {
      const samples = [];
      for (const ring of rings) {
        const xs = ring.map((p) => p[0]),
          zs = ring.map((p) => p[1]);
        for (let z = Math.min(...zs) + dz / 2; z <= Math.max(...zs); z += dz) {
          for (let x = Math.min(...xs) + dx / 2; x <= Math.max(...xs); x += dx) {
            if (outsideDistance(x, z, ring) === 0) samples.push(raw(x, z));
          }
        }
      }
      if (!samples.length) for (const ring of rings) for (const [x, z] of ring) samples.push(raw(x, z));
      samples.sort((a, b) => a - b);
      return samples[Math.floor(samples.length / 2)];
    }
    function plateau(rings, shoulder, feather) {
      if (!rings.length) return;
      const level = medianTerrain(rings);
      grade(rings, () => level, shoulder, feather);
    }

    const waterBodies = window.KaistCampusWater.survey(data, raw, medianTerrain);
    for (const body of waterBodies) {
      // Keep bank vertices below the surface within one grid diagonal, even
      // where a pond tip falls entirely between the 12m DEM sample posts.
      grade(
        [body.outer],
        (x, z) => {
          let d = outsideDistance(x, z, body.outer, true);
          for (const island of body.holes) d = Math.max(d, -outsideDistance(x, z, island, true));
          const below = clip(-d / 13, 0, 1) * body.depth;
          const rise = clip((d - cell) / 8, 0, 1) * 0.46;
          const shelf = body.name === "연못" ? 0.24 : body.name === "탄동천" ? 0.16 : 0.055;
          return body.levelAt(x, z) - shelf - below + rise;
        },
        cell,
        body.name === "탄동천" ? 8 : cell + 4
      );
    }

    // 수목에 붙은 도로의 DEM 단면은 보도 폭 안에서 1 m 넘게 치솟기도 한다.
    // 거리뷰에서 평탄하게 보이는 두 직선 구간만 양쪽 도로 접속점의 지표로 잇는다.
    function roadSection(start, end, halfWidth, feather = 14) {
      const vx = end[0] - start[0],
        vz = end[1] - start[1],
        len = Math.hypot(vx, vz);
      const ax = vx / len,
        az = vz / len,
        nx = -az,
        nz = ax;
      const offset = (p, d) => [p[0] + d * nx, p[1] + d * nz];
      const ring = [
        offset(start, halfWidth),
        offset(end, halfWidth),
        offset(end, -halfWidth),
        offset(start, -halfWidth)
      ];
      const h = raw(...start),
        slope = (raw(...end) - h) / len;
      grade(
        [ring],
        (x, z) => {
          const sx = x - start[0],
            sz = z - start[1];
          return h + (sx * ax + sz * az) * slope + 0.012 * (sx * nx + sz * nz);
        },
        Math.max(dx, dz) * 0.86,
        feather
      );
    }
    // 대강당 동쪽 현관을 향하는 주차장. 북동쪽으로 내려가는 경사는 남기되
    // 차로 한가운데의 DEM 솟음 때문에 현관 하부가 가려지지 않게 한다.
    const hallParking = data.a.find(a => a.t === "parking" &&
      a.p.some(([x,z]) => Math.abs(x-208)<.2 && Math.abs(z+269.7)<.2));
    if (hallParking) {
      const vestibule = [[207,-254.7],[237.8,-240.8],[228.2,-214],[220.9,-210.9],[207,-225]];
      const level = raw(223,-217);
      grade([hallParking.p,vestibule], (x,z) => level - .068*(x-223) + .006*(z+217), 7, 12);
    }
    // 여울관 지상 주차장 앞과 대운동장 북서쪽 진입로.
    roadSection([-285.8, 465.7], [-372.1, 301.5], 3.4);
    roadSection([623, -88.6], [720.1, -12.5], 3.05);

    // 마당 남쪽 차량 진입로의 DEM 종단을 먼저 연결해, 계단 보정의 끝에 골이 생기지 않게 한다.
    roadSection([-153.4, -22.8], [-149.34, -9.40], 2.8, 5);
    // 교육지원동 서쪽 부속동의 도로에서 네 단짜리 현관까지는 폭 7m의 한 마당이다.
    // 도로 접점의 높이를 유지하고 건물 쪽으로 1.7%만 올려, 넓은 첫 단을 지표가 덮지 않게 한다.
    const stairApron = [[-159.4,-24.9],[-156.8,-21.2],[-150.7,-25.4],[-153.3,-29.2]];
    const apronLevel = raw(-154.1,-23.81);
    grade([stairApron], (x,z) => apronLevel - .017 * (.574*(x+154.1) + .819*(z+23.81)), 7, 3);

    // 과학로 창고의 북쪽 셔터는 도로 옆 하역 마당으로 열린다.
    // 산비탈의 DEM이 창고 내부까지 연장되어 출입구를 막던 부분을 마당 높이에 맞춘다.
    const loadingYard = data.b.find(b => b.osm === 1527474566);
    if (loadingYard) {
      const apron = [[-424.8,-504.0],[-409.5,-504.0],[-409.5,-495.8],[-424.8,-495.8]];
      const yardLevel = raw(-429.8,-491.0);
      grade([loadingYard.p,apron], (x,z) =>
        yardLevel + .025*(x+429.8) - .012*(z+491.0), 5.5, 9);
    }

    // W5 빌리지의 계단실 세 곳은 한 층의 주차 마당을 향한다. 동쪽 숲의 격자
    // 고도가 1층을 덮던 건물과 진입 마당만 정지하고, 단지 사이의 경사는 남긴다.
    const villageCourts = [
      ["W5-1", [-412, 75.6], [-411.8, 75.5, -374, 93.5]],
      ["W5-2", [-450.4, 75.3], [-473, 75.2, -430, 85.5]],
      ["W5-3", [-439.4, 39], [-434, 39, -395, 51]],
      ["W5-4", [-489.5, 19.3], [-501, 18.5, -461, 26]],
      ["W5-5", [-459.7, -12], [-468, -13, -426, -4]]
    ];
    const pads = [];
    for (const [code, approach, [left, north, right, south]] of villageCourts) {
      const block = data.b.find((b) => b.in && b.d === code);
      if (!block) continue;
      const court = [[left, north], [right, north], [right, south], [left, south]];
      pads.push({ rings: [block.p, court], level: raw(...approach) });
    }
    if (pads.length) {
      // 서로 가까운 두 마당의 영향이 겹치는 격자점은 가까운 단의 높이에 맞춘다.
      // 그 사이 비탈은 거리로 보간해 건물을 처리하는 순서가 단차를 만들지 않게 한다.
      const neighbors = data.b.filter((b) => b.in && (b.d === "W6" || b.d === "W12" || b.osm === 504247912)).map((b) => b.p);
      const publicRoad = data.r.filter((r) => r.n === "대학로291번가길").flatMap((r) =>
        r.p.slice(1).map((b, i) => [r.p[i], b]).filter((edge) => edge.some(([x, z]) => x < -465 && z > -50 && z < 125))
      );
      const padSurface = (x, z) => {
        const toWall = Math.min(...neighbors.map((p) => outsideDistance(x, z, p)));
        const toRoad = Math.min(...publicRoad.map((edge) => outsideDistance(x, z, edge)));
        const keep = clip(Math.min(toWall - cell, toRoad - cell * 0.80) / 6, 0, 1);
        if (keep === 0) return hAt(x, z);
        let sum = 0, total = 0;
        for (const pad of pads) {
          const d = Math.min(...pad.rings.map((ring) => outsideDistance(x, z, ring)));
          const weight = 1 / Math.max(d, 1) ** 4;
          sum += pad.level * weight;
          total += weight;
        }
        const original = hAt(x, z);
        return original + keep * keep * (3 - 2 * keep) * (sum / total - original);
      };
      grade(pads.flatMap((p) => p.rings), padSurface, cell * 0.67, cell * 0.95);
    }

    // 서측 테니스장, 북측 운동장, 북측 테니스장, 대운동장 및 부속 코트.
    // 각 경기장 단지에 속하는 실제 트랙/코트 외곽만 합친다.
    const complexes = [
      [-412, -346, -330, -315],
      [-116, -326, 3, -204],
      [327, -565, 410, -530],
      [580, -72, 744, 133]
    ];
    const courts = data.a.filter((a) => a.t === "pitch" || a.t === "track");
    for (const [l, t, r, b] of complexes) {
      const rings = courts.filter((a) => a.p.every(([x, z]) => l <= x && x <= r && t <= z && z <= b)).map((a) => a.p);
      plateau(rings, cell * 0.68, cell + 3);
    }

    // N0 양쪽 도로가 만나는 지점. 긴 방향은 교내 도로와 동측 도로의 DEM 고도를 잇고
    // 차로를 가로지르는 경사만 줄여 양쪽 벽돌 문주와 도로 경계가 같은 지면에 서게 한다.
    const gate = data.b.find((b) => b.d === "N0" && b.in);
    if (gate) {
      const west = raw(390, -381.9),
        east = raw(568, -383.5);
      const roadway = (x, z) => west + ((east - west) * (x - 390)) / 178 + 0.012 * (z + 381.2);
      // 남동쪽 진입로가 갈라지는 Y자 교차로. 차로만 내려서 옆 지선에 급경사가 생기지
      // 않도록 교차로 중심과 남동쪽 도로 접속점 사이도 실제 선형으로 이어 준다.
      const junction = [516.5, -381.2],
        end = [587.8, -329.6];
      const vx = end[0] - junction[0],
        vz = end[1] - junction[1],
        span = Math.hypot(vx, vz);
      const nx = -vz / span,
        nz = vx / span;
      const flank = (point, d) => [point[0] + nx * d, point[1] + nz * d];
      const branch = [flank(junction, 5), flank(end, 5), flank(end, -5), flank(junction, -5)];
      const startHeight = roadway(...junction),
        rise = raw(...end) - startHeight;
      const road = [
        [396, -387],
        [462, -394],
        [492, -403],
        [531, -403],
        [552, -391],
        [553, -375],
        [530, -356],
        [504, -356],
        [484, -368],
        [462, -369],
        [396, -375]
      ];
      grade([road], roadway, 8, 26);
      grade(
        [branch],
        (x, z) => {
          const fraction = clip(((x - junction[0]) * vx + (z - junction[1]) * vz) / (span * span), 0, 1);
          const blend = clip((z + 381.2) / 23, 0, 1);
          const main = roadway(x, z);
          return main + (startHeight + fraction * rise - main) * blend * blend * (3 - 2 * blend);
        },
        6,
        18
      );
    }
    // E20 앞 잔디와 두 출입구는 같은 단 위에 보이며 오른쪽으로 조금 낮아진다.
    // 마당의 단만 고치고, 서쪽 접근로와 동쪽 숲 언덕으로 원 DEM을 이어 준다.
    const hall = data.b.find((b) => b.d === "E20" && b.in);
    if (hall) {
      const level = raw(530, -278);
      const lawn = [
        [526, -294],
        [549, -297],
        [556, -291],
        [556, -273],
        [550, -266],
        [527, -264],
        [522, -274]
      ];
      grade([lawn], (x, z) => level - 0.018 * (x - 530) + 0.005 * (z + 278), 6, 24);
    }

    // The north abutment is approached along the same grade across the two
    // footways and the goose crossing. Keep the water side of the abutment open.
    const duckPond = waterBodies.find((body) => body.name === "오리연못");
    if (duckPond) {
      const start = [86.2, 182.4],
        end = [110.4, 230.8];
      const run = Math.hypot(end[0] - start[0], end[1] - start[1]);
      const ax = (end[0] - start[0]) / run,
        az = (end[1] - start[1]) / run;
      const flank = (p, s) => [p[0] - az * s, p[1] + ax * s];
      const ring = [flank(start, 9), flank(end, 9), flank(end, -9), flank(start, -9)];
      const north = hAt(...start),
        south = duckPond.levelAt(...end) + 1.38;
      grade(
        [ring],
        (x, z) => {
          const bank = outsideDistance(x, z, duckPond.outer, true);
          const mix = clip((bank - 7) / 10, 0, 1);
          const along = clip(((x - start[0]) * ax + (z - start[1]) * az) / run, 0, 1);
          const target = north + (south - north) * along;
          return hAt(x, z) + (target - hAt(x, z)) * mix;
        },
        3,
        12
      );
    }

    // Where two independent river shores meet, the final bank grade must
    // satisfy both profiles. The low-water bed is shared at the confluence.
    const rivers = waterBodies.filter((b) => b.name === "유성천" || b.name === "갑천");
    for (const body of rivers) {
      grade(
        [body.outer],
        (x, z) => {
          if (body.holes.some((ring) => outsideDistance(x, z, ring, true) < -cell)) return hAt(x, z);
          return Math.min(hAt(x, z), body.levelAt(x, z) - 0.065);
        },
        cell,
        0.01
      );
    }

    // The 14m-wide duck island is smaller than two DEM cells. Subdivide just
    // the island cells; the visible dry ground and its height queries use the
    // same triangles. The outer margin keeps adjoining open water clear.
    const tiles = new Map();
    for (const body of waterBodies)
      for (const ring of body.holes) {
        const subdivisions = body.name === "오리연못" ? 8 : 4,
          margin = cell / subdivisions;
        const columns = ring.map((p) => (p[0] - x0) / dx),
          rows = ring.map((p) => (p[1] - z0) / dz);
        const left = clip(Math.floor(Math.min(...columns)), 0, side - 2),
          right = clip(Math.floor(Math.max(...columns)), 0, side - 2);
        const top = clip(Math.floor(Math.min(...rows)), 0, side - 2),
          bottom = clip(Math.floor(Math.max(...rows)), 0, side - 2);
        for (let row = top; row <= bottom; row++)
          for (let col = left; col <= right; col++) {
            const key = row * side + col;
            let tile = tiles.get(key);
            if (!tile) tile = { col, row, subdivisions, y: new Float32Array((subdivisions + 1) ** 2), raised: [] };
            for (let j = 0; j <= subdivisions; j++)
              for (let i = 0; i <= subdivisions; i++) {
                const x = x0 + (col + i / subdivisions) * dx,
                  z = z0 + (row + j / subdivisions) * dz;
                const k = j * (subdivisions + 1) + i,
                  original = hAt(x, z);
                const inland = -outsideDistance(x, z, ring, true) - margin;
                const weight = clip(inland / 3.5, 0, 1),
                  level = body.levelAt(x, z) + 0.53;
                const y = original + Math.max(0, level - original) * weight;
                if (!tile.raised[k]) tile.y[k] = original;
                if (y > tile.y[k] + 0.002) {
                  tile.y[k] = y;
                  tile.raised[k] = true;
                }
              }
            if (tile.raised.length) tiles.set(key, tile);
          }
      }
    const islandHeight = (x, z) => {
      const u = clip((x - x0) / dx, 0, side - 1),
        v = clip((z - z0) / dz, 0, side - 1),
        col = Math.min(side - 2, Math.floor(u)),
        row = Math.min(side - 2, Math.floor(v));
      const tile = tiles.get(row * side + col);
      return tile
        ? sample(tile.y, tile.subdivisions + 1, (u - col) * tile.subdivisions, (v - row) * tile.subdivisions)
        : hAt(x, z);
    };

    function geometry(T) {
      const g = new T.PlaneGeometry(x1 - x0, z1 - z0, side - 1, side - 1);
      g.rotateX(-Math.PI / 2);
      const position = g.attributes.position;
      for (let row = 0; row < side; row++)
        for (let col = 0; col < side; col++) {
          const i = row * side + col;
          position.setXYZ(i, x0 + col * dx, heights[i], z0 + row * dz);
        }
      const pos = Array.from(position.array),
        uv = Array.from(g.attributes.uv.array),
        indices = [];
      for (let row = 0; row < side - 1; row++)
        for (let col = 0; col < side - 1; col++) {
          if (tiles.has(row * side + col)) continue;
          const first = 6 * (row * (side - 1) + col);
          for (let i = 0; i < 6; i++) indices.push(g.index.array[first + i]);
        }
      for (const tile of tiles.values()) {
        const first = pos.length / 3,
          subdivisions = tile.subdivisions,
          stride = subdivisions + 1;
        for (let j = 0; j <= subdivisions; j++)
          for (let i = 0; i <= subdivisions; i++) {
            const cx = tile.col + i / subdivisions,
              cz = tile.row + j / subdivisions;
            pos.push(x0 + cx * dx, tile.y[j * stride + i], z0 + cz * dz);
            uv.push(cx / (side - 1), 1 - cz / (side - 1));
          }
        for (let j = 0; j < subdivisions; j++)
          for (let i = 0; i < subdivisions; i++) {
            const a = j * stride + i,
              b = a + 1,
              c = a + stride,
              d = c + 1;
            indices.push(first + a, first + c, first + b);
            indices.push(first + b, first + c, first + d);
          }
      }
      g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      g.deleteAttribute("normal");
      g.setIndex(indices);
      g.computeVertexNormals();
      return g;
    }
    return { base, hAt: islandHeight, geometry, waterBodies };
  };
})();
