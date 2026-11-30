// node tests/run.js tests/ground.js /tmp/kaist-test
module.exports = async ({ browser, base }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  try {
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
      flatArea(
        K.D.a.find((a) => a.n === "오리연못"),
        "오리연못",
        0.03
      );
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
      const deck = road(123.65, 257.55, "연못 다리 중앙");
      check(deck.bridge && deck.surfaceY > K.hAt(123.65, 257.55) + 1, "다리 상판이 수면에 잠김");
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
    if (errors.length) throw Error(errors.join("\n"));
  } finally {
    await page.close();
  }
};
