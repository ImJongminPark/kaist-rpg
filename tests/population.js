const assert = require("node:assert/strict");

module.exports = async ({browser, base}) => {
  const page = await browser.newPage();
  try {
    await page.goto(base + "?gfx=low&lang=en");
    await page.locator("#c-close").click({timeout: 90000});
    const result = await page.evaluate(() => {
      const K = __g, people = K.combat.pedestrians;
      const cars = K.vehicles.fleet.filter(v => v.mode === "traffic" && v.type !== "shuttle");
      const north = cars.filter(v => v.route.id === "north"), route = north[0]?.route;
      const errors = [], driveable = new Set(["unclassified", "residential", "service"]);
      if (route) for (let s = 0; s < route.length; s += 1) {
        const {x, z} = route.at(s);
        if (!driveable.has(K.roadAt(x, z)?.type) || K.buildingAt(x, z, true)) {
          errors.push("north traffic lane leaves the street at " + s); break;
        }
      }

      const newcomers = people.filter(p => p.name() !== "Pedestrian");
      for (const person of newcomers) {
        const [a, b] = person.route;
        const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5);
        for (let i = 0; i <= steps; i++) {
          const t = i / steps, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
          if (K.player.blocked(x, z)) { errors.push("blocked walking route " + JSON.stringify(a)); break; }
        }
      }
      const hubs = ["E14", "E9", "W4-3", "N11", "N3", "E21"].map(id => {
        const {c} = K.buildings.find(B => B.b.in && B.b.d === id);
        return people.filter(p => Math.hypot(p.position.x - c[0], p.position.z - c[1]) < 85).length;
      });

      // Sweep each swimming patrol and its own lateral formation offset, including
      // bends between route control points and the islands cut out of the lake mesh.
      const swimmers = K.waterbirds.flock.filter(b => b.swimming);
      for (const b of swimmers) {
        for (let i = 0; i < 360; i++) {
          const t = i / 360, mid = b.path.getPointAt(t), dir = b.path.getTangentAt(t);
          if (K.waterBodyAt(mid.x + dir.z * b.offset, mid.z - dir.x * b.offset)?.name !== "오리연못") {
            errors.push("swimming route leaves the pond " + [mid.x, mid.z]); break;
          }
        }
      }
      // Exercise a previously quiet district in the actual frame loop.
      const person = newcomers.find(p => p.position.x > 700);
      const hooks = K.frameHooks.splice(0);
      const start = person?.position.clone(), stations = north.map(v => v.s);
      if (start) {
        K.player.pos.copy(start); K.player.pos.x += 3;
        for (let i = 0; i < 180; i++) for (const hook of hooks) hook(1 / 60);
      }
      return {people: people.length, profiles: new Set(newcomers.map(p => p.name())).size, hubs,
        cars: cars.length, north: north.length, moving: north.filter((v, i) => v.s > stations[i] + 1).length,
        offshoreGroups: new Set(swimmers.map(b => b.path)).size, birds: K.waterbirds.flock.length,
        walked: start ? person.position.distanceTo(start) : 0, errors};
    });
    assert.deepEqual(result.errors, []);
    assert.ok(result.people >= 45 && result.profiles >= 4 && result.hubs.every(n => n >= 2), JSON.stringify(result));
    assert.ok(result.walked > 1, "clinic pedestrians walk on their mapped paths");
    assert.ok(result.cars >= 18 && result.north >= 4 && result.moving === result.north, JSON.stringify(result));
    assert.ok(result.birds >= 22 && result.offshoreGroups >= 4, JSON.stringify(result));
  } finally { await page.close(); }
};
