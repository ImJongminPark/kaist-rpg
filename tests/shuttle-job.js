const assert = require("node:assert/strict");

module.exports = async ({browser, base, out}) => {
  const page = await browser.newPage({hasTouch: true, viewport: {width: 390, height: 844}});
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
      // Place the bus on a directed section of road to exercise service at every
      // platform with a fixed simulation clock, independent of other traffic.
      window.parkAt = station => {
        const bus = J.vehicle, route = J.route, p = route.at(station);
        const a = route.at(station - 2), c = route.at(station + 2);
        bus.x = p.x; bus.z = p.z; bus.yaw = Math.atan2(c.x - a.x, c.z - a.z); bus.speed = 0;
        bus.mesh.position.set(bus.x, K.walkHeightAt(bus.x, bus.z) + .035, bus.z);
        bus.mesh.rotation.y = bus.yaw;
        step(2);
      };
      window.followLeg = i => {
        const n = J.stops.length, start = J.stops[i - 1].s, end = J.stops[i % n].s;
        const length = (end - start + J.route.length) % J.route.length;
        for (let d = 0; d < length; d += 10) parkAt(start + d);
        parkAt(end);
      };
      window.originalFleet = K.vehicles.fleet.slice();
      window.rewards = [];
      K.on("xp", ({n}) => rewards.push(n));
      toDesk();
    });
    const phase = (p, frames = 1200) => page.evaluate(([p, n]) => waitPhase(p, n), [p, frames]);
    const act = () => page.locator("#b-act").tap();
    const stopNames = await page.evaluate(() => __g.shuttleJob.stops.map(s => s.en));
    assert.equal(stopNames.length, 11);
    await page.locator("#b-shuttle-map").tap();
    assert.deepEqual(await page.locator(".route-stops li").allTextContents(), stopNames.map((name,i) => String(i+1)+name));
    assert.equal(await page.locator(".route-stops [aria-current]").innerText().then(s => s.includes(stopNames[0])), true);
    const bounds = await page.locator("#card").boundingBox();
    assert.ok(bounds.x >= 0 && bounds.y >= 0 && bounds.width <= 390 && bounds.height <= 844);
    await page.screenshot({path: require("node:path").join(out, "olev-route-map-mobile.png")});
    await page.locator("#c-close").tap();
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
    assert.equal(await page.evaluate(() => __g.shuttleJob.onboard), 3);
    assert.equal(await page.evaluate(() => __g.shuttleJob.prompt()), null, "cannot unload at the origin");
    await page.evaluate(() => {
      originalFleet.forEach((v,i) => { v.mode="parked"; v.speed=0; v.x=1300+i*12; v.z=800; });
      parkAt(__g.shuttleJob.stops[2].s);
    });
    assert.equal(await page.evaluate(() => __g.shuttleJob.prompt()), null, "the second destination cannot be served first");
    await page.evaluate(() => parkAt(__g.shuttleJob.stops[1].s));
    assert.equal(await page.evaluate(() => __g.shuttleJob.prompt()), null, "a shortcut cannot complete an untravelled leg");
    for (let i=1; i<=stopNames.length; i++) {
      assert.equal(await page.evaluate(() => __g.shuttleJob.stop.en), stopNames[i % stopNames.length]);
      await page.evaluate(i => followLeg(i), i);
      assert.match(await page.evaluate(() => __g.shuttleJob.prompt()), /doors/, "service prompt at stop " + i);
      await act();
      assert.equal(await phase("alighting", 12), "alighting");
      await act();
      if(i<stopNames.length) {
        assert.equal(await phase("boarding"), "boarding");
        assert.equal(await page.evaluate(() => __g.shuttleJob.vehicle.doorOpen), 1, "doors stay open between alighting and boarding");
        assert.equal(await page.evaluate(() => __g.shuttleJob.onboard), 2);
        assert.equal(await phase("driving"), "driving");
        assert.deepEqual(await page.evaluate(() => [__g.shuttleJob.onboard, __g.shuttleJob.delivered]), [3,i]);
      } else {
        assert.equal(await phase("finished"), "finished");
      }
    }
    const expected=stopNames.length+2;
    assert.deepEqual(await page.evaluate(() => ({
      onboard: __g.shuttleJob.onboard, delivered: __g.shuttleJob.delivered,
      xp: __g.rpg.state.xp, rewards, saved: JSON.parse(localStorage.getItem("kaist.rpg.v1")).xp
    })), {onboard: 0, delivered: expected, xp: expected*10, rewards: Array(expected).fill(10), saved: expected*10});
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
      [0, expected*10, 1], "abandoning a repeat run restores the queue without paying or duplicating the bus");
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
};
