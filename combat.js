/* 캠퍼스 보행자, 주먹, 반격과 체력. 모든 거리는 지도상의 미터 단위다. */
(function () {
  "use strict";
  const K = window.KRPG;
  K.onBuilt(function () {
    const T = K.T, P = K.player, maxHp = 100;
    const targets = new Set(), pedestrians = [];
    const unavailable = () => hp <= 0 || !!K.vehicles?.active || !!K.vehicles?.transition;
    let hp = maxHp, downTime = 0, swing = 0, swingHit = false, leftHand = false;
    let cooldown = 0, targetTime = 0, hurtTime = 0;
    let landing = null;
    const SWING_TIME = .36, IMPACT = .14;

    function registerTarget(target) {
      targets.add(target);
      return () => targets.delete(target);
    }
    function sendHealth() { K.emit("health", { hp, maxHp, down: hp === 0 }); }

    function takeDamage(amount) {
      if (unavailable() || !Number.isFinite(amount) || amount <= 0) return false;
      hp = Math.max(0, hp - amount);
      hurtTime = .24;
      if (hp === 0) {
        if (landing) finishLanding();
        downTime = 2.6;
        swing = 0;
        pedestrians.forEach(person => { person.anger = 0; person.windup = 0; });
      }
      sendHealth();
      return true;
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
      swing = SWING_TIME;
      swingHit = false;
      cooldown = .48;
      return true;
    }

    // 같은 벽 양쪽이나 다리 위아래에 있는 대상을 때릴 수 없게 한다.
    function inReach(from, to, reach) {
      const dx = to.x - from.x, dz = to.z - from.z;
      if (Math.abs(from.y - to.y) > 1.7 || dx * dx + dz * dz > reach * reach) return false;
      for (const t of [.25, .5, .75]) {
        if (K.buildingAt(from.x + dx * t, from.z + dz * t, true)) return false;
      }
      return true;
    }
    function strike() {
      const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
      let best, bestScore = Infinity;
      for (const target of targets) {
        if (target.hp <= 0) continue;
        const to = target.position, dx = to.x - P.pos.x, dz = to.z - P.pos.z;
        const distance = Math.hypot(dx, dz), facing = (dx * fx + dz * fz) / (distance || 1);
        if (distance > .15 && facing < .38) continue;
        if (!inReach(P.pos, to, 1.28 + target.radius)) continue;
        const score = distance + (1 - facing) * .35;
        if (score < bestScore) { bestScore = score; best = target; }
      }
      if (best) {
        best.onHit(22);
        targetTime = 2.2;
        K.emit("targetHealth", { name: best.name(), hp: best.hp, maxHp: best.maxHp });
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
    function patrolNear(x, z) {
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
        const steps = Math.ceil((hi - lo) / 2);
        let clear = true;
        for (let s = 0; s <= steps; s++) {
          if (P.blocked(...point(lo + (hi - lo) * s / steps))) { clear = false; break; }
        }
        if (clear) return [point(lo), point(hi)];
      }
      return null;
    }

    const jackets = ["#456386", "#925044", "#477769", "#a67d4d", "#737395", "#6d8292"];
    const studentName = () => I18N.L("보행자", "Pedestrian");
    const driverName = () => I18N.L("운전자", "Driver");
    function createPerson(route, driver = false) {
      const start = route[0], end = route[1], index = pedestrians.length;
      const x = start[0] * .35 + end[0] * .65, z = start[1] * .35 + end[1] * .65;
      const person = {
        route, next: index % 2, driver, name: driver ? driverName : studentName,
        position: new T.Vector3(x, K.walkHeightAt(x, z), z),
        yaw: Math.atan2(end[0] - start[0], end[1] - start[1]),
        color: new T.Color(jackets[index % jackets.length]),
        radius: .36, hp: 60, maxHp: 60, pace: 1.05 + (index % 4) * .14,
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
      person.anger = person.windup = person.flinch = 0;
    }
    const anchors = [["E14", 0, 40], ["E14", -42, 0], ["E9", 0, 20], ["W2", 0, 24],
      ["N7", 16, 0], ["E3", -18, 0], ["N13", 0, 18], ["N10", 0, 20]];
    for (const [id, dx, dz] of anchors) {
      const b = K.buildings.find(B => B.b.in && B.b.d === id);
      if (!b) continue;
      const route = patrolNear(b.c[0] + dx, b.c[1] + dz);
      if (route) createPerson(route);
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
    const rig = K.makeStudent("#ffffff");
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
    function renderPerson(person, slot, step, jab) {
      const sitting = person.pull ? 1 - person.pull.elapsed / .6 : 0;
      const tilt = person.prone ? Math.min(person.fall * person.fall, person.prone / .35) : 0;
      rig.position.copy(person.position);
      rig.position.y += .23 * tilt;
      rig.rotation.set(0, person.yaw, person.prone ? (1.48 * tilt + .22 * Math.sin(sitting * Math.PI)) * person.fallSide : -.16 * person.flinch / .23, "YXZ");
      const stride = Math.sin(person.phase) * step;
      rig.userData.legL.rotation.x = stride - sitting;
      rig.userData.legR.rotation.x = -stride - sitting;
      armPose(rig, -stride - (person.anger ? .42 : 0) - sitting, stride - jab - sitting);
      rig.userData.bag.scale.setScalar(person.driver ? 0 : 1);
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
      person.flinch = Math.max(0, person.flinch - dt);
      person.rest = Math.max(0, person.rest - dt);
      if (person.pull) {
        const pull = person.pull;
        pull.elapsed = Math.min(.6, pull.elapsed + dt);
        const t = pull.elapsed / .6;
        p.lerpVectors(pull.from, pull.to, t * t * (3 - 2 * t));
        p.y += .12 * Math.sin(Math.PI * t);
        if (t === 1) person.pull = null;
      } else if (person.prone > 0) {
        person.fall = Math.min(1, person.fall + dt / .26);
        person.prone = Math.max(0, person.prone - dt);
        if (!person.prone) person.hp = person.maxHp;
      }
      if (dist > 115) { person.anger = person.windup = 0; return false; }
      let step = 0, jab = 0;
      if (!person.prone) {
        person.anger = unavailable() || dist > 18 ? 0 : Math.max(0, person.anger - dt);
        if (person.anger) {
          person.yaw = Math.atan2(P.pos.x - p.x, P.pos.z - p.z);
          if (person.windup > 0) {
            person.windup = Math.max(0, person.windup - dt);
            jab = 1.65 * (1 - person.windup / .22);
            if (!person.windup && inReach(p, P.pos, 1.55)) takeDamage(9);
          } else if (dist > 1.1) {
            if (walkTo(person, P.pos.x, P.pos.z, 3.25, dt)) step = .67;
          } else if (!person.rest && inReach(p, P.pos, 1.55)) {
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
      renderPerson(person, index, step, jab);
      return true;
    }

    K.combat = { punch, takeDamage, exitDamage, landFromVehicle, registerTarget, ejectDriver, pedestrians, maxHp,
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
          hp = maxHp;
          P.respawn();
          sendHealth();
        }
      }
      if (unavailable()) swing = 0;
      if (landing) animateLanding(P.mesh, dt);
      else if (!K.vehicles?.transition) {
        const mesh = P.mesh;
        if (swing) {
          swing = Math.max(0, swing - dt);
          const elapsed = SWING_TIME - swing;
          const extension = Math.max(0, elapsed <= IMPACT ? elapsed / IMPACT : swing / (SWING_TIME - IMPACT));
          armPose(mesh, leftHand ? -1.8 * extension : -.36 * extension, leftHand ? -.36 * extension : -1.8 * extension);
          if (!swingHit && elapsed >= IMPACT) { swingHit = true; strike(); }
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
