const assert = require("node:assert/strict");

module.exports = async ({browser, base}) => {
  const page = await browser.newPage();
  try {
    await page.goto(base + "?gfx=low&lang=en");
    await page.locator("#c-close").click({timeout: 90000});
    const result = await page.evaluate(() => {
      const K = __g, people = K.combat.pedestrians;
      const cars = K.vehicles.fleet.filter(v => v.mode === "traffic" && v.type !== "shuttle");
      const districts = ["north", "research", "clinic", "southwest"];
      const districtCars = cars.filter(v => districts.includes(v.route.id));
      const routes = new Set(districtCars.map(v => v.route));
      const errors = [], driveable = new Set(["unclassified", "residential", "service"]);
      for (const route of routes) for (let s = 0; s < route.length; s += 1) {
        const {x, z} = route.at(s);
        if (!driveable.has(K.roadAt(x, z)?.type) || K.buildingAt(x, z, true)) {
          errors.push(route.id + " traffic lane leaves the street at " + s); break;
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
      const hubs = ["E14", "E9", "W4-3", "N11", "N3", "E21", "N19", "N27", "W9", "W1-3", "E18"].map(id => {
        const {c} = K.buildings.find(B => B.b.in && B.b.d === id);
        return people.filter(p => Math.hypot(p.position.x - c[0], p.position.z - c[1]) < 85).length;
      });

      const flock = K.waterbirds.flock, census = {ducks: 0, ducklings: 0, geese: 0};
      const roamingDucks = flock.filter(b => b.kind === "duck" && !b.swimming && b.district.id > 0);
      const swimmingPaths = new Set(), walkingPaths = new Set(), pondSections = new Set();
      const footways = new Set(["footway", "pedestrian", "path", "cycleway", "track", "steps"]);
      const zebra = K.waterbirds.crossing.center;
      for (const [index, b] of flock.entries()) {
        pondSections.add([Math.floor(b.position.x / 30), Math.floor(b.position.z / 30)].join(","));
        for (let j = 0; j < index; j++) {
          const other = flock[j];
          if (b.position.distanceTo(other.position) < b.bodyRadius + other.bodyRadius) {
            errors.push("bird bodies overlap at spawn " + [j, index]);
          }
        }
        if (b.kind === "duck") census.ducks++;
        else if (b.kind === "young") census.ducklings++;
        else if (b.kind === "goose" || b.kind === "grey") census.geese++;
        if (b.crossingIndex !== undefined) continue; // The zebra has its own event route.
        (b.swimming ? swimmingPaths : walkingPaths).add(b.path);
        // Include the lateral formation offset at the bends, banks and islands.
        for (let i = 0; i < 360; i++) {
          const t = i / 360, mid = b.path.getPointAt(t), dir = b.path.getTangentAt(t);
          const x = mid.x + dir.z * b.offset, z = mid.z - dir.x * b.offset;
          if (b.swimming ? K.waterBodyAt(x, z)?.name !== "오리연못" : K.player.blocked(x, z)) {
            errors.push(b.kind + " leaves its habitat at " + [x, z]); break;
          }
          if (!b.swimming && Math.hypot(x - zebra.x, z - zebra.z) > 10) {
            const road = K.roadAt(x, z);
            if (road && !footways.has(road.type)) { errors.push(b.kind + " enters traffic at " + [x, z]); break; }
          }
        }
      }
      // Exercise a previously quiet district in the actual frame loop.
      const person = newcomers.find(p => p.position.x > 700);
      const hooks = K.frameHooks.splice(0);
      const start = person?.position.clone(), stations = districtCars.map(v => v.s);
      if (start) {
        K.player.pos.copy(start); K.player.pos.x += 3;
        for (let i = 0; i < 180; i++) for (const hook of hooks) hook(1 / 60);
      }
      return {people: people.length, profiles: new Set(newcomers.map(p => p.name())).size, hubs,
        cars: cars.length, movingRoutes: [...new Set(districtCars.filter((v, i) =>
          (v.s - stations[i] + v.route.length) % v.route.length > 1).map(v => v.route.id))].sort(),
        census, offshoreGroups: swimmingPaths.size, shoreGroups: walkingPaths.size, birds: flock.length,
        roamingAdults: roamingDucks.length, duckDistricts: new Set(roamingDucks.map(b => b.district.id)).size,
        occupiedSections: pondSections.size,
        walked: start ? person.position.distanceTo(start) : 0, errors};
    });
    assert.deepEqual(result.errors, []);
    assert.ok(result.people >= 96 && result.profiles >= 4 && result.hubs.every(n => n >= 2), JSON.stringify(result));
    assert.ok(result.walked > 1, "clinic pedestrians walk on their mapped paths");
    assert.ok(result.cars >= 36, JSON.stringify(result));
    assert.deepEqual(result.movingRoutes, ["clinic", "north", "research", "southwest"]);
    assert.ok(result.roamingAdults > result.people && result.duckDistricts >= 17, JSON.stringify(result));
    assert.deepEqual(result.census, {ducks: 125, ducklings: 10, geese: 23});
    assert.ok(result.offshoreGroups >= 8 && result.shoreGroups >= 5, JSON.stringify(result));
    assert.ok(result.occupiedSections >= 8, "flocks start in separate 30 metre sections of the pond and shore");
  } finally { await page.close(); }
};
