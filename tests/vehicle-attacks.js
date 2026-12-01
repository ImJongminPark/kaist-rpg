const assert = require("node:assert/strict");

module.exports = async ({browser, base}) => {
  const page = await browser.newPage({viewport: {width: 960, height: 580}});
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  try {
    await page.goto(base + "?gfx=mid&lang=en");
    await page.locator("#c-close").click({timeout: 90000});
    await page.evaluate(() => {
      const K = __g, hooks = K.frameHooks.splice(0);
      // Stage each parked vehicle on the same clear stretch of road.
      window.stage = type => {
        const v = window.car = type === "patrol" ? K.vehicles.createPatrol(168, -671, 0) : K.vehicles.fleet.find(v => v.type === type);
        v.mode = "parked"; v.speed = 0;
        v.x = 168; v.z = -671; v.yaw = Math.atan2(123.7, 31.9);
        v.mesh.position.set(v.x, K.walkHeightAt(v.x, v.z) + .035, v.z);
        v.mesh.rotation.y = v.yaw; v.mesh.visible = true;
      };
      window.stand = (distance, away = false, along = 0) => {
        const v = car, side = (v.spec.width / 2 + distance) * v.mesh.userData.doorSide;
        const x = v.x + side * Math.cos(v.yaw) + along * Math.sin(v.yaw);
        const z = v.z - side * Math.sin(v.yaw) + along * Math.cos(v.yaw);
        K.player.pos.set(x, K.walkHeightAt(x, z), z);
        K.player.yaw = v.yaw - Math.sign(side) * Math.PI / 2 + (away ? Math.PI : 0);
      };
      window.step = (n, sample) => {
        for (let i = 0; i < n; i++) {
          hooks.forEach(fn => fn(1 / 60));
          sample?.();
        }
      };
      step(1);
    });
    const punch = async () => { await page.keyboard.press("f"); await page.evaluate(() => step(32)); };
    for (const type of ["compact", "sedan", "suv", "patrol", "shuttle"]) {
      const maxHp = type === "shuttle" ? 600 : 300;
      await page.evaluate(type => { stage(type); stand(2.1); step(1); }, type);
      await punch();
      await page.evaluate(() => { stand(.80, true); step(1); });
      await punch();
      assert.equal(await page.evaluate(() => car.hp), maxHp, type + " out of reach and facing away");
      await page.evaluate(() => { stand(.80); step(1); });
      await punch();
      assert.equal(await page.evaluate(() => car.hp), maxHp - 5, type + " takes five HP per punch");
      assert.deepEqual(await page.locator("#enemy-hp").evaluate(el => [el.value, el.max]), [maxHp - 5, maxHp]);
      if (type !== "shuttle") {
        await page.evaluate(() => {
          // Leave the tested vehicle parked clear of the next fixture.
          car.x += 50; car.z += 20; car.mesh.position.set(car.x, __g.walkHeightAt(car.x, car.z), car.z);
        });
      }
    }
    // Punch through the 35% smoke threshold, then leave the last 25 HP for the flock.
    for (let i = 0; i < 76; i++) await punch();
    assert.ok(await page.evaluate(() => car.hp === 215 && !car.smoke));
    await punch();
    assert.ok(await page.evaluate(() => car.hp === 210 && car.smoke));
    for (let i = 0; i < 37; i++) await punch();
    assert.equal(await page.evaluate(() => car.hp), 25);
    assert.equal(await page.evaluate(() => __g.rpg.state.xp), 0);
    await page.evaluate(() => {
      // Select an unreported entry so only the flock can damage the bus.
      __g.wanted.report = () => false;
      stand(.72, false, car.mesh.userData.handleZ);
      step(1);
    });
    await page.keyboard.press("e");
    assert.ok(await page.evaluate(() => { step(360); return __g.vehicles.active === car; }));
    assert.deepEqual(await page.locator("#car-hp").evaluate(el => [el.value, el.max]), [25, 600]);
    assert.equal(await page.locator("#car-hp-value").innerText(), "4.2%");
    await page.evaluate(() => {
      const K = __g;
      window.duck = K.combat.targets.find(b => b.kind === "duck" && !b.swimming);
      // Start the encounter at the flat bend of the bank duck's actual patrol.
      // Elsewhere on the loop an accelerating shuttle can reach the water first.
      const start = duck.path.getPointAt(0);
      duck.station = 0;
      duck.position.set(start.x, K.walkHeightAt(start.x, start.z), start.z);
      car.x = start.x; car.z = start.z - car.spec.length / 2 - 2;
      car.yaw = 0; car.speed = 0;
      car.mesh.position.set(car.x, K.walkHeightAt(car.x, car.z) + .035, car.z);
      car.mesh.rotation.y = car.yaw;
      step(1);
      window.blasts = 0;
      K.on("vehicleExplosion", e => { if (e.vehicle === car) blasts++; });
    });
    await page.keyboard.down("w");
    const contact = await page.evaluate(() => {
      const before = duck.hp;
      for (let i = 0; i < 240 && duck.hp === before; i++) step(1);
      return {damage: before - duck.hp, struckByBus: duck.recoil?.vehicle === car, speed: car.speed, hp: car.hp};
    });
    await page.keyboard.up("w");
    assert.ok(contact.damage > 0 && contact.speed > 0 && contact.struckByBus,
      "the moving player shuttle damages the duck and transfers momentum: " + JSON.stringify(contact));
    assert.equal(contact.hp, 25, "a duck's retaliation starts after it reaches the bodywork");
    await page.keyboard.down("Space");
    const destroyed = await page.evaluate(() => {
      const hp = new Set(), moved = car.speed;
      for (let i = 0; i < 900 && !blasts; i++) step(1, () => hp.add(car.hp));
      return {hp: [...hp], moved, blasts, wreck: car.exploded, down: __g.combat.down, active: !!__g.vehicles.active};
    });
    await page.keyboard.up("Space");
    assert.ok(destroyed.moved > .25 && destroyed.hp.some(h => h > 0 && h < 25), JSON.stringify(destroyed));
    assert.ok(destroyed.blasts === 1 && destroyed.wreck && destroyed.down && !destroyed.active, JSON.stringify(destroyed));
    await page.evaluate(() => step(240));
    assert.equal(await page.evaluate(() => blasts), 1, "a wreck cannot explode twice");
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
};
