const assert = require("node:assert/strict");

module.exports = async ({browser, base}) => {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  try {
    await page.goto(base + "?gfx=mid&lang=en");
    await page.locator("#c-close").click({timeout: 90000});
    await page.evaluate(async () => {
      const K = __g;
      await K.ground.userData.ready;
      const hooks = K.frameHooks.splice(0);
      window.step = n => {
        for (let i = 0; i < n; i++) for (const hook of hooks) hook(1 / 60);
      };
      // The zebra is on the Duck Pond road. A free-roaming shuttle can approach
      // here even though the scheduled OLEV circuit runs elsewhere.
      const bus = K.vehicles.shuttle;
      const route = K.vehicles.fleet.find(v => v.type === "compact" && v.route.id === "east").route;
      const {center} = K.waterbirds.crossing, station = route.nearest(center.x, center.z);
      function placeOnPondRoad(before, speed) {
        const s = station - before, p = route.at(s), a = route.at(s - 2), b = route.at(s + 2);
        bus.x = p.x; bus.z = p.z; bus.speed = speed; bus.yaw = Math.atan2(b.x - a.x, b.z - a.z);
        bus.mesh.position.set(p.x, K.walkHeightAt(p.x, p.z) + .035, p.z);
        bus.mesh.rotation.y = bus.yaw;
      }
      bus.mode = "parked"; bus.driver = false; bus.occupant.visible = false;
      placeOnPondRoad(22, 0);
      const {doorSide, handleZ} = bus.mesh.userData, side = (bus.spec.width / 2 + .72) * doorSide;
      const door = bus.mesh.localToWorld(new K.T.Vector3(side, 0, handleZ));
      K.player.pos.set(door.x, K.walkHeightAt(door.x, door.z), door.z);
      const family = K.waterbirds.flock.filter(b => b.crossingIndex !== undefined);
      // Signed east/west positions of the mother and her three ducklings at the mapped zebra.
      const [west, , east] = K.D.r.find(r => r.n === "거위들의 횡단보도").p;
      const x = east[0] - west[0], z = east[1] - west[1], span = Math.hypot(x, z);
      window.positions = () => family.map(b => ((b.position.x - center.x) * x + (b.position.z - center.z) * z) / span);
      window.approach = (before, speed) => { placeOnPondRoad(before, speed); step(3); };
      window.trafficYields = () => {
        const bus = K.vehicles.active, {yaw} = bus;
        return K.waterbirds.shouldYield({yaw, speed: 3, spec: bus.spec,
          x: center.x - 10 * Math.sin(yaw), z: center.z - 10 * Math.cos(yaw)});
      };
      step(2);
    });
    await page.keyboard.press("e");
    assert.ok(await page.evaluate(() => {
      step(360);
      return __g.vehicles.active === __g.vehicles.shuttle && __g.shuttleJob.phase === "idle";
    }), "the regular shuttle driver can yield while off duty");
    const initial = await page.evaluate(() => ({xp: __g.rpg.state.xp, side: positions()}));
    assert.equal(initial.side.length, 4);
    assert.ok(initial.side.every(x => x > 5));
    await page.evaluate(() => approach(22, 6));
    assert.ok(await page.evaluate(() => __g.waterbirds.crossing.active && trafficYields()));
    await page.keyboard.down("Space");
    const middle = await page.evaluate(() => { step(360); return positions(); });
    assert.ok(middle.every((x, i) => Math.abs(x) < 4 && (!i || x > middle[i - 1] + .7)), middle);
    const finish = await page.evaluate(() => {
      step(620);
      return {side: positions(), active: __g.waterbirds.crossing.active, yields: trafficYields(), xp: __g.rpg.state.xp};
    });
    assert.ok(finish.side.every(x => x < -5), finish.side);
    assert.equal(finish.active || finish.yields, false);
    assert.equal(finish.xp - initial.xp, 5, "one bonus for staying stopped through the crossing");

    // Make a fresh approach. The mother leads in reverse, and leaving before the last
    // duckling clears the road forfeits that trip's bonus even when the driver stops again.
    await page.keyboard.up("Space");
    await page.evaluate(() => { approach(120, 0); step(20); approach(22, 6); });
    await page.keyboard.down("Space");
    await page.evaluate(() => step(180));
    await page.keyboard.up("Space");
    await page.keyboard.down("w");
    await page.evaluate(() => step(55));
    await page.keyboard.up("w");
    await page.keyboard.down("Space");
    const returning = await page.evaluate(() => { step(125); return positions(); });
    assert.ok(returning.every((x, i) => Math.abs(x) < 4 && (!i || x < returning[i - 1] - .7)), returning);
    const second = await page.evaluate(() => {
      step(620);
      return {xp: __g.rpg.state.xp, side: positions(), active: __g.waterbirds.crossing.active};
    });
    assert.equal(second.active, false);
    assert.ok(second.side.every(x => x > 5));
    assert.equal(second.xp, finish.xp);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
};
