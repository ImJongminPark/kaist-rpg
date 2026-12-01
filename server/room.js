import { randomUUID } from "node:crypto";

const capacity = 16, resumeWindow = 30_000;
const carId = s => typeof s === "string" && /^car-(?:0|[1-9]\d?)$/.test(s) && Number(s.slice(4)) < 96;
const types = new Set(["sedan", "compact", "suv", "shuttle", "patrol"]);
const between = (v, a, b) => Number.isFinite(v) && v >= a && v <= b;
const record = v => v !== null && typeof v === "object" && !Array.isArray(v);

function transform(m) {
  // campus.json bounds plus a small margin at the map edges. Heights are in local metres.
  if (!between(m.x, -1000, 1000) || !between(m.z, -900, 1010) || !between(m.y, -200, 1000)
      || !Number.isFinite(m.yaw) || !between(m.speed ?? 0, -100, 100)) return null;
  return { x: m.x, y: m.y, z: m.z, yaw: Math.atan2(Math.sin(m.yaw), Math.cos(m.yaw)), speed: m.speed ?? 0 };
}

function vehicleHp(n) {
  return Number.isInteger(n) && n >= 0 && n <= 600 ? n : null;
}

// Packed rows match the client simulation's fixed actor lists. Reject a partial
// frame as a whole so a promoted host never starts with mismatched actor indices.
const groups = { people: [160, 16, 15], birds: [192, 14, 6], cars: [96, 14, 7] };
const birdModes = new Set(["patrol","chase","rest","return"]);
const carModes = new Set(["parked","traffic","skidding","rejoining","boarding","player","coasting","wreck","patrol"]);
const flag = v => v === 0 || v === 1;
function actorValues(group, r) {
  if (!between(r[0],-1010,1010) || !between(r[1],-200,1000) || !between(r[2],-910,1020)
      || !between(r[4],0,group === "cars" ? 600 : 100)) return false;
  switch (group) {
  case "people":
    return flag(r[6]) && between(r[7],0,30) && between(r[8],0,1) && between(r[9],-1,1)
      && between(r[10],0,30) && between(r[11],0,2) && between(r[12],0,30) && between(r[13],0,2) && between(r[14],-4,4);
  case "birds":
    // Route stations can start before zero and the rest timer can cross zero on wake-up.
    return birdModes.has(r[6]) && flag(r[7]) && flag(r[8]) && between(r[9],-2,2) && between(r[10],0,2)
      && between(r[11],0,1) && between(r[12],0,1) && between(r[13],-1,30);
  case "cars":
    return between(r[6],-100,100) && carModes.has(r[7]) && flag(r[8]) && between(r[9],0,1)
      && Number.isInteger(r[10]) && between(r[10],0,10) && between(r[11],0,60);
  }
}
function worldFrame(frame) {
  if (!record(frame) || !Array.isArray(frame.pond) || frame.pond.length !== 6) return null;
  const simple = v => Number.isFinite(v) && Math.abs(v) <= 1e8;
  const label = v => typeof v === "string" && v.length <= 48;
  for (const [key, [cap, size, tag]] of Object.entries(groups)) {
    const rows = frame[key];
    if (!Array.isArray(rows) || rows.length > cap) return null;
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== size || !row.every((v, i) => i === tag ? label(v) : simple(v))
          || !actorValues(key,row)) return null;
    }
  }
  if (!frame.pond.every((v, i) => i === 1 ? label(v) : simple(v))
      || !between(frame.pond[0],0,30) || !between(frame.pond[2],0,100) || !between(frame.pond[3],0,100)
      || !flag(frame.pond[4]) || !flag(frame.pond[5])) return null;
  const world = { people: frame.people, birds: frame.birds, cars: frame.cars, pond: frame.pond };
  if (frame.birdAlerts !== undefined) {
    if (!Array.isArray(frame.birdAlerts) || frame.birdAlerts.length > 32) return null;
    const districts = new Set();
    for (const alert of frame.birdAlerts) {
      if (!Array.isArray(alert) || alert.length !== 3) return null;
      const [district, remaining, player] = alert;
      if (!Number.isInteger(district) || !between(district,1,32) || districts.has(district)
          || !between(remaining,0,18) || !label(player)) return null;
      districts.add(district);
    }
    world.birdAlerts = frame.birdAlerts;
  }
  return world;
}

function canStrike(a, b, now) {
  if (!a?.pose || !b?.pose || !a.hp || !b.hp || a.pose.vehicle || b.pose.vehicle) return false;
  // An idle defender can stay at the same position without sending poses.
  if (now - a.poseTime > 2500) return false;
  const dx = b.pose.x - a.pose.x, dz = b.pose.z - a.pose.z, distance = Math.hypot(dx, dz);
  const towards = dx * Math.sin(a.pose.yaw) + dz * Math.cos(a.pose.yaw);
  return distance <= 1.85 && Math.abs(a.pose.y - b.pose.y) <= 1.7 && (distance <= .15 || towards >= .38 * distance);
}

// Only the elected host advances the shared campus simulation. The room owns
// membership, vehicle reservations and human-vs-human hits across host changes.
export class Room {
  constructor() {
    this.peers = new Map();
    this.tokens = new Map();
    this.host = null;
    this.world = null;
    this.claims = new Map();
  }
  broadcast(message, except = null) {
    for (const p of this.peers.values()) if (p !== except) p.send(message);
  }
  players() {
    return [...this.peers.values()].filter(p => p.pose).map(p => ({ ...p.pose, id: p.id, name: p.name, hp: p.hp }));
  }
  state() {
    return { t: "state", players: this.players(), host: this.host, claims: Object.fromEntries(this.claims) };
  }
  join(send, name, resume, now, supersede) {
    this.prune(now);
    let p = this.tokens.get(resume);
    if (this.peers.size >= capacity && !p?.send) return null;
    if (p?.send) {
      // TCP can leave an old mobile socket half-open after the browser reconnects.
      // Transfer its identity before the next heartbeat can expel the new connection.
      p.supersede?.(); this.release(p); p.pose = null;
      this.tokens.delete(p.token); p.token = randomUUID(); this.tokens.set(p.token,p);
    }
    if (!p) {
      p = { id: randomUUID(), token: randomUUID(), hp: 100, pose: null, poseTime: 0, nextSwing: 0 };
      this.tokens.set(p.token, p);
    }
    p.name = Array.from((name || "").replace(/[\p{C}]/gu, "").trim()).slice(0, 20).join("") || "학생";
    p.send = send; p.supersede = supersede;
    p.swingUntil = 0;
    p.lastWorldTime = -Infinity;
    p.claim = null;
    p.crashes = new Map();
    p.hiddenSince = null;
    this.peers.set(p.id, p);
    this.host ??= p.id;
    send({ ...this.state(), t: "welcome", id: p.id, token: p.token, hp: p.hp, world: this.world });
    this.broadcast(this.state(), p);
    return p;
  }
  leave(p, now) {
    if (!this.peers.delete(p.id)) return;
    // Finalize the departing driver's car in the cached world before handing
    // it to a successor (including a later arrival in an otherwise empty room).
    this.release(p);
    if (this.host === p.id) {
      const next = this.peers.values().next().value;
      this.host = next?.id ?? null;
      if (next && this.world) next.send({ t: "world", world: this.world });
    }
    p.send = null; p.supersede = null;
    p.pose = null;
    p.until = now + resumeWindow;
    this.broadcast(this.state());
  }
  prune(now) {
    for (const [token, p] of this.tokens) if (!p.send && p.until <= now) this.tokens.delete(token);
  }
  tick(now) {
    this.prune(now);
    for (const p of this.peers.values()) {
      if (p.respawnRequested && now >= p.respawnAt) {
        p.hp = 100; p.respawnRequested = false; p.pose = null;
        this.broadcast({ t: "health", id: p.id, hp: p.hp });
      }
    }
    const current = this.peers.get(this.host);
    if (current?.hiddenSince != null && now - current.hiddenSince >= 1000) {
      const next = [...this.peers.values()].find(p => p.hiddenSince === null);
      if (next) {
        if (this.world) next.send({ t: "world", world: this.world });
        this.host = next.id;
      }
    }
    if (this.peers.size > 1) this.broadcast(this.state());
  }
  release(p, final) {
    const id = p.claim;
    if (!id) return;
    this.claims.delete(id);
    p.claim = null;
    const last = final || p.lastCar;
    const row = this.world?.cars[Number(id.slice(4))];
    if (row && (last || row[7] === "boarding" || row[7] === "player")) {
      if (last) {
        // World rows use mesh height, while player pose uses the road contact height.
        row[0] = last.x; row[1] = last.y + .035; row[2] = last.z; row[3] = last.yaw;
        if (last.vehicleHp != null) row[4] = last.vehicleHp;
      }
      row[6] = 0; row[7] = row[4] ? "parked" : "wreck"; row[8] = row[9] = 0;
    }
    if (last) this.peers.get(this.host)?.send({ t: "released", id: p.id, vehicleId: id, pose: last });
    p.lastCar = null;
    if (p.pose) Object.assign(p.pose, { vehicle: null, vehicleId: null, vehicleHp: null });
    this.broadcast({ t: "claims", claims: Object.fromEntries(this.claims) });
  }
  damage(p, amount, now, attacker = null) {
    if (!p || !p.hp || !Number.isInteger(amount) || amount < 1 || amount > 100) return;
    p.hp = Math.max(0, p.hp - amount);
    if (!p.hp) {
      p.respawnAt = now + 2600; p.respawnRequested = false; p.swingUntil = 0;
      this.release(p);
    }
    if (attacker) this.broadcast({ t: "hit", from: attacker.id, to: p.id, hp: p.hp });
    else this.broadcast({ t: "health", id: p.id, hp: p.hp });
  }
  message(p, m, now) {
    if (!record(m)) return;
    switch (m.t) {
    case "visible":
      if (m.value === true) p.hiddenSince = null;
      else if (m.value === false) p.hiddenSince ??= now;
      break;
    case "pose": {
      const pose = transform(m);
      if (!pose) return;
      const kind = types.has(m.vehicle) ? m.vehicle : null;
      if (kind && m.vehicleId != null && m.vehicleId !== p.claim) return;
      Object.assign(pose, { vehicle: kind, vehicleId: kind ? m.vehicleId ?? null : null, vehicleHp: kind ? vehicleHp(m.vehicleHp) : null });
      p.pose = pose; p.poseTime = now;
      if (pose.vehicleId) p.lastCar = { ...pose };
      break;
    }
    case "swing":
      if (!p.pose || !p.hp || p.pose.vehicle || now < p.nextSwing) return;
      p.nextSwing = now + 430; p.swingUntil = now + 650;
      this.broadcast({ t: "swing", id: p.id }, p);
      break;
    case "punch": {
      if (!p.swingUntil || now > p.swingUntil) return;
      p.swingUntil = 0;
      const target = this.peers.get(m.to);
      if (target !== p && canStrike(p, target, now)) this.damage(target, 22, now, p);
      break;
    }
    case "hurt":
      this.damage(p, m.amount, now);
      break;
    case "hurtPeer":
      if (p.id === this.host) this.damage(this.peers.get(m.to), m.amount, now);
      break;
    case "hurtCar": {
      const driver = this.peers.get(m.to);
      if (p.id === this.host && driver?.claim && Number.isInteger(m.amount) && between(m.amount, 1, 600))
        driver.send({ t: "carHit", amount: m.amount, vehicleId: driver.claim });
      break;
    }
    case "carImpact": {
      const driver = this.peers.get(m.to), kick = m.impact;
      if (p.id !== this.host || !carId(m.vehicleId) || driver?.claim !== m.vehicleId || !record(kick)) return;
      const {vx, vz, vy, spin} = kick;
      if ([vx,vz,vy].every(n => between(n,-100,100)) && between(spin,-60,60))
        driver.send({t:"carImpact", vehicleId:m.vehicleId, impact:{vx,vz,vy,spin}});
      break;
    }
    case "respawn":
      if (!p.hp) p.respawnRequested = true;
      break;
    case "claim": {
      if (!carId(m.vehicleId)) return;
      const owner = this.claims.get(m.vehicleId);
      const exists = !this.world || Number(m.vehicleId.slice(4)) < this.world.cars.length;
      const ok = exists && !!p.hp && (!p.claim || p.claim === m.vehicleId) && (!owner || owner === p.id);
      if (ok) { this.claims.set(m.vehicleId, p.id); p.claim = m.vehicleId; }
      p.send({ t: "claim", vehicleId: m.vehicleId, ok, owner: this.claims.get(m.vehicleId) ?? null });
      if (ok && !owner) this.broadcast({ t: "claims", claims: Object.fromEntries(this.claims) });
      break;
    }
    case "release":
      if (m.vehicleId === p.claim) {
        const final = record(m.pose) && transform(m.pose);
        if (final) final.vehicleHp = vehicleHp(m.pose.vehicleHp) ?? p.lastCar?.vehicleHp ?? null;
        this.release(p, final);
      }
      break;
    case "world": {
      if (p.id !== this.host || now - p.lastWorldTime < 55) return;
      const world = worldFrame(m.world);
      if (!world || this.world && Object.keys(groups).some(key => world[key].length !== this.world[key].length)) return;
      p.lastWorldTime = now;
      this.world = world;
      this.broadcast({ t: "world", world }, p);
      break;
    }
    case "action": {
      if (p.id === this.host || !p.hp || !record(m.action)) return;
      const { kind, group, i } = m.action;
      if (kind === "crash") {
        const {other, speed} = m.action;
        if (!Number.isInteger(i) || !Number.isInteger(other) || i === other || p.claim !== "car-" + i
            || p.pose?.vehicleId !== p.claim || !between(speed,-55,55)) return;
        const target = this.world?.cars[other];
        if (!target || !this.world.cars[i]) return;
        const driver = this.peers.get(this.claims.get("car-" + other));
        const x = driver?.lastCar?.x ?? target[0], z = driver?.lastCar?.z ?? target[2];
        if (Math.hypot(p.pose.x-x,p.pose.z-z) > 18 || now-(p.crashes.get(other) ?? -Infinity) < 350) return;
        p.crashes.set(other,now);
        this.peers.get(this.host)?.send({t:"action", from:p.id, action:{kind,i,other,speed}});
        break;
      }
      if (p.pose?.vehicle || !p.swingUntil || now > p.swingUntil) return;
      if (kind !== "punch" || typeof group !== "string" || !Object.hasOwn(groups, group) || !Number.isInteger(i)
          || i < 0 || i >= (this.world?.[group]?.length ?? 0)) return;
      p.swingUntil = 0;
      this.peers.get(this.host)?.send({ t: "action", from: p.id, action: { kind, group, i } });
      break;
    }
    case "contact": {
      if (p.id !== this.host || p.id === m.to || typeof m.group !== "string" || !Object.hasOwn(groups,m.group)) return;
      const {group,i,hp,kind,kmh} = m;
      if (!Number.isInteger(i) || i < 0 || i >= (this.world?.[group]?.length ?? 0)
          || !Number.isInteger(hp) || !between(hp,0,group === "cars" ? 600 : 100)) return;
      const notice = {t:"contact", group,i,hp,kind};
      if (kind === "road" && group === "people" && between(kmh,0,360)) notice.kmh = kmh;
      else if (kind !== "punch") return;
      this.peers.get(m.to)?.send(notice);
      break;
    }
    case "win":
    case "yield":
      if (p.id === this.host && p.id !== m.to) this.peers.get(m.to)?.send({ t: m.t });
      break;
    }
  }
}
