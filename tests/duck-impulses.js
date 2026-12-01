const assert = require("node:assert/strict");

module.exports = async ({browser, base}) => {
  const cases = [
    {type: "compact", kind: "duck"},
    {type: "shuttle", kind: "duck"},
    {type: "compact", kind: "young"},
    {type: "compact", kind: "duck", speed: 9},
    {type: "compact", kind: "duck", speed: -4},
    {type: "shuttle", kind: "duck", speed: 9, bank: true},
    {type: "compact", kind: "duck", speed: 8, traffic: true}
  ];
  const results = [];
  for (const scene of cases) {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    try {
      await page.goto(base + "?gfx=mid&lang=en");
      await page.locator("#c-close").click({timeout: 90000});
      await page.evaluate(async ({type, traffic}) => {
        const K = __g;
        await K.ground.userData.ready;
        const hooks = K.frameHooks.splice(0);
        window.tick = () => { for (const hook of hooks) hook(1 / 60); };
        const car = window.car = K.vehicles.fleet.find(v => v.type === type && (!traffic || v.route?.id === "east"));
        const route = K.vehicles.fleet.find(v => v.route?.id === "east").route;
        const {x, z} = K.waterbirds.crossing.center;
        const station = route.nearest(x, z) - 35, p = route.at(station), next = route.at(station + 1);
        car.mode = "parked"; car.speed = 0; car.driver = false; car.occupant.visible = false;
        car.s = station; car.x = p.x; car.z = p.z; car.yaw = Math.atan2(next.x - p.x, next.z - p.z);
        car.mesh.position.set(p.x, K.walkHeightAt(p.x, p.z) + .035, p.z);
        car.mesh.rotation.y = car.yaw;
        const {doorSide, handleZ} = car.mesh.userData;
        const door = car.mesh.localToWorld(new K.T.Vector3((car.spec.width / 2 + .72) * doorSide, 0, handleZ));
        K.player.pos.set(door.x, K.walkHeightAt(door.x, door.z), door.z);
        tick();
      }, scene);
      if (!scene.traffic) await page.keyboard.press("e");
      const result = await page.evaluate(({kind, speed = 0, bank, traffic}) => {
        const K = __g, V = K.vehicles;
        for (let i = 0; !traffic && i < 360 && !V.active; i++) tick();
        if (!traffic && V.active !== car) throw Error("Could not board test vehicle");
        const flock = K.waterbirds.flock, bird = flock.find(b => b.kind === kind && !b.swimming);
        const witness = flock.find(b => b.kind === "goose");
        for (const other of flock) {
          if (other === bird || speed && other === witness) continue;
          other.hp = 0; other.mode = "rest"; other.rest = 60;
        }
        const side = speed ? .3 : car.spec.width / 2 + 3.4;
        const along = speed ? Math.sign(speed) * (car.spec.length / 2 + bird.bodyRadius + .015) :
          car.spec.length * .4 * Math.cos(bird.approachAngle);
        const p = car.mesh.localToWorld(new K.T.Vector3(side, 0, along));
        if (bank) {
          // At the pond bank the duck's breast can pass below the shuttle bumper while its head cannot.
          car.yaw = 23 * Math.PI / 16;
          car.x = bird.position.x - (car.spec.length / 2 + 2) * Math.sin(car.yaw);
          car.z = bird.position.z - (car.spec.length / 2 + 2) * Math.cos(car.yaw);
          car.mesh.position.set(car.x, K.walkHeightAt(car.x, car.z) + .035, car.z);
          car.mesh.rotation.y = car.yaw;
        } else {
          bird.position.set(p.x, K.walkHeightAt(p.x, p.z), p.z);
          bird.velocity.set(0, 0, 0);
        }
        // A beak already moving clear of the door, or parallel to it, transfers no momentum.
        const panel = car.mesh.localToWorld(new K.T.Vector3(car.spec.width / 2 + .02, .55, 0));
        const tangent = new K.T.Vector3(Math.sin(car.yaw), 0, Math.cos(car.yaw)).multiplyScalar(8);
        const outward = new K.T.Vector3(Math.cos(car.yaw), 0, -Math.sin(car.yaw)).multiplyScalar(8);
        for (const motion of [outward, tangent]) {
          if (V.birdImpact(car, panel, bird.massKg, motion, .085)) throw Error("Separating or tangent contact applied an impulse");
        }
        const start = car.mesh.position.clone(), initialYaw = car.yaw, hp = car.hp, birdHP = bird.hp, contacts = [];
        const velocity = () => new K.T.Vector3(Math.sin(car.yaw) * car.speed + (car.recoil?.vx || 0), car.recoil?.vy || 0,
          Math.cos(car.yaw) * car.speed + (car.recoil?.vz || 0));
        const collide = V.birdImpact;
        V.birdImpact = (v, point, mass, incoming, reach, sweep) => {
          const before = velocity(), u = incoming.clone();
          const out = collide(v, point, mass, incoming, reach, sweep);
          if (v !== car || !out) return out;
          const change = out.clone().sub(u);
          const carChange = velocity().sub(before);
          contacts.push({fromFront: car.spec.length / 2 - car.mesh.worldToLocal(point.clone()).z, birdChange: change.length(), carChange: carChange.length(),
            vertical: change.y, momentumError: change.clone().multiplyScalar(mass).addScaledVector(carChange, car.spec.mass * 1000).length(),
            along: change.x * Math.sin(car.yaw) + change.z * Math.cos(car.yaw), spot: bird.position.clone()});
          return out;
        };
        if (speed) {
          car.speed = speed;
          if (traffic) car.mode = "traffic";
          if (bank || traffic) {
            for (let i = 0; i < 60 && !contacts.length; i++) tick();
          } else V.drive(1 / 60, 0, 0, false);
        } else {
          // A single bird attacks the occupied, stationary vehicle through its usual AI.
          bird.onHit(1);
          for (let i = 0; i < 400 && !contacts.length; i++) tick();
        }
        if (!contacts.length) throw Error("No physical contact for " + JSON.stringify({kind, speed, type: car.type}));
        const flockAlarm = witness.mode === "chase";
        for (let i = 0; i < 10; i++) tick();
        const hit = contacts[0];
        return {hit, count: contacts.length, hpLost: hp - car.hp, birdLost: birdHP - bird.hp, flockAlarm,
          birdTravel: bird.position.distanceTo(hit.spot),
          carTravel: Math.hypot(car.x - start.x, car.z - start.z),
          turn: Math.abs(car.yaw - initialYaw), driving: (traffic ? car.mode === "traffic" : V.active === car) && !car.impact};
      }, scene);
      const {hit} = result, message = JSON.stringify({scene, ...result});
      assert.equal(result.count, 1, "one impulse per contact: " + message);
      assert.ok(hit.carChange > 0 && hit.carChange < .15, "small vehicle reaction: " + message);
      assert.ok(hit.birdChange > 1 && result.birdTravel > .12, "the bird visibly recoils: " + message);
      assert.ok(hit.momentumError < 1e-5, "equal and opposite impulses: " + message);
      assert.ok(result.driving, "driver keeps control: " + message);
      if (scene.speed) {
        assert.ok(hit.vertical > 0, "a low bumper deflects the bird upwards: " + message);
        assert.ok(hit.along / scene.speed > .5, "the bumper sends the bird in the direction of travel: " + message);
        assert.equal(result.flockAlarm, !scene.traffic, "only a player-driven collision alarms nearby birds: " + message);
        if (scene.bank) assert.ok(hit.fromFront < .55, "the head hits the front before the belly reaches the underside: " + message);
      } else {
        assert.ok(result.carTravel > 1e-7 && result.carTravel < .05, "the actual vehicle moves slightly: " + message);
        assert.ok(result.turn > 1e-8 && result.turn < .01, "an off-centre strike turns the car slightly: " + message);
        assert.equal(result.hpLost, scene.kind === "young" ? 2 : 5);
        assert.equal(result.birdLost, 1, "the initial alarm hit is the only HP loss beside a stationary vehicle");
      }
      results.push(result);
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
  const [compact, shuttle, duckling] = results;
  assert.ok(compact.hit.carChange > 4 * shuttle.hit.carChange, "a heavier shuttle yields less to the same adult");
  assert.ok(compact.hit.carChange > duckling.hit.carChange, "an adult imparts more momentum than a duckling");
};
