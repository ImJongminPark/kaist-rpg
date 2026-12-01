/* One participant simulates the street population; drivers own the cars they occupy. */
window.KRPG.onBuilt(K => {
  const net = K.net, V = K.vehicles, W = K.waterbirds, C = K.combat;
  const people = C.pedestrians.filter(p => !p.driver), birds = W.flock, cars = V.fleet.slice();
  const groups = {people, birds, cars};
  const actors = new Map(), carKeys = new Map();
  for (const [group, list] of Object.entries(groups)) {
    list.forEach((actor, i) => {
      actors.set(actor, {group, i});
      if (group === "cars") carKeys.set("car-" + i, actor);
    });
  }
  V.networkId = v => actors.get(v)?.group === "cars" ? "car-" + actors.get(v).i : null;
  const round = v => Math.round(v * 100) / 100;
  const bool = v => v ? 1 : 0;
  const lerp = (a,b,t) => a + (b-a)*t;
  const turn = (a,b,t) => a + Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
  function census() {
    return {
      people: people.map(p => [round(p.position.x),round(p.position.y),round(p.position.z),round(p.yaw),p.hp,
        round(p.phase),p.next,round(p.prone),round(p.fall || 0),p.fallSide || 1,round(p.anger),round(p.windup),
        round(p.rest),p.netStep || 0,round(p.netJab || 0),p.challenger || ""]),
      birds: birds.map(b => [round(b.position.x),round(b.position.y),round(b.position.z),round(b.yaw),b.hp,
        round(b.station),b.mode,bool(b.swimming),bool(b.flying),round(b.pitch),round(b.hop),round(b.stride),round(b.gait),round(b.rest)]),
      cars: cars.map(v => [round(v.x),round(v.mesh.position.y),round(v.z),round(v.yaw),v.hp,round(v.s),round(v.speed),
        v.mode,bool(v.driver),round(v.doorOpen),v.nextStop || 0,round(v.wait),round(v.mesh.rotation.x),round(v.mesh.rotation.z)]),
      pond: W.roomState(), birdAlerts: W.flockAlerts()
    };
  }
  function owner(v) { return net.online && net.vehicleOwner(V.networkId(v)); }
  function replica(actor) {
    if (!net.online || !actors.has(actor)) return false;
    const driver = ownerIfCar(actor);
    return driver ? driver !== net.id : !net.isHost;
  }
  function ownerIfCar(actor) { return actors.get(actor)?.group === "cars" ? owner(actor) : null; }
  function remoteDriver(v) {
    const id = owner(v);
    return id && id !== net.id ? id : null;
  }
  function followPeer(id) {
    if (!id || id === net.id || !net.online) return null;
    return net.peers.get(id);
  }
  function nearPeer(x,z,r) {
    if (!net.isHost) return false;
    for (const peer of net.peers.values())
      if (Math.hypot(x-peer.position.x,z-peer.position.z)<r) return true;
    return false;
  }
  let previous = null, current = null, elapsed = 0;
  const period = .125;
  function apply(world, from, t) {
    W.applyRoomState(world.pond);
    W.applyFlockAlerts(world.birdAlerts || []);
    for (const [group,list] of Object.entries(groups)) {
      const rows = world[group];
      for (let i=0;i<list.length && i<rows.length;i++) {
        const a=list[i], b=rows[i], old=from?.[group]?.[i] || b;
        if (group==="cars" && (owner(a) || a===V.active || a===V.transition?.vehicle)) continue;
        const s=Math.hypot(b[0]-old[0],b[2]-old[2])>12 ? 1 : t;
        const x=lerp(old[0],b[0],s), y=lerp(old[1],b[1],s), z=lerp(old[2],b[2],s), yaw=turn(old[3],b[3],s);
        if (group==="cars") {
          const lastX=a.x,lastZ=a.z;
          a.x=x; a.z=z; a.yaw=yaw; a.mesh.position.set(x,y,z); a.mesh.rotation.set(b[12],yaw,b[13],"YXZ");
          a.impact=null; a.recoil=null;
          a.s=b[5]; a.speed=b[6]; a.mode=b[7]; a.driver=!!b[8]; a.occupant.visible=a.driver;
          a.nextStop=b[10]; a.wait=b[11]; V.setDoorOpen(a,b[9]); V.setSharedCondition(a,b[4]);
          a.mesh.visible=Math.hypot(K.player.pos.x-x,K.player.pos.z-z)<(K.mobile || K.tier==="low" ? 340 : 530);
          if (from && !net.isHost && a.mesh.visible && a.speed && Math.hypot(x-lastX,z-lastZ)<5) {
            C.hitByVehicle(a,lastX,lastZ,a.speed);
          }
        } else {
          a.position.set(x,y,z); a.yaw=yaw; a.hp=b[4];
          if (group==="people") {
            a.phase=lerp(old[5],b[5],s); a.next=b[6]; a.prone=b[7]; a.fall=b[8]; a.fallSide=b[9];
            a.anger=b[10];a.windup=b[11];a.rest=b[12];a.netStep=b[13];a.netJab=b[14];a.challenger=b[15];
          } else {
            a.station=b[5];a.mode=b[6];a.swimming=!!b[7];a.flying=!!b[8];a.pitch=b[9];a.hop=b[10];
            a.stride=(old[11]+((b[11]-old[11]+1)%1)*s)%1;a.gait=b[12];a.rest=b[13];
          }
        }
      }
    }
  }
  K.on("netWorld", world => {
    if (!world || !Object.entries(groups).every(([key,list])=>Array.isArray(world[key]) && world[key].length===list.length)) return;
    previous=current;current=world;elapsed=0;
    if (!previous) apply(world,null,1);
  });
  function releaseCar({id,vehicleId,pose}) {
    const v=carKeys.get(vehicleId);
    if (!v || v===V.active || v===V.transition?.vehicle || (owner(v) && owner(v)!==id)) return;
    if (pose) {
      v.x=pose.x; v.z=pose.z; v.yaw=pose.yaw; v.mesh.position.set(v.x,pose.y+.035,v.z);v.mesh.rotation.y=v.yaw;
      if (Number.isFinite(pose.vehicleHp)) V.setSharedCondition(v,pose.vehicleHp);
    }
    v.driver=false; v.speed=0; v.mode=v.hp?"parked":"wreck";v.occupant.visible=false;
  }
  K.on("netRelease", releaseCar);
  K.on("netCarHit", ({amount,vehicleId})=>{
    const v=carKeys.get(vehicleId);
    if (v && owner(v)===net.id) V.hurtSharedCar(v,amount);
  });
  K.on("netCarImpact", ({impact,vehicleId})=>{
    const v=carKeys.get(vehicleId);
    if (v && owner(v)===net.id && v.hp) {
      v.impact={...impact,height:v.impact?.height || 0,pitch:.2,roll:.1,resume:v.mode};
      v.speed=Math.hypot(impact.vx,impact.vz);
    }
  });
  function reportCrash(v,other,speed) {
    if (!net.online || net.isHost || owner(v)!==net.id || !V.networkId(other)) return false;
    return net.sendAction({kind:"crash",i:actors.get(v).i,other:actors.get(other).i,speed});
  }
  function drivePeers() {
    for (const peer of net.peers.values()) {
      const v=carKeys.get(peer.pose.vehicleId);
      if (!v || owner(v)!==peer.id) continue;
      const p=peer.position, oldX=v.x, oldZ=v.z;
      v.x=p.x; v.z=p.z; v.yaw=peer.pose.yaw; v.speed=peer.pose.speed; v.mode="player";v.driver=false;
      v.mesh.visible=true;v.mesh.position.set(v.x,p.y+.035,v.z);v.mesh.rotation.set(0,v.yaw,0,"YXZ");v.occupant.visible=true;
      if (Number.isFinite(peer.pose.vehicleHp)) V.setSharedCondition(v,peer.pose.vehicleHp);
      if (Math.hypot(v.x-oldX,v.z-oldZ)<6 && Math.abs(v.speed)>.3) C.hitByVehicle(v,oldX,oldZ,v.speed);
    }
  }
  K.on("netHost", ({isHost})=>{
    if ((isHost || !net.id) && current) {
      apply(current,null,1);
      for (const v of cars) V.resumeAmbientCar(v);
      for (const p of people) p.impact=p.pull=null;
      for (const b of birds) { b.recoil=null; b.attackPhase="approach"; b.attackTarget=null; }
    }
    previous=current=null;
  });
  K.on("netStatus", ({state})=>{
    if (state==="online") return;
    previous=current=null;
    for (const v of cars) if (v.mode==="player" && v!==V.active && v!==V.transition?.vehicle) releaseCar({vehicleId:V.networkId(v)});
  });
  function punch(target) {
    const actor=actors.get(target);
    if (!net.online || !actor) return false;
    if (net.isHost) {
      if (actor.group==="people") target.challenger=net.id;
      return false;
    }
    net.sendAction({kind:"punch",...actor});
    return true;
  }
  // The person who made contact sees the target's HP and gets the local wanted roll.
  function roadContact(v,actor,kmh) {
    const to=net.isHost && remoteDriver(v), ref=actors.get(actor);
    if (to && ref?.group==="people") net.contactPeer(to,{kind:"road",...ref,hp:actor.hp,kmh});
  }
  K.on("netContact", ({kind,group,i,hp,kmh})=>{
    const target=groups[group]?.[i];
    if (target) C.contactFeedback(target,hp,group!=="people" ? null : kind==="road" ? "pedestrian" : "assault",kmh);
  });
  const pendingCarHits=[];
  function confirmDriverHits() {
    for (let i=pendingCarHits.length-1;i>=0;i--) {
      const hit=pendingCarHits[i], car=cars[hit.i];
      if (car.hp<hit.before) {
        net.contactPeer(hit.to,{kind:"punch",group:"cars",i:hit.i,hp:car.hp});
      } else if (owner(car)===hit.driver && performance.now()<hit.expires) continue;
      pendingCarHits.splice(i,1);
    }
  }
  K.on("netHost",()=>{pendingCarHits.length=0;});
  K.on("netAction", ({from,action})=>{
    if (!net.isHost) return;
    if (action.kind==="crash") {
      const v=cars[action.i], other=cars[action.other];
      if (v && other && v!==other && owner(v)===from) V.reportedCrash(v,other,action.speed);
      return;
    }
    if (action.kind!=="punch") return;
    const target=groups[action.group]?.[action.i], attacker=net.peers.get(from);
    if (!target?.hp || !attacker?.hp || attacker.pose.vehicle) return;
    const at=attacker.position, car=action.group==="cars";
    const point=car ? V.bodyPoint(target,new K.T.Vector3(at.x,at.y+1.12,at.z)) : target.position;
    const dx=point.x-at.x,dz=point.z-at.z,dist=Math.hypot(dx,dz);
    if (dist>2.15 || Math.abs(point.y-at.y)>1.9 || K.buildingAt((at.x+point.x)/2,(at.z+point.z)/2,true)) return;
    if (car) {
      const driver=remoteDriver(target), before=target.hp;
      if (!V.hitBody(target,point,5,.12)) return;
      if (driver) pendingCarHits.push({i:action.i,to:from,driver,before,expires:performance.now()+3000});
      else net.contactPeer(from,{kind:"punch",group:"cars",i:action.i,hp:target.hp});
      return;
    }
    target.challenger=from;
    if (action.group==="birds") target.onHit(22,from);
    else target.onHit(22);
    net.contactPeer(from,{kind:"punch",group:action.group,i:action.i,hp:target.hp});
    if (target.hp===0) net.rewardPeer?.(from);
  });
  let untilSend=0;
  K.onFrame(dt=>{
    if (!net.online) return;
    drivePeers();
    if (net.isHost && pendingCarHits.length) confirmDriverHits();
    if (!net.isHost) {
      elapsed+=dt;
      if (current) apply(current,previous,Math.min(1,elapsed/period));
    } else if ((untilSend-=dt)<=0) {
      untilSend=period;net.sendWorld(census());
    }
  });
  K.ambient={roadContact,reportCrash, replica, remoteDriver, nearPeer, followPeer, punch,
    carFor: id=>carKeys.get(net.peers.get(id)?.pose.vehicleId),
    hurt: (id,amount)=>followPeer(id) ? net.hurtPeer(id,amount) : C.takeDamage(amount)};
});
