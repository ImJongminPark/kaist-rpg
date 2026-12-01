/* Campus police follow the mapped carriageways to a reported incident, then pursue on foot. */
(() => {
  "use strict";
  const K = window.KRPG, L = I18N.L;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const streets = new Set(["service", "unclassified", "residential", "primary", "secondary",
    "tertiary", "living_street", "primary_link", "secondary_link", "tertiary_link"]);

  // Subdivide long OSM segments so a cruiser can meet a player halfway down a block.
  // Way vertices at the same junction are shared; grade-separated crossings stay separate.
  function roadNetwork() {
    const nodes = [], junctions = new Map();
    function node(x, z) {
      const p = { x, z, links: [], district: -1 };
      nodes.push(p); return p;
    }
    for (const road of K.D.r) {
      if (road.tu || !streets.has(road.t)) continue;
      let previous;
      for (const [x, z] of road.p) {
        const key = x + "," + z;
        let end = junctions.get(key);
        if (!end) { end = node(x, z); junctions.set(key, end); }
        if (previous && previous !== end) {
          const span = distance(previous, end), steps = Math.ceil(span / 8), start = previous;
          for (let i = 1; i <= steps; i++) {
            const next = i === steps ? end : node(start.x + (x - start.x) * i / steps, start.z + (z - start.z) * i / steps);
            previous.links.push(next); next.links.push(previous); previous = next;
          }
        }
        previous = end;
      }
    }
    const sizes = [];
    for (const start of nodes) {
      if (start.district !== -1) continue;
      const id = sizes.length;
      const queue = [start]; start.district = id;
      for (let i = 0; i < queue.length; i++) for (const next of queue[i].links) {
        if (next.district === -1) { next.district = id; queue.push(next); }
      }
      sizes.push(queue.length);
    }
    function nearest(point, district) {
      let result, best = Infinity;
      for (const n of nodes) {
        if (!n.links.length || (district === undefined ? sizes[n.district] < 20 : n.district !== district)) continue;
        const squared = (n.x - point.x) ** 2 + (n.z - point.z) ** 2;
        if (squared < best) { best = squared; result = n; }
      }
      return result;
    }
    function route(start, end) {
      if (!start || !end || start.district !== end.district) return [];
      const prev = new Map([[start, null]]), costs = new Map([[start, 0]]);
      const open = new Map([[start, distance(start, end)]]);
      while (open.size) {
        let current, min = Infinity;
        for (const [n, score] of open) if (score < min) { min = score; current = n; }
        if (current === end) {
          const points = [];
          for (let p = end; p; p = prev.get(p)) points.push(p);
          return points.reverse();
        }
        open.delete(current);
        for (const next of current.links) {
          const cost = costs.get(current) + distance(current, next);
          if (cost >= (costs.get(next) ?? Infinity)) continue;
          costs.set(next, cost); prev.set(next, current);
          open.set(next, cost + distance(next, end));
        }
      }
      return [];
    }
    return { nodes, nearest, route };
  }

  K.onBuilt(() => {
    const T = K.T, P = K.player, V = K.vehicles;
    let network, models, level = 0, unseen = 0, searching = false, reason = "", arrests = 0;
    let arrestTime = 0, clock = 0, sightClock = 0, dispatchClock = 0;
    const lastSeen = { x: 0, z: 0 }, units = [];
    const arrestDelay = 1.5;
    const publish = () => K.emit("wanted", { level, searching, reason });

    // The meshes share materials and geometry across dispatches, including the two light phases.
    function equipment() {
      const metal = color => new T.MeshStandardMaterial({ color, roughness: .68 });
      const navy = metal("#183450"), gold = metal("#efc65c");
      const red = new T.MeshBasicMaterial({ color: 0xff333d }), blue = new T.MeshBasicMaterial({ color: 0x218eff });
      const box = new T.BoxGeometry(1, 1, 1);
      function block(parent, material, x, y, z, sx, sy, sz) {
        const m = new T.Mesh(box, material);
        m.position.set(x, y, z); m.scale.set(sx, sy, sz); parent.add(m);
      }
      const panel = document.createElement("canvas"); panel.width = 512; panel.height = 96;
      const g = panel.getContext("2d");
      g.fillStyle = "#154c85"; g.fillRect(0, 0, 512, 96);
      g.fillStyle = "#f4ca42"; g.beginPath(); g.moveTo(0, 0); g.lineTo(92, 0); g.lineTo(26, 96); g.lineTo(0, 96); g.fill();
      g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "bold 51px sans-serif";
      g.fillText("경찰   POLICE", 279, 51);
      const tex = new T.CanvasTexture(panel); tex.colorSpace = T.SRGBColorSpace;
      const decal = new T.Mesh(new T.PlaneGeometry(2.55, .48), new T.MeshBasicMaterial({ map: tex }));
      const livery = new T.Group();
      for (const side of [-1, 1]) {
        const sign = decal.clone(); sign.position.set(side * .944, .65, -.10);
        sign.rotation.y = side * Math.PI / 2; livery.add(sign);
      }
      block(livery, navy, 0, 1.49, -.28, 1.03, .07, .28);
      block(livery, red, -.29, 1.60, -.28, .47, .16, .25);
      block(livery, blue, .29, 1.60, -.28, .47, .16, .25);
      const hat = new T.CylinderGeometry(.244, .264, .15, 12);
      function uniform() {
        const officer = K.makeStudent("#24445c");
        officer.userData.bag.visible = false;
        const cap = new T.Mesh(hat, navy); cap.position.set(0, 1.97, 0); officer.add(cap);
        block(officer, navy, 0, 1.91, .17, .39, .046, .29);
        block(officer, gold, 0, 1.99, .236, .087, .085, .025);
        block(officer, gold, .128, 1.22, .291, .085, .108, .022);
        block(officer, navy, 0, .83, 0, .57, .087, .55);
        return officer;
      }
      return { red, blue, livery, uniform };
    }

    function report(kind, kmh = 0) {
      if (K.combat.down) return false;
      const speed = clamp(Number(kmh) || 0, 0, 115);
      const chance = { theft: .52, assault: .32, collision: .23 + speed * .004, pedestrian: .57 + speed * .0035 }[kind];
      if (!chance || Math.random() >= chance) return false;
      reason = kind; level = Math.min(5, level + 1);
      Object.assign(lastSeen, { x: P.pos.x, z: P.pos.z });
      unseen = 0; searching = false; sightClock = 0; dispatchClock = 0;
      publish();
      return true;
    }
    function removeOfficer(u) {
      if (!u.officer) return;
      u.unpunch(); u.untraffic();
      K.scene.remove(u.officer); u.officer = null;
    }
    function clear() {
      for (const u of units) { removeOfficer(u); V.removePatrol(u.car); }
      units.length = 0; level = arrestTime = unseen = 0; reason = ""; searching = false; publish();
    }
    function dispatch() {
      network ||= roadNetwork(); models ||= equipment();
      const goal = network.nearest(lastSeen);
      if (!goal) return;
      // Bring the next unit in from another approach. Never materialize on the player or over traffic.
      const candidates = network.nodes.filter(n => n.district === goal.district && distance(n, goal) >= 32 &&
        distance(n, goal) <= 75 && distance(n, P.pos) >= 32 && units.every(u => distance(n, u.car) > 18));
      const bearing = P.yaw + Math.PI * (.8 + units.length * .77);
      const entry = { x: goal.x + Math.sin(bearing) * 49, z: goal.z + Math.cos(bearing) * 49 };
      candidates.sort((a, b) => distance(a, entry) - distance(b, entry));
      for (const start of candidates) {
        if (!streets.has(K.roadAt(start.x, start.z)?.type) || P.blocked(start.x, start.z) ||
            V.fleet.some(v => distance(start, v) < v.spec.length * .5 + 3)) continue;
        const path = network.route(start, goal), next = path[1];
        if (!next) continue;
        const car = V.createPatrol(start.x, start.z, Math.atan2(next.x - start.x, next.z - start.z));
        car.mesh.add(models.livery.clone()); car.mesh.name = "경찰 순찰차";
        units.push({ car, mesh: car.mesh, get x() { return car.x; }, get z() { return car.z; }, get speed() { return car.speed; },
          path: path.slice(1), goal, officer: null, replan: 1, blocked: 0, gait: 0, stunned: 0, footPath: [], footClock: 0 });
        return;
      }
    }
    function walkable(a, b) {
      const len = distance(a, b), n = Math.max(1, Math.ceil(len / .85));
      let y = K.walkHeightAt(a.x, a.z);
      for (let i = 1; i <= n; i++) {
        const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n;
        if (P.blocked(x, z) || V.occupiedAt(x, z, .26)) return false;
        const nextY = K.walkHeightAt(x, z);
        if (Math.abs(nextY - y) > .78) return false;
        y = nextY;
      }
      return true;
    }
    function dismount(u) {
      if (u.officer || u.car.impact) return;
      const car = u.car, sideX = Math.cos(car.yaw), sideZ = -Math.sin(car.yaw);
      for (const side of [1, -1]) for (const shift of [0, -1.7, 1.8]) {
        const x = car.x + sideX * side * 1.66 + Math.sin(car.yaw) * shift;
        const z = car.z + sideZ * side * 1.66 + Math.cos(car.yaw) * shift;
        if (P.blocked(x, z) || V.occupiedAt(x, z, .3)) continue;
        const m = u.officer = models.uniform();
        m.name = "순경"; m.position.set(x, K.walkHeightAt(x, z), z); K.scene.add(m);
        car.speed = 0; car.occupant.visible = false; u.footClock = 0; u.footPath = [];
        const target = { position: m.position, radius: .35, hp: 60, maxHp: 60, name: () => L("순경", "Officer"),
          onHit(amount) {
            target.hp = Math.max(0, target.hp - amount);
            u.stunned = target.hp ? .38 : 4;
            report("assault");
          },
          onVehicleHit(hit) {
            u.stunned = clamp(.6 + hit.kmh * .07, .7, 6); target.hp = 0;
            const to = { x: m.position.x + hit.dx * 1.55, z: m.position.z + hit.dz * 1.55 };
            if (walkable(m.position, to)) m.position.set(to.x, K.walkHeightAt(to.x, to.z), to.z);
            if (hit.byPlayer) report("pedestrian", hit.kmh);
          } };
        u.target = target; u.unpunch = K.combat.registerTarget(target);
        u.untraffic = K.combat.registerTrafficPedestrian(target);
        return;
      }
    }

    // A bounded local path search is used only when a wall, pond or parked car
    // cuts the direct line. Each link samples the same water, pavement and walls as the player.
    function aroundObstacle(start, goal) {
      const tile = 2.8, seed = { x: start.x, z: start.z, i: 0, j: 0, g: 0, prev: null };
      const key = (i, j) => i + "," + j, seen = new Set(), open = new Map([["0,0", seed]]);
      let best = seed, bestGap = distance(start, goal);
      for (let it = 0; open.size && it < 160; it++) {
        let node, score = Infinity;
        for (const p of open.values()) {
          const f = p.g + distance(p, goal) * 1.12;
          if (f < score) { score = f; node = p; }
        }
        const id = key(node.i, node.j); open.delete(id); seen.add(id);
        const gap = distance(node, goal);
        if (gap < bestGap) { best = node; bestGap = gap; }
        if (gap < tile || (gap < 15 && walkable(node, goal))) { best = node; break; }
        for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
          const i = node.i + di, j = node.j + dj, id = key(i, j);
          if ((!di && !dj) || seen.has(id) || Math.abs(i) > 16 || Math.abs(j) > 16) continue;
          const cost = node.g + Math.hypot(di, dj) * tile;
          if ((open.get(id)?.g ?? Infinity) <= cost) continue;
          const next = { i, j, x: start.x + i * tile, z: start.z + j * tile, g: cost, prev: node };
          if (walkable(node, next)) open.set(id, next);
        }
      }
      const path = [];
      for (let n = best; n.prev; n = n.prev) path.push(n);
      return path.reverse();
    }
    function lineOfSight(a) {
      const d = distance(a, P.pos);
      if (d > 83 + level * 6 || (a.y !== undefined && Math.abs(a.y - P.pos.y) > 16)) return false;
      const steps = Math.max(2, Math.ceil(d / 1.5));
      for (let i = 1; i < steps; i++) {
        if (K.buildingAt(a.x + (P.pos.x - a.x) * i / steps, a.z + (P.pos.z - a.z) * i / steps, true)) return false;
      }
      return true;
    }
    function advanceOfficer(u, dt) {
      const m = u.officer, pos = m.position;
      if (u.stunned > 0) {
        u.stunned = Math.max(0, u.stunned - dt);
        m.rotation.z = u.target.hp ? -.16 : -1.38 * Math.min(1, u.stunned / .45);
        m.position.y = K.walkHeightAt(pos.x, pos.z) + Math.abs(m.rotation.z) * .15;
        if (!u.stunned) { m.rotation.z = 0; if (!u.target.hp) u.target.hp = u.target.maxHp; }
        return false;
      }
      const driven = V.active, speed = Math.abs(driven?.speed || 0);
      let goal = lastSeen;
      if (driven && !searching) {
        const side = (pos.x - driven.x) * Math.cos(driven.yaw) - (pos.z - driven.z) * Math.sin(driven.yaw) >= 0 ? 1 : -1;
        goal = { x: driven.x + side * Math.cos(driven.yaw) * (driven.spec.width / 2 + .65),
          z: driven.z - side * Math.sin(driven.yaw) * (driven.spec.width / 2 + .65) };
      }
      const returning = speed > 3 && distance(pos, P.pos) > 17 && u.car.hp > 0;
      if (returning) {
        const side = (pos.x - u.car.x) * Math.cos(u.car.yaw) - (pos.z - u.car.z) * Math.sin(u.car.yaw) >= 0 ? 1 : -1;
        goal = { x: u.car.x + Math.cos(u.car.yaw) * side * 1.65, z: u.car.z - Math.sin(u.car.yaw) * side * 1.65 };
        if (distance(pos, goal) < .75) { removeOfficer(u); u.car.occupant.visible = true; u.replan = 0; return false; }
      }
      const gap = distance(pos, goal);
      const catches = !returning && !searching && !V.transition && speed <= 1 &&
        distance(pos, P.pos) < (driven ? driven.spec.width / 2 + 1.18 : 1.58) && Math.abs(pos.y - P.pos.y) < 1.55 && lineOfSight(pos);
      let step = 0;
      if (gap > .32 && !catches) {
        u.footClock -= dt;
        if (u.footClock <= 0) {
          u.footClock = u.footPath.length ? .9 : .55;
          // For distant destinations only check a short stretch ahead.
          const k = Math.min(1, 11 / gap);
          const look = { x: pos.x + (goal.x - pos.x) * k, z: pos.z + (goal.z - pos.z) * k };
          u.footPath = walkable(pos, look) ? [] : aroundObstacle(pos, goal);
        }
        if (u.footPath.length && distance(pos, u.footPath[0]) < .28) u.footPath.shift();
        const point = u.footPath[0] || goal;
        const dx = point.x - pos.x, dz = point.z - pos.z, angle = Math.atan2(dx, dz);
        step = Math.min(Math.hypot(dx, dz), (4.0 + level * .3) * dt);
        const next = { x: pos.x + Math.sin(angle) * step, z: pos.z + Math.cos(angle) * step };
        if (walkable(pos, next)) { pos.set(next.x, K.walkHeightAt(next.x, next.z), next.z); m.rotation.y = angle; }
        else step = 0;
      }
      u.gait += step * 4.6;
      const stride = step ? Math.sin(u.gait) * .68 : 0, rig = m.userData;
      rig.legL.rotation.x = rig.armR.rotation.x = stride;
      rig.legR.rotation.x = rig.armL.rotation.x = -stride;
      if (catches) { m.rotation.y = Math.atan2(P.pos.x - pos.x, P.pos.z - pos.z); rig.armL.rotation.x = -.9; }
      return catches;
    }
    function advanceCar(u, dt) {
      const car = u.car;
      if (car.impact) return;
      const slowTarget = !V.active || Math.abs(V.active.speed) < 3;
      const gap = distance(car, lastSeen);
      if (!car.hp || (slowTarget && (gap < 17 || u.blocked > 1.5 || (!u.path.length && gap < 65)))) {
        dismount(u); return;
      }
      u.replan -= dt;
      if (u.replan <= 0) {
        u.replan = 1.2;
        const goal = network.nearest(lastSeen, u.goal.district);
        if (goal !== u.goal || !u.path.length) {
          const start = network.nearest(car, u.goal.district);
          u.path = network.route(start, goal);
          if (u.path.length && distance(car, u.path[0]) < 3) u.path.shift();
          u.goal = goal;
        }
      }
      while (u.path.length && distance(car, u.path[0]) < 2) u.path.shift();
      if (!u.path.length) { car.speed = 0; if (slowTarget) dismount(u); return; }
      const target = u.path[0], yaw = Math.atan2(target.x - car.x, target.z - car.z);
      const delta = Math.atan2(Math.sin(yaw - car.yaw), Math.cos(yaw - car.yaw));
      car.yaw += clamp(delta, -2.15 * dt, 2.15 * dt);
      const speed = Math.min(14 + level * 1.4, 4.5 + gap * .45) * Math.max(.23, Math.cos(delta));
      car.speed += clamp(speed - car.speed, -10 * dt, 5.3 * dt);
      const x = car.x, z = car.z, s = Math.sin(car.yaw), c = Math.cos(car.yaw);
      if (streets.has(K.roadAt(x + s * car.speed * dt, z + c * car.speed * dt)?.type)) V.movePatrol(car, dt, 0);
      else car.speed = 0;
      u.blocked = Math.hypot(x - car.x, z - car.z) < dt * .24 ? u.blocked + dt : 0;
    }

    K.wanted = { report, units, get level() { return level; }, get reason() { return reason; },
      get searching() { return searching; }, get arrestProgress() { return arrestTime / arrestDelay; }, get arrests() { return arrests; } };
    K.onFrame(dt => {
      if (!level) return;
      if (K.combat.down) { clear(); return; }
      clock += dt; dispatchClock -= dt; sightClock -= dt; unseen += dt;
      if (dispatchClock <= 0 && units.length < Math.ceil(level / 2)) { dispatchClock = 1.8; dispatch(); }
      if (sightClock <= 0) {
        sightClock = .27;
        if (units.some(u => (u.officer && !u.stunned && lineOfSight(u.officer.position)) ||
            (!u.officer && u.car.hp > 0 && lineOfSight(u.car.mesh.position)))) {
          unseen = 0; lastSeen.x = P.pos.x; lastSeen.z = P.pos.z;
        }
        if (searching !== (unseen >= 3)) { searching = !searching; publish(); }
      }
      if (unseen >= 14 + level * 2) { clear(); K.toast?.(L("추격을 따돌렸습니다.", "You lost the police.")); return; }
      if (models) {
        const flash = Math.floor(clock * 5) % 2;
        models.red.color.setHex(flash ? 0xff242c : 0x47131a);
        models.blue.color.setHex(flash ? 0x142749 : 0x248eff);
      }
      let catching = false;
      for (const u of units) {
        if (!u.officer) advanceCar(u, dt);
        if (u.officer && advanceOfficer(u, dt)) catching = true;
      }
      arrestTime = catching && !K.combat.recovering ? arrestTime + dt : 0;
      if (arrestTime >= arrestDelay) {
        arrests++; V.releasePlayer(); clear(); P.respawn();
        K.toast?.(L("체포되었습니다. 본관에서 다시 시작합니다.", "Busted. Back at the main building."));
      }
    });
  });
})();
