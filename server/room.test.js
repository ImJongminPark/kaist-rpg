import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { once } from "node:events";
import { WebSocket } from "ws";
import { Room } from "./room.js";

function scene() {
  const room = new Room();
  let now = 1000;
  function enter(name, token) {
    const messages = [];
    const member = room.join(packet => messages.push(packet), name, token, now);
    return {
      member, messages,
      send: packet => room.message(member, packet, now),
      pose: (x, z, yaw = 0, extra = {}) => room.message(member, { t:"pose", x, y:20, z, yaw, ...extra }, now),
      latest: type => messages.findLast(m => m.t === type),
      leave: () => room.leave(member, now)
    };
  }
  return {room, enter, tick(ms) { now += ms; room.tick(now); }};
}
const frame = () => ({people:[[0,0,0,0,100,0,0,0,0,0,0,0,0,0,0,""]], birds:[], cars:[], pond:[0,"",0,0,0,0]});

test("a punch requires a live, nearby defender in front and one swing per impact", () => {
  const s = scene(), a = s.enter("하나"), b = s.enter("둘"), target = b.member.id;
  const swing = () => a.send({t:"swing"}), punch = () => a.send({t:"punch", to:target});
  a.pose(0, 0); b.pose(0, 3); punch(); swing(); punch();
  assert.equal(b.member.hp, 100);
  s.tick(500); b.pose(0,-1); swing(); punch();
  assert.equal(b.member.hp, 100);
  s.tick(500); b.pose(0,1); swing(); punch(); punch(); swing(); punch();
  assert.equal(b.member.hp, 78);
  assert.equal(b.latest("hit").hp, 78);
  // A defender who stands still for several seconds can still be hit.
  s.tick(3500); a.pose(0,0); swing(); punch();
  assert.equal(b.member.hp, 56);
  b.send({t:"hurt", amount:12});
  s.tick(500); swing(); punch();
  s.tick(500); swing(); punch();
  assert.equal(b.member.hp, 0);
  b.send({t:"respawn"}); s.tick(2599);
  assert.equal(b.member.hp, 0);
  s.tick(1); assert.equal(b.member.hp, 100);
  assert.equal(b.latest("health").hp, 100);
});

test("a vehicle has one driver during boarding, release carries the last pose even on disconnect", () => {
  const s = scene(), a = s.enter("host"), b = s.enter("driver");
  const claim = {t:"claim",vehicleId:"car-2"};
  b.send(claim); a.send(claim);
  assert.equal(a.latest("claim").ok, false);
  b.pose(0,0); assert.equal(s.room.claims.get("car-2"), b.member.id);
  b.pose(1,2,1,{vehicle:"sedan",vehicleId:"car-2",vehicleHp:285});
  a.send({t:"hurtCar", to:b.member.id, amount:5});
  assert.deepEqual(b.latest("carHit"),{t:"carHit", amount:5, vehicleId:"car-2"});
  b.send({t:"release", vehicleId:"car-2",pose:{x:7,y:20,z:8,yaw:1,vehicleHp:280}});
  assert.equal(a.latest("released").pose.vehicleHp, 280);
  assert.equal(a.latest("released").pose.z, 8);
  b.send(claim); b.pose(8,9,.4,{vehicle:"sedan",vehicleId:"car-2",vehicleHp:270});
  b.leave(); assert.equal(s.room.claims.size,0);
  assert.equal(a.latest("released").pose.vehicleHp,270);
  a.send(claim); assert.ok(a.latest("claim").ok);
});

test("shared campus frames survive authority migration; untrusted peers cannot replace them or assign damage", () => {
  const s = scene(), a = s.enter("host"), b = s.enter("peer");
  a.pose(0,0); b.pose(0,1);
  const snapshot = frame(); a.send({t:"world",world:snapshot});
  assert.deepEqual(b.latest("world").world, snapshot);
  b.send({t:"world",world:{...snapshot,cars:[] ,pond:[1,"",0,0,0,0]}});
  b.send({t:"hurtPeer",to:a.member.id,amount:100});
  assert.equal(a.member.hp,100);
  assert.equal(s.room.world.pond[0],0);
  s.tick(100);
  a.send({t:"world",world:{...snapshot,people:[[null]]}});
  assert.deepEqual(s.room.world,snapshot);
  const invalidStep=frame();invalidStep.people[0][6]=2; a.send({t:"world",world:invalidStep});
  assert.deepEqual(s.room.world,snapshot, "an invalid patrol waypoint cannot reach the next host");
  const action = {kind:"punch",group:"people",i:0};
  b.send({t:"swing"}); b.send({t:"action",action}); b.send({t:"action",action});
  assert.equal(a.messages.filter(m=>m.t==="action").length,1);
  assert.deepEqual(a.latest("action"),{t:"action",from:b.member.id,action});
  const contact={t:"contact",to:b.member.id,group:"people",i:0,hp:38,kind:"punch"};
  b.send({...contact,to:a.member.id}); a.send({...contact,i:-1}); a.send({...contact,kind:"road",kmh:999});
  assert.equal(b.latest("contact"),undefined);
  a.send(contact);assert.deepEqual(b.latest("contact"),{t:"contact",group:"people",i:0,hp:38,kind:"punch"});
  const c = s.enter("late join"); assert.deepEqual(c.latest("welcome").world,snapshot);
  a.leave();
  assert.equal(b.latest("state").host,b.member.id);
  assert.deepEqual(b.latest("world").world,snapshot);
  assert.equal(b.messages.at(-2).t,"world");
  b.send({t:"hurtPeer",to:c.member.id,amount:9});
  assert.equal(c.member.hp,91);
  const token=c.member.token, id=c.member.id; c.leave();
  const back=s.enter("돌아옴",token);
  assert.equal(back.member.id,id); assert.equal(back.latest("welcome").hp,91);
  back.leave(); s.tick(31_000);
  assert.notEqual(s.enter("새 접속",token).member.id,id);
});

test("a new host inherits the expanded flocks and their separate chase targets", () => {
  const s = scene(), host = s.enter("host"), guest = s.enter("guest");
  const birds = Array.from({length:158}, (_, i) => [i,20,0,0,84,0,"patrol",0,0,0,0,0,0,0]);
  const birdAlerts = [[1,17,host.member.id],[17,12,guest.member.id]];
  const world = {...frame(), birds, birdAlerts};
  host.send({t:"world",world});
  assert.deepEqual(guest.latest("world").world,world);
  s.tick(125);
  host.send({t:"world",world:{...world,birdAlerts:[birdAlerts[0],birdAlerts[0]]}});
  assert.deepEqual(s.room.world.birdAlerts,birdAlerts);
  host.leave();
  assert.equal(s.room.host,guest.member.id);
  assert.deepEqual(guest.latest("world").world,world);
});

test("a driver's crash report reaches the host only for local cars, and the host can push the actual driver", () => {
  const s=scene(), host=s.enter("host"), driver=s.enter("driver"), other=s.enter("other");
  const row = x => [x,20,0,0,300,0,0,"parked",0,0,0,0,0,0];
  host.send({t:"world",world:{...frame(), cars:[row(0),row(3),row(70)]}});
  s.tick(100);
  const wrongStop={...frame(),cars:[row(0),row(3),row(70)]};
  wrongStop.cars[0][10]=11;host.send({t:"world",world:wrongStop});
  assert.equal(s.room.world.cars[0][10],0);
  wrongStop.cars[0][10]=0;wrongStop.cars[0][7]="unknown";host.send({t:"world",world:wrongStop});
  assert.equal(s.room.world.cars[0][7],"parked");
  driver.send({t:"claim",vehicleId:"car-0"});
  driver.pose(0,0,Math.PI/2,{vehicle:"sedan",vehicleId:"car-0",vehicleHp:300});
  const report = (i,other,speed) => driver.send({t:"action",action:{kind:"crash",i,other,speed}});
  report(1,0,10); report(0,2,10); report(0,1,200);
  assert.equal(host.latest("action"),undefined);
  report(0,1,10); report(0,1,10);
  assert.equal(host.messages.filter(m=>m.t==="action").length,1);
  const m={t:"carImpact", to:driver.member.id, vehicleId:"car-0",impact:{vx:4,vy:.3,vz:0,spin:.2}};
  other.send(m); host.send({...m,vehicleId:"car-1"});
  assert.equal(driver.latest("carImpact"),undefined);
  host.send(m);
  assert.deepEqual(driver.latest("carImpact").impact,m.impact);
});

test("a background host hands its last frame to a visible guest without stealing authority on return", () => {
  const s = scene(), a = s.enter("first"), b = s.enter("second");
  a.send({t:"world", world:frame()});
  a.send({t:"visible", value:false}); b.send({t:"visible", value:false});
  s.tick(1100); assert.equal(s.room.host, a.member.id);
  b.send({t:"visible",value:true}); s.tick(100);
  assert.equal(s.room.host, b.member.id);
  assert.equal(b.messages.at(-2).t, "world");
  a.send({t:"visible", value:true}); s.tick(1200);
  assert.equal(s.room.host, b.member.id);
});

test("the HTTP game and WebSocket share a port; separate rooms cannot see each other", {timeout:12000}, async t => {
  const node = spawn(process.execPath, [fileURLToPath(new URL("index.js", import.meta.url))], {
    env:{...process.env,PORT:"0",HOST:"127.0.0.1"},stdio:["ignore","pipe","inherit"]
  });
  const sockets = [];
  t.after(() => { for (const ws of sockets) ws.terminate(); node.kill(); });
  const [line] = await once(node.stdout,"data");
  const port = Number(/port (\d+)/.exec(String(line))[1]);
  const base = `http://127.0.0.1:${port}`;
  for (const path of ["/","/three.min.js","/config.js","/content/ground/grass.jpg","/campus.json"]) {
    const res=await fetch(base+path,{method:"HEAD"}); assert.equal(res.status,200,path);
  }
  assert.equal((await fetch(base+"/server/index.js")).status,404);
  assert.ok(Object.hasOwn(await (await fetch(base+"/lan-address")).json(), "host"));
  const open = async room => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?room=${room}`);
    sockets.push(ws);
    const [msg] = await once(ws,"message");
    return {ws, ...JSON.parse(msg)};
  };
  const a=await open("physics"), b=await open("library");
  assert.equal(a.host,a.id); assert.equal(b.host,b.id); assert.notEqual(a.id,b.id);
  const c=await open("PHYSICS"); assert.equal(c.host,a.id);
  // Reconnect while the old socket is still alive. Its later close must not evict the replacement.
  const retired = once(a.ws,"close");
  const resume = new WebSocket(`ws://127.0.0.1:${port}/ws?room=physics&resume=${a.token}`);
  sockets.push(resume);
  const [packet] = await once(resume,"message"), welcome=JSON.parse(packet);
  assert.equal(welcome.id,a.id); assert.notEqual(welcome.token,a.token);
  assert.equal((await retired)[0],4003);
  resume.send(JSON.stringify({t:"claim",vehicleId:"car-0"}));
  const [ack]=await once(resume,"message"); assert.equal(JSON.parse(ack).ok,true);
  const full=scene();
  for (let i=0;i<16;i++) assert.ok(full.enter("guest").member);
  assert.equal(full.enter("extra").member,null);
});
