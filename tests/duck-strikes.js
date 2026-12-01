const assert = require("node:assert/strict");

module.exports = async ({browser, base}) => {
  for (const scene of ["stopped shuttle", "moving shuttle", "on foot"]) {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    try {
      await page.goto(base + "?gfx=mid&lang=en");
      await page.locator("#c-close").click({timeout: 90000});
      await page.evaluate(async () => {
        const K = __g;
        await K.ground.userData.ready;
        const hooks = K.frameHooks.splice(0);
        window.tick = () => { for (const hook of hooks) hook(1 / 60); };
        // Park on the road leading up to the pond crossing.
        const bus = K.vehicles.shuttle, {center} = K.waterbirds.crossing;
        const route = K.vehicles.fleet.find(v => v.route?.id === "east").route;
        const station = route.nearest(center.x, center.z) - 35;
        const p = route.at(station), ahead = route.at(station + 1);
        bus.driver = false; bus.occupant.visible = false; bus.mode = "parked";
        bus.x = p.x; bus.z = p.z; bus.speed = 0;
        bus.yaw = Math.atan2(ahead.x - p.x, ahead.z - p.z);
        bus.mesh.position.set(p.x, K.walkHeightAt(p.x, p.z) + .035, p.z);
        bus.mesh.rotation.y = bus.yaw;
        const {doorSide, handleZ} = bus.mesh.userData;
        const door = bus.mesh.localToWorld(new K.T.Vector3((bus.spec.width / 2 + .72) * doorSide, 0, handleZ));
        K.player.pos.set(door.x, K.walkHeightAt(door.x, door.z), door.z);
        tick();
      });
      if (scene !== "on foot") {
        await page.keyboard.press("e");
        assert.ok(await page.evaluate(() => {
          for (let i = 0; i < 360 && !__g.vehicles.active; i++) tick();
          return __g.vehicles.active === __g.vehicles.shuttle;
        }), "the player boards the shuttle");
      }
      if (scene === "moving shuttle") await page.keyboard.down("w");
      const {samples, hits, startHP, endHP} = await page.evaluate(scene => {
        const K = __g, bus = K.vehicles.shuttle, foot = scene === "on foot", air = scene === "moving shuttle";
        // A lone healthy adult makes each change in HP attributable to one physical pass.
        // The full-flock shuttle collision and explosion are exercised in vehicle-attacks.js.
        const flock = K.waterbirds.flock, bird = flock.find(b => b.kind === "duck" && !b.swimming);
        for (const other of flock) {
          if (other !== bird) { other.hp = 0; other.mode = "rest"; other.rest = 60; }
        }
        const at = (side, ahead) => bus.mesh.localToWorld(new K.T.Vector3(side, 0, ahead));
        if (foot) {
          const p = at(0, bus.spec.length / 2 + 12);
          K.player.pos.set(p.x, K.walkHeightAt(p.x, p.z), p.z);
        }
        const p = foot ? at(0, bus.spec.length / 2 + 18) :
          air ? at(4.5, bus.spec.length / 2 + 8) : at(0, bus.spec.length / 2 + .10);
        bird.position.set(p.x, K.walkHeightAt(p.x, p.z), p.z);
        bird.swimming = false;
        if (air) bus.speed = 8;
        const hp = () => foot ? K.combat.hp : bus.hp;
        const startHP = hp(), samples = [], hits = [];
        let frame = 0;
        const hitBody = K.vehicles.hitBody;
        K.vehicles.hitBody = (vehicle, point, amount, reach) => {
          const miss = K.vehicles.bodyPoint(vehicle, point).distanceTo(point);
          const hit = hitBody(vehicle, point, amount, reach);
          if (vehicle === bus && hit) hits.push({frame, miss, amount});
          return hit;
        };
        // Start at the game's shared punch/traffic alarm entry point; movement, collision,
        // damage and steering below run through the regular simulation.
        bird.onHit(1);
        const observe = () => {
          const p = bird.position, q = p.clone();
          q.y += bird.hitHeight;
          const panel = foot ? K.player.pos : K.vehicles.bodyPoint(bus, q);
          return {x: p.x, z: p.z, gap: Math.hypot(panel.x - q.x, panel.z - q.z),
            altitude: p.y - K.walkHeightAt(p.x, p.z), flying: !!bird.flying, speed: bus.speed};
        };
        samples.push(observe());
        for (frame = 1; frame <= 720; frame++) {
          const before = hp();
          tick();
          samples.push(observe());
          if (foot && hp() < before) hits.push({frame, amount: before - hp()});
          const last = hits[air ? 0 : 1];
          if (last && frame - last.frame >= 55) break;
        }
        return {samples, hits, startHP, endHP: hp()};
      }, scene);
      const air = scene === "moving shuttle", foot = scene === "on foot";
      assert.ok(hits.length >= (air ? 1 : 2), scene + " should land distinct hits: " + JSON.stringify(hits));
      assert.equal(startHP - endHP, hits.reduce((total, hit) => total + hit.amount, 0),
        scene + " should lose health only on contact");
      const checked = hits.slice(0, air ? 1 : 2);
      for (const [i, {frame, miss}] of checked.entries()) {
        const hit = samples[frame], before = samples.slice(Math.max(checked[i - 1]?.frame ?? 0, frame - 50), frame);
        const after = samples.slice(frame + 1, Math.min(hits[i + 1]?.frame ?? Infinity, frame + 55));
        const maxGap = rows => Math.max(...rows.map(s => s.gap));
        const message = JSON.stringify({scene, frame, hit, before: maxGap(before), after: maxGap(after)});
        assert.ok(hit.gap < (foot ? 1.4 : 1.1), "body must reach the target: " + message);
        if (!foot) assert.ok(miss <= .12, "bill must reach the vehicle panel: " + message);
        assert.ok(maxGap(before) > hit.gap + 1.4, "a visible approach precedes impact: " + message);
        assert.ok(maxGap(after) > hit.gap + 1.4, "the attacker separates after impact: " + message);
        const previous = samples[Math.max(0, frame - 6)];
        assert.ok(Math.hypot(hit.x - previous.x, hit.z - previous.z) > .33,
          "the duck must be moving into contact: " + message);
        assert.equal(hit.flying, air, "ground rush and airborne swoop: " + message);
        if (air) {
          assert.ok(hit.altitude > .35 && hit.speed > 5, "flying hit on a moving shuttle: " + message);
          assert.ok(before.some(s => s.altitude > hit.altitude + .3), "the duck descends into contact");
          assert.ok(after.some(s => s.altitude > hit.altitude + .6), "the duck climbs out of the pass");
        }
      }
      if (checked.length > 1) {
        assert.ok(checked[1].frame - checked[0].frame >= 24, scene + " must make another pass");
      }
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
};
