// 캠퍼스의 각 외곽선이 에셋에 연결되는지, 중정의 바닥을 걸을 수 있는지 검사한다.
// node tests/run.js tests/realism.js /tmp/kaist-test
module.exports = async ({browser,base}) => {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(base + "?gfx=low");
  await page.waitForFunction(() => window.__g?.player);
  await page.evaluate(() => {
    const K = window.__g;
    const catalog = Object.assign({}, ...Object.values(window.KAIST_REALISM));
    const buildings = K.buildings.filter(B => B.b.in);
    for (const { b } of buildings) {
      if (!(catalog["osm:"+b.osm] || catalog[b.n] || catalog[b.d]))
        throw Error("외관 자료 누락 " + JSON.stringify([b.osm,b.n,b.d]));
    }
    for (const code of ["N13","N19"]) {
      const B = buildings.find(B => B.b.d === code);
      const ring = B.holes[0];
      const vertices = ring.map(p => new THREE.Vector2(...p));
      for (const tri of THREE.ShapeUtils.triangulateShape(vertices,[])) {
        const x = tri.reduce((n,i) => n+ring[i][0]/3,0), z = tri.reduce((n,i) => n+ring[i][1]/3,0);
        if (K.buildingAt(x,z) === B || !(K.distToBuilding(B,x,z) > 0))
          throw Error(code + " 중정 충돌");
      }
    }
    const foreign = K.buildings.find(B => !B.b.in && B.b.d === "E9");
    if (foreign.floors !== foreign.b.fl) throw Error("캠퍼스 밖 중복 번호에 KAIST 외관 적용");
    const facades = K.scene.children.filter(mesh => mesh.name.startsWith("campus-"));
    for (const mesh of facades) {
      const sphere = mesh.boundingSphere || mesh.geometry.boundingSphere;
      if (!sphere || !Number.isFinite(sphere.radius) || sphere.radius <= 0)
        throw Error("잘못된 외관 경계 " + mesh.name);
    }
    const frames = facades.filter(mesh => mesh.isInstancedMesh);
    if (!frames.length) throw Error("창호 인스턴스 누락");
    const variants = new Set();
    for (const frame of frames) {
      const sashes = frame.geometry.getAttribute("sash");
      if (!sashes?.isInstancedBufferAttribute || sashes.count !== frame.count)
        throw Error("창문과 창틀 배치 수 불일치 " + frame.name);
      for (const value of sashes.array) variants.add(value);
    }
    if (variants.size !== 4) throw Error("교내 창틀 유형 누락");
  });
  await page.close();
  if (errors.length) throw Error(errors.join("\n"));
};
