/* player.js: 내 캐릭터, 걷기/달리기, 건물 충돌, 3인칭 카메라, 키보드/마우스/터치 입력.
   API: KRPG.player {pos, yaw, speed, setLook(obj3d)} . 캐릭터 모양은 KRPG.player.setLook 으로 바꿀 수 있다. */
(function () {
  "use strict";
  const K = window.KRPG;
  K.onBuilt(function () {
    const T = K.T, scene = K.scene, camera = K.camera, hAt = K.walkHeightAt;
    const [X0, Z0, X1, Z1] = K.bounds;

    /* 캐릭터: 과잠(파란 점퍼) 입은 학생. 단순 도형이라 그리기 호출이 적다 */
    const shapes = {
      body: new T.CapsuleGeometry(.32, .7, 4, 8), head: new T.SphereGeometry(.24, 12, 10),
      hair: new T.SphereGeometry(.255, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      legSegment: new T.CapsuleGeometry(.11, .25, 3, 6), bag: new T.BoxGeometry(.42, .5, .2),
      sleeve: new T.CapsuleGeometry(.11, .22, 3, 7), cuff: new T.CapsuleGeometry(.088, .20, 3, 7),
      hand: new T.SphereGeometry(.115, 8, 6)
    };
    const fabrics = new Map();
    function fabric(color) {
      if (!fabrics.has(color)) fabrics.set(color, new T.MeshStandardMaterial({ color, roughness: .8 }));
      return fabrics.get(color);
    }
    function part(shape, color) {
      return new T.Mesh(shapes[shape], fabric(color));
    }
    function makeStudent(jacket = "#1a5fb4") {
      const g = new T.Group();
      const body = part("body", jacket); body.position.y = 1.0;
      const head = part("head", "#f1c9a5"); head.position.y = 1.72;
      const hair = part("hair", "#1d1d22"); hair.position.y = 1.76;
      const legL = new T.Group(); legL.position.set(-.14, .36, 0);
      const hip = new T.Group(); hip.name = "hip"; hip.position.y = .25;
      const thigh = part("legSegment", "#2b3240"); thigh.position.y = -.125;
      const knee = new T.Group(); knee.name = "knee"; knee.position.y = -.25;
      knee.add(thigh.clone()); hip.add(thigh, knee); legL.add(hip);
      const legR = legL.clone(); legR.position.x = .14;
      const bag = part("bag", "#e8e3d5"); bag.position.set(0, 1.1, -.32);
      const armL = new T.Group();
      armL.position.set(-.30, 1.44, 0); armL.rotation.order = "YXZ";
      const sleeve = part("sleeve", jacket); sleeve.position.y = -.19;
      const elbow = new T.Group(); elbow.name = "elbow"; elbow.position.y = -.38;
      const cuff = part("cuff", jacket); cuff.position.y = -.14;
      const hand = part("hand", "#f1c9a5"); hand.name = "fist"; hand.position.y = -.36;
      elbow.add(cuff, hand); armL.add(sleeve, elbow);
      const armR = armL.clone(); armR.position.x = -armL.position.x;
      // 미터 단위 지도에서 발바닥이 y=0이고 머리카락 끝까지 1.75m인 기본 학생.
      g.scale.setScalar(1.75 / (hair.position.y + hair.geometry.parameters.radius));
      const torso = new T.Group(); torso.add(body, head, hair, bag, armL, armR);
      const figure = new T.Group(); figure.add(torso, legL, legR); g.add(figure);
      g.userData = { legL, legR, body, bag, armL, armR, torso, figure,
        hips: [hip, legR.getObjectByName("hip")], knees: [knee, legR.getObjectByName("knee")],
        elbowL: elbow, elbowR: armR.getObjectByName("elbow") };
      g.traverse(o => { if (o.isMesh) o.castShadow = true; });
      return g;
    }
    K.makeStudent = makeStudent;
    K.setStudentJacket = (mesh, color) => {
      const previous = mesh.userData.body?.material;
      if (!previous) return null;
      const next = color.isMaterial ? color : fabric(color);
      mesh.traverse(part => { if (part.material === previous) part.material = next; });
      return previous;
    };

    // 시작 위치: 본관(E14) 앞, 없으면 캠퍼스 중심
    const start = K.buildings.find(B => B.b.d === "E14") || K.buildings.find(B => B.b.in) || { c: [0, 0] };
    const P = K.player = { pos: new T.Vector3(start.c[0], 0, start.c[1] + 40), yaw: Math.PI, speed: 0, run: false, mesh: null, cam: { yaw: 0, pitch: .32, dist: 14 } };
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
    P.blocked = blocked;
    function findLanding(x0, z0, obstruction = blocked) {
      if (!obstruction(x0, z0) && !strandedIsland(x0, z0)) return [x0, z0];
      let landing;
      for (let radius = 2; radius <= 250 && !landing; radius += 2) {
        for (let i = 0; i < 32; i++) {
          const angle = i * Math.PI / 16;
          const x = x0 + radius * Math.cos(angle), z = z0 + radius * Math.sin(angle);
          if (!obstruction(x, z) && !strandedIsland(x, z)) { landing = [x, z]; break; }
        }
      }
      return landing;
    }
    const spawn = findLanding(P.pos.x, P.pos.z) || [P.pos.x, P.pos.z];
    let checkSpawn = true;
    P.respawn = () => {
      P.pos.set(spawn[0], hAt(...spawn), spawn[1]);
      P.yaw = Math.PI; P.cam.yaw = 0; P.speed = 0;
      checkSpawn = true;
    };
    P.respawn();
    try {
      const s = JSON.parse(localStorage.getItem("kaist.pos"));
      if (s && s.x > X0 && s.x < X1 && s.z > Z0 && s.z < Z1) {
        const [x, z] = findLanding(s.x, s.z) || spawn;
        P.pos.set(x, hAt(x, z), z);
        P.yaw = P.cam.yaw = Number.isFinite(s.yaw) ? s.yaw : 0;
      }
    } catch (e) {}

    /* 입력 */
    const keys = {};
    // Retain direction changes between rendered frames, including a complete tap.
    let footInput = { x: 0, z: 0, run: false };
    const changes = [];
    function readInput() {
      return {
        x: (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + sv.x,
        z: (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0) + sv.y,
        run: !!(keys.ShiftLeft || keys.ShiftRight || Math.hypot(sv.x, sv.y) > .95)
      };
    }
    function recordInput(time) {
      const input = readInput(), last = changes[changes.length - 1] || footInput;
      if (last.x !== input.x || last.z !== input.z || last.run !== input.run) changes.push({ ...input, time });
    }
    const card = document.getElementById("card");
    function punch() { if (card.hidden) K.combat.punch(); }
    addEventListener("keydown", e => {
      if (e.target.matches?.("input, textarea, select, [contenteditable=true]")) return;
      if (e.code === "Escape") return K.emit("close");
      if (e.code === "Space" && card.hidden && K.vehicles.active) e.preventDefault();
      else if ((e.code === "Enter" || e.code === "Space") && e.target.closest?.("button, a")) return;
      keys[e.code] = true;
      if (e.repeat) return;
      recordInput(e.timeStamp);
      if (e.code === "KeyE" || e.code === "Enter") K.emit("act");
      if (e.code === "KeyF") punch();
    });
    addEventListener("keyup", e => { keys[e.code] = false; recordInput(e.timeStamp); });
    const cv = K.renderer.domElement; let drag = null, freeLook = 0;
    cv.addEventListener("pointerdown", e => {
      if (e.pointerType === "touch" || e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, distance: 0, id: e.pointerId };
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener("pointermove", e => {
      if (drag?.id !== e.pointerId) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.distance += Math.hypot(dx, dy); drag.x = e.clientX; drag.y = e.clientY;
      P.cam.yaw -= dx * .005; P.cam.pitch = Math.max(.05, Math.min(1.35, P.cam.pitch + dy * .004));
      if (drag.distance > 5) freeLook = 2;
    });
    cv.addEventListener("pointerup", e => {
      if (drag?.id !== e.pointerId) return;
      if (drag.distance <= 5) punch();
      drag = null;
    });
    cv.addEventListener("lostpointercapture", () => { drag = null; });
    cv.addEventListener("wheel", e => { P.cam.dist = Math.max(4, Math.min(120, P.cam.dist * (e.deltaY > 0 ? 1.1 : .9))); }, { passive: true });
    // 터치: 왼쪽 막대로 걷기, 화면 오른쪽 끌기로 시점, 두 손가락 벌리기로 확대
    const stick = document.getElementById("stick"), knob = stick.firstElementChild; let sv = { x: 0, y: 0 }, sid = null;
    const touchy = matchMedia("(pointer:coarse)").matches || K.mobile;
    const strike = document.getElementById("b-punch");
    let touchBrake = false;
    if (touchy) { stick.hidden = false; document.getElementById("b-act").hidden = false; strike.hidden = false; }
    strike.addEventListener("pointerdown", e => {
      if (K.vehicles.active) { touchBrake = true; strike.setPointerCapture(e.pointerId); }
    });
    strike.addEventListener("lostpointercapture", () => { touchBrake = false; });
    strike.addEventListener("click", punch);
    document.getElementById("b-act").addEventListener("click", () => K.emit("act"));
    stick.addEventListener("pointerdown", e => { if (sid !== null) return; sid = e.pointerId; stick.setPointerCapture(sid); mv(e); });
    stick.addEventListener("pointermove", e => { if (e.pointerId === sid) mv(e); });
    function resetStick() { sid = null; sv = { x: 0, y: 0 }; knob.style.transform = ""; }
    function releaseStick(e) {
      if (e.pointerId !== sid) return;
      resetStick(); recordInput(e.timeStamp);
    }
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) stick.addEventListener(event, releaseStick);
    function mv(e) { const r = stick.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } sv = { x, y }; recordInput(e.timeStamp); knob.style.transform = `translate(${x * 40}px,${y * 40}px)`; }
    const tp = new Map(); let pinch = 0;
    cv.addEventListener("touchstart", e => { for (const t of e.changedTouches) tp.set(t.identifier, { x: t.clientX, y: t.clientY }); if (tp.size === 2) { const [a, b] = [...tp.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } }, { passive: true });
    cv.addEventListener("touchmove", e => {
      if (tp.size === 2) { for (const t of e.changedTouches) tp.set(t.identifier, { x: t.clientX, y: t.clientY }); const [a, b] = [...tp.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) P.cam.dist = Math.max(4, Math.min(120, P.cam.dist * pinch / d)); pinch = d; return; }
      freeLook = 2;
      for (const t of e.changedTouches) { const o = tp.get(t.identifier); if (!o) continue; P.cam.yaw -= (t.clientX - o.x) * .006; P.cam.pitch = Math.max(.05, Math.min(1.35, P.cam.pitch + (t.clientY - o.y) * .004)); tp.set(t.identifier, { x: t.clientX, y: t.clientY }); }
    }, { passive: true });
    function endTouch(e) { for (const t of e.changedTouches) tp.delete(t.identifier); pinch = 0; }
    cv.addEventListener("touchend", endTouch, { passive: true });
    cv.addEventListener("touchcancel", endTouch, { passive: true });
    function clearInput() {
      for (const code of Object.keys(keys)) delete keys[code];
      resetStick(); touchBrake = false; tp.clear(); pinch = 0; drag = null;
      changes.length = 0; footInput = readInput();
    }
    addEventListener("blur", clearInput);
    document.addEventListener("visibilitychange", () => { if (document.hidden) clearInput(); });

    /* 이동 + 충돌(건물 바닥 다각형 안으로 못 들어감, 축별로 미끄러지기) */
    let walkT = 0, saveT = 0, doorView = 0, doorDistance = 5;
    const footBlocked = (x, z) => blocked(x, z) || K.vehicles.occupiedAt(x, z);
    function walk(input, seconds) {
      const length = Math.hypot(input.x, input.z);
      if (length <= .05 || seconds <= 0) return;
      const c = Math.cos(P.cam.yaw), s = Math.sin(P.cam.yaw);
      const dx = (input.x * c + input.z * s) / Math.max(1, length);
      const dz = (-input.x * s + input.z * c) / Math.max(1, length);
      // Walking stays just below a charging duck (7.6 m/s).
      const speed = (input.run ? 14 : 7.5) * (K.speedMul || 1);
      const oldX = P.pos.x, oldZ = P.pos.z;
      const nx = oldX + dx * speed * seconds, nz = oldZ + dz * speed * seconds;
      if (!footBlocked(nx, nz)) { P.pos.x = nx; P.pos.z = nz; }
      else if (nx !== oldX && !footBlocked(nx, oldZ)) P.pos.x = nx;
      else if (nz !== oldZ && !footBlocked(oldX, nz)) P.pos.z = nz;
      const angle = Math.atan2(dx, dz) - P.yaw;
      P.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * Math.min(1, seconds * 12);
      const distance = Math.hypot(P.pos.x - oldX, P.pos.z - oldZ);
      P.speed = distance / seconds; walkT += distance * 1.6;
    }
    function walkFrame(dt, end, wallDt) {
      if (wallDt <= 0) return;
      // A long stall caps simulation time. Keep each input's share of the interval.
      const secondsPerMs = dt / (wallDt * 1000);
      let from = end - wallDt * 1000, used = 0;
      for (const change of changes) {
        if (change.time > end) break;
        const until = Math.max(from, change.time);
        walk(footInput, (until - from) * secondsPerMs);
        from = until; footInput = change; used++;
      }
      if (used) changes.splice(0, used);
      walk(footInput, (end - from) * secondsPerMs);
    }
    K.onFrame((dt, end = performance.now(), wallDt = dt) => {
      if (checkSpawn) {
        checkSpawn = false;
        if (K.vehicles.occupiedAt(P.pos.x, P.pos.z)) {
          const [x, z] = findLanding(P.pos.x, P.pos.z, footBlocked) || spawn;
          P.pos.set(x, hAt(x, z), z);
        }
      }
      const input = readInput();
      P.run = input.run;
      const entry = K.vehicles.transition;
      const vehicle = K.vehicles.active, driving = !!vehicle;
      freeLook = Math.max(0, freeLook - dt);
      K.vehicles.update(dt);
      if (entry || driving || K.combat.down || K.combat.recovering) {
        changes.length = 0; footInput = input;
      }
      if (entry) {
        walkT = 0;
      } else if (driving) {
        const clamp = v => Math.max(-1, Math.min(1, v));
        K.vehicles.drive(dt, clamp(input.x), clamp(-input.z), keys.Space || touchBrake);
        if (!freeLook && !drag && Math.abs(P.speed) > 1) {
          const delta = P.yaw + Math.PI - P.cam.yaw;
          P.cam.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.min(1, dt * 3);
        }
      } else {
        P.speed = 0;
        if (!K.combat.down && !K.combat.recovering) walkFrame(dt, end, wallDt);
        if (!P.speed) walkT *= .9;
      }
      if (!entry) {
        if (!driving) P.pos.y = hAt(P.pos.x, P.pos.z);
        const m = P.mesh;
        m.visible = !K.vehicles.active; m.position.copy(P.pos); m.rotation.y = P.yaw;
        if (m.userData.legL) { const a = Math.sin(walkT) * (P.speed ? .6 : 0); m.userData.legL.rotation.x = a; m.userData.legR.rotation.x = -a; m.userData.body.position.y = 1.0 + Math.abs(Math.sin(walkT)) * (P.speed ? .05 : 0); }
      }
      // Frame the open doorway and both characters, then ease back to the chase camera.
      const cp = P.cam, subject = entry?.vehicle || vehicle;
      doorView += ((entry ? 1 : 0) - doorView) * Math.min(1, dt * 4);
      if (entry && !drag && !tp.size && !freeLook) {
        const delta = subject.yaw + entry.side * 1.0 - cp.yaw;
        cp.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.min(1, dt * 5);
      }
      const blend = doorView;
      const wide = driving ? Math.max(cp.dist, vehicle.spec.length + 4) : cp.dist;
      if (entry) doorDistance = subject.spec.width + (entry.exiting ? 6.8 : 3.2);
      const dist = wide + (doorDistance - wide) * blend;
      const pitch = cp.pitch + (.24 - cp.pitch) * blend;
      const focusX = P.pos.x + ((subject?.x ?? P.pos.x) - P.pos.x) * .35 * blend;
      const focusZ = P.pos.z + ((subject?.z ?? P.pos.z) - P.pos.z) * .35 * blend;
      const focusY = P.pos.y + (driving ? vehicle.spec.height * .8 : 1.5) - .48 * blend;
      const hd = Math.cos(pitch) * dist;
      const cx = focusX + Math.sin(cp.yaw) * hd, cz = focusZ + Math.cos(cp.yaw) * hd;
      let cyy = focusY + .1 + Math.sin(pitch) * dist;
      cyy = Math.max(cyy, hAt(cx, cz) + 1.2);
      camera.position.set(cx, cyy, cz); camera.lookAt(focusX, focusY, focusZ);
      K.followShadow(P.pos.x, P.pos.z);
      if (!entry && !K.combat.down && (saveT += dt) > 3) { saveT = 0; try { localStorage.setItem("kaist.pos", JSON.stringify({ x: +P.pos.x.toFixed(1), z: +P.pos.z.toFixed(1), yaw: +P.yaw.toFixed(2) })); } catch (e) {} }
    });
  });

  /* 아주 작은 이벤트 버스 */
  const L = {};
  K.on = (n, f) => (L[n] = L[n] || []).push(f);
  K.emit = (n, a) => (L[n] || []).forEach(f => { try { f(a); } catch (e) { console.error(e); } });
})();
