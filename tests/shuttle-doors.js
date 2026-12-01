const assert = require("node:assert/strict");

module.exports = async ({browser, base}) => {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  try {
    await page.goto(base + "?gfx=mid&lang=en");
    await page.locator("#c-close").click({timeout: 90000});
    await page.evaluate(async () => {
      const K = __g, T = K.T, V = K.vehicles, J = K.shuttleJob;
      await K.ground.userData.ready;
      const hooks = K.frameHooks.splice(0);
      window.step = () => { for (const hook of hooks) hook(1 / 60); };
      window.bus = V.shuttles[0];
      // Use each panel's real mesh in vehicle space, including tilt on sloping roads.
      window.measure = () => {
        bus.mesh.updateWorldMatrix(true, true);
        const inverse = bus.mesh.matrixWorld.clone().invert();
        const boxes = ["rear", "front"].map(end => {
          const box = new T.Box3();
          for (const name of ["jamb", "fold"]) {
            const leaf = bus.hinge.getObjectByName("door-" + end + "-" + name);
            if (!leaf) throw Error("Missing folding leaf " + end + "-" + name);
            for (const mesh of leaf.children.filter(c => c.isMesh)) {
              if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
              const local = new T.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
              box.union(mesh.geometry.boundingBox.clone().applyMatrix4(local));
            }
          }
          return box;
        });
        return {
          rear: boxes[0].max.z, front: boxes[1].min.z, gap: boxes[1].min.z - boxes[0].max.z,
          outward: -bus.spec.width / 2 - Math.min(...boxes.map(b => b.min.x)),
          inward: Math.min(...boxes.map(b => b.max.x)) + bus.spec.width / 2
        };
      };
      window.watch = (frames, until) => {
        let peak = -Infinity, swing = -Infinity, depth = 0;
        const crossing = new Set(), phases = new Set();
        for (let i = 0; i < frames; i++) {
          step();
          const d = measure();
          swing = Math.max(swing, d.outward);
          if (d.gap > peak) { peak = d.gap; depth = d.inward; }
          if (V.transition) phases.add(V.transition.phase);
          for (const rider of J.riders) {
            if (rider.stage !== "walking") continue;
            const p = bus.mesh.worldToLocal(rider.rig.position.clone());
            if (Math.abs(p.x + bus.spec.width / 2) > .17) continue;
            if (d.gap < .84 || p.z-.20 < d.rear || p.z+.20 > d.front) throw Error("Passenger intersects a folding panel");
            crossing.add(rider.slot);
          }
          if (until?.()) break;
        }
        return {peak, swing, depth, closed: measure().gap, crossing: crossing.size, phases: [...phases]};
      };
      window.clearRoad = () => {
        // Use the same unobstructed road as the vehicle-contact tests for the two exits.
        bus.x = 168; bus.z = -671; bus.yaw = Math.atan2(123.7, 31.9); bus.speed = 0;
        bus.mesh.position.set(bus.x, K.walkHeightAt(bus.x, bus.z) + .035, bus.z);
        bus.mesh.rotation.set(0, bus.yaw, 0);
        step();
      };
      window.standAt = v => {
        const {handleZ, doorSide} = v.mesh.userData;
        const p = v.mesh.localToWorld(new T.Vector3(doorSide * (v.spec.width / 2 + .72), 0, handleZ));
        K.player.pos.set(p.x, K.walkHeightAt(p.x, p.z), p.z);
        step();
      };
    });
    const cycle = (r, action) => {
      assert.ok(r.peak > .84 && r.depth > .22, action + " opens inward at both jambs: " + JSON.stringify(r));
      assert.ok(r.swing < .025, action + " sweeps into the cabin: " + r.swing);
      assert.ok(Math.abs(r.closed) < .055, action + " closes both halves: " + r.closed);
    };
    const scheduled = await page.evaluate(() => {
      // A slow first render may leave the first platform before the browser is ready.
      for (let i=0; bus.wait < 1.5 && i<9000; i++) step();
      return watch(520, () => bus.speed > 1);
    });
    cycle(scheduled, "scheduled stop");
    await page.evaluate(() => {
      const K = __g, h = K.shuttleJob.stops[0];
      K.player.pos.set(h.x, K.walkHeightAt(h.x, h.z), h.z); step();
    });
    await page.keyboard.press("e");
    const entering = await page.evaluate(() => {
      for (let i = 0; !__g.shuttleJob.vehicle && i < 1200; i++) step();
      window.bus = __g.shuttleJob.vehicle;
      return watch(900, () => __g.shuttleJob.phase === "pickup");
    });
    cycle(entering, "driver entering the shuttle");
    await page.keyboard.press("e");
    const service = await page.evaluate(() => watch(900, () => __g.shuttleJob.phase === "driving"));
    cycle(service, "passenger service");
    assert.equal(service.crossing, 3, "each passenger crosses after both leaves clear the sill");

    const clearances = await page.evaluate(() => {
      clearRoad();
      const V = __g.vehicles, compact = V.fleet.find(v => v.type === "compact");
      const saved = {x: compact.x, z: compact.z, yaw: compact.yaw};
      // A compact parked nose-in beside the front jamb occupies the old swing
      // arc but leaves room for passengers in the middle; then block the sill.
      const z = bus.mesh.userData.doorCenterZ;
      const position = offset => {
        const p = bus.mesh.localToWorld(new __g.T.Vector3(
          -(bus.spec.width + compact.spec.length) / 2 - .45, 0, z + offset));
        compact.x = p.x; compact.z = p.z; compact.yaw = bus.yaw + Math.PI / 2;
        return V.canOpenDoor(bus);
      };
      const results = [position(compact.spec.width / 2 + .38), position(0)];
      Object.assign(compact, saved);
      return results;
    });
    assert.deepEqual(clearances, [true, false], "clearance follows the passenger crossing the sill");
    await page.keyboard.press("e");
    const exit = await page.evaluate(() => watch(150, () => !__g.vehicles.transition && !__g.vehicles.active));
    cycle(exit, "stationary driver exit");
    assert.ok(exit.phases.includes("step-off") && await page.evaluate(() => !__g.vehicles.active && !__g.combat.down));
    await page.evaluate(() => standAt(bus));
    await page.keyboard.press("e");
    cycle(await page.evaluate(() => watch(420, () => __g.vehicles.active === bus)), "driver re-entry");
    await page.keyboard.down("w"); await page.evaluate(() => { for (let i=0; i<70; i++) step(); }); await page.keyboard.up("w");
    assert.ok(await page.evaluate(() => bus.speed > 1));
    await page.keyboard.press("e");
    const jump = await page.evaluate(() => watch(150, () => !__g.vehicles.transition && !__g.vehicles.active));
    cycle(jump, "moving driver exit");
    assert.ok(jump.phases.includes("leap"));

    await page.evaluate(() => {
      const K = __g; window.car = K.vehicles.fleet.find(v => v.type === "sedan" && v.mode === "parked");
      standAt(car);
    });
    await page.keyboard.press("e");
    const sedan = await page.evaluate(() => {
      let angle = 0;
      for (let i=0; i<420 && __g.vehicles.active !== car; i++) {
        step(); angle = Math.max(angle, Math.abs(car.hinge.rotation.y));
      }
      return {angle, entered: __g.vehicles.active === car, folded: !!car.hinge.getObjectByName("door-front-fold")};
    });
    assert.ok(sedan.entered && sedan.angle > 1 && !sedan.folded, "sedan still opens on its single hinge");
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
};
