const assert = require("node:assert/strict");

module.exports = async ({ browser, base }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    await page.goto(base + "?gfx=low", { waitUntil: "commit" });
    await page.waitForFunction(() => window.__g?.player, null, { timeout: 90000 });
    const result = await page.evaluate(async () => {
      const K = __g, P = K.player;
      K.closeCard();
      await K.ground.userData.ready;
      // Capture the game's scheduled frame. Run its real hooks against the same map
      // at known presentation times without waiting for a particular GPU refresh rate.
      let next;
      await new Promise(resolve => {
        const raf = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = cb => {
          if (cb.name !== "frame") return raf(cb);
          next = cb; resolve(); return 0;
        };
      });
      let now = performance.now();
      performance.now = () => now;
      K.renderer.render = () => {};
      const step = ms => { now += ms; next(now); };
      const key = (type, code, time = now) => {
        const e = new KeyboardEvent(type, { code, bubbles: true });
        Object.defineProperty(e, "timeStamp", { value: time });
        document.body.dispatchEvent(e);
      };
      const spawn = P.pos.clone();
      const reset = () => { P.pos.copy(spawn); P.cam.yaw = 0; };
      const forward = () => spawn.z - P.pos.z;
      step(100);
      const rates = [];
      for (const fps of [60, 30, 10]) {
        reset(); key("keydown", "KeyW");
        for (let i = 0; i < fps; i++) step(1000 / fps);
        rates.push(forward()); key("keyup", "KeyW"); step(100);
      }
      // A turn and both releases occur entirely inside one 100 ms render interval.
      reset(); key("keydown", "ArrowUp", now + 10); key("keyup", "ArrowUp", now + 30);
      key("keydown", "ArrowLeft", now + 45); key("keyup", "ArrowLeft", now + 85);
      step(100);
      const tap = [forward(), spawn.x - P.pos.x];
      const released = P.pos.clone(); step(100);
      const drift = released.distanceTo(P.pos);
      reset(); key("keydown", "KeyW", now + 10); key("keyup", "KeyW", now + 30);
      step(200);
      const stalledTap = forward();
      reset(); key("keydown", "ShiftLeft"); key("keydown", "KeyW"); key("keydown", "KeyA");
      for (let i = 0; i < 5; i++) step(100);
      const sprint = Math.hypot(spawn.x - P.pos.x, forward()) * 2;
      key("keyup", "KeyW"); key("keyup", "KeyA"); key("keyup", "ShiftLeft"); step(100);
      reset(); key("keydown", "KeyD");
      for (let i = 0; i < 12; i++) step(100);
      const parkedCar = { travel: P.pos.x - spawn.x, inside: K.vehicles.occupiedAt(P.pos.x, P.pos.z) };
      key("keyup", "KeyD"); step(100);

      // Keep native touch and pointer capture, using the same clock as the keyboard fixture.
      reset();
      const stick = document.getElementById("stick");
      for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "lostpointercapture"]) {
        stick.addEventListener(type, e => Object.defineProperty(e, "timeStamp", { value: now }), true);
      }
      window.advanceMovementTest = () => { step(100); return [P.pos.x, P.pos.z]; };
      return { rates, tap, drift, stalledTap, sprint, parkedCar, startZ: spawn.z };
    });

    console.log("walking metres per second at 60, 30, 10 FPS:", result.rates, "tap distances:", result.tap);
    const near = (a, b) => assert.ok(Math.abs(a - b) < .005, a + " should equal " + b);
    result.rates.forEach(speed => near(speed, 7.5));
    near(result.tap[0], .15); near(result.tap[1], .30);
    near(result.drift, 0); near(result.stalledTap, .075); near(result.sprint, 14);
    assert.ok(result.parkedCar.travel > 2 && result.parkedCar.travel < 4 && !result.parkedCar.inside);

    const box = await page.locator("#stick").boundingBox();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart",
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + 2 }] });
    const held = await page.evaluate(() => advanceMovementTest());
    assert.ok(result.startZ - held[1] > 1.25, "full stick sprints forward");
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    const stopped = await page.evaluate(() => advanceMovementTest());
    const later = await page.evaluate(() => advanceMovementTest());
    assert.deepEqual(later, stopped, "released stick stays stopped");
  } finally { await page.close(); }
};
