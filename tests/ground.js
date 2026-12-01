// node tests/run.js tests/ground.js /tmp/kaist-test
module.exports = async ({ browser, base }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  try {
    await page.addInitScript(() => {
      if (!localStorage.getItem("kaist.pos")) localStorage.setItem("kaist.pos", JSON.stringify({ x: 165, z: 237, yaw: 0 }));
    });
    await page.goto(base + "?gfx=low");
    await page.waitForFunction(() => window.__g?.player, null, { timeout: 60000 });
    await page.evaluate(async () => {
      const K = window.__g,
        T = window.THREE;
      function check(condition, message) {
        if (!condition) throw Error(message);
      }
      function near(actual, expected, tolerance, label) {
        check(Math.abs(actual - expected) <= tolerance, label + " (" + actual + ", " + expected + ")");
      }

      const textures = await K.ground.userData.ready;
      check(
        textures?.length && textures.every((t) => t.status === "fulfilled"),
        "피복도·잔디·흙 재질 읽기 실패 " + JSON.stringify(textures)
      );

      // 면 내부의 GPU 정점 보간과 보행 고도가 같은지 검사한다. 두 삼각형의 대각선도 검증한다.
      const ground = K.ground.geometry,
        position = ground.getAttribute("position");
      const a = new T.Vector3(),
        b = new T.Vector3(),
        c = new T.Vector3();
      for (let tri = 0; tri < ground.index.count / 3; tri += 137) {
        a.fromBufferAttribute(position, ground.index.getX(tri * 3));
        b.fromBufferAttribute(position, ground.index.getX(tri * 3 + 1));
        c.fromBufferAttribute(position, ground.index.getX(tri * 3 + 2));
        a.multiplyScalar(0.2).addScaledVector(b, 0.3).addScaledVector(c, 0.5);
        near(K.hAt(a.x, a.z), a.y, 0.001, "지형 삼각면과 고도 불일치");
      }

      near(K.hAt(515.5, -359.7), K.hAt(520.4, -401.4), 1.25, "N0 양쪽 문주의 횡단 경사");
      near(K.hAt(529.5, -278), K.hAt(553.5, -283.5), 1, "E20 앞마당과 날개 사이의 단차");

      // 거리뷰와 대조한 도로에서 차로 폭 6m를 가로지르는 단면.
      near(K.hAt(-318.65, 396.8), K.hAt(-323.95, 399.6), 0.3, "여울관 감속턱 구간의 횡단 경사");
      near(K.hAt(658.2, -57.5), K.hAt(661.8, -62.3), 0.45, "대운동장 진입로의 횡단 경사");
      check(K.hAt(-869, -721) - K.hAt(641, -698) > 45, "국소 보정 후 지도 서북쪽의 원래 지형 기복");

      function flatArea(area, label, tolerance) {
        check(area, label + " 외곽선 누락");
        const y = area.p.map((p) => K.hAt(...p));
        const vertices = area.p.map((p) => new T.Vector2(...p));
        for (const [i, j, k] of T.ShapeUtils.triangulateShape(vertices, [])) {
          const x = (vertices[i].x + vertices[j].x + vertices[k].x) / 3;
          const z = (vertices[i].y + vertices[j].y + vertices[k].y) / 3;
          y.push(K.hAt(x, z));
        }
        near(Math.max(...y), Math.min(...y), tolerance, label + " 높이 범위");
      }
      const pondLevel = K.waterAt(165, 237);
      check(Number.isFinite(pondLevel), "오리연못 중앙의 수면 누락");
      const waterMeshes = K.scene.children.filter((o) => o.name.startsWith("water-"));
      const waterRay = new T.Raycaster();
      for (const [x, z] of [[165, 237], [102, 279], [123.65, 257.55], [520.7, -625], [632.6, 409.3], [-178.4, 892]]) {
        const level = K.waterAt(x, z);
        check(Number.isFinite(level) && level > K.hAt(x, z), "수면 아래의 하상 누락 " + [x,z]);
        waterRay.set(new T.Vector3(x, 200, z), new T.Vector3(0, -1, 0));
        const hit = waterRay.intersectObjects(waterMeshes, false)[0];
        check(hit, "렌더링 수면 누락 " + [x,z]);
        near(hit.point.y, level, 0.02, "게임 수면과 물 위치 판정");
      }
      near(K.waterAt(102, 279), pondLevel, 0.001, "다리 양옆 연못 수위");
      check(K.waterAt(190.2, 224.8) === null && K.waterIslandAt(190.2, 224.8), "연못 섬");
      check(K.waterAt(97.7, 206.1) === null, "거위 횡단보도 아래 수면");
      const saved = K.player.pos;
      check(K.waterAt(saved.x, saved.z) === null || K.roadAt(saved.x, saved.z)?.bridge, "물속에서 저장된 위치 복구");
      check(!K.waterIslandAt(saved.x, saved.z) && Math.hypot(saved.x - 165, saved.z - 237) < 75, "근처 강둑 또는 다리로 복구");
      const fields = K.D.a.filter((a) => a.t === "pitch" && window.KaistRoadData.forArea(a).sport === "soccer");
      flatArea(
        fields.find((a) => a.p.some(([x, z]) => x > 600 && z < 100 && z > -20)),
        "대운동장",
        0.15
      );
      flatArea(
        fields.find((a) => a.p.some(([x, z]) => x > -71 && x < 0 && z > -310 && z < -200)),
        "북측 운동장",
        0.15
      );

      const roads = K.scene.children.filter((mesh) => mesh.name.startsWith("road-surface-"));
      const ray = new T.Raycaster(),
        down = new T.Vector3(0, -1, 0);
      function road(x, z, label) {
        const surface = K.roadAt(x, z);
        check(surface, label + " 포장 누락");
        near(K.walkHeightAt(x, z), surface.surfaceY, 0.001, label + " 보행면 높이");
        ray.set(new T.Vector3(x, 200, z), down);
        const hit = ray.intersectObjects(roads, false)[0];
        check(hit, label + " 도로 메시 누락");
        near(hit.point.y, surface.surfaceY, 0.035, label + " 메시와 보행면 불일치"); // 차선 도색의 얇은 높이 포함
        return surface;
      }
      // 거리뷰에서 확인한 거위 건널목. 양방향 막대가 번갈아 나타나고 도색이 보도 사이에서 끊기지 않는다.
      const from = [92,209.3], to = [97.7,206.1], span = Math.hypot(to[0]-from[0],to[1]-from[1]);
      const ux = (to[0]-from[0])/span, uz = (to[1]-from[1])/span;
      function stripe(dist, side) {
        const x = from[0]+ux*dist-uz*side, z = from[1]+uz*dist+ux*side;
        ray.set(new T.Vector3(x, 200, z), down);
        const hit = ray.intersectObjects(roads,false)[0];
        return hit && hit.object.geometry.attributes.pavement.getX(hit.face.a) === 8;
      }
      for (const step of [1,3,5]) {
        const bar = (step+.25)*.94, gap = (step+.75)*.94;
        check(stripe(bar,-1) && !stripe(bar,1) && !stripe(gap,-1) && stripe(gap,1), "거위 건널목 양방향 도색");
      }
      for (const [x,z] of [[92,209.3],[97.7,206.1],[103.5,203]]) {
        const crossing = road(x,z,"거위 건널목");
        near(crossing.surfaceY,K.hAt(x,z),.20,"거위 건널목 지표 단차");
      }
      const fords = K.D.r.filter(r => window.KaistRoadData.forRoad(r).ford === "stepping_stones");
      check(fords.length === 5, "유성천·갑천·탄동천의 징검다리 경로");
      for (const ford of fords) {
        let visibleStone = false;
        for (let i = 1; i < ford.p.length; i++) {
          const [x0,z0] = ford.p[i-1], [dx,dz] = [ford.p[i][0]-x0, ford.p[i][1]-z0];
          const count = Math.ceil(Math.hypot(dx,dz)/.23);
          for (let j=0; j<count; j++) {
            const x = x0+dx*j/count, z = z0+dz*j/count, level = K.waterAt(x,z);
            if (level == null) continue;
            const path = K.roadAt(x,z);
            check(path?.waterCrossing && path.surfaceY > level+.1, "수면에 잠긴 징검다리 보행면");
            if (visibleStone) continue;
            ray.set(new T.Vector3(x,path.surfaceY+.3,z),down);
            const hit = ray.intersectObjects(roads,false)[0];
            visibleStone = hit && Math.abs(hit.point.y-path.surfaceY)<.035;
          }
        }
        check(visibleStone,"보행 높이에 표시된 디딤돌 누락 " + JSON.stringify(ford.p));
      }
      const deck = road(123.65, 257.55, "연못 다리 중앙");
      check(deck.bridge && deck.surfaceY > pondLevel + 1, "다리 상판이 수면에 잠김");
      for (const [x, z] of [
        [116.65, 260.9],
        [131.3, 253.85]
      ]) {
        const path = road(x, z, "다리 보도"),
          curb = path.surfaceY - deck.surfaceY;
        check(path.bridge && path.type === "footway" && curb > 0.04 && curb < 0.25, "다리 보차도 단차");
      }
      // 도로 데이터에서 다리와 육로가 나뉘는 두 이음부를 각각 1m 간격으로 건넌다.
      for (const [x, z] of [
        [110.4, 230.8],
        [136.9, 284.3]
      ]) {
        const before = road(x - 0.22, z - 0.45, "다리 접속부"),
          after = road(x + 0.22, z + 0.45, "다리 접속부");
        near(before.surfaceY, after.surfaceY, 0.15, "다리 접속부 단절");
      }
      const walk = road(-32, -52.3, "본관 옆 보도");
      check(walk.type === "footway" && walk.surfaceY > K.hAt(-32, -52.3) + 0.05, "인도 연석 누락");
      const hump = road(-321.3, 398.2, "여울관 앞 감속턱"),
        lane = road(-319.8, 401.2, "인접 차도");
      const rise = hump.surfaceY - K.hAt(-321.3, 398.2) - (lane.surfaceY - K.hAt(-319.8, 401.2));
      check(rise > 0.045 && rise < 0.17, "감속턱과 차도의 높이 차");
      near(K.walkHeightAt(-185, 130), K.hAt(-185, 130), 0.001, "포장 밖 지면 높이");

      K.player.pos.set(123.65, -5, 257.55);
    });
    await page.waitForFunction(
      () => {
        const K = window.__g;
        const position = K.player.mesh.position;
        return (
          Math.abs(position.x - 123.65) < 0.001 &&
          Math.abs(position.z - 257.55) < 0.001 &&
          Math.abs(position.y - K.walkHeightAt(position.x, position.z)) < 0.001
        );
      },
      null,
      { timeout: 10000 }
    );
    await page.evaluate(() => {
      const K = window.__g;
      // 이 도로교 중간은 하중도 위를 지난다. 다리 위의 정상 저장 위치를 유지한다.
      if (!K.roadAt(695,428)?.bridge || !K.waterIslandAt(695,428)) throw Error("하중도 위 교량 확인점");
      localStorage.setItem("kaist.pos", JSON.stringify({x:695,z:428,yaw:0}));
    });
    await page.reload();
    await page.waitForFunction(() => window.__g?.player, null, {timeout:60000});
    const restored = await page.evaluate(() => [window.__g.player.pos.x,window.__g.player.pos.z]);
    if (restored[0] !== 695 || restored[1] !== 428) throw Error("하중도 위 교량의 저장 위치 이동");
    if (errors.length) throw Error(errors.join("\n"));
  } finally {
    await page.close();
  }
};
