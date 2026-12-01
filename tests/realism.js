// 캠퍼스의 각 외곽선이 에셋에 연결되는지, 중정의 바닥을 걸을 수 있는지 검사한다.
// node tests/run.js tests/realism.js /tmp/kaist-test
module.exports = async ({browser,base}) => {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(base + "?gfx=low");
  await page.waitForFunction(() => window.__g?.player);
  await page.evaluate(async () => {
    const K = window.__g;
    const catalog = Object.assign({}, ...Object.values(window.KAIST_REALISM));
    const buildings = K.buildings.filter(B => B.b.in);
    for (const { b } of buildings) {
      if (!(catalog["osm:"+b.osm] || catalog[b.n] || catalog[b.d]))
        throw Error("외관 자료 누락 " + JSON.stringify([b.osm,b.n,b.d]));
    }
    const student = K.makeStudent();
    const bounds = new THREE.Box3().setFromObject(student,true);
    if (Math.abs(bounds.min.y) > .001 || Math.abs(bounds.max.y - 1.75) > .001)
      throw Error("기본 학생의 발바닥 또는 키가 미터 기준에서 벗어남");
    for (const [code, height] of [["N6",11.8],["N21",16.9]]) {
      const B = buildings.find(B => B.b.d === code), spec = catalog[code];
      if (Math.abs(B.top - height - K.walkHeightAt(...spec.anchor)) > .02)
        throw Error(code + " 출입구와 보행면 높이 불일치");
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
    // Follow the centre of the E3-1 portico from the outer edge to the glazed doors.
    for (const [x,z] of [[418.0,239.0],[419.0,234.3],[419.9,229.6]]) {
      if (K.buildingAt(x,z)?.b.osm !== 1524577604 || K.buildingAt(x,z,true))
        throw Error("전산학부 차양 아래 보행로가 막힘");
    }
    if (K.buildingAt(415.52,239.21,true)?.b.osm !== 1524577604)
      throw Error("전산학부 현관 석주 충돌 누락");
    for (const z of [-497.5,-492,-485,-483]) {
      if (K.buildingAt(397,z,true)) throw Error("IT융합빌딩 북측 마당 입구가 막힘");
    }
    if (K.buildingAt(394,-497.38,true)?.b.osm !== 468197980)
      throw Error("북측 마당 석벽의 충돌 누락");
    if (K.buildingAt(496,-108.8,true)) throw Error("세종관 중앙 차양 아래 통로가 막힘");
    for (const [x,z] of [[535,-89],[478,-119]]) {
      if (K.buildingAt(x,z,true)?.b.osm !== 78058763) throw Error("세종관 생활관 날개 충돌 누락");
    }
    // 과학로 하역 입구를 통과한 뒤에도 창고 뒤쪽 벽은 막혀 있어야 한다.
    for (const z of [-496,-494,-490]) {
      if (K.buildingAt(-419.5,z,true)) throw Error("과학로 창고 하역 입구가 막힘");
    }
    if (K.buildingAt(-422.35,-488,true)?.b.osm !== 1527474566)
      throw Error("과학로 창고 서측 외벽 충돌 누락");
    const foreign = K.buildings.find(B => !B.b.in && B.b.d === "E9");
    if (foreign.floors !== foreign.b.fl) throw Error("캠퍼스 밖 중복 번호에 KAIST 외관 적용");
    const facades = K.scene.children.filter(mesh => mesh.name.startsWith("campus-"));
    for (const mesh of facades) {
      const sphere = mesh.boundingSphere || mesh.geometry.boundingSphere;
      if (!sphere || !Number.isFinite(sphere.radius) || sphere.radius <= 0)
        throw Error("잘못된 외관 경계 " + mesh.name);
    }
    // 보도에서 각 단의 중앙을 따라 걸어서 마지막 참과 바깥으로 나간다.
    // 화면에 그린 디딤판의 실제 상면을 쏜 광선과 게임 캐릭터의 발 위치를 비교한다.
    const walls = facades.filter(mesh => mesh.name.startsWith("campus-walls-"));
    async function checkStaircase(name, approach, steps, landing, side) {
      const baseHeight = ([x,z]) => K.roadAt(x,z)?.surfaceY ?? K.hAt(x,z);
      for (const point of [approach,side]) {
        if (Math.abs(K.walkHeightAt(...point)-baseHeight(point))>.001)
          throw Error(name+" 바깥 보도에 계단 충돌이 남음");
      }
      let previous=K.walkHeightAt(...approach);
      for (const [i,[x,z]] of [...steps,landing].entries()) {
        if (K.buildingAt(x,z)) throw Error(name+" 계단 접근이 건물 외곽에 막힘");
        const y=K.walkHeightAt(x,z), rise=y-previous;
        if (i<steps.length ? rise<.10 || rise>.18 : Math.abs(rise)>.002)
          throw Error(name+" 계단이나 참의 높이 차 "+rise);
        const ray=new THREE.Raycaster(new THREE.Vector3(x,y+.06,z),new THREE.Vector3(0,-1,0),0,.12);
        const hit=ray.intersectObjects(walls,false)[0];
        if (!hit || Math.abs(hit.point.y-y)>.002) throw Error(name+" 디딤판과 보행 높이 불일치");
        K.player.pos.set(x,0,z);
        await new Promise(requestAnimationFrame);
        if (Math.abs(K.player.mesh.position.y-y)>.002) throw Error(name+" 학생 발이 디딤판에서 벗어남");
        previous=y;
      }
    }
    await checkStaircase("536번 부속동",[-154.158,-23.912],
      [[-154.273,-24.076],[-154.468,-24.354],[-154.663,-24.632],[-154.859,-24.911]],
      [-155.600,-25.967],[-151.881,-26.743]);
    // 같은 단 위에서 약 6.7m 떨어진 두 발 위치. 한쪽을 잔디가 덮지 않는지 검사한다.
    for (const offset of [-3.35,3.35]) {
      const x=-154.273+.819*offset, z=-24.076-.574*offset;
      if (Math.abs(K.walkHeightAt(x,z)-K.walkHeightAt(-154.273,-24.076))>.002)
        throw Error("536번 첫 단 양끝의 보행 높이 차");
      if (K.walkHeightAt(x,z)-(K.roadAt(x,z)?.surfaceY ?? K.hAt(x,z))<.04)
        throw Error("536번 첫 단 가장자리가 보행면에 잠김");
    }
    // 계단 앞 도로와 이어지는 14m 구간에서 국소 정지가 짧은 급경사를 만들면 안 된다.
    for (let m=0;m<14;m++) {
      const x=-153.4+m*.29, z=-22.8+m*.957;
      if (Math.abs(K.hAt(x+.29,z+.957)-K.hAt(x,z))>.075)
        throw Error("536번 차량 진입로 종단 단절");
    }
    await checkStaircase("68번 부속동",[-203.423,-332.348],
      [[-203.421,-332.553],[-203.418,-332.903],[-203.415,-333.253]],
      [-203.409,-334.008],[-201.010,-333.847]);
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
