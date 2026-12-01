const assert = require("node:assert/strict");

module.exports = async ({ browser, base }) => {
  const bumperCases = ["oncoming-player-step", "oncoming-patrol-step", "overtaking-patrol"];
  for (const scene of ["traffic", "ram", "driving", ...bumperCases, "fight"]) {
    const mobile = scene === "ram";
    const page = await browser.newPage(mobile
      ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
      : { viewport: { width: 960, height: 600 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    try {
      await page.goto(base + (mobile ? "?gfx=low&lang=en" : "?gfx=mid&lang=ko"));
      await page.locator("#c-close").click({ timeout: 90000 });
      await page.evaluate(() => {
        const K = window.__g, hooks = K.frameHooks.splice(0);
        window.tick = (frames, sample) => {
          for (let i = 0; i < frames; i++) {
            for (const hook of hooks) hook(1 / 30);
            sample?.();
          }
        };
        // Fix only the witness roll so both outcomes are reproducible.
        window.roll = .999;
        window.reports = [];
        const report = K.wanted.report;
        K.wanted.report = (reason, kmh) => {
          const random = Math.random;
          try {
            Math.random = () => window.roll;
            const reported = report(reason, kmh);
            reports.push({ reason, reported });
            return reported;
          } finally { Math.random = random; }
        };
      });
      const use = () => mobile ? page.locator("#b-act").tap() : page.keyboard.press("e");
      if (scene !== "traffic") await page.evaluate(() => { window.roll = 0; });
      await use();
      if (scene === "driving") {
        await page.evaluate(() => { for (let i = 0; i < 220 && !__g.vehicles.active; i++) tick(1); });
      } else {
        await page.evaluate(frames => tick(frames), scene === "fight" ? 130 : 160);
      }
      assert.ok(await page.evaluate(() => !!__g.vehicles.active));
      assert.ok(await page.locator("#condition").isVisible());
      assert.deepEqual(await page.evaluate(() => reports.map(r => [r.reason, r.reported])), [["theft", scene !== "traffic"]]);
      if (scene === "ram") {
        assert.ok(await page.locator("#wanted").isVisible());
        assert.ok(await page.locator("#wanted-stars .lit").count() > 0);
        const wanted = await page.locator("#wanted").boundingBox(), brake = await page.locator("#b-punch").boundingBox();
        assert.ok(wanted.y + wanted.height < brake.y, "stars leave touch controls clear");
        const result = await page.evaluate(() => {
          const K = __g, car = K.vehicles.active;
          let patrol = false, hits = 0, previousHP = car.hp, blasts = 0, lift = 0, recovered = false;
          const start = { x: car.x, z: car.z };
          K.on("vehicleExplosion", ({vehicle}) => { if (vehicle === car) blasts++; });
          for (let i = 0; i < 30 * 120 && !K.combat.down; i++) {
            tick(1);
            patrol ||= K.wanted.units.some(u => K.vehicles.fleet.includes(u.car));
            if (car.hp < previousHP) hits++;
            previousHP = car.hp;
            if (hits === 1 && car.impact) {
              lift = Math.max(lift, car.mesh.position.y - K.walkHeightAt(car.x, car.z) - .035);
            }
            if (hits === 1 && !car.impact && K.vehicles.active === car &&
                Math.hypot(car.x - start.x, car.z - start.z) > 3) recovered = true;
          }
          return { patrol, hits, blasts, lift, recovered, wreck: car.exploded, hp: K.combat.hp, driving: !!K.vehicles.active };
        });
        assert.ok(result.patrol && result.hits > 1 && result.blasts === 1 && result.wreck, JSON.stringify(result));
        assert.ok(result.lift > .08 && result.recovered, "the first ram lifts the occupied sedan, pushes it and returns control");
        assert.ok(result.hp === 0 && !result.driving);
        assert.equal(await page.locator("#overwork").innerText(), "Overworked");
        await page.evaluate(() => tick(90));
        assert.ok(await page.locator("#overwork").isHidden());
        assert.ok(await page.locator("#wanted").isHidden());
        assert.equal(await page.evaluate(() => __g.combat.hp), 100);
      } else if (scene === "driving") {
        // Follow the left bend out of the forecourt, then accelerate as the patrol closes from behind.
        const advance = frames => page.evaluate(n => tick(n), frames);
        await page.keyboard.down("w");
        await page.keyboard.down("a"); await advance(28);
        await page.keyboard.up("a"); await advance(36);
        await page.keyboard.down("a"); await advance(10);
        await page.keyboard.up("w"); await advance(41);
        await page.keyboard.up("a"); await advance(36);
        await page.keyboard.down("w"); await page.keyboard.down("a");
        const impact = await page.evaluate(() => {
          const K = __g, car = K.vehicles.active, patrol = K.wanted.units[0].car;
          for (let i = 0; i < 50; i++) {
            const hp = car.hp, speed = car.speed, patrolSpeed = patrol.speed;
            const dx = car.x - patrol.x, dz = car.z - patrol.z;
            const behind = dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw);
            const alignment = Math.cos(car.yaw - patrol.yaw);
            const ramming = patrol.ramming;
            tick(1);
            if (car.hp < hp && car.impact && patrol.contacts.has(car)) {
              // Measure the gap between the unpadded vehicle bodies at first damage.
              const halfExtent = (v, axis) => (
                v.spec.length * Math.abs(Math.cos(v.yaw - axis)) +
                v.spec.width * Math.abs(Math.sin(v.yaw - axis))
              ) / 2;
              const axes = [car.yaw, car.yaw + Math.PI / 2, patrol.yaw, patrol.yaw + Math.PI / 2];
              const gap = Math.max(...axes.map(axis => {
                const separation = (car.x - patrol.x) * Math.sin(axis) + (car.z - patrol.z) * Math.cos(axis);
                return Math.abs(separation) - halfExtent(car, axis) - halfExtent(patrol, axis);
              }));
              return { hp, after: car.hp, speed, patrolSpeed, behind, alignment, ramming, gap, stars: K.wanted.level };
            }
          }
          return null;
        });
        await page.keyboard.up("a"); await page.keyboard.up("w");
        assert.ok(impact?.ramming, "patrol initiates contact during the escape");
        assert.ok(impact.speed > 8 && impact.patrolSpeed > impact.speed, "closing on a moving sedan");
        assert.ok(impact.behind > 2 && impact.alignment > .7, "patrol hits the rear while travelling in the same direction");
        assert.ok(Math.abs(impact.gap) < .015, `bumpers at first damage are ${impact.gap} metres apart`);
        assert.ok(impact.after < impact.hp && impact.stars === 1);
      } else if (bumperCases.includes(scene)) {
        const hit = await page.evaluate(scene => {
          const K = __g, V = K.vehicles, car = V.active, cop = K.wanted.units[0].car;
          const yaw = Math.atan2(123.7, 31.9), overtaking = scene === "overtaking-patrol";
          // On a straight road, either car can cross the last 5 cm this frame.
          const place = (v, along, heading, speed) => {
            v.x = 183 + Math.sin(yaw) * along; v.z = -665 + Math.cos(yaw) * along;
            v.yaw = heading; v.speed = speed;
            v.mesh.position.set(v.x, K.walkHeightAt(v.x, v.z) + .035, v.z);
            v.mesh.rotation.y = heading;
          };
          place(car, 0, yaw, 8);
          place(cop, car.spec.length + .05, overtaking ? yaw : yaw + Math.PI, overtaking ? 5 : 10);
          cop.ramming = true;
          if (scene === "oncoming-patrol-step") V.movePatrol(cop, 1 / 60);
          else V.drive(1 / 60, 0, 0, false);
          const target = overtaking ? cop : car, striker = overtaking ? car : cop;
          return { lift: target.impact?.vy, bounced: !!striker.impact, hp: car.hp, copHP: cop.hp,
            reported: reports.some(r => r.reason === "collision") };
        }, scene);
        if (scene === "overtaking-patrol") {
          assert.equal(hit.lift, 0, "a low closing speed shoves the overtaken patrol along the ground");
          assert.equal(hit.reported, true, "the driver who rear-ends a patrol can be reported");
        } else {
          assert.ok(Math.abs(hit.lift - 3.12) < .03, "both update orders give the player's sedan the same upward kick");
          assert.equal(hit.hp, 162); assert.equal(hit.copHP, 267);
          assert.equal(hit.reported, false, "being rammed is not a new offense");
        }
        assert.equal(hit.bounced, false);
      } else if (scene === "fight") {
        await use();
        assert.ok(await page.evaluate(() => !__g.vehicles.active));
        const start = await page.evaluate(() => {
          __g.player.cam.yaw = -.75; // Look down the footpath away from the forecourt.
          return __g.player.pos.toArray();
        });
        await page.keyboard.down("w");
        await page.evaluate(() => tick(210));
        await page.keyboard.up("w");
        assert.ok(await page.evaluate(([x, , z]) => Math.hypot(__g.player.pos.x - x, __g.player.pos.z - z) > 30, start));
        const before = await page.evaluate(() => {
          const K = __g;
          for (let i = 0; i < 30 * 60 && K.combat.hp === 100; i++) tick(1);
          window.officer = K.wanted.units.find(u => u.officer && u.target.hp);
          return { hp: K.combat.hp, hasOfficer: !!window.officer };
        });
        assert.ok(before.hasOfficer && before.hp > 0 && before.hp < 100, JSON.stringify(before));
        for (let i = 0; i < 3; i++) {
          await page.evaluate(() => {
            const p = __g.player, target = window.officer.officer.position;
            p.yaw = Math.atan2(target.x - p.pos.x, target.z - p.pos.z);
          });
          await page.keyboard.press("f");
          await page.evaluate(() => tick(16));
        }
        assert.equal(await page.evaluate(() => window.officer.target.hp), 0, "the player's punches knock the officer down");
        assert.equal(await page.evaluate(() => __g.rpg.state.xp), 10, "one victory reward for the officer");
        assert.ok(await page.evaluate(() => !__g.combat.down), "player remains standing");
        const exhausted = await page.evaluate(() => {
          // Stop counterattacking and let the officer recover and finish the fight.
          for (let i = 0; i < 30 * 60 && !__g.combat.down; i++) tick(1);
          return __g.combat.down;
        });
        assert.ok(exhausted, "officers can knock the player down on foot");
        assert.equal(await page.evaluate(() => __g.rpg.state.xp), 10, "losing the rematch gives no reward");
        assert.equal(await page.locator("#overwork").innerText(), "과로");
      } else {
        assert.ok(await page.locator("#wanted").isHidden());
        // Stage a pedestrian and an occupied compact along the straight stretch
        // of Gwahak-ro. The sedan accelerates from rest using the normal input.
        await page.evaluate(() => {
          const K = __g, yaw = Math.atan2(123.7, 31.9);
          const point = d => ({ x: 183 + Math.sin(yaw) * d, z: -665 + Math.cos(yaw) * d });
          const place = (car, d, side = 0) => {
            const p = point(d);
            car.x = p.x + Math.cos(yaw) * side; car.z = p.z - Math.sin(yaw) * side; car.yaw = yaw;
            car.mesh.position.set(car.x, K.walkHeightAt(car.x, car.z) + .035, car.z);
            car.mesh.rotation.y = yaw; car.speed = 0;
          };
          window.sedan = K.vehicles.active;
          window.compact = K.vehicles.fleet.find(car => car.type === "compact");
          compact.mode = "parked";
          place(sedan, 0); place(compact, 77, .45);
          window.person = K.combat.pedestrians.find(person => !person.driver);
          const pos = point(44);
          person.position.set(pos.x, K.walkHeightAt(pos.x, pos.z), pos.z);
          person.route = [[pos.x, pos.z], [pos.x + .15, pos.z]];
          window.roll = 0;
        });
        await page.keyboard.down("w");
        const impact = await page.evaluate(() => {
          const start = { x: compact.x, z: compact.z };
          let lift = 0, tilt = 0, personHit = false;
          tick(215, () => {
            personHit ||= !!person.impact;
            lift = Math.max(lift, compact.mesh.position.y - __g.walkHeightAt(compact.x, compact.z) - .035);
            tilt = Math.max(tilt, Math.abs(compact.mesh.rotation.z), Math.abs(compact.mesh.rotation.x));
          });
          return { personHit, lift, tilt, distance: Math.hypot(compact.x - start.x, compact.z - start.z),
            carHP: sedan.hp, otherHP: compact.hp, personHP: person.hp, level: __g.wanted.level, reports };
        });
        await page.keyboard.up("w");
        assert.ok(impact.personHit && impact.personHP < 60, JSON.stringify(impact));
        assert.equal(await page.evaluate(() => __g.rpg.state.xp), 0, "traffic impacts do not award fight XP");
        assert.ok(impact.lift > .3 && impact.tilt > .05 && impact.distance > 3, JSON.stringify(impact));
        assert.ok(impact.carHP < 300 && impact.otherHP < 300);
        assert.equal(await page.locator("#car-hp").evaluate(bar => bar.value), impact.carHP);
        assert.ok(impact.level > 0);
        for (const reason of ["pedestrian", "collision"]) {
          assert.equal(impact.reports.filter(r => r.reason === reason && r.reported).length, 1, reason);
        }
      }
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
  await checkCollisionDamage(browser, base);
};

// Drive each vehicle into the parked one at 36 km/h. Damaged vehicles should
// lose the same percentage of their original capacity as ones in mint condition.
async function checkCollisionDamage(browser, base) {
  const cases = [
    {mover: "compact", parked: "shuttle", condition: 1, loss: [93, 6]},
    {mover: "shuttle", parked: "compact", condition: .75, loss: [6, 93]},
    {mover: "sedan", parked: "sedan", condition: .5, loss: [39, 39]}
  ];
  for (const scene of cases) {
    const page = await browser.newPage();
    try {
      await page.goto(base + "?gfx=mid&lang=en");
      await page.locator("#c-close").click({timeout: 90000});
      await page.evaluate(async ({mover, parked, condition}) => {
        const K = __g, V = K.vehicles;
        await K.ground.userData.ready;
        const hooks = K.frameHooks.splice(0);
        window.tick = () => { for (const hook of hooks) hook(1 / 60); };
        const car = window.car = V.fleet.find(v => v.type === mover);
        const target = window.target = V.fleet.find(v => v !== car && v.type === parked);
        const yaw = Math.atan2(123.7, 31.9);
        const park = (v, along) => {
          v.x = 183 + Math.sin(yaw) * along; v.z = -665 + Math.cos(yaw) * along; v.yaw = yaw;
          v.mode = "parked"; v.speed = 0; v.driver = false; v.occupant.visible = false;
          v.mesh.position.set(v.x, K.walkHeightAt(v.x, v.z) + .035, v.z);
          v.mesh.rotation.y = yaw; v.hp = v.maxHp * condition;
        };
        park(car, 0);
        park(target, (car.spec.length + target.spec.length) / 2 + .05);
        const {doorSide, handleZ} = car.mesh.userData;
        const door = car.mesh.localToWorld(new K.T.Vector3((car.spec.width / 2 + .72) * doorSide, 0, handleZ));
        K.player.pos.set(door.x, K.walkHeightAt(door.x, door.z), door.z);
        tick();
      }, scene);
      await page.keyboard.press("e");
      const hit = await page.evaluate(() => {
        const V = __g.vehicles;
        for (let i = 0; i < 360 && !V.active; i++) tick();
        if (V.active !== car) throw Error("Failed to board " + car.type);
        const before = [car.hp, target.hp];
        car.speed = 10;
        V.drive(1 / 60, 0, 0, false);
        return {touching: car.contacts.has(target), loss: [before[0] - car.hp, before[1] - target.hp]};
      });
      assert.ok(hit.touching, scene.mover + " bumper reaches the parked " + scene.parked);
      assert.deepEqual(hit.loss, scene.loss, "36 km/h impact: " + JSON.stringify(scene));
    } finally { await page.close(); }
  }
}
