/* design-chairs.js: 산업디자인학과동(N25) 앞에 놓인, 학생들이 과제로 만든 나무 의자 여섯 개.
   모양이 서로 다른 의자를 상자와 원기둥으로 짓고 꼭짓점 색으로 칠해 메시 하나로 합친다(그리기 호출 1번).
   자리는 건물 남쪽 벽 앞에서 LOTTE-KAIST 디자인센터 쪽 끝이다. 의자 모양은 지어낸 것이다.
   걸어서 통과하지 못하게 K.buildingAt 의 보행 판정(pedestrian=true)에만 의자 자리를 더한다. */
window.KRPG.onBuilt(K => {
  "use strict";
  const T = window.THREE, B = K.buildings.find(B => B.b.d === "N25" && B.b.in);
  if (!B) return;
  // 놓을 자리: 건물 남쪽 벽 앞, LOTTE-KAIST 디자인센터(N25-1) 쪽 끝에 한 줄. 재학생이 화면에서 짚어 준 자리다.
  // 서쪽(LOTTE 쪽)에서 동쪽으로 GAP 간격, 의자는 남쪽(+z)을 본다. 건물, 길, 물과 겹치는 칸은 건너뛴다.
  const GAP = 2.3, N = 6, WEST = 49, ROW = -399.8;
  const free = (x, z) => !K.buildingAt(x, z) && !K.roadAt(x, z) && K.waterAt(x, z) === null;
  const best = { yaw: 0, spots: Array.from({ length: N }, (_, k) => [WEST + k * GAP, ROW]).filter(([x, z]) => free(x, z)) };
  if (!best.spots.length) return;

  // 조각을 한 메시로 모은다. 의자 기준 좌표는 바닥 가운데가 원점, 앉는 쪽이 +z
  const pos = [], nor = [], col = [], tint = new T.Color(), base = new T.Matrix4(), m = new T.Matrix4();
  const q = new T.Quaternion(), e = new T.Euler(), one = new T.Vector3(1, 1, 1), at = new T.Vector3();
  function add(geo, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    m.compose(at.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), one).premultiply(base);
    const g = geo.toNonIndexed(); g.applyMatrix4(m);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    tint.set(color); for (let i = 0; i < g.attributes.position.count; i++) col.push(tint.r, tint.g, tint.b);
    g.dispose(); geo.dispose();
  }
  const box = (w, h, d, color, ...p) => add(new T.BoxGeometry(w, h, d), color, ...p);
  const rod = (r, h, color, ...p) => add(new T.CylinderGeometry(r, r, h, 10), color, ...p);

  const CHAIRS = [
    function ladderBack() { // 등받이가 키만큼 높은 사다리 의자
      const c = "#b98a54", d = "#a2733f";
      for (const sx of [-1, 1]) { box(.05, .45, .05, c, sx * .19, .225, .19); box(.05, 1.5, .05, c, sx * .19, .75, -.19); }
      box(.46, .04, .46, d, 0, .47, 0);
      for (let i = 0; i < 4; i++) box(.38, .06, .02, d, 0, .75 + i * .2, -.19);
    },
    function threeLegStool() { // 다리가 셋인 둥근 스툴
      rod(.2, .05, "#8c5a2b", 0, .64, 0);
      for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3; rod(.025, .66, "#6f4423", Math.sin(a) * .15, .31, Math.cos(a) * .15, Math.cos(a) * .2, 0, -Math.sin(a) * .2); }
    },
    function zigzag() { // 판 네 장을 지그재그로 이은 의자
      const c = "#d9b77a";
      box(.4, .04, .5, c, 0, .02, 0); box(.4, .04, .64, c, 0, .24, 0, -.675);
      box(.4, .04, .5, c, 0, .46, 0); box(.4, .66, .04, c, 0, .79, -.26, -.1);
    },
    function boxArmchair() { // 판재로 짠 상자 모양 안락의자
      const c = "#6f4a2a", d = "#84593a";
      for (const sx of [-1, 1]) box(.04, .62, .52, c, sx * .27, .31, 0);
      box(.58, .9, .04, c, 0, .45, -.26); box(.5, .05, .5, d, 0, .4, 0);
    },
    function waveBench() { // 살의 높이가 물결치는 벤치
      for (let i = 0; i < 9; i++) box(1.4, .035, .065, i % 2 ? "#c79a5b" : "#b88a4d", 0, .43 + .045 * Math.sin(i * .8), -.3 + i * .075);
      for (const sx of [-1, 1]) box(.06, .42, .62, "#9a6f3c", sx * .55, .21, 0);
    },
    function rocker() { // 굽은 받침을 단 흔들의자
      const c = "#a8743c", d = "#946331";
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) box(.04, .4, .04, c, sx * .2, .23, sz * .19);
        box(.04, .04, .32, d, sx * .2, .02, 0); box(.04, .04, .3, d, sx * .2, .06, .29, -.3); box(.04, .04, .3, d, sx * .2, .06, -.29, .3);
      }
      box(.46, .04, .46, c, 0, .44, 0, .08); box(.46, .7, .04, c, 0, .82, -.25, -.18);
    }
  ];
  const turn = new T.Matrix4(), spots = best.spots.slice(0, CHAIRS.length);
  spots.forEach(([x, z], i) => {
    base.makeTranslation(x, K.hAt(x, z), z).multiply(turn.makeRotationY(best.yaw + ((i * 37) % 9 - 4) * .06));
    CHAIRS[i]();
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  const mesh = new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: .82 }));
  mesh.name = "design-chairs"; mesh.castShadow = K.tier !== "low"; mesh.receiveShadow = true;
  K.scene.add(mesh);

  const lookup = K.buildingAt, solid = { prop: "chair", b: {} };
  K.buildingAt = (x, z, pedestrian = false) => lookup(x, z, pedestrian) ||
    (pedestrian && spots.some((s, i) => Math.abs(x - s[0]) < (i === 4 ? .8 : .42) && Math.abs(z - s[1]) < (i === 4 ? .8 : .42)) ? solid : null);
  K.designChairs = { mesh, spots, yaw: best.yaw };
});
