const assert = require("node:assert/strict");

module.exports = async ({browser, base}) => {
  const page = await browser.newPage({hasTouch: true, viewport: {width: 920, height: 560}});
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  try {
    await page.goto(base + "?gfx=mid&lang=en");
    await page.locator("#c-close").click({timeout: 90000});
    await page.evaluate(async () => {
      const K = __g, J = K.shuttleJob;
      await K.ground.userData.ready;
      const hooks = K.frameHooks.splice(0);
      window.step = frames => {
        for (let i = 0; i < frames; i++) for (const hook of hooks) hook(1 / 60);
      };
      window.waitPhase = (phase, frames) => {
        for (let i = 0; i < frames && J.phase !== phase; i++) step(1);
        return J.phase;
      };
      window.toDesk = () => {
        const {x, z} = J.stops[0];
        K.player.pos.set(x, K.walkHeightAt(x, z), z);
        step(4);
      };
      // Isolate service at the destination from travel time and circulating traffic.
      window.parkAt = station => {
        const b = J.vehicle, route = J.route, p = route.at(station);
        const a = route.at(station - 2), c = route.at(station + 2);
        b.x = p.x; b.z = p.z; b.yaw = Math.atan2(c.x - a.x, c.z - a.z); b.speed = 0;
        b.mesh.position.set(b.x, K.walkHeightAt(b.x, b.z) + .035, b.z);
        b.mesh.rotation.y = b.yaw;
        step(4);
      };
      window.originalFleet = K.vehicles.fleet.slice();
      window.rewards = [];
      K.on("xp", ({n}) => rewards.push(n));
      toDesk();
    });
    const phase = (p, frames = 900) => page.evaluate(([p, n]) => waitPhase(p, n), [p, frames]);
    const act = () => page.locator("#b-act").tap();
    await act();
    assert.equal(await phase("pickup"), "pickup");
    assert.ok(await page.evaluate(() => originalFleet.every(v => __g.vehicles.fleet.includes(v))
      && __g.vehicles.active === __g.shuttleJob.vehicle && !__g.wanted.level));
    await act();
    assert.equal(await phase("boarding", 15), "boarding");
    await page.keyboard.down("w");
    await act();
    const loading = await page.evaluate(() => {
      step(100);
      const j = __g.shuttleJob;
      return {speed: j.vehicle.speed, walking: j.riders.some(r => r.stage === "walking"), xp: __g.rpg.state.xp};
    });
    await page.keyboard.up("w");
    assert.deepEqual(loading, {speed: 0, walking: true, xp: 0});
    assert.equal(await phase("driving"), "driving");
    assert.deepEqual(await page.evaluate(() => __g.shuttleJob.riders.map(r => r.stage)), ["seated", "seated", "seated"]);
    assert.equal(await page.evaluate(() => __g.shuttleJob.prompt()), null, "cannot unload at the pickup stop");
    await page.evaluate(() => parkAt(__g.shuttleJob.stops[1].s));
    assert.match(await page.evaluate(() => __g.shuttleJob.prompt()), /drop off/);
    await act();
    assert.equal(await phase("alighting", 12), "alighting");
    await act();
    assert.equal(await phase("finished"), "finished");
    assert.deepEqual(await page.evaluate(() => ({
      onboard: __g.shuttleJob.onboard, delivered: __g.shuttleJob.delivered,
      xp: __g.rpg.state.xp, rewards, saved: JSON.parse(localStorage.getItem("kaist.rpg.v1")).xp
    })), {onboard: 0, delivered: 3, xp: 30, rewards: [10, 10, 10], saved: 30});
    await page.keyboard.press("e");
    await page.evaluate(() => { step(120); toDesk(); });
    assert.equal(await phase("idle", 10), "idle");
    await page.keyboard.press("e");
    assert.equal(await phase("pickup"), "pickup");
    await act();
    assert.equal(await phase("driving"), "driving");
    await page.evaluate(() => parkAt(__g.shuttleJob.stops[0].s + 50));
    await page.keyboard.press("e");
    assert.equal(await phase("idle", 120), "idle");
    assert.deepEqual(await page.evaluate(() => [__g.shuttleJob.onboard, __g.rpg.state.xp, __g.vehicles.fleet.length - originalFleet.length]),
      [0, 30, 1], "abandoning a repeat run restores the queue without paying or duplicating the bus");
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
};
