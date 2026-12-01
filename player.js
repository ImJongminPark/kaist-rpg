/* player.js: 내 캐릭터, 걷기/달리기, 건물 충돌, 3인칭 카메라, 키보드/마우스/터치 입력.
   API: KRPG.player {pos, yaw, speed, setLook(obj3d)} . 캐릭터 모양은 KRPG.player.setLook 으로 바꿀 수 있다. */
(function () {
  "use strict";
  const K = window.KRPG;
  K.onBuilt(function () {
    const T = K.T, scene = K.scene, camera = K.camera, hAt = K.walkHeightAt;
    const [X0, Z0, X1, Z1] = K.bounds;

    /* 캐릭터: 과잠(파란 점퍼) 입은 학생. 단순 도형이라 그리기 호출이 적다 */
    function makeStudent(jacket = "#1a5fb4") {
      const g = new T.Group(), M = c => new T.MeshStandardMaterial({ color: c, roughness: .8 });
      const body = new T.Mesh(new T.CapsuleGeometry(.32, .7, 4, 8), M(jacket)); body.position.y = 1.0;
      const head = new T.Mesh(new T.SphereGeometry(.24, 12, 10), M("#f1c9a5")); head.position.y = 1.72;
      const hair = new T.Mesh(new T.SphereGeometry(.255, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M("#1d1d22")); hair.position.y = 1.76;
      const legL = new T.Mesh(new T.CapsuleGeometry(.11, .5, 3, 6), M("#2b3240")); legL.position.set(-.14, .36, 0);
      const legR = legL.clone(); legR.position.x = .14;
      const bag = new T.Mesh(new T.BoxGeometry(.42, .5, .2), M("#e8e3d5")); bag.position.set(0, 1.1, -.32);
      // 미터 단위 지도에서 발바닥이 y=0이고 머리카락 끝까지 1.75m인 기본 학생.
      g.scale.setScalar(1.75 / (hair.position.y + hair.geometry.parameters.radius));
      g.add(body, head, hair, legL, legR, bag); g.userData = { legL, legR, body };
      g.traverse(o => { if (o.isMesh) o.castShadow = true; });
      return g;
    }
    K.makeStudent = makeStudent;

    // 시작 위치: 본관(E14) 앞, 없으면 캠퍼스 중심
    const start = K.buildings.find(B => B.b.d === "E14") || K.buildings.find(B => B.b.in) || { c: [0, 0] };
    const P = K.player = { pos: new T.Vector3(start.c[0], 0, start.c[1] + 40), yaw: Math.PI, speed: 0, run: false, mesh: null, cam: { yaw: 0, pitch: .32, dist: 14 } };
    try { const s = JSON.parse(localStorage.getItem("kaist.pos") || "null"); if (s && s.x > X0 && s.x < X1 && s.z > Z0 && s.z < Z1) { P.pos.set(s.x, 0, s.z); P.yaw = P.cam.yaw = s.yaw || 0; } } catch (e) {}
    P.setLook = obj => { if (P.mesh) scene.remove(P.mesh); P.mesh = obj; scene.add(obj); };
    P.setLook(makeStudent());
    function openWater(x, z) {
      if (K.waterAt(x, z) == null) return false;
      const path = K.roadAt(x, z);
      return !(path?.bridge || path?.waterCrossing);
    }
    const strandedIsland = (x, z) => {
      const island = K.waterIslandAt(x, z);
      if (!island || K.accessibleWaterIslands.has(island)) return false;
      const path = K.roadAt(x, z);
      return !(path?.bridge || path?.waterCrossing);
    };
    const blocked = (x, z) => x < X0 + 2 || x > X1 - 2 || z < Z0 + 2 || z > Z1 - 2 ||
      !!K.buildingAt(x, z, true) || openWater(x, z);
    // 건물 안에서 시작하면 밖으로
    for (let i = 0; i < 40 && K.buildingAt(P.pos.x, P.pos.z, true); i++) P.pos.z += 4;

    // 예전 버전에서 수면이나 고립된 섬에 저장한 경우 가까운 강둑 또는 다리로 복귀한다.
    if (openWater(P.pos.x, P.pos.z) || strandedIsland(P.pos.x, P.pos.z)) {
      let landing;
      for (let radius = 2; radius <= 250 && !landing; radius += 2) {
        for (let i = 0; i < 32; i++) {
          const angle = i * Math.PI / 16;
          const x = P.pos.x + radius * Math.cos(angle), z = P.pos.z + radius * Math.sin(angle);
          if (!blocked(x, z) && !strandedIsland(x, z)) { landing = [x, z]; break; }
        }
      }
      const [x, z] = landing || [start.c[0], start.c[1] + 40];
      P.pos.set(x, 0, z);
    }

    /* 입력 */
    const keys = {};
    addEventListener("keydown", e => { if (e.target.tagName === "INPUT") return; keys[e.code] = true; if (e.code === "KeyE" || e.code === "Enter") K.emit("act"); if (e.code === "Escape") K.emit("close"); });
    addEventListener("keyup", e => { keys[e.code] = false; });
    const cv = K.renderer.domElement; let drag = null;
    cv.addEventListener("pointerdown", e => { if (e.pointerType === "touch") return; drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener("pointermove", e => { if (!drag) return; P.cam.yaw -= (e.clientX - drag.x) * .005; P.cam.pitch = Math.max(.05, Math.min(1.35, P.cam.pitch + (e.clientY - drag.y) * .004)); drag = { x: e.clientX, y: e.clientY }; });
    cv.addEventListener("pointerup", () => { drag = null; });
    cv.addEventListener("wheel", e => { P.cam.dist = Math.max(4, Math.min(120, P.cam.dist * (e.deltaY > 0 ? 1.1 : .9))); }, { passive: true });
    // 터치: 왼쪽 막대로 걷기, 화면 오른쪽 끌기로 시점, 두 손가락 벌리기로 확대
    const stick = document.getElementById("stick"), knob = stick.firstElementChild; let sv = { x: 0, y: 0 }, sid = null;
    const touchy = matchMedia("(pointer:coarse)").matches || K.mobile;
    if (touchy) { stick.hidden = false; document.getElementById("b-act").hidden = false; }
    document.getElementById("b-act").addEventListener("click", () => K.emit("act"));
    stick.addEventListener("pointerdown", e => { sid = e.pointerId; stick.setPointerCapture(sid); mv(e); });
    stick.addEventListener("pointermove", e => { if (e.pointerId === sid) mv(e); });
    stick.addEventListener("pointerup", () => { sid = null; sv = { x: 0, y: 0 }; knob.style.transform = ""; });
    function mv(e) { const r = stick.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } sv = { x, y }; knob.style.transform = `translate(${x * 40}px,${y * 40}px)`; }
    const tp = new Map(); let pinch = 0;
    cv.addEventListener("touchstart", e => { for (const t of e.changedTouches) tp.set(t.identifier, { x: t.clientX, y: t.clientY }); if (tp.size === 2) { const [a, b] = [...tp.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } }, { passive: true });
    cv.addEventListener("touchmove", e => {
      if (tp.size === 2) { for (const t of e.changedTouches) tp.set(t.identifier, { x: t.clientX, y: t.clientY }); const [a, b] = [...tp.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) P.cam.dist = Math.max(4, Math.min(120, P.cam.dist * pinch / d)); pinch = d; return; }
      for (const t of e.changedTouches) { const o = tp.get(t.identifier); if (!o) continue; P.cam.yaw -= (t.clientX - o.x) * .006; P.cam.pitch = Math.max(.05, Math.min(1.35, P.cam.pitch + (t.clientY - o.y) * .004)); tp.set(t.identifier, { x: t.clientX, y: t.clientY }); }
    }, { passive: true });
    cv.addEventListener("touchend", e => { for (const t of e.changedTouches) tp.delete(t.identifier); pinch = 0; }, { passive: true });

    /* 이동 + 충돌(건물 바닥 다각형 안으로 못 들어감, 축별로 미끄러지기) */
    let walkT = 0, saveT = 0;
    K.onFrame(dt => {
      let fx = 0, fz = 0;
      if (keys.KeyW || keys.ArrowUp) fz -= 1; if (keys.KeyS || keys.ArrowDown) fz += 1;
      if (keys.KeyA || keys.ArrowLeft) fx -= 1; if (keys.KeyD || keys.ArrowRight) fx += 1;
      fx += sv.x; fz += sv.y;
      const l = Math.hypot(fx, fz);
      P.run = keys.ShiftLeft || keys.ShiftRight || Math.hypot(sv.x, sv.y) > .95;
      const sp = (P.run ? 11 : 5.5) * (K.speedMul || 1);
      if (l > .05) {
        const cy = P.cam.yaw, s = Math.sin(cy), c = Math.cos(cy);
        // 카메라가 보는 방향 기준: 앞(-fz)은 카메라에서 캐릭터 쪽
        let dx = (fx * c + fz * s) / Math.max(1, l), dz = (-fx * s + fz * c) / Math.max(1, l);
        const nx = P.pos.x + dx * sp * dt, nz = P.pos.z + dz * sp * dt;
        if (!blocked(nx, nz)) { P.pos.x = nx; P.pos.z = nz; }
        else if (!blocked(nx, P.pos.z)) P.pos.x = nx;
        else if (!blocked(P.pos.x, nz)) P.pos.z = nz;
        const want = Math.atan2(dx, dz); let d = want - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); P.yaw += d * Math.min(1, dt * 12);
        P.speed = sp; walkT += dt * sp * 1.6;
      } else { P.speed = 0; walkT *= .9; }
      P.pos.y = hAt(P.pos.x, P.pos.z);
      const m = P.mesh; m.position.copy(P.pos); m.rotation.y = P.yaw;
      if (m.userData.legL) { const a = Math.sin(walkT) * (P.speed ? .6 : 0); m.userData.legL.rotation.x = a; m.userData.legR.rotation.x = -a; m.userData.body.position.y = 1.0 + Math.abs(Math.sin(walkT)) * (P.speed ? .05 : 0); }
      // 카메라: 지형 밑으로 안 들어가게
      const cp = P.cam, hd = Math.cos(cp.pitch) * cp.dist;
      let cx = P.pos.x + Math.sin(cp.yaw) * hd, cz = P.pos.z + Math.cos(cp.yaw) * hd, cyy = P.pos.y + 1.6 + Math.sin(cp.pitch) * cp.dist;
      cyy = Math.max(cyy, hAt(cx, cz) + 1.2);
      camera.position.set(cx, cyy, cz); camera.lookAt(P.pos.x, P.pos.y + 1.5, P.pos.z);
      K.followShadow(P.pos.x, P.pos.z);
      if ((saveT += dt) > 3) { saveT = 0; try { localStorage.setItem("kaist.pos", JSON.stringify({ x: +P.pos.x.toFixed(1), z: +P.pos.z.toFixed(1), yaw: +P.yaw.toFixed(2) })); } catch (e) {} }
    });
  });

  /* 아주 작은 이벤트 버스 */
  const L = {};
  K.on = (n, f) => (L[n] = L[n] || []).push(f);
  K.emit = (n, a) => (L[n] || []).forEach(f => { try { f(a); } catch (e) { console.error(e); } });
})();
