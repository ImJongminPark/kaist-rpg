const assert = require("node:assert/strict");

module.exports = async ({ browser, base }) => {
  for (const mobile of [false, true]) {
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
      if (mobile) await page.evaluate(() => { window.roll = 0; });
      await use();
      await page.evaluate(() => tick(160));
      assert.ok(await page.evaluate(() => !!__g.vehicles.active));
      assert.ok(await page.locator("#condition").isVisible());
      assert.deepEqual(await page.evaluate(() => reports.map(r => [r.reason, r.reported])), [["theft", mobile]]);
      if (mobile) {
        assert.ok(await page.locator("#wanted").isVisible());
        assert.ok(await page.locator("#wanted-stars .lit").count() > 0);
        const wanted = await page.locator("#wanted").boundingBox(), brake = await page.locator("#b-punch").boundingBox();
        assert.ok(wanted.y + wanted.height < brake.y, "stars leave touch controls clear");
        const capture = await page.evaluate(() => {
          const W = __g.wanted;
          const spawn = __g.player.pos.clone();
          let patrol = false, officer = false, arresting = false;
          for (let i = 0; i < 30 * 90 && !W.arrests; i++) {
            tick(1);
            patrol ||= W.units.some(u => __g.vehicles.fleet.includes(u.car));
            officer ||= W.units.some(u => u.officer?.visible);
            arresting ||= W.arrestProgress > 0;
          }
          tick(5);
          return { patrol, officer, arresting, arrests: W.arrests, level: W.level,
            onFoot: !__g.vehicles.active, fromCar: spawn.distanceTo(__g.player.pos) };
        });
        assert.ok(capture.patrol && capture.officer && capture.arresting, JSON.stringify(capture));
        assert.ok(capture.arrests === 1 && capture.level === 0 && capture.onFoot && capture.fromCar > 1);
        assert.ok(await page.locator("#wanted").isHidden());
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
        assert.ok(impact.lift > .3 && impact.tilt > .05 && impact.distance > 3, JSON.stringify(impact));
        assert.ok(impact.carHP < 100 && impact.otherHP < 100);
        assert.equal(await page.locator("#car-hp").evaluate(bar => bar.value), impact.carHP);
        assert.ok(impact.level > 0);
        for (const reason of ["pedestrian", "collision"]) {
          assert.equal(impact.reports.filter(r => r.reason === reason && r.reported).length, 1, reason);
        }
      }
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
};
