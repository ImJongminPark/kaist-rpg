// node tests/run.js tests/gameplay.js /tmp/kaist-test
const assert = require("node:assert/strict");

module.exports = async ({ browser, base }) => {
  for (const mobile of [false, true]) {
    const page = await browser.newPage(mobile
      ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
      : { viewport: { width: 1100, height: 720 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    try {
      await page.goto(base + (mobile ? "?gfx=low&lang=en" : "?gfx=mid"));
      await page.locator("#c-close").waitFor({ timeout: 90000 });
      // Keep the real input handlers and renderer. Advance the normal game callbacks
      // at a fixed step so frame rate cannot change an attack or a traffic fixture.
      await page.evaluate(() => {
        const K = window.__g, hooks = K.frameHooks.splice(0);
        // This route exercises combat and driving without a dispatch. Reported
        // incidents and pursuit are exercised separately in encounters.js.
        K.wanted.report = () => false;
        window.stepGame = (frames, afterFrame) => {
          for (let i = 0; i < frames; i++) {
            for (const hook of hooks) hook(1 / 30);
            if (afterFrame) afterFrame();
          }
          K.renderer.render(K.scene, K.camera);
        };
        window.finishEntry = () => {
          const V = K.vehicles, phases = new Set();
          stepGame(210, () => { if (V.transition) phases.add(V.transition.phase); });
          return [...phases];
        };
        window.faceActor = actor => {
          const P = K.player, pos = actor.position;
          for (let i = 0; i < 16; i++) {
            const yaw = i * Math.PI / 8, x = pos.x - Math.sin(yaw), z = pos.z - Math.cos(yaw);
            if (P.blocked(x, z) || K.vehicles.occupiedAt(x, z)) continue;
            P.pos.set(x, K.walkHeightAt(x, z), z);
            P.yaw = yaw; P.cam.yaw = yaw + Math.PI; P.cam.dist = 5;
            return;
          }
          throw Error("Cannot approach actor");
        };
        window.fistTouches = (actor, height) => {
          const point = actor.position.clone(), fist = new K.T.Vector3();
          point.y += height;
          return ["armL", "armR"].some(key => {
            K.player.mesh.userData[key].getObjectByName("fist").getWorldPosition(fist);
            return fist.distanceTo(point) <= actor.radius + .12;
          });
        };
      });
      const step = frames => page.evaluate(n => window.stepGame(n), frames);
      const read = fn => page.evaluate(fn);
      const use = () => mobile ? page.locator("#b-act").tap() : page.keyboard.press("e");
      const punch = () => mobile ? page.locator("#b-punch").tap() : page.keyboard.press("f");

      if (mobile) await page.locator("#c-close").tap();
      else {
        await use();
        await page.locator("#b-help").click();
        await page.keyboard.press("Escape");
      }
      assert.equal(await read(() => !!__g.vehicles.active), false);
      // The first win will cross the existing level 2 threshold (100 XP).
      await read(() => __g.rpg.addXP(95, "Level threshold fixture"));
      const initialPeople = await read(() => __g.combat.pedestrians.length);
      const spawn = await read(() => __g.player.pos.toArray());
      assert.deepEqual(await read(() => [...new Set(__g.vehicles.fleet.map(v => v.type))].sort()),
        ["compact", "sedan", "shuttle", "suv"]);
      const buses = await read(() => __g.vehicles.shuttles.map(bus => [bus.x, bus.z]));
      assert.ok(buses.length >= 2, "multiple campus shuttles");
      assert.deepEqual(await read(() => [...new Set(__g.vehicles.fleet.filter(v => v.mode === "traffic").map(v => v.type))].sort()),
        ["compact", "sedan", "shuttle", "suv"], "all four vehicle types circulate");
      await step(4);
      assert.match(await page.locator("#hint").innerText(), /세단|Sedan/);
      await use();
      await step(4);
      assert.equal(await read(() => __g.vehicles.transition.vehicle.type), "sedan");
      assert.equal(await read(() => __g.vehicles.active), null, "on foot until seated");
      assert.equal(await read(() => __g.player.mesh.visible), true);
      await use();
      const occupiedEntry = await read(() => finishEntry());
      for (const phase of ["open", "reach", "pull", "enter", "close"]) assert.ok(occupiedEntry.includes(phase), phase);
      assert.equal(await read(() => __g.vehicles.active.type), "sedan");
      assert.equal(await read(() => __g.combat.pedestrians.filter(p => p.driver).length), 1);
      assert.equal(await read(() => __g.player.mesh.visible), false);

      const start = await read(() => __g.player.pos.toArray());
      if (mobile) {
        const client = await page.context().newCDPSession(page);
        const box = await page.locator("#stick").boundingBox();
        await client.send("Input.dispatchTouchEvent", { type: "touchStart",
          touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height * .08 }] });
        await step(28);
        await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        assert.equal(await page.locator("#b-punch").innerText(), "Brake");
        const brake = await page.locator("#b-punch").boundingBox();
        await client.send("Input.dispatchTouchEvent", { type: "touchStart",
          touchPoints: [{ x: brake.x + brake.width / 2, y: brake.y + brake.height / 2 }] });
        await step(20);
        await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await client.detach();
      } else {
        await page.keyboard.down("w"); await step(28); await page.keyboard.up("w");
        const yaw = await read(() => __g.player.yaw);
        await page.keyboard.down("d"); await step(5); await page.keyboard.up("d");
        assert.ok(await read(() => __g.player.yaw) < yaw, "steer right");
        const axleAngles = await read(() => {
          const wheels = __g.vehicles.active.wheels, wheel = new __g.T.Matrix4();
          return Array.from({length: wheels.count}, (_, index) => {
            wheels.getMatrixAt(index, wheel);
            // The axle is the local X axis, independent of how far the tire has rolled.
            return Math.atan2(-wheel.elements[2], wheel.elements[0]);
          });
        });
        assert.equal(axleAngles.length, 4);
        assert.ok(axleAngles.slice(0, 2).every(a => Math.abs(a) < .001), "rear wheels stay straight");
        assert.ok(axleAngles.slice(2).every(a => a < -.1), "front wheels turn right");
        await page.keyboard.down("Space"); await step(20); await page.keyboard.up("Space");
      }
      const end = await read(() => __g.player.pos.toArray());
      assert.ok(Math.hypot(end[0] - start[0], end[2] - start[2]) > 1, "accelerates");
      assert.equal(await read(() => __g.vehicles.active.speed), 0, "brakes");
      await use(); await step(4);
      assert.equal(await read(() => __g.vehicles.active), null);
      assert.ok(await read(() => !__g.vehicles.occupiedAt(__g.player.pos.x, __g.player.pos.z)));
      await use(); await step(1);
      const emptyEntry = await read(() => finishEntry());
      assert.ok(emptyEntry.includes("enter") && !emptyEntry.includes("pull"), "climb into the empty car");
      assert.equal(await read(() => __g.vehicles.active.type), "sedan");
      assert.equal(await read(() => __g.combat.pedestrians.length), initialPeople + 1, "empty car has no second driver");
      // Drive the same sedan along the straight part of Gwahak-ro. Only the
      // starting pose is staged. Acceleration, jumping and damage use game input.
      await read(() => {
        const v = window.jumpCar = __g.vehicles.active;
        v.x = 183; v.z = -665; v.yaw = Math.atan2(123.7, 31.9);
        v.mesh.position.set(v.x, __g.walkHeightAt(v.x, v.z) + .035, v.z);
        v.mesh.rotation.y = v.yaw;
      });
      await page.keyboard.down("w");
      await step(mobile ? 79 : 158);
      await page.keyboard.up("w");
      const speed = await read(() => Math.round(jumpCar.speed * 3.6));
      assert.equal(speed, mobile ? 50 : 100);
      const beforeJump = await read(() => [jumpCar.x, jumpCar.z]);
      await use(); await step(4);
      assert.equal(await read(() => __g.vehicles.transition?.phase), "exit-open");
      assert.ok(await read(() => Math.abs(jumpCar.hinge.rotation.y) > .1));
      await use(); // Repeated input during the jump must not restart it.
      await step(10);
      assert.ok(await read(() => __g.vehicles.transition?.phase === "leap" && __g.player.mesh.visible));
      await step(18);
      assert.equal(await read(() => __g.vehicles.active), null);
      assert.equal(await read(() => __g.combat.hp), mobile ? 81 : 0);
      assert.equal(await page.locator("#overwork").isVisible(), !mobile);
      assert.ok(await read(() => jumpCar.speed > 0 && !jumpCar.occupant.visible), "empty car coasts");
      const afterJump = await read(() => [jumpCar.x, jumpCar.z]);
      assert.ok(Math.hypot(afterJump[0] - beforeJump[0], afterJump[1] - beforeJump[1]) > 4);
      await step(360);
      assert.equal(await read(() => jumpCar.mode), "parked", "abandoned car comes to rest");
      assert.ok(await read(() => !__g.combat.down && !__g.combat.recovering));

      await read(() => { window.person = __g.combat.pedestrians.find(p => !p.driver); faceActor(person); });
      if (!mobile) {
        await page.mouse.move(540, 330); await page.mouse.down();
        await page.mouse.move(560, 330, { steps: 4 }); await page.mouse.up();
        await step(8);
        assert.ok(await read(() => person.hp === person.maxHp), "dragging the camera cannot strike");
        await read(() => faceActor(person));
        await page.mouse.click(550, 330);
      } else await punch();
      await step(5);
      assert.ok(await read(() => person.hp < person.maxHp));
      assert.ok(await read(() => fistTouches(person, 1.16)), "the extended fist reaches the pedestrian's chest");
      assert.ok(await page.locator("#opponent").isVisible());
      await step(45);
      assert.ok(await read(() => __g.combat.hp < __g.combat.maxHp), "pedestrian retaliates");
      assert.equal(await page.locator("#hp").evaluate(el => el.value), await read(() => __g.combat.hp));
      assert.equal(await read(() => __g.rpg.state.xp), 95, "vehicle entry, falls and nonfatal punches award no XP");
      for (let i = 0; i < 2; i++) {
        await read(() => faceActor(person)); await punch(); await step(16);
      }
      assert.equal(await read(() => person.hp), 0);
      assert.match(await page.locator("#lvl").innerText(), /Lv\.2\s+105 XP/);
      assert.ok(await page.getByText(mobile ? /Fight won\s+\+10 XP/ : /대결 승리\s+\+10 XP/).isVisible());
      assert.ok(await page.getByText(mobile ? /Level up! Lv\.2/ : /레벨 업! Lv\.2/).isVisible());
      await punch(); await step(16);
      assert.equal(await read(() => __g.rpg.state.xp), 105, "a punch over a downed opponent gives no second reward");

      await read(() => {
        const birds = __g.combat.targets.filter(t => !__g.combat.pedestrians.includes(t));
        const duck = birds.find(t => /^(오리|Duck)$/i.test(t.name()) && __g.waterAt(t.position.x, t.position.z) == null);
        if (!duck) throw Error("No adult duck on the bank");
        window.duck = duck; window.flock = birds; faceActor(duck);
      });
      await punch(); await step(5);
      assert.ok(await read(() => duck.hp < duck.maxHp));
      assert.ok(await read(() => fistTouches(duck, duck.hitHeight)), "the crouching punch reaches the duck");
      const fight = await read(() => {
        const attackers = new Map();
        for (let i = 0; i < 40 && !__g.combat.down; i++) {
          stepGame(6);
          for (const bird of flock) {
            if (bird.mode === "chase" && bird.attackPhase === "rush" && !attackers.has(bird)) attackers.set(bird, bird.position.clone());
          }
        }
        const spots = [...attackers.values()];
        const spaced = spots.every((a, i) => spots.slice(i + 1).every(b => a.distanceTo(b) > .4));
        return { down: __g.combat.down, count: attackers.size, spaced };
      });
      assert.ok(fight.down, "flock knocks down the player");
      assert.ok(fight.count >= 3, "multiple birds join the attack");
      assert.ok(fight.spaced, "the flock pecks from separate positions");
      assert.equal(await page.locator("#overwork").innerText(), mobile ? "Overworked" : "과로");
      assert.ok(await page.locator("#hud").evaluate(el => el.inert));
      await step(90);
      assert.ok(await page.locator("#overwork").isHidden());
      assert.ok(await page.locator("#hud").evaluate(el => !el.inert));
      assert.ok(await read(() => __g.combat.hp === __g.combat.maxHp && !__g.combat.down));
      const revived = await read(() => __g.player.pos.toArray());
      assert.ok(Math.hypot(revived[0] - spawn[0], revived[2] - spawn[2]) < 3, "respawn at main building");
      assert.equal(await read(() => __g.rpg.state.xp), 105, "losing to the flock keeps earned XP");
      const later = await read(() => __g.vehicles.shuttles.map(bus => [bus.x, bus.z]));
      assert.ok(later.every(([x, z], i) => Math.hypot(x - buses[i][0], z - buses[i][1]) > 5), "each shuttle leaves its starting point");
      await step(360); // Let the flock return to its routes before the next fight.
      assert.equal(await read(() => duck.hp), await read(() => duck.maxHp));
      // Isolate the XP duel after the flock fight. A duckling can otherwise
      // step between the player and the adult and take one of the four punches.
      await read(() => {
        for (const bird of flock) {
          if (bird === duck) continue;
          bird.hp = 0; bird.mode = "rest"; bird.rest = 10;
        }
      });
      const duelHP = await read(() => duck.maxHp);
      for (let i = 0; i < 4; i++) {
        await read(() => faceActor(duck)); await punch(); await step(16);
        assert.equal(await read(() => duck.hp), Math.max(0, duelHP - (i + 1) * 22));
      }
      assert.equal(await read(() => duck.hp), 0);
      assert.equal(await read(() => __g.rpg.state.xp), 115, "winning against a duck awards XP");
      await page.reload();
      await page.waitForFunction(() => !!window.__g?.combat);
      assert.match(await page.locator("#lvl").innerText(), /Lv\.2\s+115 XP/, "earned XP survives reload");
      assert.deepEqual(errors, []);
      console.log(mobile ? "Phone" : "Desktop", "combat, flock, HP, driving, braking, exiting and respawn passed");
    } finally { await page.close(); }
  }
};
