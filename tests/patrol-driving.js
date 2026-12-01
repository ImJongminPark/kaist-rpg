// Exercise both a moving, occupied cruiser and one whose officer has just dismounted.
const assert = require("node:assert/strict");

module.exports = async ({browser, base}) => {
  for (const empty of [false, true]) {
    const page = await browser.newPage({viewport: {width: 800, height: 540}, hasTouch: empty});
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });
    try {
      await page.goto(base + "?gfx=low&lang=en", {waitUntil: "commit"});
      await page.locator("#c-close").click({timeout: 90000});
      await page.evaluate(empty => {
        const K = __g, P = K.player, V = K.vehicles;
        const hooks = K.frameHooks.splice(0);
        window.tick = n => { for (let i = 0; i < n; i++) for (const f of hooks) f(1 / 30); };
        // Force the initial witness report, then run the normal dispatch and AI.
        const random = Math.random;
        try { Math.random = () => 0; K.wanted.report("theft"); } finally { Math.random = random; }
        tick(1);
        const unit = window.unit = K.wanted.units[0], car = window.car = unit.car;
        function toDoor() {
          const {doorSide, handleZ} = car.mesh.userData;
          const p = car.mesh.localToWorld(new K.T.Vector3(doorSide * (car.spec.width / 2 + .72), 0, handleZ));
          P.pos.set(p.x, K.walkHeightAt(p.x, p.z), p.z);
        }
        // Put the dispatched cruiser in the tested E14 boarding bay.
        const sedan = V.fleet.find(v => !v.police && v.type === "sedan" && v.mode === "parked");
        const old = [car.x, car.z, car.yaw];
        [car.x, car.z, car.yaw] = [sedan.x, sedan.z, sedan.yaw];
        [sedan.x, sedan.z, sedan.yaw] = old;
        for (const v of [car, sedan]) {
          v.mesh.position.set(v.x, K.walkHeightAt(v.x, v.z) + .035, v.z);
          v.mesh.rotation.y = v.yaw;
        }
        car.speed = empty ? 0 : 3;
        if (empty) { toDoor(); tick(1); if (!unit.officer) throw Error("officer did not dismount"); }
        toDoor();
      }, empty);
      const use = () => empty ? page.locator("#b-act").tap() : page.keyboard.press("e");
      assert.equal(await page.evaluate(() => __g.vehicles.prompt()), empty ? "Drive Patrol car" : "Take Patrol car");
      await use();
      assert.equal(await page.evaluate(() => __g.vehicles.transition?.vehicle === car), true);
      await page.evaluate(() => tick(135));
      assert.deepEqual(await page.evaluate(() => [__g.vehicles.active === car, car.driver,
        !!unit.officer, unit.car, __g.combat.pedestrians.filter(p => p.driver).length]), [true, false, true, null, 0]);
      await page.keyboard.down("w");
      assert.ok(await page.evaluate(() => { const {x,z} = car; tick(20); return Math.hypot(car.x-x, car.z-z) > .3; }));
      await page.keyboard.up("w");
      // Lose contact while still seated. Clearing wanted must only remove pursuers.
      await page.evaluate(() => {
        car.x = 183; car.z = -665; car.speed = 0;
        car.mesh.position.set(car.x, __g.walkHeightAt(car.x, car.z) + .035, car.z);
        tick(810);
      });
      assert.deepEqual(await page.evaluate(() => [__g.wanted.level, __g.vehicles.active === car,
        __g.vehicles.fleet.includes(car), car.mesh.parent === __g.scene]), [0,true,true,true]);
      await page.keyboard.down("Space"); await page.evaluate(() => tick(60)); await page.keyboard.up("Space");
      await use(); await page.evaluate(() => tick(90));
      assert.equal(await page.evaluate(() => __g.vehicles.active), null);
      await use(); await page.evaluate(() => tick(135));
      assert.equal(await page.evaluate(() => __g.vehicles.active === car), true);
      assert.deepEqual(errors, []);
      console.log(empty ? "empty patrol, touch E passed" : "occupied patrol, keyboard E passed");
    } finally { await page.close(); }
  }
};
