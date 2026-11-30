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
  function outsideDistance(x, z, ring) {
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
    return inside ? 0 : Math.sqrt(closest);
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

    const pond = data.a.find((a) => a.n === "오리연못" && a.t === "water");
    if (pond) plateau([pond.p], cell, cell + 9);

    // 수목에 붙은 도로의 DEM 단면은 보도 폭 안에서 1 m 넘게 치솟기도 한다.
    // 거리뷰에서 평탄하게 보이는 두 직선 구간만 양쪽 도로 접속점의 지표로 잇는다.
    function roadSection(start, end, halfWidth) {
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
        14
      );
    }
    // 여울관 지상 주차장 앞과 대운동장 북서쪽 진입로.
    roadSection([-285.8, 465.7], [-372.1, 301.5], 3.4);
    roadSection([623, -88.6], [720.1, -12.5], 3.05);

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

    function geometry(T) {
      const g = new T.PlaneGeometry(x1 - x0, z1 - z0, side - 1, side - 1);
      g.rotateX(-Math.PI / 2);
      const position = g.attributes.position;
      for (let row = 0; row < side; row++)
        for (let col = 0; col < side; col++) {
          const i = row * side + col;
          position.setXYZ(i, x0 + col * dx, heights[i], z0 + row * dz);
        }
      g.computeVertexNormals();
      return g;
    }
    return { base, hAt, geometry };
  };
})();
