const assert = require("node:assert/strict");

module.exports = async ({browser, base}) => {
  for (const driving of [false, true]) {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    try {
      await page.goto(base + "?gfx=mid&lang=en");
      await page.locator("#c-close").click({timeout: 90000});
      await page.evaluate(async driving => {
        const K = __g;
        await K.ground.userData.ready;
        const hooks = K.frameHooks.splice(0);
        window.tick = () => { for (const hook of hooks) hook(1 / 60); };
        const route = K.vehicles.fleet.find(v => v.route?.id === "east").route;
        const {center} = K.waterbirds.crossing;
        // Start just beyond the zebra, facing up the straight road away from the flock.
        const station = route.nearest(center.x, center.z) - 12;
        const p = route.at(station), ahead = route.at(station - 2);
        const yaw = Math.atan2(ahead.x - p.x, ahead.z - p.z);
        const sedan = K.vehicles.fleet.find(v => v.type === "sedan");
        if (driving) {
          sedan.driver = false; sedan.occupant.visible = false; sedan.mode = "parked";
          sedan.x = p.x; sedan.z = p.z; sedan.yaw = yaw; sedan.speed = 0;
          sedan.mesh.position.set(p.x, K.walkHeightAt(p.x, p.z) + .035, p.z);
          sedan.mesh.rotation.y = yaw;
          const {doorSide, handleZ} = sedan.mesh.userData;
          const door = sedan.mesh.localToWorld(new K.T.Vector3((sedan.spec.width / 2 + .72) * doorSide, 0, handleZ));
          K.player.pos.set(door.x, K.walkHeightAt(door.x, door.z), door.z);
        } else {
          K.player.pos.set(p.x, K.walkHeightAt(p.x, p.z), p.z);
          K.player.cam.yaw = yaw + Math.PI;
        }
        tick();
      }, driving);
      if (driving) {
        await page.keyboard.press("e");
        assert.ok(await page.evaluate(() => {
          for (let i = 0; i < 360 && !__g.vehicles.active; i++) tick();
          return __g.vehicles.active?.type === "sedan";
        }));
      } else await page.keyboard.down("Shift");
      await page.keyboard.down("w");
      const result = await page.evaluate(driving => {
        const K = __g, flock = K.waterbirds.flock, car = K.vehicles.active;
        // Begin the driving case already at 72 km/h. Both cases run on real W input.
        if (driving) car.speed = 20;
        flock.find(b => b.crossingIndex === 0).onHit(1);
        const chasers = flock.filter(b => b.mode === "chase");
        const gap = () => Math.min(...chasers.map(b => Math.hypot(b.position.x - K.player.pos.x, b.position.z - K.player.pos.z)));
        const hp = () => car ? car.hp : K.combat.hp;
        const start = K.player.pos.clone(), startGap = gap(), startHP = hp();
        let peakPursuit = 0, airborne = false;
        for (let frame = 0; frame < 150; frame++) {
          tick();
          for (const bird of chasers) {
            if (bird.mode !== "chase" || bird.recoil) continue;
            airborne ||= !!bird.flying;
            peakPursuit = Math.max(peakPursuit, Math.hypot(bird.velocity.x, bird.velocity.z));
          }
        }
        return {count: chasers.length, airborne, peakPursuit, startGap, endGap: gap(),
          travel: Math.hypot(K.player.pos.x - start.x, K.player.pos.z - start.z), damage: startHP - hp()};
      }, driving);
      const details = JSON.stringify(result);
      assert.ok(result.count >= 4, "a flock pursues the player: " + details);
      assert.equal(result.airborne, driving, details);
      assert.equal(result.damage, 0, details);
      assert.ok(result.travel > (driving ? 48 : 25), "real player input moves away: " + details);
      assert.ok(result.endGap > result.startGap + (driving ? 15 : 6), "player pulls away from closest pursuer: " + details);
      assert.ok(result.peakPursuit > (driving ? 12 : 5) && result.peakPursuit <= (driving ? 18 : 7.6) + .01, "pursuit speed is bounded: " + details);
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
};
