/* 캠퍼스 보행자, 주먹, 반격과 체력. 모든 거리는 지도상의 미터 단위다. */
(function () {
  "use strict";
  const K = window.KRPG;
  K.onBuilt(function () {
    const T = K.T, P = K.player, maxHp = 100;
    const targets = new Set(), pedestrians = [];
    const otherWalkers = new Set(), contacts = new WeakMap();
    const unavailable = () => hp <= 0 || !!K.vehicles?.active || !!K.vehicles?.transition;
    let hp = maxHp, downTime = 0, swing = 0, swingHit = false, leftHand = false;
    let cooldown = 0, targetTime = 0, hurtTime = 0;
    let landing = null, swingTarget = null;
    const SWING_TIME = .36, IMPACT = .14;

    function registerTarget(target) {
      targets.add(target);
      return () => targets.delete(target);
    }
    function registerTrafficPedestrian(actor) {
      otherWalkers.add(actor);
      return () => otherWalkers.delete(actor);
    }
    function sendHealth() { K.emit("health", { hp, maxHp, down: hp === 0 }); }

    function applyHealth(value) {
      if (!Number.isFinite(value)) return;
      const before = hp;
      hp = Math.max(0, Math.min(maxHp, value));
      if (hp === before) return;
      if (hp < before) hurtTime = .24;
      if (hp === 0) {
        K.vehicles?.releasePlayer();
        if (landing) finishLanding();
        downTime = 2.6;
        swing = 0;
        pedestrians.forEach(person => { person.anger = 0; person.windup = 0; });
      } else if (before === 0) {
        downTime = 0;
        P.respawn();
      }
      sendHealth();
    }
    function takeDamage(amount) {
      if (unavailable() || !Number.isFinite(amount) || amount <= 0) return false;
      if (K.net?.online) return K.net.hurt(amount);
      applyHealth(hp - amount);
      return true;
    }
    function showTargetHealth(name, value, max) {
      targetTime = 2.2;
      K.emit("targetHealth", { name, hp: value, maxHp: max });
    }
    function finishLanding() {
      const mesh = P.mesh, rig = mesh.userData;
      mesh.rotation.x = 0;
      if (rig.legL && rig.legR) {
        rig.legL.position.y = landing.legY;
        rig.legR.position.y = landing.legY;
        rig.legL.position.z = rig.legR.position.z = landing.legZ;
        rig.legL.rotation.x = rig.legR.rotation.x = 0;
      }
      landing = null;
    }

    function exitDamage(kmh) {
      const speed = Math.abs(kmh);
      if (!Number.isFinite(speed) || speed <= 12) return 0;
      if (speed >= 100) return maxHp;
      return Math.max(1, Math.min(maxHp - 1, Math.round(maxHp * ((speed - 12) / 88) ** 2)));
    }
    function landFromVehicle(kmh, yaw = P.yaw) {
      const damage = exitDamage(kmh);
      if (!damage || unavailable() || landing) return 0;
      const speed = Math.abs(kmh), impact = Math.min(1, (speed - 12) / 88);
      takeDamage(damage);
      if (!hp || speed >= 27) {
        P.yaw = Number.isFinite(yaw) ? yaw : P.yaw;
        swing = 0;
        const leg = P.mesh.userData.legL;
        landing = { time: 0, duration: hp ? .8 + impact * .72 : .32,
          distance: hp ? .8 + impact * 1.75 : .55, legY: leg?.position.y ?? .36, legZ: leg?.position.z ?? 0 };
      }
      return damage;
    }

    function animateLanding(mesh, dt) {
      const move = landing, old = move.time / move.duration;
      move.time = Math.min(move.duration, move.time + dt);
      const t = move.time / move.duration, smooth = t * t * (3 - 2 * t);
      const step = move.distance * (t - old) * (2 - t - old);
      const sx = Math.sin(P.yaw), sz = Math.cos(P.yaw);
      const x = P.pos.x + sx * step, z = P.pos.z + sz * step;
      if (!obstructed(x, z) && Math.abs(K.walkHeightAt(x, z) - P.pos.y) < .55) {
        P.pos.set(x, K.walkHeightAt(x, z), z);
      }
      mesh.position.copy(P.pos);
      if (!hp) {
        mesh.rotation.set(0, P.yaw, 1.45 * smooth, "YXZ");
        mesh.position.y += .22 * smooth;
      } else {
        // 발을 접고 어깨를 축으로 한 바퀴 구른다. 회전 중에도 가장 낮은 부위가 지면에 닿는다.
        const angle = Math.PI * 2 * smooth, tuck = Math.sin(Math.PI * t);
        const low = .45 * tuck, pivot = (1.75 + low) / 2, half = (1.75 - low) / 2;
        const sin = Math.sin(angle), cos = Math.cos(angle);
        mesh.rotation.set(angle, P.yaw, 0, "YXZ");
        mesh.position.x -= sx * pivot * sin;
        mesh.position.z -= sz * pivot * sin;
        mesh.position.y += half * Math.abs(cos) + .30 * Math.abs(sin) - pivot * cos;
        armPose(mesh, -1.72 * tuck, -1.95 * tuck);
        const rig = mesh.userData;
        if (rig.legL && rig.legR) {
          rig.legL.position.y = rig.legR.position.y = move.legY + .55 * tuck;
          rig.legL.position.z = rig.legR.position.z = move.legZ + .31 * tuck;
          rig.legL.rotation.x = -1.38 * tuck;
          rig.legR.rotation.x = -1.16 * tuck;
        }
      }
      if (t === 1) finishLanding();
    }

    function punch() {
      if (unavailable() || landing || cooldown > 0) return false;
      leftHand = !leftHand;
      swingTarget = punchTarget();
      swing = SWING_TIME;
      swingHit = false;
      cooldown = .48;
      K.net?.swing();
      return true;
    }

    // 같은 벽 양쪽이나 다리 위아래에 있는 대상을 때릴 수 없게 한다.
    function inReach(from, to, reach, vehicle = null) {
      const dx = to.x - from.x, dz = to.z - from.z;
      if (Math.abs(from.y - to.y) > 1.7 || dx * dx + dz * dz > reach * reach) return false;
      for (const t of [.25, .5, .75]) {
        const x = from.x + dx * t, z = from.z + dz * t;
        if (K.buildingAt(x, z, true) || K.vehicles.occupiedAt(x, z, -.04, vehicle)) return false;
      }
      return true;
    }
    function punchTarget() {
      const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
      let best, bestScore = Infinity;
      function consider(target) {
        const to = target.position, dx = to.x - P.pos.x, dz = to.z - P.pos.z;
        const distance = Math.hypot(dx, dz), facing = (dx * fx + dz * fz) / (distance || 1);
        if (distance > .15 && facing < .38) return;
        if (!inReach(P.pos, to, 1.28 + target.radius, target.vehicle)) return;
        const score = distance + (1 - facing) * .35;
        if (score < bestScore) { bestScore = score; best = target; }
      }
      for (const target of targets) {
        if (target.hp > 0 && !target.impact && !target.prone) consider(target);
      }
      const chest = {x: P.pos.x, y: P.pos.y + 1.12, z: P.pos.z};
      for (const vehicle of K.vehicles.fleet) {
        if (!vehicle.hp || !vehicle.mesh.visible ||
            Math.hypot(vehicle.x - chest.x, vehicle.z - chest.z) > vehicle.spec.length * .6 + 1.4) continue;
        const panel = K.vehicles.bodyPoint(vehicle, chest);
        consider({ vehicle, position: panel, radius: 0, hitHeight: 0 });
      }
      return best;
    }
    function contactFeedback(target, hp, offense, kmh = 0) {
      const name = typeof target.name === "string" ? target.name + I18N.L(" 내구도", " condition") : target.name();
      showTargetHealth(name, hp, target.maxHp);
      if (offense === "assault") {
        if (!target.assaultTime) K.wanted?.report(offense);
        target.assaultTime = 9;
      } else if (offense === "pedestrian") K.wanted?.report(offense, kmh);
    }
    function strike(best, fist) {
      if (best.peerId) {
        K.net.punchPeer(best.peerId);
        return;
      }
      if (K.ambient?.punch(best.vehicle || best)) return;
      if (best.vehicle) {
        const v = best.vehicle;
        if (fist && K.vehicles.hitBody(v, fist, 5, .12)) {
          contactFeedback(v, v.hp);
        }
        return;
      }
      const previousHP = best.hp;
      best.onHit(22);
      contactFeedback(best, best.hp, pedestrians.includes(best) ? "assault" : null);
      if (previousHP > 0 && best.hp === 0) {
        const reward = 10, reason = I18N.L("대결 승리", "Fight won");
        K.rpg.addXP(reward, reason);
        K.toast(`${reason}  +${reward} XP`, true);
      }
    }

    // 실제 인도 선분에서 출발점과 왕복 범위를 고른다.
    const paths = [];
    for (const road of K.D.r) {
      if (road.tu || !["footway", "pedestrian", "path"].includes(road.t)) continue;
      for (let i = 1; i < road.p.length; i++) {
        const [x, z] = road.p[i - 1], [endX, endZ] = road.p[i];
        const dx = endX - x, dz = endZ - z, length = Math.hypot(dx, dz);
        if (length >= 7) paths.push({ x, z, dx: dx / length, dz: dz / length, length });
      }
    }
    const walkable = new Set(["footway", "pedestrian", "path", "cycleway"]);
    function clearPatrol([a, b], sidewalk) {
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      const steps = Math.ceil(length / (sidewalk ? .55 : 2));
      for (let i = 0; i <= steps; i++) {
        const x = a[0] + dx * i / steps, z = a[1] + dz * i / steps;
        if (P.blocked(x, z)) return false;
        if (sidewalk && (!walkable.has(K.roadAt(x, z)?.type) ||
          P.blocked(x - .3 * dz / length, z + .3 * dx / length) ||
          P.blocked(x + .3 * dz / length, z - .3 * dx / length))) return false;
      }
      return true;
    }
    function patrolNear(x, z, separate = false) {
      const candidates = [];
      for (const path of paths) {
        const u = Math.max(0, Math.min(path.length, (x - path.x) * path.dx + (z - path.z) * path.dz));
        const d = Math.hypot(path.x + u * path.dx - x, path.z + u * path.dz - z);
        if (d < 100) candidates.push({ path, u, d });
      }
      candidates.sort((a, b) => a.d - b.d);
      for (const { path, u } of candidates) {
        const lo = Math.max(.4, u - 18), hi = Math.min(path.length - .4, u + 18);
        const point = t => [path.x + path.dx * t, path.z + path.dz * t];
        const mid = point((hi + lo) / 2);
        if (separate && pedestrians.some(p => Math.hypot(p.position.x - mid[0], p.position.z - mid[1]) < 12)) continue;
        const route = [point(lo), point(hi)];
        if (clearPatrol(route, separate)) return route;
      }
      return null;
    }

    const roles = [
      { name: () => I18N.L("학생", "Student"), bag: true, pace: 1.32 },
      { name: () => I18N.L("방문객", "Visitor"), bag: false, pace: 1.05 },
      { name: () => I18N.L("연구원", "Researcher"), bag: true, pace: 1.46 },
      { name: () => I18N.L("산책객", "Walker"), bag: false, pace: 1.13 }
    ];
    const jackets = ["#456386", "#925044", "#477769", "#a67d4d", "#737395", "#6d8292"];
    const studentName = () => I18N.L("보행자", "Pedestrian");
    const driverName = () => I18N.L("운전자", "Driver");
    function createPerson(route, driver = false, role = null) {
      const start = route[0], end = route[1], index = pedestrians.length;
      const x = start[0] * .35 + end[0] * .65, z = start[1] * .35 + end[1] * .65;
      const person = {
        route, next: index % 2, driver, name: driver ? driverName : role?.name ?? studentName,
        bag: !driver && (role?.bag ?? true), stature: role ? .94 + (index % 6) * .022 : 1,
        position: new T.Vector3(x, K.walkHeightAt(x, z), z),
        yaw: Math.atan2(end[0] - start[0], end[1] - start[1]),
        color: new T.Color(jackets[index % jackets.length]),
        radius: .36, hp: 60, maxHp: 60, pace: role?.pace ?? 1.05 + (index % 4) * .14,
        phase: index, anger: 0, windup: 0, rest: 0, prone: 0, flinch: 0,
        onHit(amount) {
          person.hp = Math.max(0, person.hp - amount);
          person.flinch = .23;
          if (!person.hp) knockDown(person, 8);
          else {
            if (!person.anger) person.rest = .36;
            person.anger = 9;
          }
        }
      };
      registerTarget(person);
      pedestrians.push(person);
      return person;
    }
    function knockDown(person, seconds, fallSide = 1) {
      person.hp = 0;
      person.prone = seconds;
      person.fall = 0;
      person.fallSide = fallSide;
      person.sprawl = false;
      person.anger = person.windup = person.flinch = 0;
    }

    // Test the whole distance travelled this frame in the car's local axes,
    // including the separating axis perpendicular to the motion segment.
    function contactBegins(actor, p, v, fromX, fromZ, sin, cos) {
      let touching = contacts.get(actor);
      const wasTouching = touching?.has(v);
      const reach = (actor.radius || .36) + (wasTouching ? .25 : 0);
      const halfW = v.spec.width / 2 + reach, halfL = v.spec.length / 2 + reach;
      const dx = v.x - fromX, dz = v.z - fromZ;
      const x = p.x - (fromX + dx / 2), z = p.z - (fromZ + dz / 2);
      const cx = x * cos - z * sin, cz = x * sin + z * cos;
      const sx = dx * cos - dz * sin, sz = dx * sin + dz * cos;
      const above = p.y - v.mesh.position.y;
      const overlapsHeight = actor.bodyRadius ? above > -1 && above < v.spec.height + actor.bodyRadius : Math.abs(above) < 1.65;
      const within = overlapsHeight &&
        Math.abs(cx) <= halfW + Math.abs(sx) / 2 && Math.abs(cz) <= halfL + Math.abs(sz) / 2 &&
        Math.abs(cx * sz - cz * sx) <= halfW * Math.abs(sz) + halfL * Math.abs(sx);
      if (!within) { if (wasTouching) touching.delete(v); return false; }
      if (wasTouching) return false;
      if (!touching) { touching = new WeakSet(); contacts.set(actor, touching); }
      touching.add(v);
      return true;
    }

    function hitByVehicle(v, fromX, fromZ, signedSpeed = v.speed) {
      const speed = Math.abs(signedSpeed);
      const moveX = v.x - fromX, moveZ = v.z - fromZ, distance = Math.hypot(moveX, moveZ);
      if (speed < .25 || distance < .0001) return;
      const sin = Math.sin(v.yaw), cos = Math.cos(v.yaw);
      const forwardX = moveX / distance, forwardZ = moveZ / distance;
      const byPlayer = v === K.vehicles.active, kmh = speed * 3.6;
      function hit(actor) {
        if (K.ambient?.replica(actor)) return;
        const p = actor.position;
        if (!contactBegins(actor, p, v, fromX, fromZ, sin, cos) || actor.pull || actor.prone || actor.impact) return;
        const side = Math.sign((p.x - fromX) * forwardZ - (p.z - fromZ) * forwardX) || 1;
        const lateral = speed < 4 ? 1.5 : .75;
        const length = Math.hypot(1, lateral);
        const dx = (forwardX + side * lateral * forwardZ) / length;
        const dz = (forwardZ - side * lateral * forwardX) / length;
        if (actor.onVehicleHit) {
          // A bird checks its actual body against the moving bumper/tyres.
          // Keep testing broad-phase overlaps until the surfaces really touch.
          if (actor.onVehicleHit({ vehicle: v, kmh, dx, dz, byPlayer, fromX, fromZ })===false)
            contacts.get(actor).delete(v);
          return;
        }
        const launch = speed >= 5;
        const push = launch ? Math.min(20, 1.5 + .72 * speed) : 2.8 + .65 * speed;
        actor.impact = { vehicle: v, age: 0, air: 0, vx: dx * push, vz: dz * push,
          vy: launch ? Math.min(9.4, 2 + speed * .25) : 0, launch };
        actor.hp = Math.max(0, actor.hp - Math.round(Math.max(0, speed - 1.2) ** 1.36 * 1.3));
        actor.yaw = Math.atan2(dx, dz);
        actor.anger = actor.windup = actor.flinch = 0;
        if (byPlayer) contactFeedback(actor, actor.hp, "pedestrian", kmh);
        else K.ambient?.roadContact(v, actor, kmh);
      }
      pedestrians.forEach(hit);
      otherWalkers.forEach(hit);
      if (!unavailable() && !landing && contactBegins(P, P.pos, v, fromX, fromZ, sin, cos)) {
        landFromVehicle(kmh, Math.atan2(forwardX, forwardZ));
      }
    }

    function moveStruckPerson(person, dt) {
      const hit = person.impact, p = person.position;
      const steps = Math.max(1, Math.ceil(Math.hypot(hit.vx, hit.vz) * dt / .3));
      let ground = K.walkHeightAt(p.x, p.z);
      for (let i = 0; i < steps; i++) {
        const x = p.x + hit.vx * dt / steps, z = p.z + hit.vz * dt / steps;
        const nextGround = K.walkHeightAt(x, z);
        if (P.blocked(x, z) || Math.abs(nextGround - ground) > .6 ||
            K.vehicles.occupiedAt(x, z, .25, hit.vehicle)) {
          hit.vx = hit.vz = 0;
          break;
        }
        p.x = x; p.z = z; ground = nextGround;
      }
      hit.age += dt;
      const drag = Math.exp(-(hit.launch ? .7 : 3.5) * dt);
      hit.vx *= drag; hit.vz *= drag;
      hit.air += hit.vy * dt - 7.5 * dt * dt;
      hit.vy -= 15 * dt;
      p.y = ground + Math.max(0, hit.air);
      if (hit.launch ? hit.air > 0 : hit.age < .58) return;
      if (hit.launch || !person.hp) {
        person.prone = person.hp ? 1.4 + hit.age * .65 : 8;
        person.sprawl = true;
        person.groundedFor = 0;
        person.fall = 1;
      }
      person.impact = null;
    }
    const anchors = [["E14", 0, 40], ["E14", -42, 0], ["E9", 0, 20], ["W2", 0, 24],
      ["N7", 16, 0], ["E3", -18, 0], ["N13", 0, 18], ["N10", 0, 20]];
    for (const [id, dx, dz] of anchors) {
      const b = K.buildings.find(B => B.b.in && B.b.d === id);
      if (!b) continue;
      const route = patrolNear(b.c[0] + dx, b.c[1] + dz);
      if (route) createPerson(route);
    }

    // Keep the academic, dormitory and recreation paths busy at their own entrances.
    // Fixed bearings and array order give every client the same initial residents.
    const footTraffic = [["E14", 5], ["E9", 4], ["E11", 3], ["E3", 3], ["E1", 2],
      ["E5", 2], ["E21", 2], ["N11", 4], ["N13-1", 3], ["N3", 3], ["N17", 2],
      ["N1", 2], ["W2", 3], ["W4-3", 3], ["W5-4", 2], ["W1-1", 2],
      ["N19", 2], ["N21", 2], ["N27", 2], ["N28", 2], ["N23", 2], ["N6", 2],
      ["W7", 2], ["W11", 2], ["W9", 2], ["W4-1", 2],
      ["E13", 2], ["E18", 2], ["E22", 2], ["E8", 2], ["E19", 2],
      ["W1-3", 2], ["E2", 2], ["E3-5", 2]];
    const meetingPlaces = new Set(["E14", "E9", "N11", "N13-1", "N3", "W2", "W4-3"]);
    for (const [id, count] of footTraffic) {
      const b = K.buildings.find(B => B.b.in && B.b.d === id);
      if (!b) continue;
      for (let i = 0; i < count; i++) {
        const bearing = i * 2 * Math.PI / count;
        const route = patrolNear(b.c[0] + 32 * Math.cos(bearing), b.c[1] + 32 * Math.sin(bearing), true);
        if (!route) continue;
        const person = createPerson(route, false, roles[pedestrians.length % roles.length]);
        if (i === 0 && meetingPlaces.has(id)) {
          // On wide paths, two people can walk abreast while keeping both routes on the paving.
          const [a, b] = route, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const dx = .98 * (a[1] - b[1]) / length, dz = .98 * (b[0] - a[0]) / length;
          const beside = route.map(([x, z]) => [x + dx, z + dz]);
          if (clearPatrol(beside, true)) {
            const companion = createPerson(beside, false, roles[pedestrians.length % roles.length]);
            companion.next = person.next;
            companion.pace = person.pace;
          }
        }
      }
    }

    // 운전자는 운전했던 차량에서 한 번만 내린다. 승하차 반복으로 새 보행자를 만들지 않는다.
    function ejectDriver(x, z, yaw, fallSide = 1, seat) {
      const route = patrolNear(x, z) || [[x, z], [x, z]];
      const person = createPerson(route, true);
      person.position.set(x, K.walkHeightAt(x, z), z);
      person.yaw = yaw;
      person.color.set("#354d6a");
      if (seat) {
        person.pull = { from: new T.Vector3(seat.x, seat.y, seat.z), to: person.position.clone(), elapsed: 0 };
        person.position.copy(person.pull.from);
      }
      knockDown(person, 6, fallSide);
      return person;
    }

    // 근처 보행자들의 같은 신체 부위를 한 번에 그린다. 같은 관절 모형을 차례로 자세만 바꿔 쓴다.
    const rig = K.makeStudent("#ffffff"), baseScale = rig.scale.y;
    const parts = [];
    rig.traverse(node => { if (node.isMesh) parts.push(node); });
    let batches = [], capacity = 0;
    function sizeBatches() {
      for (const batch of batches) { K.scene.remove(batch); batch.dispose(); }
      capacity = Math.max(12, pedestrians.length * 2);
      batches = parts.map((part, index) => {
        const mesh = new T.InstancedMesh(part.geometry, part.material, capacity);
        mesh.name = "pedestrian-" + index;
        mesh.count = 0;
        mesh.castShadow = part.castShadow;
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        K.scene.add(mesh);
        return mesh;
      });
    }
    sizeBatches();
    function armPose(mesh, left, right) {
      if (mesh.userData.armL) mesh.userData.armL.rotation.x = left;
      if (mesh.userData.armR) mesh.userData.armR.rotation.x = right;
    }
    const aim = new T.Vector3(), fistPosition = new T.Vector3();
    function resetPunchPose(mesh) {
      const {figure, torso, armL, armR, elbowL, elbowR, hips, knees} = mesh.userData;
      if (!torso) return;
      figure.position.z = 0;
      torso.position.set(0, 0, 0); torso.rotation.x = 0;
      armL.rotation.y = armR.rotation.y = elbowL.rotation.x = elbowR.rotation.x = 0;
      for (let i = 0; i < hips.length; i++) {
        hips[i].rotation.x = knees[i].rotation.x = hips[i].position.z = 0;
        hips[i].position.y = .25;
      }
    }
    // Move from the guard to the near side of the target. Solve the two links
    // in the shoulder's vertical plane, including the body lean for a low hit.
    function posePunch(mesh, left, extension, position, height = 1.16, radius = .30) {
      const rig = mesh.userData;
      armPose(mesh, left ? -1.6 * extension : -.55 * extension, left ? -.55 * extension : -1.6 * extension);
      if (!rig.torso) return null;
      const arm = left ? rig.armL : rig.armR, elbow = left ? rig.elbowL : rig.elbowR;
      const guard = left ? rig.elbowR : rig.elbowL, fist = elbow.children[1];
      const k = extension * extension * (3 - 2 * extension);
      const sx = Math.sin(mesh.rotation.y), sz = Math.cos(mesh.rotation.y);
      const distance = position ? Math.hypot(position.x - mesh.position.x, position.z - mesh.position.z) : 1.1;
      const stretch = Math.min(1, Math.max(0, (distance - .65) / .68));
      const low = Math.min(1, Math.max(0, 1.16 - ((position?.y ?? mesh.position.y) - mesh.position.y + height)));
      const lean = (.28 * stretch + .60 * low) * k;
      rig.torso.rotation.x = lean;
      rig.torso.position.set(0, .8 * (1 - Math.cos(lean)) - low * .45 * k, .15 * stretch * k - .8 * Math.sin(lean));
      // A panel is aimed at its surface; a person's aim point lies inside their chest.
      const step = Math.min(.41, Math.max(0, distance - .66 - Math.min(radius, .32) + .18 * low)) * k;
      rig.figure.position.z = step / mesh.scale.z;
      if (low > 0) {
        // Bend both knees and leave the rear foot behind the lowered torso.
        const bend = low * k;
        for (let i = 0; i < rig.hips.length; i++) {
          const front = (i === 0) === left, thigh = (front ? -1.35 : -.45) * bend;
          const shin = (front ? .32 : 1.45) * bend, hip = rig.hips[i];
          hip.rotation.x = thigh;
          rig.knees[i].rotation.x = shin - thigh;
          hip.position.y = .25 * (Math.cos(thigh) + Math.cos(shin) - 1);
          hip.position.z = (front ? .04 : -.24) * bend;
        }
      }
      if (position) {
        const dx = mesh.position.x - position.x, dz = mesh.position.z - position.z;
        const inset = radius * (height > .8 ? .76 : .53) / (Math.hypot(dx, dz) || 1);
        aim.set(position.x + dx * inset, position.y + height, position.z + dz * inset);
      } else aim.set(mesh.position.x + sx, mesh.position.y + height, mesh.position.z + sz);
      rig.torso.worldToLocal(aim).sub(arm.position);
      const upper = -elbow.position.y, lower = -fist.position.y;
      const reach = Math.min(upper + lower - .001, Math.max(.02, aim.length()));
      const cosine = x => Math.max(-1, Math.min(1, x));
      const pitch = -Math.atan2(Math.hypot(aim.x, aim.z), -aim.y);
      const shoulder = Math.acos(cosine((upper * upper + reach * reach - lower * lower) / (2 * upper * reach)));
      const bend = -Math.acos(cosine((reach * reach - upper * upper - lower * lower) / (2 * upper * lower)));
      arm.rotation.y = k * Math.atan2(aim.x, aim.z);
      arm.rotation.x = k * (pitch + shoulder);
      elbow.rotation.x = bend * k - 1.25 * Math.sin(k * Math.PI);
      guard.rotation.x = -1.05 * k;
      return fist.getWorldPosition(fistPosition);
    }
    function renderPerson(person, slot, step, jab) {
      resetPunchPose(rig);
      const sitting = person.pull ? 1 - person.pull.elapsed / .6 : 0;
      const tilt = person.prone ? Math.min(person.fall * person.fall, person.prone / .35) : 0;
      const impact = person.impact;
      const stagger = impact && !impact.launch ? Math.sin(Math.PI * impact.age / .58) : 0;
      const tumble = impact?.launch ? Math.min(1, impact.age / .48) : (person.sprawl ? tilt : 0);
      const brace = impact ? tumble : tumble * Math.max(0, 1 - (person.groundedFor || 0) / .3);
      rig.position.copy(person.position);
      rig.position.y += .23 * Math.max(tilt, tumble);
      const fall = person.prone && !person.sprawl ? (1.48 * tilt + .22 * Math.sin(sitting * Math.PI)) * person.fallSide : 0;
      rig.rotation.set(Math.PI / 2 * tumble + .22 * stagger, person.yaw, fall - .16 * person.flinch / .23, "YXZ");
      const stride = Math.sin(person.phase) * step;
      rig.userData.legL.rotation.x = stride - sitting - .40 * brace;
      rig.userData.legR.rotation.x = -stride - sitting - .72 * brace;
      armPose(rig, -stride - (person.anger ? .42 : 0) - sitting - 1.35 * brace - stagger,
        stride - jab - sitting - 1.76 * brace - .65 * stagger);
      rig.userData.armL.rotation.z = -.65 * (tumble - brace);
      rig.userData.armR.rotation.z = .85 * (tumble - brace);
      rig.scale.setScalar(baseScale * person.stature);
      rig.userData.bag.scale.setScalar(person.bag ? 1 : 0);
      if (jab > 0) posePunch(rig, false, Math.min(1, jab / 1.65), K.ambient?.followPeer(person.challenger)?.position || P.pos);
      rig.updateMatrixWorld(true);
      parts.forEach((part, i) => {
        const batch = batches[i];
        batch.setMatrixAt(slot, part.matrixWorld);
        if (part.material === rig.userData.body.material) batch.setColorAt(slot, person.color);
      });
    }

    const obstructed = (x, z) => P.blocked(x, z) || K.vehicles.occupiedAt(x, z, .3);
    function walkTo(person, x, z, speed, dt) {
      const p = person.position, dx = x - p.x, dz = z - p.z, dist = Math.hypot(dx, dz);
      if (dist < .15) return false;
      const scale = Math.min(dist, speed * dt) / dist;
      const nx = p.x + dx * scale, nz = p.z + dz * scale;
      if (!obstructed(nx, nz)) { p.x = nx; p.z = nz; }
      else if (dx && !obstructed(nx, p.z)) p.x = nx;
      else if (dz && !obstructed(p.x, nz)) p.z = nz;
      else return false;
      person.yaw = Math.atan2(dx, dz);
      p.y = K.walkHeightAt(p.x, p.z);
      person.phase += Math.min(dist, speed * dt) * 4.8;
      return true;
    }

    function updatePerson(person, index, dt) {
      const p = person.position, dist = Math.hypot(P.pos.x - p.x, P.pos.z - p.z);
      person.assaultTime = Math.max(0, (person.assaultTime || 0) - dt);
      if (K.ambient?.replica(person)) {
        if (dist>115) return false;
        renderPerson(person,index,person.netStep || 0,person.netJab || 0);
        return true;
      }
      const peer = K.ambient?.followPeer(person.challenger);
      const target = peer?.position || P.pos;
      const targetDistance = peer ? Math.hypot(p.x-target.x,p.z-target.z) : dist;
      person.flinch = Math.max(0, person.flinch - dt);
      person.rest = Math.max(0, person.rest - dt);
      if (person.impact) {
        moveStruckPerson(person, dt);
      } else if (person.pull) {
        const pull = person.pull;
        pull.elapsed = Math.min(.6, pull.elapsed + dt);
        const t = pull.elapsed / .6;
        p.lerpVectors(pull.from, pull.to, t * t * (3 - 2 * t));
        p.y += .12 * Math.sin(Math.PI * t);
        if (t === 1) person.pull = null;
      } else if (person.prone > 0) {
        if (person.sprawl) person.groundedFor += dt;
        person.fall = Math.min(1, person.fall + dt / .26);
        person.prone = Math.max(0, person.prone - dt);
        if (!person.prone && !person.hp) person.hp = person.maxHp;
      }
      if (dist > 115 && !K.ambient?.nearPeer(p.x,p.z,115)) { person.anger = person.windup = 0; return false; }
      let step = 0, jab = 0;
      if (!person.prone && !person.impact) {
        const unavailableTarget = peer ? !peer.hp || !!peer.pose.vehicle : unavailable() || (person.challenger && person.challenger!==K.net?.id);
        person.anger = unavailableTarget || targetDistance > 18 ? 0 : Math.max(0, person.anger - dt);
        if (person.anger) {
          person.yaw = Math.atan2(target.x - p.x, target.z - p.z);
          if (person.windup > 0) {
            person.windup = Math.max(0, person.windup - dt);
            jab = 1.65 * (1 - person.windup / .22);
            if (!person.windup && inReach(p, target, 1.55)) { if (peer) K.net.hurtPeer(peer.id,9); else takeDamage(9); }
          } else if (targetDistance > 1.1) {
            if (walkTo(person, target.x, target.z, 3.25, dt)) step = .67;
          } else if (!person.rest && inReach(p, target, 1.55)) {
            person.windup = .22;
            person.rest = 1.2;
          } else if (person.rest > .82) {
            jab = 1.65 * (person.rest - .82) / .16;
          }
        } else {
          person.windup = 0;
          const [x, z] = person.route[person.next];
          if (Math.hypot(x - p.x, z - p.z) < .22) person.next = 1 - person.next;
          else if (walkTo(person, x, z, person.pace, dt)) step = .44;
          else person.next = 1 - person.next;
        }
      }
      person.netStep=step; person.netJab=jab;
      if (dist>115) return false;
      renderPerson(person, index, step, jab);
      return true;
    }

    K.combat = { punch, posePunch, resetPunchPose, takeDamage, exitDamage, landFromVehicle, hitByVehicle, registerTrafficPedestrian,
      registerTarget, ejectDriver, pedestrians, maxHp, applyHealth, showTargetHealth, contactFeedback,
      get hp() { return hp; }, get down() { return hp === 0; }, get recovering() { return hp > 0 && !!landing; }, get targets() { return Array.from(targets); } };
    K.onFrame(dt => {
      cooldown = Math.max(0, cooldown - dt);
      hurtTime = Math.max(0, hurtTime - dt);
      if (targetTime) {
        targetTime = Math.max(0, targetTime - dt);
        if (!targetTime) K.emit("targetHealth", null);
      }
      if (downTime) {
        downTime = Math.max(0, downTime - dt);
        if (!downTime) {
          if (K.net?.online) {
            K.net.respawn();
            downTime = .5;
          } else applyHealth(maxHp);
        }
      }
      resetPunchPose(P.mesh);
      if (unavailable()) swing = 0;
      if (landing) animateLanding(P.mesh, dt);
      else if (!K.vehicles?.transition) {
        const mesh = P.mesh;
        if (swing) {
          swing = Math.max(0, swing - dt);
          const elapsed = SWING_TIME - swing;
          const contact = !swingHit && elapsed >= IMPACT;
          if (contact) swingTarget = punchTarget();
          const extension = Math.max(0, Math.min(1, elapsed / IMPACT, swing / (SWING_TIME - IMPACT - .045)));
          const height = swingTarget?.hitHeight ?? 1.16;
          const fist = posePunch(mesh, leftHand, extension, swingTarget?.position, height, swingTarget?.radius);
          if (contact) {
            swingHit = true;
            if (swingTarget) {
              const p = swingTarget.position;
              const gap = fist ? Math.hypot(fist.x - p.x, fist.y - p.y - height, fist.z - p.z) : 0;
              if (gap <= swingTarget.radius + .12) strike(swingTarget, fist);
            }
          }
        } else {
          const stride = mesh.userData.legL?.rotation.x || 0;
          armPose(mesh, -stride * .65, stride * .65);
        }
        mesh.rotation.z = hp <= 0 ? 1.45 : -.12 * hurtTime / .24;
        if (hp <= 0) mesh.position.y = P.pos.y + .22;
      }
      if (pedestrians.length > capacity) sizeBatches();
      let visible = 0;
      for (const person of pedestrians) if (updatePerson(person, visible, dt)) visible++;
      for (const batch of batches) {
        batch.count = visible;
        if (visible) {
          batch.instanceMatrix.needsUpdate = true;
          if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
        }
      }
    });
  });
})();
