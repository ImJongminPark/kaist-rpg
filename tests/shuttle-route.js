const assert = require("node:assert/strict");

module.exports = async ({browser, base}) => {
  const page = await browser.newPage();
  try {
    await page.goto(base + "?gfx=low&lang=en");
    await page.locator("#c-close").click({timeout: 90000});
    const result = await page.evaluate(async () => {
      const K = __g;
      await K.ground.userData.ready;
      const hooks = K.frameHooks.splice(0);
      const {shuttles} = K.vehicles, route = shuttles[0].route, stops = route.stops;
      const buses = shuttles.map(bus => ({bus, start: bus.nextStop, visits: [], dwells: []}));
      const platforms = stops.map(stop => {
        const point = route.at(stop.s), a = route.at(stop.s - 2), b = route.at(stop.s + 2);
        const yaw = Math.atan2(b.x - a.x, b.z - a.z);
        const kerb = (stop.z - point.z) * Math.sin(yaw) - (stop.x - point.x) * Math.cos(yaw);
        return {id: stop.id, name: stop.name, kerb, blocked: K.player.blocked(stop.x, stop.z)};
      });
      // Advance normal traffic, including cars and their signals, until both buses
      // have actually stopped at all eleven platforms and returned to their starting stop.
      for (let frame = 0; frame < 30 * 1200 && buses.some(b => b.visits.length < stops.length); frame++) {
        const previous = shuttles.map(b => b.nextStop);
        for (const hook of hooks) hook(1 / 30);
        for (const [i, run] of buses.entries()) {
          const bus = run.bus;
          if (previous[i] === bus.nextStop || run.visits.length === stops.length) continue;
          run.visits.push(previous[i]);
          run.dwells.push(bus.speed === 0 && bus.wait > 0 && Math.abs(bus.s - stops[previous[i]].s) < .1);
        }
      }
      return {length: route.length, platforms, sameRoute: shuttles.every(b => b.route === route),
        buses: buses.map(({bus, start, visits, dwells}) => ({start, visits, dwells, at: [bus.x, bus.z], next: bus.nextStop}))};
    });
    assert.ok(result.sameRoute);
    assert.deepEqual(result.platforms.map(p => p.id),
      ["N11", "N3", "E11", "E7", "E21", "E19", "E1", "W1-1", "KISTI", "W4", "W11"]);
    assert.ok(result.length > 3000 && result.length < 5500, "campus-wide circuit in metres");
    for (const p of result.platforms) assert.ok(!p.blocked && p.kerb > 1.3 && p.kerb < 9, JSON.stringify(p));
    for (const b of result.buses) {
      assert.deepEqual(b.visits, Array.from({length: 11}, (_, i) => (b.start + i) % 11), JSON.stringify(b));
      assert.ok(b.dwells.every(Boolean), "each stop has a stationary dwell");
    }

    // Approach the W11 bend simultaneously. Without a clear entry gap the
    // bus's nose pins an oncoming sedan even though both drivers are braking.
    await page.reload();
    await page.waitForFunction(() => window.__g?.vehicles, null, {timeout: 90000});
    const progress = await page.evaluate(() => {
      const K = __g, hooks = K.frameHooks.splice(0);
      const bus = K.vehicles.shuttles[1], sedan = K.vehicles.fleet.find(v => v.type === "sedan" && v.route.id === "west");
      const pair = [bus, sedan];
      bus.nextStop = bus.route.stops.findIndex(stop => stop.id === "W11");
      const starts = pair.map(v => {
        v.s = v.route.nearest(-507.2, -162.3) - 35;
        v.wait = 0; v.speed = v === bus ? 8 : 9;
        const p = v.route.at(v.s), ahead = v.route.at(v.s + 1);
        Object.assign(v, p); v.yaw = Math.atan2(ahead.x - p.x, ahead.z - p.z);
        v.mesh.position.set(p.x, K.walkHeightAt(p.x, p.z) + .035, p.z);
        v.mesh.rotation.y = v.yaw;
        return v.s;
      });
      for (let frame = 0; frame < 60 * 25; frame++) for (const hook of hooks) hook(1 / 60);
      return pair.map((v, i) => (v.s - starts[i] + v.route.length) % v.route.length);
    });
    assert.ok(progress.every(m => m > 55), "both vehicles clear the W11 bend: " + JSON.stringify(progress));
  } finally { await page.close(); }
};
