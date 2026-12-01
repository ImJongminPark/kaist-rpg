const assert = require("node:assert/strict");
const {startServer} = require("./helpers/multiplayer-server.js");

// Two isolated browser sessions run the actual room server, game input and simulation.
module.exports = async ({browser}) => {
  const server = await startServer(), pages = [], errors = [];
  async function join(name) {
    const p = await browser.newPage({viewport:{width:800,height:500}});
    pages.push(p); p.on("pageerror", e => errors.push(e.message));
    await p.goto(server.base + "/?gfx=low&lang=en");
    await p.locator("#c-close").click({timeout:90000});
    await p.evaluate(() => {
      const K=__g, hooks=K.frameHooks.splice(0);
      window.offenses = [];
      // Record who receives each wanted roll without spawning a random patrol in this fixture.
      K.wanted.report = (kind,kmh=0) => { offenses.push({kind,kmh}); return false; };
      window.tick = n => { for (let i=0;i<n;i++) for (const f of hooks) f(1/30); };
      window.framesReceived = 0;
      K.on("netWorld", world => { window.lastWorld = world; framesReceived++; });
    });
    await p.locator("#b-multi").click(); await p.locator("#mp-room").fill("campus-world");
    await p.locator("#mp-name").fill(name); await p.locator("#mp-join").click();
    await p.waitForFunction(() => __g.net.online); await p.locator("#mp-close").click();
    return p;
  }
  try {
    const host = await join("Host"), guest = await join("Guest");
    const both = [host,guest];
    const wait = (p,fn,arg) => p.waitForFunction(fn,arg,{timeout:6000,polling:50});
    // Each pulse lets incoming WebSocket frames be handled before the next game samples them.
    const pulse = async (n = 4) => {
      await Promise.all(both.map(p => p.evaluate(n => tick(n), n)));
      await new Promise(r => setTimeout(r, 125));
    };
    await wait(host, () => __g.net.peers.size === 1);
    await pulse(); await pulse();
    await wait(guest, () => framesReceived > 0);
    const first = await guest.evaluate(() => {
      const K=__g,w=lastWorld; tick(6);
      return {people:w.people.length,birds:w.birds.length,cars:w.cars.length, guest:!K.net.isHost,
        gaps:[Math.abs(K.combat.pedestrians[0].position.x-w.people[0][0]),
          Math.abs(K.waterbirds.flock[0].position.z-w.birds[0][2]),Math.abs(K.vehicles.fleet[0].x-w.cars[0][0])]};
    });
    assert.equal(first.birds, 158, "the room relays the pond and campus flocks");
    assert.equal(first.people, 96);
    assert.equal(first.cars, 39); // 36 moving cars, two shuttles and the parked sedan.
    assert.ok(first.guest);
    assert.ok(first.gaps.every(n => n < .02), "pedestrian, bird and car positions match the received host frame");

    // Leave the host far outside this pedestrian's update radius. Only the guest is nearby.
    const setup=await host.evaluate(() => {
      const K=__g, p=K.combat.pedestrians[0];
      const origin=K.player.pos.toArray();
      const dest=[K.bounds[0]+80, K.bounds[1]+80];
      K.player.pos.set(dest[0],K.walkHeightAt(...dest),dest[1]);
      return {origin, x:p.position.x,z:p.position.z};
    });
    await guest.evaluate(({x,z}) => {
      const K=__g;
      K.player.pos.set(x,K.walkHeightAt(x,z),z);
    },setup);
    await pulse(5); await pulse(5);
    const moving=await host.evaluate(() => {
      const p=__g.combat.pedestrians[0];
      return {x:p.position.x,z:p.position.z,distance:p.position.distanceTo(__g.player.pos)};
    });
    await pulse(10);
    const progress=await host.evaluate(() => __g.combat.pedestrians[0].position.toArray());
    assert.ok(moving.distance>115 && Math.hypot(moving.x-progress[0],moving.z-progress[2])>.15, "distant host simulates a guest's nearby walker");
    await pulse();
    const victimHP=await guest.evaluate(() => {
      const K=__g,p=K.combat.pedestrians[0];
      for(let i=0;i<16;i++) {
        const yaw=i*Math.PI/8,x=p.position.x-Math.sin(yaw),z=p.position.z-Math.cos(yaw);
        if(K.player.blocked(x,z)||K.vehicles.occupiedAt(x,z)) continue;
        K.player.pos.set(x,K.walkHeightAt(x,z),z);K.player.yaw=yaw;
        K.player.cam.yaw=yaw+Math.PI;tick(3);return p.hp;
      }
      throw Error("No clear approach to walker");
    });
    await new Promise(r => setTimeout(r, 150));
    await host.evaluate(() => tick(1));
    await guest.keyboard.press("f"); await guest.evaluate(() => tick(7));
    await wait(host, hp => __g.combat.pedestrians[0].hp === hp-22,victimHP);
    await wait(guest,hp => document.querySelector("#enemy-hp").value === hp && offenses.some(o=>o.kind==="assault"),victimHP-22);
    assert.equal(await host.evaluate(() => offenses.some(o=>o.kind==="assault")),false);
    for(let i=0;i<15;i++) {
      await pulse(5);
      if(await guest.evaluate(() => __g.combat.hp < 100)) break;
    }
    assert.equal(await guest.evaluate(() => __g.combat.pedestrians[0].hp),victimHP-22);
    assert.ok(await guest.evaluate(() => __g.combat.hp<100),"host walker retaliates against the guest who punched it");
    assert.equal(await host.evaluate(() => __g.combat.hp),100);

    // The parking spot next to the new-game spawn is reachable by both drivers.
    for(const p of both) await p.evaluate(pos => {
      __g.player.pos.fromArray(pos);__g.player.yaw=Math.PI;tick(3);
    },setup.origin);
    const cars=await guest.evaluate(() => __g.vehicles.fleet.map(v=>[v.x,v.z]));
    await guest.keyboard.press("e"); await wait(guest, () => !!__g.vehicles.transition);
    const key=await guest.evaluate(() => __g.vehicles.networkId(__g.vehicles.transition.vehicle));
    await wait(host, id => !!__g.net.vehicleOwner(id),key);
    await host.keyboard.press("e"); await host.evaluate(() => tick(6));
    assert.ok(await host.evaluate(() => !__g.vehicles.active && !__g.vehicles.transition), "second player cannot enter the reserved car");
    await guest.evaluate(() => tick(180));
    assert.equal(await guest.evaluate(() => __g.vehicles.active?.type), "sedan");
    const index=Number(key.slice(4));
    await pulse(4);
    // Place a walker just ahead of the shared sedan. The guest's W input moves the actual bumper.
    await host.evaluate(i=>{
      const K=__g,v=K.vehicles.fleet[i],p=K.combat.pedestrians[1];
      const ahead=v.spec.length/2+1.25,x=v.x+Math.sin(v.yaw)*ahead,z=v.z+Math.cos(v.yaw)*ahead;
      p.position.set(x,K.walkHeightAt(x,z),z);p.pace=0;
    },index);
    await guest.keyboard.down("w"); await pulse(25); await guest.keyboard.up("w");
    await pulse(4);
    await wait(guest,()=>offenses.some(o=>o.kind==="pedestrian" && o.kmh>0));
    assert.equal(await host.evaluate(()=>offenses.some(o=>o.kind==="pedestrian")),false);
    const driven=await guest.evaluate(() => [__g.vehicles.active.x,__g.vehicles.active.z]);
    await wait(host, ({key,driven}) => {
      tick(2); const p=[...__g.net.peers.values()][0], v=__g.vehicles.fleet.find(v=>__g.vehicles.networkId(v)===key);
      return p?.pose.vehicleId===key && Math.hypot(v.x-driven[0],v.z-driven[1])<.8;
    },{key,driven});
    assert.ok(Math.hypot(cars[index][0]-driven[0],cars[index][1]-driven[1])>1,"guest actually drives the shared sedan");
    // Stage two sedans on the straight road used by the single-player impulse test.
    // Only the owner places each vehicle. Their counterpart must receive it over the wire.
    const otherIndex=await host.evaluate(() => {
      const K=__g,V=K.vehicles;
      const i=V.fleet.findIndex(v=>v.type==="sedan" && !__g.net.vehicleOwner(V.networkId(v)));
      const parked=V.fleet[i],yaw=Math.atan2(123.7,31.9),ahead=parked.spec.length+.05;
      parked.x=183+Math.sin(yaw)*ahead;parked.z=-665+Math.cos(yaw)*ahead;parked.yaw=yaw;
      parked.mode="parked";parked.speed=0;parked.driver=false;parked.occupant.visible=false;
      parked.mesh.position.set(parked.x,K.walkHeightAt(parked.x,parked.z)+.035,parked.z);
      parked.mesh.rotation.y=yaw;
      return i;
    });
    await guest.evaluate(() => {
      const K=__g,v=K.vehicles.active;
      v.x=183;v.z=-665;v.yaw=Math.atan2(123.7,31.9);v.speed=0;
      v.mesh.position.set(v.x,K.walkHeightAt(v.x,v.z)+.035,v.z);v.mesh.rotation.y=v.yaw;tick(4);
    });
    for (let i=0;i<4;i++) await pulse();
    const parkedBefore=await guest.evaluate(i=>{
      const t=__g.vehicles.fleet[i];return [t.x,t.z,t.hp];
    },otherIndex);
    assert.ok(Math.hypot(parkedBefore[0]-183,parkedBefore[1]+665)<5 && parkedBefore[2]===300);
    const damage=await guest.evaluate(() => {
      const v=__g.vehicles.active, hp=v.hp;
      v.speed=10; __g.vehicles.drive(1/60,0,0,false);
      return hp-v.hp;
    });
    assert.equal(damage,39,"guest driver takes the 13% equal-mass collision exactly once");
    await wait(host,i=>__g.vehicles.fleet[i].hp===261,otherIndex);
    for(let i=0;i<4;i++) await pulse();
    const crashRows=await Promise.all(both.map(p=>p.evaluate(([i,j])=>{
      const a=__g.vehicles.fleet[i],b=__g.vehicles.fleet[j];return [a.hp,b.hp,b.x,b.z];
    },[index,otherIndex])));
    for(const [own,other,x,z] of crashRows) {
      assert.deepEqual([own,other],[261,261],"both browsers agree on a single hit to each car");
      assert.ok(Math.hypot(x-parkedBefore[0],z-parkedBefore[1])>.35,"both browsers see the unoccupied car move");
    }
    await guest.keyboard.down("Space"); await guest.evaluate(() => tick(60)); await guest.keyboard.up("Space");
    await pulse(5);
    const parkedGuest=await guest.evaluate(()=>{const v=__g.vehicles.active;return {x:v.x,z:v.z,yaw:v.yaw};});
    // The second player now boards the other sedan and strikes the occupied guest car.
    await host.evaluate(({i,pose})=>{
      const K=__g,v=K.vehicles.fleet[i],distance=v.spec.length+.05;
      v.impact=v.recoil=null;v.contacts.clear();
      for (const other of K.vehicles.fleet) other.contacts.delete(v);
      v.x=pose.x-Math.sin(pose.yaw)*distance;v.z=pose.z-Math.cos(pose.yaw)*distance;v.yaw=pose.yaw;
      v.mode="parked";v.driver=false;v.speed=0;v.occupant.visible=false;
      v.mesh.position.set(v.x,K.walkHeightAt(v.x,v.z)+.035,v.z);v.mesh.rotation.set(0,v.yaw,0,"YXZ");
      const {doorSide,handleZ}=v.mesh.userData;
      const door=v.mesh.localToWorld(new K.T.Vector3((v.spec.width/2+.72)*doorSide,0,handleZ));
      K.player.pos.set(door.x,K.walkHeightAt(door.x,door.z),door.z);tick(2);
    },{i:otherIndex,pose:parkedGuest});
    await host.keyboard.press("e"); await wait(host,()=>!!__g.vehicles.transition);
    await host.evaluate(()=>tick(180));
    assert.equal(await host.evaluate(()=>__g.vehicles.networkId(__g.vehicles.active)),"car-"+otherIndex);
    for(let i=0;i<4;i++) await pulse(4);
    await host.evaluate(()=>{
      const v=__g.vehicles.active;v.speed=10;__g.vehicles.drive(1/60,0,0,false);
    });
    await wait(guest,()=>__g.vehicles.active.hp===222 && !!__g.vehicles.active.impact);
    const impact=await guest.evaluate(()=>{const v=__g.vehicles.active;return Math.hypot(v.impact.vx,v.impact.vz);});
    assert.ok(impact>6 && impact<8,"the occupied car receives the collision impulse on its driver's browser");
    for(let i=0;i<4;i++) await pulse(4);
    assert.ok(await guest.evaluate(p=>{const v=__g.vehicles.active;return Math.hypot(v.x-p.x,v.z-p.z)>.5;},parkedGuest));
    assert.equal(await host.evaluate(()=>__g.vehicles.active.hp),222,"the host's own damage is applied once");
    await guest.evaluate(()=>tick(150));
    await guest.keyboard.down("Space"); await guest.evaluate(()=>tick(60)); await guest.keyboard.up("Space");
    await guest.keyboard.press("e"); await guest.evaluate(() => tick(120));
    await wait(host, key => !__g.net.vehicleOwner(key),key);
    assert.ok(await guest.evaluate(() => !__g.vehicles.active && !__g.vehicles.transition));
    await pulse(3);
    assert.ok(await host.evaluate(key => {
      const v=__g.vehicles.fleet.find(v=>__g.vehicles.networkId(v)===key); return v.mode==="parked" && !v.driver;
    },key),"release leaves an unoccupied parked car in the shared world");
    const carHP=await guest.evaluate(i=>{
      const K=__g,v=K.vehicles.fleet[i],p=v.mesh.localToWorld(new K.T.Vector3(v.spec.width/2+.60,0,.1));
      K.player.pos.set(p.x,K.walkHeightAt(p.x,p.z),p.z);
      K.player.yaw=Math.atan2(v.x-p.x,v.z-p.z);tick(3);
      return v.hp;
    },index);
    for(let i=0;i<4;i++) await pulse(3);
    await guest.keyboard.press("f");await guest.evaluate(()=>tick(8));
    await wait(guest,hp => document.querySelector("#enemy-hp").value===hp-5 &&
      document.querySelector("#enemy-name").textContent.endsWith("condition"), carHP);

    // The host is far away. All the guest's local birds should keep moving smoothly.
    const visit = await guest.evaluate(() => {
      const K = __g, {x,z} = K.waterbirds.crossing.center;
      K.player.pos.set(x, K.walkHeightAt(x,z), z);
      return {x,z};
    });
    assert.ok(await host.evaluate(({x,z}) => Math.hypot(__g.player.pos.x-x,__g.player.pos.z-z)>205, visit));
    for (let i=0; i<4; i++) await pulse(4);
    const birds = () => __g.waterbirds.flock.map(b => ({
      kind:b.kind, hp:b.hp, mode:b.mode, swimming:b.swimming,
      district:b.district.id, waiting:b.crossingIndex !== undefined, x:b.position.x, z:b.position.z
    }));
    const before = await host.evaluate(birds);
    for (let i=0; i<5; i++) await pulse(4);
    await guest.evaluate(() => tick(6)); // Finish interpolating the last received frame.
    const [authoritative, replica] = await Promise.all(both.map(p => p.evaluate(birds)));
    assert.equal(authoritative.length, first.birds);
    assert.equal(replica.length, first.birds);
    for (const [i,bird] of authoritative.entries()) {
      const {x,z,...state} = bird, {x:gx,z:gz,...remote} = replica[i];
      assert.deepEqual(remote, state, "same bird and activity at room index " + i);
      assert.ok(Math.hypot(x-gx,z-gz)<.15, "both players see the same bird position at index " + i);
      if (bird.district===0 && !bird.waiting) assert.ok(Math.hypot(x-before[i].x,z-before[i].z)>.08, "stationary patrol at index " + i);
    }
    // Strike an adult duck from the new, far eastern flock through the guest's normal input.
    const target = await guest.evaluate(() => {
      const K=__g;
      const bird=K.waterbirds.flock.reduce((east,b)=>b.position.x>east.position.x ? b : east);
      const p=bird.position;
      K.player.pos.set(p.x, K.walkHeightAt(p.x,p.z-.75), p.z-.75);
      K.player.yaw=0; K.player.cam.yaw=Math.PI;
      return {district:bird.district.id,guest:K.net.id};
    });
    assert.ok(target.district>0);
    await pulse(); await pulse();
    await guest.keyboard.press("f"); await guest.evaluate(() => tick(7));
    await wait(host, ({district,guest}) => __g.waterbirds.flockAlerts().some(
      ([id,seconds,who])=>id===district && seconds>0 && who===guest), target);
    await pulse(); await pulse();
    for (const p of both) {
      const {local,elsewhere}=await p.evaluate(id=>{
        const chasers=__g.waterbirds.flock.filter(b=>b.mode==="chase");
        return {local:chasers.filter(b=>b.district.id===id).length,elsewhere:chasers.some(b=>b.district.id!==id)};
      },target.district);
      assert.equal(local,6); assert.equal(elsewhere,false);
    }
    await host.close();
    await wait(guest, () => __g.net.isHost && !__g.net.peers.size);
    assert.ok(await guest.evaluate(({district,guest})=>__g.waterbirds.flockAlerts().some(
      ([id,seconds,who])=>id===district && seconds>0 && who===guest),target),"the promoted guest inherits its active local flock");
    assert.equal(await guest.evaluate(() => __g.combat.pedestrians[0].hp),victimHP-22,"new host inherits actor damage");
    assert.deepEqual(errors,[]);
  } finally {
    await Promise.all(pages.filter(p=>!p.isClosed()).map(p=>p.close()));
    await server.stop();
  }
};
