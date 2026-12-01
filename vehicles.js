/* Campus traffic on connected campus.json road geometry. Coordinates and dimensions in metres. */
(() => {
  "use strict";
  const K = window.KRPG;
  const L = window.I18N.L;
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
  const towards = (a, b, step) => a + clamp(b - a, -step, step);
  const specs = {
    compact: { name: ["경차", "Hatchback"], width: 1.60, length: 3.60, height: 1.55, paint: "#df7440", max: 19, accel: 4.8 },
    sedan:   { name: ["세단", "Sedan"], width: 1.78, length: 4.63, height: 1.46, paint: "#4486ab", max: 24, accel: 5.3 },
    suv:     { name: ["SUV", "SUV"], width: 1.92, length: 4.72, height: 1.83, paint: "#84996f", max: 21, accel: 4.4 },
    shuttle: { name: ["순환 셔틀", "Campus shuttle"], width: 2.45, length: 9.50, height: 3.15, paint: "#17629e", max: 15, accel: 2.8 }
  };

  // Route junctions include interior nodes of longer OSM ways. Join full road
  // polylines between them so vehicles follow the same curves as the asphalt.
  function makeRoute(roads) {
    const junctions = [[-117.7,-81],[110.4,230.8],[136.9,284.3],[150.3,310.9],
      [218.8,425.1],[227.7,419.3],[408.4,343.8],[336.6,101],[197.3,-35.9],
      [194.4,-78.4],[25.9,-179.6],[-108.5,-92.5],[-117.7,-81]];
    const streets = roads.filter(r => r.t === "unclassified");
    const center = [];
    for (let i = 1; i < junctions.length; i++) {
      const [a,b] = junctions.slice(i - 1,i + 1);
      const matches = (point, node) => point[0] === node[0] && point[1] === node[1];
      const street = streets.find(r => r.p.some(p => matches(p,a)) && r.p.some(p => matches(p,b)));
      if (!street) throw new Error("Campus vehicle route is disconnected at " + a);
      const from = street.p.findIndex(p => matches(p,a)), to = street.p.findIndex(p => matches(p,b));
      for (let j = from; j !== to; j += Math.sign(to - from)) center.push(street.p[j]);
    }
    const count = center.length;
    const unit = (a,b) => {
      const dx = b[0]-a[0], dz = b[1]-a[1], len = Math.hypot(dx,dz);
      return [dx/len,dz/len];
    };
    const lane = center.map((p,i) => {
      const incoming = unit(center[(i+count-1)%count],p), outgoing = unit(p,center[(i+1)%count]);
      const nx = -incoming[1]-outgoing[1], nz = incoming[0]+outgoing[0];
      const scale = 1.55 / Math.max(1.2,Math.hypot(nx,nz));
      return [p[0]+nx*scale,p[1]+nz*scale];
    });
    const points = [];
    for (let i = 0; i < count; i++) {
      const p = lane[i], prev = lane[(i+count-1)%count], next = lane[(i+1)%count];
      const radius = Math.min(5, Math.hypot(p[0]-prev[0],p[1]-prev[1])*.42, Math.hypot(p[0]-next[0],p[1]-next[1])*.42);
      const before = unit(p,prev), after = unit(p,next);
      for (let j = 0; j <= 4; j++) {
        const t = j/4, u = 1-t;
        points.push([p[0]+radius*(u*u*before[0]+t*t*after[0]),p[1]+radius*(u*u*before[1]+t*t*after[1])]);
      }
    }
    points.push(points[0]);
    const distances = [0];
    for (let i = 1; i < points.length; i++) distances.push(distances[i-1] + Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
    const length = distances[distances.length-1];
    function at(offset) {
      const s = ((offset % length) + length) % length;
      let lo = 0, hi = distances.length-1;
      while (lo+1 < hi) {
        const mid = (lo+hi) >>> 1;
        if (distances[mid] <= s) lo = mid; else hi = mid;
      }
      const a = points[lo], b = points[hi], f = (s-distances[lo])/(distances[hi]-distances[lo]);
      return { x:a[0]+(b[0]-a[0])*f, z:a[1]+(b[1]-a[1])*f };
    }
    function nearest(x,z) {
      let bestS = 0, minimum = Infinity;
      for (let i = 1; i < points.length; i++) {
        const a = points[i-1], b = points[i], dx = b[0]-a[0], dz = b[1]-a[1];
        const t = clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz),0,1);
        const distance = Math.hypot(a[0]+dx*t-x,a[1]+dz*t-z);
        if (distance < minimum) { minimum = distance; bestS = distances[i-1]+t*(distances[i]-distances[i-1]); }
      }
      return bestS;
    }
    return { length, at, nearest };
  }

  // Batch the bodywork, wheels, seats, trim and pillars into one static mesh per
  // vehicle. Glazing is separate so the seated driver remains visible through it.
  function makeModel(T, type, spec) {
    const group = new T.Group(), parts = [], normals = [], colors = [], panes = [];
    const paint = spec.paint, w = spec.width, l = spec.length, h = spec.height;
    const bus = type === "shuttle", suv = type === "suv";
    const tire = "#25282b", trim = "#363e46", ivory = "#e6e8df";
    const mat = new T.MeshStandardMaterial({ vertexColors:true, roughness:.72 });
    function append(geo,color) {
      const pos = geo.getAttribute("position"), norm = geo.getAttribute("normal"), index = geo.index;
      const c = new T.Color(color);
      for (let i = 0; i < (index ? index.count : pos.count); i++) {
        const j = index ? index.getX(i) : i;
        parts.push(pos.getX(j),pos.getY(j),pos.getZ(j));
        normals.push(norm.getX(j),norm.getY(j),norm.getZ(j));
        colors.push(c.r,c.g,c.b);
      }
      geo.dispose();
    }
    function box(x,y,z,width,height,length,color) {
      append(new T.BoxGeometry(width,height,length).translate(x,y,z),color);
    }
    function pillar(a,b,size,color) {
      const start = new T.Vector3(...a), end = new T.Vector3(...b);
      const direction = end.clone().sub(start), mid = start.addScaledVector(direction,.5);
      const geo = new T.BoxGeometry(size,direction.length(),size);
      geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),direction.normalize()));
      append(geo.translate(mid.x,mid.y,mid.z),color);
    }
    function pane(a,b,c,d) { panes.push(...a,...b,...c,...a,...c,...d); }
    const wheel = bus ? .47 : suv ? .39 : .32;
    const belt = bus ? 1.30 : suv ? 1.04 : .87;
    const bottom = wheel*.78, half = w*.47, roofW = bus ? half : half*.84;
    const rear = bus ? -l*.48 : type === "sedan" ? -l*.30 : -l*.43;
    const front = bus ? l*.48 : type === "compact" ? l*.30 : l*.24;
    const rearTop = rear + (bus ? .09 : type === "sedan" ? .56 : .15);
    const frontTop = front - (bus ? .14 : .52);
    const roofHeight = bus ? .34 : .10;
    const roofY = h-roofHeight;
    box(0,(bottom+belt)/2,0,w,belt-bottom,l, bus ? ivory : paint);
    box(0,bottom+.075,0,w+.02,.15,l*.96, bus ? paint : trim);
    box(0,roofY+roofHeight/2,(frontTop+rearTop)/2,2*roofW+.08,roofHeight,frontTop-rearTop+.10,bus ? ivory : paint);
    box(0,belt+.035,(front+rear)/2,w*.89,.07,front-rear,trim);
    for (const side of [-1,1]) {
      const a = [side*half,belt,rear], b = [side*half,belt,front];
      const c = [side*roofW,roofY,frontTop], d = [side*roofW,roofY,rearTop];
      pane(a,b,c,d);
      pillar(a,d,bus ? .11 : .085,paint);
      pillar(b,c,bus ? .12 : .09,paint);
      const n = bus ? 8 : 2;
      for (let j=1; j<n; j++) {
        const t=j/n;
        pillar([side*half,belt,rear+(front-rear)*t],[side*roofW,roofY,rearTop+(frontTop-rearTop)*t],bus ? .08 : .105,trim);
      }
      box(side*w*.50,belt-.08,0,.035,bus ? .13 : .035,l*.96,bus ? paint : "#bbc1c1");
      if (bus) {
        for (const z of [-3.7,-2.7,-1.7,-.7,.3,1.3,2.3]) {
          box(side*w*.29,belt+.19,z,.60,.62,.16,"#52687d");
          box(side*w*.29,belt-.09,z+.16,.60,.13,.45,"#657c90");
        }
        box(side*w*.25,roofY-.16,0,.045,.045,7.3,"#deaf43");
        if (side === -1) {
          // The passenger door is between the front axle and the nose.
          box(-w*.508,.82,3.72,.045,1.12,1.16,"#253947");
          for (const z of [3.14,3.72,4.30]) box(-w*.514,1.47,z,.045,2.30,.055,trim);
          for (const z of [3.23,4.21]) box(-w*.395,1.91,z,.045,1.48,.045,"#dfb24b");
        }
        for (let i=0; i<4; i++) box(side*w*.503,.63+i*.09,-3.86,.03,.033,.94,trim);
      } else {
        box(side*w*.508,belt-.12,-.12,.04,.045,.21,trim);
      }
      box(side*(half+.13),belt+(bus ? .71 : .12),front-.14,.22,bus ? .32 : .13,.19,trim);
      for (const z of [-l*.32,l*(bus ? .24 : .32)]) {
        const x = side*(w/2-.10);
        append(new T.CylinderGeometry(wheel,wheel,.25,14).rotateZ(Math.PI/2).translate(x,wheel,z),tire);
        append(new T.CylinderGeometry(wheel*.56,wheel*.56,.045,12).rotateZ(Math.PI/2).translate(x+side*.13,wheel,z),"#aeb4b6");
      }
      box(side*w*.33,belt-.17,l/2+.018,w*.23,bus ? .17 : .11,.045,"#fff4ce");
      box(side*w*.35,belt-.18,-l/2-.018,w*.20,.14,.045,"#a62c30");
    }
    for (const [z,top] of [[rear,rearTop],[front,frontTop]]) {
      pane([-half,belt,z],[half,belt,z],[roofW,roofY,top],[-roofW,roofY,top]);
    }
    box(0,belt-.27,l/2+.02,w*.35,.105,.04,trim);
    for (const end of [-1,1]) box(0,bottom+.11,end*(l/2+.027),.43,.105,.035,"#e7e9e8");
    const driverX = w*(bus ? .27 : .23), driverZ = front-(bus ? .64 : .52);
    for (const side of [-1,1]) box(side*driverX,belt+.07,driverZ-.18,w*.32,.45,.18,"#485059");
    if (suv) for (const side of [-1,1]) box(side*w*.32,h+.045,-.32,.075,.10,1.48,trim);
    if (bus) {
      box(0,h+.12,-.8,1.5,.25,2.5,"#b2b7bd");
      function label(text,width,height,ink,paper) {
        const sign = document.createElement("canvas"); sign.width=512; sign.height=80;
        const ctx = sign.getContext("2d");
        if (paper) { ctx.fillStyle=paper; ctx.fillRect(0,0,512,80); }
        ctx.fillStyle=ink; ctx.textAlign="center"; ctx.textBaseline="middle"; ctx.font="bold 54px sans-serif";
        ctx.fillText(text,256,43);
        const texture=new T.CanvasTexture(sign); texture.colorSpace=T.SRGBColorSpace;
        return new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map:texture,transparent:!paper}));
      }
      const display=label(L("KAIST  순환셔틀","KAIST  SHUTTLE"),w*.81,.30,"#ffd86c","#142323");
      display.position.set(0,roofY+.12,frontTop+.063); group.add(display);
      const brand=label(L("KAIST  캠퍼스 셔틀","KAIST  Campus Shuttle"),2.68,.40,"#164f82",null);
      for (const side of [-1,1]) {
        const decal=brand.clone();
        decal.rotation.y=side*Math.PI/2;
        decal.position.set(side*(w/2+.024),.83,-.36);
        group.add(decal);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position",new T.Float32BufferAttribute(parts,3));
    geo.setAttribute("normal",new T.Float32BufferAttribute(normals,3));
    geo.setAttribute("color",new T.Float32BufferAttribute(colors,3));
    const shell = new T.Mesh(geo,mat); shell.castShadow = true; shell.receiveShadow = true; group.add(shell);
    const glass = new T.BufferGeometry(); glass.setAttribute("position",new T.Float32BufferAttribute(panes,3));
    const glazing = new T.Mesh(glass,new T.MeshBasicMaterial({color:"#507887",transparent:true,opacity:.32,depthWrite:false,side:T.DoubleSide}));
    group.add(glazing);
    const driver = new T.Group();
    function driverPart(geo,color,x,y,z) {
      const mesh = new T.Mesh(geo,new T.MeshLambertMaterial({color}));
      mesh.position.set(x,y,z); driver.add(mesh);
    }
    const headY = bus ? 2.22 : roofY-.20;
    driverPart(new T.BoxGeometry(.36,.37,.24),"#354d6a",driverX,headY-.30,driverZ);
    driverPart(new T.SphereGeometry(.15,8,6),"#d8ae88",driverX,headY,driverZ);
    driverPart(new T.SphereGeometry(.155,8,5,0,Math.PI*2,0,Math.PI/2),"#342d2c",driverX,headY+.018,driverZ);
    driver.name = "driver"; group.add(driver);
    return group;
  }

  K.onBuilt(() => {
    const P = K.player, T = K.T;
    const route = makeRoute(K.D.r);
    const stops = ["한국과학기술원 본관","한국과학기술원 오리연못"].map(name => {
      // The map has separate POIs for each side of the street. Pick the one
      // nearest our southbound lane, including along the curved pond approach.
      const candidates = K.D.poi.filter(p => p.t === "bus_stop" && p.n === name).map(p => {
        const s = route.nearest(...p.c), point = route.at(s);
        return { name:p.n, x:p.c[0], z:p.c[1], s, gap:Math.hypot(point.x-p.c[0],point.z-p.c[1]) };
      });
      return candidates.sort((a,b) => a.gap-b.gap)[0];
    }).filter(Boolean);
    const fleet = [], models = new Map();
    const driverJacket = new T.MeshLambertMaterial({color:"#1a5fb4"});
    const startingStop = stops[0]?.s ?? 0;
    function routePose(s, length) {
      const center = route.at(s);
      const front = route.at(s + length*.36), back = route.at(s - length*.36);
      return { ...center, yaw:Math.atan2(front.x-back.x,front.z-back.z) };
    }
    function place(v) {
      const y = K.walkHeightAt(v.x,v.z);
      v.mesh.position.set(v.x,y+.035,v.z);
      v.mesh.rotation.y = v.yaw;
    }
    function spawn(type,s,parked) {
      const spec = specs[type];
      if (!models.has(type)) models.set(type,makeModel(T,type,spec));
      const mesh = models.get(type).clone();
      const v = { type, name:L(...spec.name), spec, mesh, occupant:mesh.getObjectByName("driver"), driver:true, speed:0, s,
        mode:parked ? "parked" : "traffic", wait:0, nextStop:0, ...routePose(s,spec.length) };
      if (parked) Object.assign(v,parked);
      K.scene.add(mesh); place(v); fleet.push(v); return v;
    }
    // The forecourt access road has a waiting sedan beside the initial spawn.
    spawn("sedan",0,{x:27.2,z:-19.9,yaw:2.96});
    const shuttle = spawn("shuttle",startingStop);
    shuttle.wait = 7; shuttle.nextStop = stops.length > 1 ? 1 : 0;
    spawn("compact",startingStop + 70);
    spawn("suv",startingStop + route.length*.44);
    spawn("sedan",startingStop + route.length*.74);

    function local(x,z,yaw,side,along) {
      return {x:x+Math.cos(yaw)*side+Math.sin(yaw)*along,z:z-Math.sin(yaw)*side+Math.cos(yaw)*along};
    }
    function contains(v,x,z,padding=0) {
      const dx=x-v.x, dz=z-v.z, sin=Math.sin(v.yaw), cos=Math.cos(v.yaw);
      return Math.abs(dx*cos-dz*sin) < v.spec.width/2+padding && Math.abs(dx*sin+dz*cos) < v.spec.length/2+padding;
    }
    // Separating axes of both oriented rectangles, including cross traffic.
    function intersects(v,x,z,yaw,other) {
      const dx=other.x-x, dz=other.z-z;
      if (Math.hypot(dx,dz) > (v.spec.length+other.spec.length)*.6) return false;
      const relative=yaw-other.yaw, c=Math.abs(Math.cos(relative)), s=Math.abs(Math.sin(relative));
      const aw=v.spec.width/2+.10, al=v.spec.length/2+.10, bw=other.spec.width/2+.10, bl=other.spec.length/2+.10;
      const side = angle => Math.abs(dx*Math.cos(angle)-dz*Math.sin(angle));
      const along = angle => Math.abs(dx*Math.sin(angle)+dz*Math.cos(angle));
      return side(yaw)<aw+bw*c+bl*s && along(yaw)<al+bw*s+bl*c &&
        side(other.yaw)<bw+aw*c+al*s && along(other.yaw)<bl+aw*s+al*c;
    }
    function clear(v,x,z,yaw) {
      if (fleet.some(o => o !== v && intersects(v,x,z,yaw,o))) return false;
      const halfWidth=v.spec.width*.49, halfLength=v.spec.length*.49;
      for (const along of [-halfLength,0,halfLength]) {
        for (const side of [-halfWidth,0,halfWidth]) {
          const p=local(x,z,yaw,side,along);
          if (P.blocked(p.x,p.z)) return false;
        }
      }
      return Math.abs(K.walkHeightAt(x,z)-v.mesh.position.y) < .67;
    }
    let active = null;
    function door(v,side,gap,shift=0) {
      const along = v.type === "shuttle" ? v.spec.length*.39 : v.spec.length*.09;
      return local(v.x,v.z,v.yaw,side*(v.spec.width/2+gap),along+shift);
    }
    function landing(v) {
      // Try both doors, then the rear of either side if parked against a wall.
      for (const shift of [0,-1.2,-v.spec.length*.65]) {
        for (const side of [1,-1]) {
          const p = door(v,side,.86,shift);
          if (P.blocked(p.x,p.z) || fleet.some(o => o!==v && contains(o,p.x,p.z,.36))) continue;
          if (Math.abs(K.walkHeightAt(p.x,p.z)-v.mesh.position.y) > .8) continue;
          return p;
        }
      }
      return null;
    }
    function nearest() {
      let best=null, gap=3.25;
      for (const v of fleet) {
        for (const side of [1,-1]) {
          const d = door(v,side,.28);
          const distance=Math.hypot(d.x-P.pos.x,d.z-P.pos.z);
          if (distance >= gap || Math.abs(v.mesh.position.y-P.pos.y) > 1.65) continue;
          if (P.blocked((d.x+P.pos.x)/2,(d.z+P.pos.z)/2)) continue;
          best=v; gap=distance;
        }
      }
      return best;
    }
    function syncPlayer(v) {
      P.pos.set(v.x,v.mesh.position.y-.035,v.z); P.yaw=v.yaw; P.speed=Math.abs(v.speed);
    }
    function prompt() {
      if (active) return Math.abs(active.speed)>1.1 ? L("감속 후 하차","Slow down to exit") : L("하차","Exit vehicle");
      const v=nearest();
      if (!v) return null;
      return v.driver ? L(v.name+" 빼앗기","Take "+v.name) : L(v.name+" 운전","Drive "+v.name);
    }
    function interact() {
      if (active) {
        if (Math.abs(active.speed)>1.1) { K.toast?.(L("멈춘 뒤 하차하세요.","Stop to get out.")); return true; }
        const p=landing(active);
        if (!p) { K.toast?.(L("문을 열 공간이 필요합니다.","Leave room to open a door.")); return true; }
        active.occupant.visible=false; active.mode="parked"; active.speed=0; active=null;
        P.pos.set(p.x,K.walkHeightAt(p.x,p.z),p.z); P.speed=0; return true;
      }
      const v=nearest();
      if (!v) return false;
      if (v.driver) {
        const p=landing(v);
        if (!p) { K.toast?.(L("차문이 막혀 있습니다.","The doors are blocked.")); return true; }
        const side = Math.sign((p.x-v.x)*Math.cos(v.yaw)-(p.z-v.z)*Math.sin(v.yaw));
        K.combat?.ejectDriver(p.x,p.z,v.yaw,-side);
        v.driver=false;
      }
      // Keep a seated figure visible after control passes to the player.
      v.occupant.children[0].material=driverJacket;
      v.occupant.visible=true; v.mode="player"; v.speed=0; active=v; syncPlayer(v); return true;
    }
    function drive(dt,steer,throttle,brake) {
      const v=active;
      if (!v) return;
      steer=clamp(steer,-1,1); throttle=clamp(throttle,-1,1);
      if (brake) v.speed=towards(v.speed,0,dt*15);
      else if (Math.abs(throttle)>.04) {
        const opposing = throttle*v.speed < 0;
        v.speed += throttle*(opposing ? 10 : v.spec.accel)*dt;
        v.speed = clamp(v.speed,-5.5,v.spec.max);
      } else v.speed = towards(v.speed,0,(1.4+.035*Math.abs(v.speed))*dt);
      // Bicycle steering with a bounded turn rate and small swept steps. At
      // walking speed it pivots gradually, and reversing inverts the turn.
      const distance=v.speed*dt, steps=Math.max(1,Math.ceil(Math.abs(distance)/.44));
      const curvature=Math.tan(steer*.53)/(v.spec.length*.64);
      const rotation=clamp(-distance*curvature,-1.55*dt,1.55*dt)/steps;
      for (let i=0; i<steps && v.speed; i++) {
        const facing=v.yaw+rotation*.5, yaw=v.yaw+rotation;
        const x=v.x+Math.sin(facing)*distance/steps, z=v.z+Math.cos(facing)*distance/steps;
        if (!clear(v,x,z,yaw)) { v.speed=0; break; }
        v.x=x; v.z=z; v.yaw=yaw; place(v);
      }
      syncPlayer(v);
    }
    const occupiedAt = (x,z,padding=.25) => fleet.some(v => contains(v,x,z,padding));
    K.vehicles={ fleet, shuttle, stops, get active() { return active; }, prompt, interact, drive, occupiedAt };
    K.onFrame(dt => {
      for (const v of fleet) {
        if (v.mode !== "traffic") continue;
        if (v.wait > 0) { v.wait -= dt; continue; }
        const isBus=v===shuttle;
        const stop = isBus && stops[v.nextStop];
        const remaining=stop ? (stop.s-v.s+route.length)%route.length : Infinity;
        const cruise=isBus ? 8 : 9;
        const target=Math.min(cruise,Math.sqrt(2*2.8*remaining));
        const speed=towards(v.speed,target,dt*(target<v.speed ? 3.2 : v.spec.accel));
        const gap=v.spec.length*.5+1.8+speed*.8;
        const ahead=route.at(v.s+gap);
        const occupied=fleet.some(o => o!==v && contains(o,ahead.x,ahead.z,.65));
        const onFoot=!active && Math.hypot(P.pos.x-ahead.x,P.pos.z-ahead.z)<1.55;
        const advance=Math.min(speed*dt,remaining);
        const s=(v.s+advance)%route.length, next=routePose(s,v.spec.length);
        const playerInPath=!active && contains({...v,...next},P.pos.x,P.pos.z,.4);
        if (occupied || onFoot || playerInPath || fleet.some(o => o!==v && intersects(v,next.x,next.z,next.yaw,o))) {
          v.speed=0; continue;
        }
        v.speed=speed; v.s=s; Object.assign(v,next); place(v);
        if (stop && remaining-advance < .08) {
          v.speed=0; v.s=stop.s; v.wait=5.5; v.nextStop=(v.nextStop+1)%stops.length;
        }
      }
    });
  });
})();
