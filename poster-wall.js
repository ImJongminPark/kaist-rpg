/* poster-wall.js: 신학관(N13-1)과 스포츠 컴플렉스(N3) 사이 내리막길에서 스포츠 컴플렉스 쪽에 선 벽과 동아리 홍보 포스터.
   벽은 계단과 건물 앞 보도 사이 단차에 서고, 포스터는 내리막길을 보는 서쪽 면에 붙는다.
   벽은 InstancedMesh 하나, 포스터는 캔버스 한 장을 나눠 쓰는 메시 하나라 그리기 호출은 2번이다.
   인피니트, 동틀무렵, 루나틱, ELKA 는 재학생이 알려 준 실제 동아리 이름이고 종류만 적었다. 나머지 포스터는 지어낸 것이다.
   걸어서 통과하지 못하게 K.buildingAt 의 보행 판정(pedestrian=true)에만 벽 자리를 더한다. */
window.KRPG.onBuilt(K => {
  "use strict";
  const T = window.THREE, L = window.I18N.L;
  const X = 14.6, DIR = -1, Z0 = -328, Z1 = -308, STEP = 2.5, THICK = .32, HIGH = 2.1, SINK = .9;
  const count = Math.round((Z1 - Z0) / STEP);
  const ground = z => K.hAt(X + DIR * .6, z); // 포스터를 보는 쪽 땅 높이

  // 벽: 경사를 따라 한 칸씩 내려가는 콘크리트 판
  const wall = new T.InstancedMesh(new T.BoxGeometry(THICK, HIGH + SINK, STEP),
    new T.MeshStandardMaterial({ color: "#b9b6ad", roughness: .95 }), count);
  const m = new T.Matrix4(), tops = [];
  for (let i = 0; i < count; i++) {
    const z = Z0 + STEP * (i + .5), y = Math.min(ground(z - STEP / 2), ground(z + STEP / 2));
    tops.push(y + HIGH);
    wall.setMatrixAt(i, m.makeTranslation(X, y + (HIGH - SINK) / 2, z));
  }
  wall.name = "poster-wall"; wall.castShadow = K.tier !== "low"; wall.receiveShadow = true;
  K.scene.add(wall);

  // 포스터 그림: 256px 칸 8개(4 x 2)를 1024 x 512 캔버스 한 장에
  const POSTERS = [
    ["#f4d35e", "#1d3557", L("인피니트", "Infinite"), L("밴드 동아리", "Band")],
    ["#1d3557", "#f1faee", L("동틀무렵", "Twilight"), L("밴드 동아리", "Band")],
    ["#e76f51", "#fff8f0", L("루나틱", "Lunatic"), L("춤 동아리", "Dance crew")],
    ["#bc4749", "#fff8f0", "ELKA", L("응원단", "Cheer squad")],
    ["#2a9d8f", "#fdfcdc", L("별 보러 가자", "STARGAZING NIGHT"), L("금요일 밤 관측회", "Friday observing")],
    ["#f1faee", "#2a9d8f", L("코딩 스터디", "CODING STUDY"), L("버그는 같이 잡자", "Squash bugs together")],
    ["#6d597a", "#ffe8d6", L("보드게임 모임", "BOARD GAME CLUB"), L("매주 수요일", "Every Wednesday")],
    ["#fdfcdc", "#6d597a", L("사진 전시", "PHOTO EXHIBIT"), L("오리연못의 사계절", "Four seasons at the pond")]
  ];
  const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 512;
  const g = cv.getContext("2d"); g.textAlign = "center"; g.textBaseline = "middle";
  POSTERS.forEach(([paper, ink, title, sub], i) => {
    const x = (i % 4) * 256, y = (i >> 2) * 256;
    g.fillStyle = paper; g.fillRect(x, y, 256, 256);
    g.fillStyle = ink; g.fillRect(x + 14, y + 14, 228, 10); g.fillRect(x + 14, y + 232, 228, 10);
    g.beginPath(); g.arc(x + 128, y + 82, 34, 0, Math.PI * 2); g.fill();
    g.font = "900 34px system-ui, sans-serif";
    let size = 34; while (g.measureText(title).width > 224 && size > 16) g.font = `900 ${--size}px system-ui, sans-serif`;
    g.fillText(title, x + 128, y + 150);
    g.font = "600 20px system-ui, sans-serif";
    size = 20; while (g.measureText(sub).width > 224 && size > 12) g.font = `600 ${--size}px system-ui, sans-serif`;
    g.fillText(sub, x + 128, y + 192);
  });
  const tex = new T.CanvasTexture(cv); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;

  // 포스터: 내리막길 쪽(DIR, -1이면 서쪽) 벽면에 조금씩 비뚤게 붙인다. 순서와 기울기는 정해진 값이라 판마다 같다.
  const W = .62, H = .84, pos = [], uv = [], idx = [], face = X + DIR * (THICK / 2 + .012);
  const SLOTS = [[0, 0, -.03], [1, 3, .05], [1, 5, -.06], [2, 1, .02], [3, 6, .07], [4, 2, -.04], [4, 7, .03], [5, 4, -.02], [6, 0, .06], [7, 3, -.05], [7, 6, .02]];
  SLOTS.forEach(([seg, p, tilt], n) => {
    const twin = SLOTS.filter(s => s[0] === seg), side = twin.length > 1 ? (twin[0][1] === p ? -.6 : .6) : 0;
    const zc = Z0 + STEP * (seg + .5) + side, yc = tops[seg] - .25 - H / 2 - (n % 3) * .07;
    const c = Math.cos(tilt), s = Math.sin(tilt), base = pos.length / 3;
    // 벽면을 길에서 바라볼 때 오른쪽이 동쪽 면은 -z, 서쪽 면은 +z
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const a = u * W / 2, b = v * H / 2;
      pos.push(face, yc + a * s + b * c, zc - DIR * (a * c - b * s));
      uv.push(((p % 4) + (u + 1) / 2) / 4, 1 - ((p >> 2) + (1 - v) / 2) / 2);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const posters = new T.Mesh(geo, new T.MeshStandardMaterial({ map: tex, roughness: .9 }));
  posters.name = "club-posters"; posters.receiveShadow = true;
  K.scene.add(posters);

  // 보행 충돌: 벽 자리에서는 걸어서 지나가지 못한다
  const lookup = K.buildingAt, solid = { wall: true, b: {} }, pad = .25;
  K.buildingAt = (x, z, pedestrian = false) => lookup(x, z, pedestrian) ||
    (pedestrian && Math.abs(x - X) < THICK / 2 + pad && z > Z0 - pad && z < Z1 + pad ? solid : null);
  K.posterWall = { wall, posters, x: X, z: [Z0, Z1] };
});
