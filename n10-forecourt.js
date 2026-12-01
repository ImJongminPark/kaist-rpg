/* n10-forecourt.js: 교양분관(N10) 남쪽 앞마당의 소품. 신학관에서 교분으로 걸어올 때 보이는 쪽이다.
   교분과 실습동(N9) 사이 보도를 덮는 지붕, 출입문, 벤치와 책상, 가로등, 둥근 관목, 낮은 벽돌 화단, 자전거 거치대 두 곳.
   건물 앞 보도와 그 아래 보도 사이의 빈 띠(z -437 ~ -433), 그리고 그 남쪽 잔디에만 놓고 보도와 계단 자리는 비워 둔다.
   모두 꼭짓점 색으로 칠해 메시 하나로 합친다(그리기 호출 1번). 건물 모델과 텍스처는 건드리지 않는다.
   걸어서 통과하지 못하게 K.buildingAt 의 보행 판정(pedestrian=true)에만 소품 자리를 더한다. */
window.KRPG.onBuilt(K => {
  "use strict";
  const T = window.THREE;
  if (!K.buildings.some(B => B.b.d === "N10" && B.b.in)) return;

  const pos = [], nor = [], col = [], tint = new T.Color(), base = new T.Matrix4(), m = new T.Matrix4();
  const q = new T.Quaternion(), e = new T.Euler(), at = new T.Vector3(), size = new T.Vector3(), up = new T.Vector3(0, 0, 1), dir = new T.Vector3();
  function push(geo, color) {
    const g = geo.index ? geo.toNonIndexed() : geo; g.applyMatrix4(m);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    tint.set(color); for (let i = 0; i < g.attributes.position.count; i++) col.push(tint.r, tint.g, tint.b);
    g.dispose(); if (g !== geo) geo.dispose();
  }
  function add(geo, color, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    m.compose(at.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), size.set(sx, sy, sz)).premultiply(base); push(geo, color);
  }
  const box = (w, h, d, color, ...p) => add(new T.BoxGeometry(w, h, d), color, ...p);
  // 두 점을 잇는 막대
  function bar(a, b, t, color) {
    dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const len = dir.length();
    m.compose(at.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q.setFromUnitVectors(up, dir.normalize()), size.set(1, 1, 1)).premultiply(base);
    push(new T.BoxGeometry(t, t, len), color);
  }
  const blocks = []; // [x0, z0, x1, z1] 보행 충돌 상자
  const place = (x, z, yaw = 0) => base.makeTranslation(x, K.hAt(x, z), z).multiply(m.makeRotationY(yaw));

  // 자전거: 앞바퀴가 +z, 바닥 가운데가 원점
  function bike(x, z, yaw, frame, lean) {
    place(x, z, yaw); base.multiply(m.makeRotationZ(lean));
    const R = [0, .33, -.5], F = [0, .33, .5], BB = [0, .3, -.05], S = [0, .8, -.2], H = [0, .82, .3];
    for (const hub of [R, F]) add(new T.TorusGeometry(.31, .025, 5, 14), "#22262a", hub[0], hub[1], hub[2], 0, Math.PI / 2, 0);
    bar(R, BB, .03, frame); bar(R, S, .025, frame); bar(BB, S, .035, frame); bar(S, H, .035, frame); bar(BB, H, .035, frame);
    bar(H, F, .03, "#8d949a"); bar([0, .8, -.2], [0, .92, -.23], .025, "#8d949a"); bar(H, [0, .96, .27], .025, "#8d949a");
    box(.48, .03, .03, "#2b2f33", 0, .96, .27); box(.13, .04, .25, "#2b2f33", 0, .93, -.24);
  }
  const FRAMES = ["#2f6fb0", "#c0392b", "#e0e3e6", "#2e8b57", "#f0b429", "#3a3f45", "#7d5ba6"];
  function rack(x0, z, count, seed) { // 앞바퀴와 가로대가 건물 쪽(북쪽, -z)
    const gap = .72, y = K.hAt(x0, z);
    base.makeTranslation(x0, y, z);
    bar([-.3, .5, -.55], [(count - 1) * gap + .3, .5, -.55], .05, "#9aa0a6"); // 거치대 가로대
    for (const x of [-.3, (count - 1) * gap + .3]) bar([x, 0, -.55], [x, .5, -.55], .05, "#9aa0a6");
    for (let i = 0; i < count; i++) {
      if ((i * 7 + seed) % 5 === 3) continue; // 빈 칸도 하나쯤
      bike(x0 + i * gap, z, Math.PI, FRAMES[(i * 3 + seed) % FRAMES.length], ((i * 5 + seed) % 3 - 1) * .09);
    }
    blocks.push([x0 - .5, z - .8, x0 + (count - 1) * gap + .5, z + .8]);
  }
  rack(-69.7, -435.1, 7, 1);
  rack(-46.2, -435.1, 5, 4);

  // 벤치: 앉는 쪽이 +z
  function bench(x, z, yaw) {
    place(x, z, yaw);
    const wood = "#a9783f", metal = "#3a3f45";
    for (let i = 0; i < 3; i++) box(1.6, .04, .12, wood, 0, .45, -.14 + i * .14);
    for (let i = 0; i < 2; i++) box(1.6, .11, .035, wood, 0, .66 + i * .16, -.26 - i * .03, -.18);
    for (const sx of [-1, 1]) { box(.05, .45, .4, metal, sx * .68, .225, 0); bar([sx * .68, .45, -.2], [sx * .68, .9, -.31], .05, metal); }
    const c = Math.abs(Math.cos(yaw)), n = Math.abs(Math.sin(yaw)), hx = .85 * c + .3 * n, hz = .85 * n + .3 * c;
    blocks.push([x - hx, z - hz, x + hx, z + hz]);
  }
  // 책상: 양쪽에 긴 의자가 붙은 야외 책상
  function desk(x, z, yaw) {
    place(x, z, yaw);
    const wood = "#b58a52", dark = "#8f6a3c";
    for (let i = 0; i < 4; i++) box(1.5, .045, .17, wood, 0, .75, -.27 + i * .18);
    for (const sz of [-1, 1]) for (let i = 0; i < 2; i++) box(1.5, .045, .13, wood, 0, .45, sz * (.62 + i * .14));
    for (const sx of [-1, 1]) {
      box(.06, .06, 1.6, dark, sx * .6, .41, 0); box(.06, .06, .7, dark, sx * .6, .7, 0);
      bar([sx * .6, 0, -.5], [sx * .6, .72, -.2], .06, dark); bar([sx * .6, 0, .5], [sx * .6, .72, .2], .06, dark);
    }
    const c = Math.abs(Math.cos(yaw)), n = Math.abs(Math.sin(yaw)), hx = .8 * c + .85 * n, hz = .8 * n + .85 * c;
    blocks.push([x - hx, z - hz, x + hx, z + hz]);
  }
  desk(-72, -435, 0);
  desk(-58.5, -427.6, 0);
  bench(-63.6, -435.3, 0);
  bench(-52.3, -428.6, Math.PI);
  bench(-68, -427, Math.PI);

  // 둥글게 다듬은 관목
  function shrub(x, z, r, color) {
    place(x, z); add(new T.SphereGeometry(r, 10, 7), color, 0, r * .72, 0, 0, 0, 0, 1, .82, 1);
    blocks.push([x - r * .8, z - r * .8, x + r * .8, z + r * .8]);
  }
  shrub(-60.6, -435.1, 1.0, "#3f6b33");
  shrub(-58.5, -434.6, .75, "#6d3f35");

  // 낮은 벽돌 화단과 그 안의 생울타리
  function planter(x0, z0, x1, z1) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, y = Math.min(K.hAt(x0, z0), K.hAt(x1, z1), K.hAt(x0, z1), K.hAt(x1, z0));
    base.makeTranslation(cx, y, cz);
    const brick = "#9a5a45", cap = "#cfc4ad", h = .5, t = .26;
    for (const s of [-1, 1]) {
      box(w, h + .4, t, brick, 0, (h - .4) / 2, s * (d - t) / 2); box(w + .06, .06, t + .06, cap, 0, h + .03, s * (d - t) / 2);
      box(t, h + .4, d - 2 * t, brick, s * (w - t) / 2, (h - .4) / 2, 0); box(t + .06, .06, d - 2 * t, cap, s * (w - t) / 2, h + .03, 0);
    }
    box(w - 2 * t, .1, d - 2 * t, "#5b4a3a", 0, h - .1, 0);
    box(w - 2 * t - .3, .7, d - 2 * t - .3, "#4d7a3c", 0, h + .3, 0);
    blocks.push([x0, z0, x1, z1]);
  }
  planter(-51.7, -436.5, -47.4, -433.7);

  // 등이 세 개 달린 가로등
  (function lamp(x, z) {
    place(x, z);
    add(new T.CylinderGeometry(.06, .08, 4.3, 8), "#1d2023", 0, 2.15, 0); add(new T.CylinderGeometry(.14, .16, .3, 8), "#1d2023", 0, .15, 0);
    bar([-.55, 4.1, 0], [.55, 4.1, 0], .05, "#1d2023");
    for (const [gx, gy] of [[-.55, 4.32], [0, 4.55], [.55, 4.32]]) { bar([gx, 4.1, 0], [gx, gy - .18, 0], .04, "#1d2023"); add(new T.SphereGeometry(.2, 10, 8), "#f4f1e4", gx, gy, 0); }
    blocks.push([x - .2, z - .2, x + .2, z + .2]);
  })(-56, -435.2);

  // 남쪽 출입문: 앞마당 보도가 닿는 자리에 유리문 네 짝, 위쪽 고정창, 기둥 두 개가 받치는 차양
  (function entrance(x, wallZ) {
    place(x, wallZ + .8); base.multiply(m.makeTranslation(0, 0, -.8)); // 벽면이 z=0, 바깥이 +z, 높이는 문 앞 땅 기준
    const frame = "#2f3539", glass = "#3d5b66", cream = "#cfc4ad", stone = "#bdb8ab", metal = "#c9ced2";
    box(3.9, 3.25, .1, frame, 0, 1.6, .06); // 뒤판
    box(4.6, .16, 1.9, stone, 0, .06, .95); box(5.0, .1, 2.3, stone, 0, -.02, 1.1); // 문 앞 단 두 개
    for (const px of [-1.35, -.45, .45, 1.35]) box(.82, 2.25, .05, glass, px, 1.3, .13);
    for (const px of [-1.8, -.9, 0, .9, 1.8]) box(.08, 2.45, .09, frame, px, 1.3, .14);
    box(3.7, .1, .09, frame, 0, 2.5, .14); box(3.6, .5, .05, glass, 0, 2.82, .13); box(3.7, .1, .09, frame, 0, 3.12, .14);
    for (const px of [-.1, .1]) bar([px, 1.0, .19], [px, 1.5, .19], .04, metal); // 손잡이
    box(5.0, .16, 2.0, cream, 0, 3.32, 1.0); box(5.0, .3, .12, cream, 0, 3.16, 1.94); // 차양
    for (const px of [-2.25, 2.25]) { add(new T.CylinderGeometry(.13, .13, 3.2, 10), cream, px, 1.64, 1.8); blocks.push([x + px - .2, wallZ + 1.6, x + px + .2, wallZ + 2.0]); }
  })(-54, -439.3);

  // 교분과 실습동(N9) 사이 보도를 덮는 지붕: 기둥 두 줄 위에 기와를 얹은 맞배지붕이 보도를 따라 꺾인다
  (function coveredWalk(path) {
    const WIDE = 3.0, HIGH = 2.9, PIECE = 4, RUN = WIDE / 2 + .35, PITCH = .4, RISE = RUN * Math.tan(PITCH), SLOPE = RUN / Math.cos(PITCH);
    const tile = "#3d4043", rib = "#4b4f54", ridge = "#303336", beam = "#7a4f35", post = "#cfc4ad";
    for (let i = 0; i + 1 < path.length; i++) {
      const [ax, az] = path[i], [bx, bz] = path[i + 1], len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
      const n = Math.max(1, Math.round(len / PIECE)), step = len / n, yaw = Math.atan2(ux, uz);
      for (let k = 0; k < n; k++) {
        const x0 = ax + ux * step * k, z0 = az + uz * step * k, x1 = x0 + ux * step, z1 = z0 + uz * step;
        const top = Math.max(K.hAt(x0, z0), K.hAt(x1, z1)) + HIGH, extra = k === n - 1 ? WIDE / 2 + .35 : 0, L = step + extra + .04, mid = extra / 2;
        // 조각 기준 좌표: 원점이 처마 높이의 길 가운데, z 가 길 방향, x 가 길을 가로지르는 방향
        base.makeTranslation((x0 + x1) / 2, top, (z0 + z1) / 2).multiply(m.makeRotationY(yaw));
        for (const side of [-1, 1]) {
          const cx = side * RUN / 2, cy = RISE / 2, rz = -side * PITCH, nx = side * Math.sin(PITCH) * .06, ny = Math.cos(PITCH) * .06;
          box(SLOPE, .08, L, tile, cx, cy, mid, 0, 0, rz); // 기와 면
          for (let t = -L / 2 + .2; t < L / 2; t += .42) box(SLOPE, .05, .1, rib, cx + nx, cy + ny, mid + t, 0, 0, rz); // 수키와 줄
          box(.14, .06, L, rib, side * (RUN - .05), .02, mid, 0, 0, rz); // 처마 끝 막새 줄
          box(.1, .14, L, beam, side * (WIDE / 2 - .25), -.07, mid); // 도리
        }
        box(.2, .16, L, ridge, 0, RISE + .05, mid); // 용마루
        box(WIDE - .4, .1, .1, beam, 0, -.07, -step / 2); // 보
        base.identity();
        for (const side of [-1, 1]) {
          const px = x0 + uz * side * (WIDE / 2 - .25), pz = z0 - ux * side * (WIDE / 2 - .25), g = K.hAt(px, pz);
          if (K.buildingAt(px, pz) || K.roadAt(px, pz)) continue; // 건물, 찻길, 보도 위에는 기둥을 세우지 않는다
          add(new T.CylinderGeometry(.11, .11, top - .1 - g, 8), post, px, (top - .1 + g) / 2, pz);
          blocks.push([px - .18, pz - .18, px + .18, pz + .18]);
        }
      }
    }
  })([[-29.4, -441.9], [-8.4, -441.9], [-8.4, -447.1], [23.6, -447.1]]);

  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  const mesh = new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: .8 }));
  mesh.name = "n10-forecourt"; mesh.castShadow = K.tier !== "low"; mesh.receiveShadow = true;
  K.scene.add(mesh);

  const lookup = K.buildingAt, solid = { prop: "n10-forecourt", b: {} };
  K.buildingAt = (x, z, pedestrian = false) => lookup(x, z, pedestrian) ||
    (pedestrian && blocks.some(b => x > b[0] && x < b[2] && z > b[1] && z < b[3]) ? solid : null);
  K.n10Forecourt = { mesh, blocks };
});
