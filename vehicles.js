/* Campus traffic on connected campus.json road geometry. Coordinates and dimensions in metres. */
(() => {
  "use strict";
  const K = window.KRPG;
  const L = window.I18N.L;
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
  const towards = (a, b, step) => a + clamp(b - a, -step, step);
  const carMaxHp = 300;
  const specs = {
    compact: { name: ["경차", "Hatchback"], mass: .98, width: 1.60, length: 3.60, height: 1.55, paint: "#df7440", max: 19, accel: 4.8 },
    sedan:   { name: ["세단", "Sedan"], mass: 1.48, width: 1.78, length: 4.63, height: 1.46, paint: "#4486ab", max: 32, accel: 5.3 },
    suv:     { name: ["SUV", "SUV"], mass: 1.98, width: 1.92, length: 4.72, height: 1.83, paint: "#84996f", max: 21, accel: 4.4 },
    shuttle: { name: ["OLEV 교내셔틀", "OLEV campus shuttle"], mass: 7.2, width: 2.45, length: 9.50, height: 3.15, paint: "#17629e", max: 15, accel: 2.8 }
  };

  // Route junctions include interior nodes of longer OSM ways. Join full road
  // polylines between them so vehicles follow the same curves as the asphalt.
  const eastLoop = [[-117.7,-81],[110.4,230.8],[136.9,284.3],[150.3,310.9],
      [218.8,425.1],[227.7,419.3],[408.4,343.8],[336.6,101],[197.3,-35.9],
      [194.4,-78.4],[25.9,-179.6],[-108.5,-92.5],[-117.7,-81]];
  const westLoop = [[-20.3,14.1],[-117.7,-81],[-156.4,-110.7],[-345.5,-196.6],[-507.2,-162.3],
    [-230,571.7],[-203.5,621.3],[-149,700.1],[-140.5,713.3],[-25.5,618.8],[218.8,425.1],
    [227.7,419.3],[150.3,310.9],[136.9,284.3],[110.4,230.8],[-20.3,14.1]];
  // University Road 291ma-gil and 291ra-gil link the dorms, design district and auditorium.
  const northLoop = [[-191.8,-382.7],[-92.4,-496.8],[3.7,-496.1],[223.9,-495.4],[273,-495.3],
    [296.4,-482.4],[312.7,-465.5],[393.9,-381.9],[255.5,-275.8],[170.7,-275.8],[133.1,-260.4],
    [98.1,-232.2],[25.9,-179.6],[-108.5,-92.5],[-117.7,-81],[-156.4,-110.7],[-397.4,-250.7],
    [-419.2,-383.9],[-191.8,-382.7]];
  // Local streets around N26/N28, the clinic's one-way entrance and the W1 engineering district.
  const researchLoop = [[9.6,-636.1],[179.6,-624.3],[179.2,-559.5],[39.8,-558.4],[8.8,-561.1],[9.6,-636.1]];
  const clinicLoop = [[472.6,9.3],[623,-88.6],[759.7,59.4],[759.4,62.9],[641.2,139.5],
    [608.2,95.1],[550.6,127.9],[472.6,9.3]];
  const southwestLoop = [[-25.5,618.8],[-245.5,420.3],[-293.5,450.9],[-230,571.7],[-203.5,621.3],
    [-149,700.1],[-140.5,713.3],[-25.5,618.8]];
  const forecourtLoop = [[-20.3,14.1],[-7.6,6.4],[65.1,-41.8],[46.6,-48.6],[26.5,-16.2],
    [-7.6,6.4],[-20.3,14.1],[-61.8,-31.8],[-82.4,-8.6],[-53.7,34],[-27.4,17.5],[-20.3,14.1]];
  const taxiStand = { x:-124.3, z:[-352,-358.6], yaw:Math.PI };
  function makeRoute(id,roads,junctions) {
    // The mapped cherry-blossom road at the north cafeteria carries OLEV through a pedestrian zone.
    const streets = roads.filter(r => r.t === "unclassified" || r.t === "service" || r.t === "residential" || id === "olev" &&
      (r.t === "living_street" || r.t === "pedestrian" && r.n === "대학로291번길"));
    const center = [], insets = [];
    const localStreets=id==="research" || id==="clinic";
    for (let i = 1; i < junctions.length; i++) {
      const [a,b] = junctions.slice(i - 1,i + 1);
      const matches = (point, node) => point[0] === node[0] && point[1] === node[1];
      const street = streets.find(r => r.p.some(p => matches(p,a)) && r.p.some(p => matches(p,b)));
      if (!street) throw new Error("Campus vehicle route is disconnected at " + a);
      const serviceInset=id==="olev" || localStreets ? .65 : 1.12;
      const inset=street.t==="service" ? serviceInset : street.t==="pedestrian" ? .30 : 1.55;
      const from = street.p.findIndex(p => matches(p,a)), to = street.p.findIndex(p => matches(p,b));
      for (let j = from; j !== to; j += Math.sign(to - from)) {
        center.push(street.p[j]);
        insets.push(inset);
      }
    }
    const count = center.length;
    const unit = (a,b) => {
      const dx = b[0]-a[0], dz = b[1]-a[1], len = Math.hypot(dx,dz);
      return [dx/len,dz/len];
    };
    const lane = center.map((p,i) => {
      const incoming = unit(center[(i+count-1)%count],p), outgoing = unit(p,center[(i+1)%count]);
      const nx = -incoming[1]-outgoing[1], nz = incoming[0]+outgoing[0];
      // The two carriageways fan apart at the pond junction. Long buses need
      // to track their marked outer lanes through this bend.
      const pondLane = .9*clamp(1-Math.hypot(p[0]-150.3,p[1]-310.9)/50,0,1);
      const scale = (insets[i]+pondLane) / Math.max(1.2,Math.hypot(nx,nz));
      return [p[0]+nx*scale,p[1]+nz*scale];
    });
    const points = [];
    for (let i = 0; i < count; i++) {
      const p = lane[i], prev = lane[(i+count-1)%count], next = lane[(i+1)%count];
      const radius = Math.min(localStreets ? 3 : 5, Math.hypot(p[0]-prev[0],p[1]-prev[1])*.42, Math.hypot(p[0]-next[0],p[1]-next[1])*.42);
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
    return { id, length, at, nearest };
  }

  // Batch the shell and interior. The four moving wheels share a separate draw.
  function makeModel(T, type, spec) {
    const group = new T.Group();
    const buffers = () => ({ parts:[], normals:[], colors:[], panes:[] });
    const body = buffers();
    let batch = body;
    const paint = spec.paint, w = spec.width, l = spec.length, h = spec.height;
    const bus = type === "shuttle", suv = type === "suv";
    const tire = "#25282b", trim = "#363e46", ivory = "#e6e8df";
    const mat = new T.MeshStandardMaterial({ vertexColors:true, roughness:.72 });
    const glassMaterial = new T.MeshBasicMaterial({color:"#507887",transparent:true,opacity:.32,depthWrite:false,side:T.DoubleSide});
    function solidGeometry(batch) {
      const geo = new T.BufferGeometry();
      geo.setAttribute("position",new T.Float32BufferAttribute(batch.parts,3));
      geo.setAttribute("normal",new T.Float32BufferAttribute(batch.normals,3));
      geo.setAttribute("color",new T.Float32BufferAttribute(batch.colors,3));
      return geo;
    }
    function finish(batch,parent,originX=0,originZ=0) {
      const geo = solidGeometry(batch).translate(-originX,0,-originZ);
      const shell = new T.Mesh(geo,mat);
      if (parent===group) shell.name="bodywork";
      shell.castShadow = true; shell.receiveShadow = true; parent.add(shell);
      const glass = new T.BufferGeometry();
      glass.setAttribute("position",new T.Float32BufferAttribute(batch.panes,3));
      glass.translate(-originX,0,-originZ);
      const panes=new T.Mesh(glass,glassMaterial);
      if (parent===group) panes.name="windows";
      parent.add(panes);
    }
    function append(geo,color) {
      const {parts,normals,colors} = batch;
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
    function pane(a,b,c,d) { batch.panes.push(...a,...b,...c,...a,...c,...d); }
    const wheel = bus ? .47 : suv ? .39 : .32;
    const belt = bus ? 1.30 : suv ? 1.04 : .87;
    const bottom = wheel*.78, half = w*.47, roofW = bus ? half : half*.84;
    const rear = bus ? -l*.48 : type === "sedan" ? -l*.30 : -l*.43;
    const front = bus ? l*.48 : type === "compact" ? l*.30 : l*.24;
    const rearTop = rear + (bus ? .09 : type === "sedan" ? .56 : .15);
    const frontTop = front - (bus ? .14 : .52);
    const roofHeight = bus ? .34 : .10;
    const roofY = h-roofHeight;
    group.userData.panels={bottom,belt,half,roofW,rear,front,rearTop,frontTop,roofY};
    const doorSide = bus ? -1 : 1;
    const doorRear = bus ? 3.14 : (rear+front)/2;
    const doorFront = bus ? 4.30 : front;
    const doorLength = doorFront-doorRear;
    const lowerColor = bus ? ivory : paint;
    const floorY = bottom+.16;
    function lowerPanel(x,width,z1,z2,color) {
      box(x,(floorY+belt)/2,(z1+z2)/2,width,belt-floorY,z2-z1,color);
    }
    // Two pairs of linked panels fold from their centre seam into the front stepwell.
    // Both outer pivots are fixed to the jambs; the centre tips track the side of the bus.
    function foldingEntrance(parent,panelX) {
      const span=doorLength/4, top=roofY-.045, low=.32, bottomRail=.63;
      for (const direction of [1,-1]) {
        const rearLeaf=direction===1, end=rearLeaf ? "rear" : "front";
        const jambZ=rearLeaf ? doorRear : doorFront;
        const jamb=new T.Group(), fold=new T.Group();
        jamb.name="door-"+end+"-jamb"; fold.name="door-"+end+"-fold";
        jamb.position.set(panelX-parent.position.x,0,jambZ-parent.position.z);
        jamb.userData.openYaw=direction*81*Math.PI/180;
        fold.position.z=direction*span;
        parent.add(jamb); jamb.add(fold);
        for (const [i,leaf] of [jamb,fold].entries()) {
          const z=jambZ+direction*i*span, next=z+direction*span, mid=(z+next)/2;
          batch=buffers();
          // Inset rails keep adjacent frames and the folded glass from intersecting.
          const edge=.0125, frame=.025, depth=.044, crossbar=1.33;
          box(panelX,(low+bottomRail)/2,mid,depth,bottomRail-low,span-.006,"#293943");
          box(panelX,top-.027,mid,depth,.054,span-.006,trim);
          for (const stile of [z+direction*edge,next-direction*edge])
            box(panelX,(low+top)/2,stile,depth,top-low,frame,trim);
          box(panelX,crossbar,mid,depth,.044,span-.012,trim);
          for (const [y0,y1] of [[bottomRail,crossbar-.022],[crossbar+.022,top-.054]]) {
            const z0=z+direction*frame, z1=next-direction*frame;
            pane([panelX,y0,z0],[panelX,y0,z1],[panelX,y1,z1],[panelX,y1,z0]);
          }
          if (i===1) box(panelX,(low+top)/2,next-direction*.008,.050,top-low,.012,"#141b21");
          finish(batch,leaf,panelX,z);
        }
        batch=body;
      }
      // Fixed jambs and the header are distinct from the linked glass panels.
      for (const z of [doorRear-.022,doorFront+.022]) {
        box(panelX,(low+roofY)/2,z,.075,roofY-low,.044,trim);
      }
      box(panelX,roofY-.018,(doorRear+doorFront)/2,.09,.05,doorLength+.085,trim);
      box(panelX+.30,1.47,doorRear-.055,.039,1.54,.039,"#dfb24b");
    }
    if (bus) {
      // Lowered entrance treads meet the aisle. Leave the adjacent front seat bay clear.
      for (const [a,b] of [[-l/2,doorRear],[doorFront,l/2]])
        box(0,bottom+.08,(a+b)/2,w,.16,b-a,paint);
      const inset=.75, inner=-w/2+inset, mid=(doorRear+doorFront)/2;
      box(inset/2,bottom+.08,mid,w-inset,.16,doorLength,paint);
      const tread=inset/2;
      for (const [i,y] of [.30,.42].entries()) {
        const edge=-w/2+i*tread;
        box(edge+tread/2,y-.035,mid,tread,.07,doorLength,"#525c61");
        box(edge+.022,y+.002,mid,.045,.008,doorLength-.044,"#e3bb54");
      }
      box(inner+.022,floorY+.002,mid,.045,.008,doorLength-.044,"#e3bb54");
      lowerPanel(0,w,-l/2,-l/2+.16,ivory);
      lowerPanel(0,w,l/2-.16,l/2,ivory);
    } else {
      box(0,bottom+.08,0,w,.16,l,trim);
      lowerPanel(0,w,-l/2,rear,paint);
      lowerPanel(0,w,front,l/2,paint);
    }
    box(0,belt-.12,front-.08,w*.87,.20,.24,trim);
    box(0,roofY+roofHeight/2,(frontTop+rearTop)/2,2*roofW+.08,roofHeight,frontTop-rearTop+.10,bus ? ivory : paint);
    for (const side of [-1,1]) {
      const a = [side*half,belt,rear], b = [side*half,belt,front];
      const c = [side*roofW,roofY,frontTop], d = [side*roofW,roofY,rearTop];
      const hasDoor = side === doorSide;
      const panelStart = bus ? -l/2 : rear, panelEnd = bus ? l/2 : front;
      const panelX = side*(w/2-.045);
      if (hasDoor) {
        lowerPanel(panelX,.09,panelStart,doorRear,lowerColor);
        if (panelEnd>doorFront) lowerPanel(panelX,.09,doorFront,panelEnd,lowerColor);
        const topAt = z => bus ? z : rearTop+(frontTop-rearTop)*(z-rear)/(front-rear);
        pane(a,[side*half,belt,doorRear],[side*roofW,roofY,topAt(doorRear)],d);
        if (doorFront < front) pane([side*half,belt,doorFront],b,c,[side*roofW,roofY,topAt(doorFront)]);
        const hinge = new T.Group();
        hinge.name = "boarding-door"; hinge.position.set(side*w/2,0,doorFront);
        group.add(hinge);
        if (bus) {
          foldingEntrance(hinge,panelX);
          group.userData.doorCenterZ=(doorRear+doorFront)/2;
        } else {
          batch=buffers();
          lowerPanel(panelX,.09,doorRear,doorFront,paint);
          box(panelX,belt-.08,(doorRear+doorFront)/2,.115,.035,doorLength,"#bbc1c1");
          pane([side*half,belt,doorRear],[side*half,belt,doorFront],
            [side*roofW,roofY,topAt(doorFront)],[side*roofW,roofY,topAt(doorRear)]);
          pillar([side*half,belt,doorRear],[side*roofW,roofY,topAt(doorRear)],.05,trim);
          pillar([side*half,belt,doorFront],[side*roofW,roofY,topAt(doorFront)],.06,trim);
          box(side*w*.508,belt-.13,doorRear+.20,.055,.07,.21,trim);
          box(side*(half+.13),belt+.12,front-.14,.22,.13,.19,trim);
          finish(batch,hinge,hinge.position.x,doorFront);
          batch=body;
        }
        group.userData.doorSide=side;
        group.userData.handleZ=doorRear+.25;
        group.userData.doorLength=doorLength;
      } else {
        lowerPanel(panelX,.09,panelStart,panelEnd,lowerColor);
        pane(a,b,c,d);
      }
      pillar(a,d,bus ? .11 : .085,paint);
      pillar(b,c,bus ? .12 : .09,paint);
      const n = bus ? 8 : 2;
      for (let j=1; j<n; j++) {
        const t=j/n;
        const z=rear+(front-rear)*t;
        if (!hasDoor || z <= doorRear || z >= doorFront)
          pillar([side*half,belt,z],[side*roofW,roofY,rearTop+(frontTop-rearTop)*t],bus ? .08 : .105,trim);
      }
      for (const [start,end] of hasDoor ? [[-l*.48,doorRear],[doorFront,l*.48]] : [[-l*.48,l*.48]]) {
        if (end>start) box(side*w*.50,belt-.08,(start+end)/2,.035,bus ? .13 : .035,end-start,bus ? paint : "#bbc1c1");
      }
      if (bus) {
        for (const z of [-3.7,-2.7,-1.7,-.7,.3,1.3,2.3]) {
          box(side*w*.29,belt+.19,z,.60,.62,.16,"#52687d");
          box(side*w*.29,belt-.09,z+.16,.60,.13,.45,"#657c90");
        }
        box(side*w*.25,roofY-.16,0,.045,.045,7.3,"#deaf43");
        for (let i=0; i<4; i++) box(side*w*.503,.63+i*.09,-3.86,.03,.033,.94,trim);
      } else if (!hasDoor) box(side*w*.508,belt-.12,-.12,.04,.045,.21,trim);
      if (bus || !hasDoor) box(side*(half+.13),belt+(bus ? .71 : .12),front-.14,.22,bus ? .32 : .13,.19,trim);
      box(side*w*.33,belt-.17,l/2+.018,w*.23,bus ? .17 : .11,.045,"#fff4ce");
      box(side*w*.35,belt-.18,-l/2-.018,w*.20,.14,.045,"#a62c30");
    }
    for (const [z,top] of [[rear,rearTop],[front,frontTop]]) {
      pane([-half,belt,z],[half,belt,z],[roofW,roofY,top],[-roofW,roofY,top]);
    }
    box(0,belt-.27,l/2+.02,w*.35,.105,.04,trim);
    for (const end of [-1,1]) box(0,bottom+.11,end*(l/2+.027),.43,.105,.035,"#e7e9e8");
    const driverX = w*(bus ? .27 : .23), driverZ = front-(bus ? .64 : .52);
    const headY = bus ? 2.22 : roofY-.20;
    for (const side of bus ? [1] : [-1,1]) {
      box(side*driverX,headY-.40,driverZ-.21,.47,.45,.13,"#485059");
      box(side*driverX,headY-.70,driverZ+.02,.47,.12,.40,"#485059");
      box(side*driverX,headY-.11,driverZ-.23,.22,.16,.11,"#515b63");
    }
    if (suv) for (const side of [-1,1]) box(side*w*.32,h+.045,-.32,.075,.10,1.48,trim);
    if (spec.roofLamp) box(0,h+.07,(rearTop+frontTop)/2,.46,.15,.21,spec.roofLamp);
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
      const display=label(L("OLEV  교내셔틀","OLEV  SHUTTLE"),w*.81,.30,"#ffd86c","#142323");
      display.position.set(0,roofY+.12,frontTop+.063); group.add(display);
      const brand=label(L("KAIST  캠퍼스 셔틀","KAIST  Campus Shuttle"),2.68,.40,"#164f82",null);
      for (const side of [-1,1]) {
        const decal=brand.clone();
        decal.rotation.y=side*Math.PI/2;
        decal.position.set(side*(w/2+.024),.83,-.36);
        group.add(decal);
      }
    }
    finish(body,group);
    batch=buffers();
    append(new T.CylinderGeometry(wheel,wheel,.25,16).rotateZ(Math.PI/2),tire);
    append(new T.CylinderGeometry(wheel*.61,wheel*.61,.27,16).rotateZ(Math.PI/2),"#444c54");
    for (let i=0; i<5; i++) {
      const spoke=new T.BoxGeometry(.29,wheel*.50,wheel*.14);
      append(spoke.translate(0,wheel*.31,0).rotateX(i*2*Math.PI/5),"#c3c8ca");
    }
    append(new T.CylinderGeometry(wheel*.19,wheel*.19,.31,10).rotateZ(Math.PI/2),"#959da2");
    const wheels=new T.InstancedMesh(solidGeometry(batch),mat,4);
    wheels.name="wheels"; wheels.castShadow=true; wheels.receiveShadow=true;
    wheels.boundingSphere=new T.Sphere(new T.Vector3(0,wheel,0),Math.hypot(w/2,l*.32)+wheel+.2);
    group.add(wheels); group.userData.wheelRadius=wheel;
    const driver = new T.Group();
    function driverPart(geo,color,x,y,z) {
      const mesh = new T.Mesh(geo,new T.MeshLambertMaterial({color}));
      mesh.position.set(x,y,z); driver.add(mesh);
    }
    group.userData.seat = { x:driverX, y:headY, z:driverZ };
    driverPart(new T.CapsuleGeometry(.225,.28,4,8),"#354d6a",driverX,headY-.39,driverZ);
    driverPart(new T.SphereGeometry(.197,10,7),"#f1c9a5",driverX,headY,driverZ);
    driverPart(new T.SphereGeometry(.208,10,6,0,Math.PI*2,0,Math.PI/2),"#1d1d22",driverX,headY+.025,driverZ);
    driver.name = "driver"; group.add(driver);
    return group;
  }

  function setDoorOpen(v,fraction) {
    fraction=clamp(fraction,0,1);
    if (v.doorOpen===fraction) return;
    v.doorOpen=fraction;
    if (v.type==="shuttle") {
      for (const jamb of v.hinge.children) {
        const angle=jamb.userData.openYaw*fraction;
        jamb.rotation.y=angle;
        // The second panel rotates oppositely in world space to slide its tip along the sill.
        const fold=jamb.children.find(part=>part.isGroup);
        fold.rotation.y=-2*angle;
      }
    } else v.hinge.rotation.y=-v.mesh.userData.doorSide*1.19*fraction;
  }

  K.onBuilt(() => {
    const P = K.player, T = K.T;
    const east = makeRoute("east",K.D.r,eastLoop);
    const west = makeRoute("west",K.D.r,westLoop);
    const north = makeRoute("north",K.D.r,northLoop);
    const research = makeRoute("research",K.D.r,researchLoop);
    const clinic = makeRoute("clinic",K.D.r,clinicLoop);
    const southwest = makeRoute("southwest",K.D.r,southwestLoop);
    const forecourt = makeRoute("forecourt",K.D.r,forecourtLoop);
    const olev=K.createShuttleRoute(K.D.r,makeRoute), stops=olev.stops;
    const fleet = [], models = new Map();
    const shuttleDoorTime=.48;
    const wheelPose=new T.Object3D();
    wheelPose.rotation.order="YXZ";
    function setWheels(v) {
      const radius=v.mesh.userData.wheelRadius, length=v.spec.length;
      for (let i=0;i<4;i++) {
        const front=i>=2;
        wheelPose.position.set((i%2 ? 1 : -1)*(v.spec.width/2-.10),radius,
          length*(front ? (v.type==="shuttle" ? .24 : .32) : -.32));
        wheelPose.rotation.x=v.rollAngle;
        wheelPose.rotation.y=front ? v.steerAngle : 0;
        wheelPose.updateMatrix();
        v.wheels.setMatrixAt(i,wheelPose.matrix);
      }
      v.wheels.instanceMatrix.needsUpdate=true;
    }
    const driverJacket = new T.MeshLambertMaterial({color:"#1a5fb4"});
    function routePose(route,s,length) {
      const center = route.at(s);
      const front = route.at(s + length*.36), back = route.at(s - length*.36);
      return { ...center, yaw:Math.atan2(front.x-back.x,front.z-back.z) };
    }
    function place(v) {
      if (v.dutyShuttle && !v.impact) {
        // The long chassis spans several metres of grade at the Main Building kerb.
        const axleHeight=(side,along)=>{
          const p=local(v.x,v.z,v.yaw,side,along);
          return K.walkHeightAt(p.x,p.z);
        };
        const half=v.spec.width/2-.10, front=v.spec.length*.24, rear=-v.spec.length*.32;
        const fl=axleHeight(-half,front), fr=axleHeight(half,front);
        const rl=axleHeight(-half,rear), rr=axleHeight(half,rear);
        const frontY=(fl+fr)/2, rearY=(rl+rr)/2, wheelbase=front-rear;
        const pitch=-Math.atan2(frontY-rearY,wheelbase), roll=Math.atan2(fr+rr-fl-rl,4*half);
        v.mesh.position.set(v.x,rearY+(frontY-rearY)*(-rear/wheelbase)+.035+(v.recoil?.height || 0),v.z);
        v.mesh.rotation.set(pitch,v.yaw,roll,"YXZ"); return;
      }
      const y = K.walkHeightAt(v.x,v.z);
      v.mesh.position.set(v.x,y+.035+(v.recoil?.height || 0),v.z);
      v.mesh.rotation.y = v.yaw;
    }
    function cloneVehicleModel(type, police = false, livery = null) {
      const model = police ? "patrol" : livery ? livery.id : type;
      if (!models.has(model)) {
        const spec = specs[type];
        const mesh = makeModel(T, type, police ? {...spec, paint:"#f3f5f5"} : livery ? {...spec, ...livery} : spec);
        if (police) mesh.add(K.wanted.patrolLivery());
        models.set(model, mesh);
      }
      return models.get(model).clone();
    }
    function spawn(type,route,s,parked,police=false,livery=null) {
      const spec = specs[type], model = police ? "patrol" : livery ? livery.id : type;
      const maxHp=type==="shuttle" ? 2*carMaxHp : carMaxHp;
      const mesh = cloneVehicleModel(type, police, livery);
      mesh.rotation.order="YXZ";
      const v = { type, name:police ? L("순찰차","Patrol car") : L(...(livery?.name || spec.name)), spec, mesh, hinge:mesh.getObjectByName("boarding-door"), occupant:mesh.getObjectByName("driver"), driver:true, speed:0, s,
        hp:maxHp,maxHp,model,police,contacts:new Set(),doorOpen:0,
        mode:police ? "patrol" : parked ? "parked" : "traffic", route, wait:0, nextStop:0,
        ...(parked || routePose(route,s,spec.length)) };
      v.wheels=mesh.getObjectByName("wheels");
      v.wheels.instanceMatrix.setUsage(T.DynamicDrawUsage);
      v.rollAngle=0; v.steerAngle=0;
      v.lastWheelPose={x:v.x,z:v.z,yaw:v.yaw};
      setWheels(v);
      K.scene.add(mesh); place(v); fleet.push(v); return v;
    }
    // A waiting car occupies the shoulder of the forecourt, leaving its lane clear.
    spawn("sedan",forecourt,0,{x:28.75,z:-20.75,yaw:Math.PI});
    // Both OLEV buses serve the same one-way loop. Start them at opposite parts of the circuit.
    const shuttles=[0,Math.floor(stops.length/2)].map(index=>{
      const bus=spawn("shuttle",olev,stops[index].s);
      bus.wait=5; bus.nextStop=(index+1)%stops.length;
      return bus;
    });
    const shuttle=shuttles[0];
    // Ordinary traffic still takes the two campus road circuits past the main building.
    const eastStart=east.nearest(-33.3,7.1),westStart=west.nearest(-29.8,-8.1);
    for (const [type,offset] of [["compact",105],["suv",-40],["sedan",east.length*.54]]) {
      spawn(type,east,(eastStart+offset+east.length)%east.length);
    }
    for (const [type,offset] of [["sedan",75],["suv",-150],["compact",west.length*.52]]) {
      spawn(type,west,(westStart+offset+west.length)%west.length);
    }
    const driveway=forecourt.nearest(19,-11);
    for (const [type,offset] of [["compact",-7],["sedan",forecourt.length*.39],["compact",forecourt.length*.72]]) {
      spawn(type,forecourt,(driveway+offset+forecourt.length)%forecourt.length);
    }

    // Stagger the additional cars along long circuits. The small forecourt uses its original spacing.
    for (const [route, slots] of [
      [east, [.32, .82]], [west, [.21, .36, .79]], [north, [.06, .29, .54, .78]],
      [research, [.07, .32, .57, .82]], [clinic, [.06, .22, .39, .56, .72, .89]],
      [southwest, [.03, .22, .41, .64, .84]], [west, [.28, .45]], [north, [.91]]
    ]) {
      const types = ["sedan", "compact", "suv"];
      slots.forEach((fraction, i) => spawn(types[i % types.length], route, route.length * fraction));
    }
    // Taxis wait at the stand beside N13 on Oreum-gil. They stay sedans for physics and
    // traffic rules, and are appended last so existing fleet order is unchanged.
    const taxi={id:"taxi",name:["택시","Taxi"],paint:"#c9ced2",roofLamp:"#f6cf3a"};
    for (const z of taxiStand.z) spawn("sedan",north,0,{x:taxiStand.x,z,yaw:taxiStand.yaw},false,taxi);

    function local(x,z,yaw,side,along) {
      return {x:x+Math.cos(yaw)*side+Math.sin(yaw)*along,z:z-Math.sin(yaw)*side+Math.cos(yaw)*along};
    }
    function contains(v,x,z,padding=0) {
      const dx=x-v.x, dz=z-v.z, w=v.spec.width/2+padding, l=v.spec.length/2+padding;
      if (dx*dx+dz*dz>w*w+l*l) return false;
      const sin=Math.sin(v.yaw), cos=Math.cos(v.yaw);
      return Math.abs(dx*cos-dz*sin) < w && Math.abs(dx*sin+dz*cos) < l;
    }
    // Separating axes of both oriented rectangles, including cross traffic.
    function intersects(v,x,z,yaw,other,padding=.10) {
      const dx=other.x-x, dz=other.z-z;
      const range=(v.spec.width+v.spec.length+other.spec.width+other.spec.length)/2+4*padding;
      if (dx*dx+dz*dz>range*range) return false;
      const relative=yaw-other.yaw, c=Math.abs(Math.cos(relative)), s=Math.abs(Math.sin(relative));
      const aw=v.spec.width/2+padding, al=v.spec.length/2+padding, bw=other.spec.width/2+padding, bl=other.spec.length/2+padding;
      const side = angle => Math.abs(dx*Math.cos(angle)-dz*Math.sin(angle));
      const along = angle => Math.abs(dx*Math.sin(angle)+dz*Math.cos(angle));
      return side(yaw)<aw+bw*c+bl*s && along(yaw)<al+bw*s+bl*c &&
        side(other.yaw)<bw+aw*c+al*s && along(other.yaw)<bl+aw*s+al*c;
    }
    // Resolve the touching pose within this movement step before applying the impulse.
    function advanceToContact(v,x,z,yaw,other) {
      const dx=x-v.x,dz=z-v.z,turn=yaw-v.yaw;
      let clear=0, blocked=1;
      for (let i=0;i<6;i++) {
        const t=(clear+blocked)/2;
        if (intersects(v,v.x+dx*t,v.z+dz*t,v.yaw+turn*t,other,0)) blocked=t;
        else clear=t;
      }
      v.x+=dx*clear; v.z+=dz*clear; v.yaw+=turn*clear;
    }
    function clearGround(v,x,z,yaw) {
      const halfWidth=v.spec.width*.49, halfLength=v.spec.length*.49;
      for (const along of [-halfLength,0,halfLength]) {
        for (const side of [-halfWidth,0,halfWidth]) {
          const p=local(x,z,yaw,side,along);
          if (P.blocked(p.x,p.z)) return false;
        }
      }
      const ground=v.impact ? K.walkHeightAt(v.x,v.z) : v.mesh.position.y-.035;
      return Math.abs(K.walkHeightAt(x,z)-ground)<.67;
    }
    let active = null, transition = null;
    const coasting = new Set();
    const ease = t => t*t*(3-2*t);
    const mix = (a,b,t) => a+(b-a)*t;
    const face = (a,b,t) => a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
    const smokeShape=new T.IcosahedronGeometry(1,1);
    const smokeMat=new T.MeshBasicMaterial({color:"#555b60",transparent:true,opacity:.36,depthWrite:false});
    const puff=new T.Object3D();
    const blasts=new Set(), retiredPatrols=new Map();
    // Use the three-dimensional surface for the turbulent fire edge. The dark
    // folds and hot core retain their contrast during the exhaustion fade.
    const flameMat=new T.ShaderMaterial({
      vertexShader:`
        varying vec3 field;
        varying vec3 viewNormal;
        varying vec3 toEye;
        varying float heat;
        void main() {
          vec3 offset = instanceMatrix[3].xyz;
          field = position * 2.3 + offset * 1.7;
          heat = instanceColor.r;
          float curl = sin(field.x * 4.1 + cos(field.y * 3.2)) * sin(field.z * 3.7);
          vec4 eye = modelViewMatrix * instanceMatrix * vec4(position * (1.0 + .14 * curl), 1.0);
          viewNormal = normalMatrix * mat3(instanceMatrix) * normal;
          toEye = -eye.xyz;
          gl_Position = projectionMatrix * eye;
        }`,
      fragmentShader:`
        varying vec3 field;
        varying vec3 viewNormal;
        varying vec3 toEye;
        varying float heat;
        float hash(vec3 p) {
          p = fract(p * .31831 + vec3(.17,.41,.73));
          p += dot(p, p.yzx + 15.7);
          return fract((p.x + p.y) * p.z);
        }
        float noise(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3.0-2.0*f);
          return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),
                         mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),
                         mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
        }
        void main() {
          float face = max(0.0,dot(normalize(viewNormal),normalize(toEye)));
          float cloud = noise(field)*.65 + noise(field*2.3)*.25 + noise(field*4.9)*.1;
          if (face < .33 && cloud < .43-face*.45) discard;
          float fire = (cloud-.5)*1.8 + face*.32 + heat*.52;
          vec3 glow = mix(vec3(.026,.013,.009),vec3(.28,.026,.002),smoothstep(-.05,.27,fire));
          glow = mix(glow,vec3(1.0,.13,.002),smoothstep(.22,.50,fire));
          glow = mix(glow,vec3(1.0,.67,.06),smoothstep(.48,.75,fire));
          glow = mix(glow,vec3(1.0,.98,.67),smoothstep(.73,.96,fire));
          gl_FragColor = vec4(glow,1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const cinderMat=new T.MeshBasicMaterial();
    const burnedPaint=new T.MeshStandardMaterial({color:"#47443e",roughness:.96,vertexColors:true});
    const burnedTrim=new T.MeshStandardMaterial({color:"#343536",roughness:.94});
    const ember=new T.Color(), hot=new T.Color("#ffda58"), ash=new T.Color("#403833");

    // The burst stays at the impact site even when the wreck slides away.
    // Each layer is one instanced draw and only lives for the duration of the effect.
    function drawBlast(b) {
      const t=b.time, rise=Math.min(1,t/.19), size=b.size;
      const growth=1-(1-rise)**2, spread=.15+1.2*growth+.8*t;
      for (let i=0;i<b.fire.count;i++) {
        const angle=i*2.4, ring=i%3, fade=clamp((.55+ring*.11-t)/.30,0,1);
        const scale=size*(i===0 ? 1.1 : .42+ring*.16)*(.23+.95*growth)*fade;
        const radius=i===0 ? 0 : (.33+.26*ring)*spread*size;
        puff.rotation.set(0,angle+t,angle*.3);
        puff.position.set(Math.cos(angle)*radius,size*(.15+(i%4)*.12+1.8*t),Math.sin(angle)*radius);
        puff.scale.set(scale,scale*(1.1+t),scale);
        puff.updateMatrix(); b.fire.setMatrixAt(i,puff.matrix);
        b.fire.setColorAt(i,ember.setScalar(Math.max(.06,1.15-t*1.3-ring*.15)));
      }
      for (let i=0;i<b.bits.count;i++) {
        const angle=i*2.4, spark=i%3!==0, speed=(spark ? 4+i%4 : 2+i%3)*size;
        const height=.2+(3+i%4)*t-5.4*t*t;
        const tail=clamp((1.18-t)*4,0,1);
        puff.position.set(Math.cos(angle)*speed*t,Math.max(.02,height),Math.sin(angle)*speed*t);
        if (spark) puff.rotation.set(0,Math.PI/2-angle,0);
        else puff.rotation.set(i+t*4,angle-t*3,t*5);
        puff.scale.set((spark ? .04 : .14)*tail,(spark ? .04 : .10)*tail,(spark ? .36 : .19)*tail);
        puff.updateMatrix(); b.bits.setMatrixAt(i,puff.matrix);
        b.bits.setColorAt(i,spark ? ember.copy(hot).lerp(ash,Math.min(1,t*1.1)) : ash);
      }
      b.fire.instanceMatrix.needsUpdate=b.bits.instanceMatrix.needsUpdate=true;
      b.fire.instanceColor.needsUpdate=b.bits.instanceColor.needsUpdate=true; b.fire.visible=t<.78;
    }
    function ignite(v) {
      const fire=new T.InstancedMesh(smokeShape,flameMat,12);
      const bits=new T.InstancedMesh(smokeShape,cinderMat,18);
      fire.name="vehicle-fireball"; bits.name="vehicle-debris";
      for (const layer of [fire,bits]) {
        layer.frustumCulled=false;
        layer.position.copy(v.mesh.position); layer.position.y+=v.spec.height*.43;
        K.scene.add(layer);
      }
      const b={fire,bits,size:v.spec.width*.76,time:0};
      drawBlast(b); blasts.add(b);
    }
    function ageBlasts(dt) {
      for (const b of blasts) {
        b.time+=dt;
        if (b.time<1.18) drawBlast(b);
        else {
          K.scene.remove(b.fire,b.bits); b.fire.dispose(); b.bits.dispose(); blasts.delete(b);
        }
      }
      for (const [v,time] of retiredPatrols) {
        if (time>dt) retiredPatrols.set(v,time-dt);
        else { retiredPatrols.delete(v); disposePatrol(v); }
      }
    }

    // Only clone the geometry of the individual car that was actually struck.
    function dent(v, nx, nz, percentLost) {
      const sin=Math.sin(v.yaw), cos=Math.cos(v.yaw);
      const side=nx*cos-nz*sin, along=nx*sin+nz*cos;
      const w=v.spec.width/2, l=v.spec.length/2;
      for (const name of ["bodywork","windows"]) {
        const part=v.mesh.getObjectByName(name), base=models.get(v.model).getObjectByName(name).geometry;
        if (part.geometry===base) part.geometry=base.clone();
        const geo=part.geometry, pos=geo.attributes.position, orig=base.attributes.position, color=geo.attributes.color;
        for (let i=0;i<pos.count;i++) {
          const x=orig.getX(i), y=orig.getY(i), z=orig.getZ(i);
          const near=clamp((side*x/w+along*z/l-.43)/.58,0,1);
          if (!near) continue;
          const depth=near*near*Math.min(.4,percentLost*.007);
          pos.setXYZ(i,x+clamp(pos.getX(i)-x-side*depth,-.38,.38),
            y+clamp(pos.getY(i)-y+depth*.32*Math.cos(z*2.3+x*2.1),-.16,.16),
            z+clamp(pos.getZ(i)-z-along*depth,-.65,.65));
          if (color) {
            const fade=1-depth*.7;
            color.setXYZ(i,color.getX(i)*fade,color.getY(i)*fade,color.getZ(i)*fade);
          }
        }
        pos.needsUpdate=true; if (color) color.needsUpdate=true;
        geo.computeVertexNormals(); geo.computeBoundingSphere();
      }
    }
    function impactSeverity(deltaSpeed) {
      return Math.round(Math.max(0,deltaSpeed-1.2)**1.28*1.45);
    }
    // Find the panel within reach in the car's own (possibly tilted) frame.
    // Over a sedan's bonnet the body stops at the beltline; a bus has a tall cab.
    function localBodyPoint(v,p) {
      const {bottom,belt,half,roofW,rear,front,rearTop,frontTop,roofY}=v.mesh.userData.panels;
      const sill=new T.Vector3(clamp(p.x,-v.spec.width/2,v.spec.width/2),clamp(p.y,bottom,belt),
        clamp(p.z,-v.spec.length/2,v.spec.length/2));
      const t=clamp((p.y-belt)/(roofY-belt),0,1),w=mix(half,roofW,t);
      const cabin=new T.Vector3(clamp(p.x,-w,w),clamp(p.y,belt,v.spec.height),
        clamp(p.z,mix(rear,rearTop,t),mix(front,frontTop,t)));
      return sill.distanceToSquared(p)<cabin.distanceToSquared(p) ? sill : cabin;
    }
    function bodyPoint(v,point) {
      const p=v.mesh.worldToLocal(new T.Vector3(point.x,point.y,point.z));
      return v.mesh.localToWorld(localBodyPoint(v,p));
    }
    // A bird's belly can reach a tyre below the sill. Driving and flying contacts
    // otherwise use the same body panels as fists and bills.
    function birdSurface(v,point,reach) {
      const p=v.mesh.worldToLocal(point.clone()), {width,length,height}=v.spec, radius=v.mesh.userData.wheelRadius;
      if (Math.abs(p.x)>width/2+.03+reach || Math.abs(p.z)>length/2+reach || p.y< -reach || p.y>height+reach) return null;
      const panel=localBodyPoint(v,p);
      let gap=panel.distanceToSquared(p), tyreNormal=null;
      if (p.y<2*radius+reach && Math.abs(p.x)>width/2-.3-reach) {
        const tyre=new T.Vector3();
        for (const axle of [-.32,v.type==="shuttle" ? .24 : .32]) {
          const cy=p.y-radius, cz=p.z-axle*length, radial=Math.min(1,radius/(Math.hypot(cy,cz) || 1));
          const cx=Math.sign(p.x)*(width/2-.10);
          tyre.set(clamp(p.x,cx-.125,cx+.125),radius+cy*radial,axle*length+cz*radial);
          const d=tyre.distanceToSquared(p);
          if (d<gap) {
            gap=d; panel.copy(tyre);
            if (d<1e-12) {
              // A grazing step can end inside the tyre before it reaches the sill.
              tyreNormal=.125-Math.abs(p.x-cx)<radius-Math.hypot(cy,cz)
                ? new T.Vector3(Math.sign(p.x-cx) || 1,0,0) : new T.Vector3(0,cy,cz).normalize();
            }
          }
        }
      }
      if (gap>reach*reach) return null;
      const normal=tyreNormal || p.clone().sub(panel);
      if (gap>1e-12) normal.normalize();
      else if (!tyreNormal) {
        // A substep may finish just inside the body. Use the nearest exterior
        // face, so an object already leaving the panel gets no second impulse.
        const {bottom,belt,half,roofW,rear,front,rearTop,frontTop,roofY}=v.mesh.userData.panels;
        const t=clamp((p.y-belt)/(roofY-belt),0,1), upper=p.y>belt;
        const side=(upper ? mix(half,roofW,t) : width/2)-Math.abs(p.x);
        const nose=(upper ? mix(front,frontTop,t) : length/2)-p.z;
        const tail=p.z-(upper ? mix(rear,rearTop,t) : -length/2);
        const roof=(p.z>=rear && p.z<=front && Math.abs(p.x)<half ? height : belt)-p.y;
        const nearest=Math.min(side,nose,tail,roof,p.y-bottom);
        if (nearest===side) normal.set(Math.sign(p.x) || 1,0,0);
        else if (nearest===nose || nearest===tail) normal.set(0,0,nearest===nose ? 1 : -1);
        else normal.set(0,nearest===roof ? 1 : -1,0);
      }
      return {panel:v.mesh.localToWorld(panel),normal:normal.transformDirection(v.mesh.matrixWorld)};
    }

    function birdImpact(v,point,massKg,incoming,reach,sweep) {
      if (!v.hp || !v.mesh.visible) return null;
      // Sweep the car past a bird at its real torso height. In the car's final
      // frame this is the bird travelling the same distance in reverse.
      const dx=sweep ? v.x-sweep.fromX : 0, dz=sweep ? v.z-sweep.fromZ : 0;
      const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/Math.max(.06,reach*.7)));
      const at=point.clone();
      for (let i=sweep ? 0 : steps;i<=steps;i++) {
        const remaining=1-i/steps;
        at.set(point.x+remaining*dx,point.y,point.z+remaining*dz);
        const contact=birdSurface(v,at,reach);
        if (!contact) continue;
        const {panel,normal}=contact;
        if (K.buildingAt((at.x+panel.x)/2,(at.z+panel.z)/2,true)) return null;
        // At wheel/bumper height the ground supports the bird's underside;
        // a rounded leading edge deflects it up as the vehicle drives through.
        if (normal.y<.16 && at.y-K.walkHeightAt(at.x,at.z)<.60) {
          const horizontal=Math.hypot(normal.x,normal.z);
          if (horizontal<.001) return null;
          normal.y=.16*horizontal; normal.normalize();
        }
        const motion=velocity(v), spin=(v.impact || v.recoil)?.spin || 0;
        const arm=(panel.z-v.z)*normal.x-(panel.x-v.x)*normal.z;
        const closing=(motion.vx-incoming.x)*normal.x+(motion.vz-incoming.z)*normal.z+
          ((v.impact || v.recoil)?.vy || 0)*normal.y-incoming.y*normal.y+spin*arm;
        // Only the first surface of this sweep can strike the bird. Looking
        // farther inside would turn a separating contact into a new impact.
        if (closing<1e-6) return null;
        const carKg=v.spec.mass*1000, inertia=carKg*(v.spec.length**2+v.spec.width**2)/12;
        const impulse=1.35*closing/(1/massKg+1/carKg+arm*arm/inertia);
        const recoil=v.impact || (v.recoil ??= {vx:0,vy:0,vz:0,spin:0,height:0,offsetX:0,offsetZ:0,angle:0});
        recoil.vx-=normal.x*impulse/carKg;
        recoil.vy-=normal.y*impulse/carKg;
        recoil.vz-=normal.z*impulse/carKg;
        recoil.spin-=arm*impulse/inertia;
        if (sweep) sweep.remaining=remaining;
        return incoming.clone().addScaledVector(normal,impulse/massKg);
      }
      return null;
    }
    function hitBody(v,point,amount,reach) {
      if (!v.hp || (!v.mesh.visible && !K.net?.isHost) || amount<=0) return false;
      const panel=bodyPoint(v,point);
      if (panel.distanceToSquared(point)>reach*reach ||
          K.buildingAt((point.x+panel.x)/2,(point.z+panel.z)/2,true)) return false;
      const dx=panel.x-v.x,dz=panel.z-v.z,length=Math.hypot(dx,dz) || 1;
      loseCondition(v,amount,dx/length,dz/length);
      return true;
    }
    function showSmoke(v) {
      if (v.smoke) return;
      v.smoke=new T.InstancedMesh(smokeShape,smokeMat,5);
      v.smoke.frustumCulled=false; v.mesh.add(v.smoke); v.smokeTime=0;
    }
    function loseCondition(v,amount,nx,nz) {
      const owner=K.ambient?.remoteDriver(v);
      if (owner && K.net.isHost) { K.net.hurtCar(owner,amount); return; }
      const loss=Math.min(v.hp,amount);
      if (!loss) return;
      v.hp-=loss; dent(v,nx,nz,100*loss/v.maxHp);
      if (v.hp<=v.maxHp*.35) showSmoke(v);
      if (!v.hp) explode(v);
    }
    function blastExposure(v,x,y,z) {
      const distance=Math.hypot(x-v.x,y-v.mesh.position.y,z-v.z);
      const reach=6+v.spec.width;
      if (distance>=reach) return 0;
      const n=Math.max(2,Math.ceil(distance/.7));
      for (let i=1;i<n;i++) {
        if (K.buildingAt(mix(v.x,x,i/n),mix(v.z,z,i/n),true)) return 0;
      }
      return 1-distance/reach;
    }
    function wreckExit(v) {
      const exit=landing(v);
      if (exit) return exit;
      // An airborne or wedged wreck may not have either of its normal exits.
      for (let radius=v.spec.width/2+.85; radius<=10; radius+=1) {
        for (let i=0;i<12;i++) {
          const p=local(v.x,v.z,v.yaw+i*Math.PI/6,radius,0);
          if (!P.blocked(p.x,p.z) && !occupiedAt(p.x,p.z,.33)) return p;
        }
      }
      return null;
    }
    function markWreck(v) {
      v.exploded=true; v.driver=false; v.speed=0; v.mode="wreck"; coasting.delete(v);
      v.mesh.traverse(part=>{
        if (!part.isMesh || part===v.smoke) return;
        if (part.geometry.attributes.color) part.material=burnedPaint;
        else if (part.name==="windows" || part.material.transparent || part.material.map) part.visible=false;
        else part.material=burnedTrim;
      });
      v.occupant.visible=false;
    }
    function explode(v) {
      markWreck(v);
      if (v.police && !K.wanted.units.some(u => u.car === v)) removePatrol(v);
      ignite(v);
      const seated=v===active || (transition?.vehicle===v &&
        (transition.phase==="exit-open" || transition.phase==="close" || contains(v,P.pos.x,P.pos.z)));
      const exposure=blastExposure(v,P.pos.x,P.pos.y,P.pos.z);
      if (seated || transition?.vehicle===v) {
        releasePlayer();
        if (seated) {
          const exit=wreckExit(v);
          if (exit) P.pos.set(exit.x,K.walkHeightAt(exit.x,exit.z),exit.z);
        }
        P.mesh.position.copy(P.pos);
      }
      if (seated || exposure>0) K.combat.takeDamage(seated ? K.combat.maxHp : Math.round(80*exposure));
      K.emit("vehicleExplosion",{vehicle:v,x:v.x,y:v.mesh.position.y,z:v.z});
      for (const other of fleet) {
        if (!other.hp) continue;
        const factor=blastExposure(v,other.x,other.mesh.position.y,other.z);
        if (!factor) continue;
        const length=Math.hypot(v.x-other.x,v.z-other.z) || 1;
        loseCondition(other,Math.round(58*factor),(v.x-other.x)/length,(v.z-other.z)/length);
      }
    }
    function updateSmoke(v,dt) {
      puff.rotation.set(0,0,0);
      v.smokeTime+=dt*(v.hp ? .66 : .94);
      for (let i=0;i<v.smoke.count;i++) {
        const t=(v.smokeTime+i/v.smoke.count)%1;
        puff.position.set(Math.sin(i*1.7+t*4)*(.08+.16*t),v.spec.height*.68+t*1.65,
          v.spec.length*(v.type==="shuttle" ? -.43 : .38)+t*.32);
        puff.scale.setScalar((.09+.40*t)*Math.min(1,(1-t)*5)*(v.hp ? .65 : 1.5));
        puff.updateMatrix(); v.smoke.setMatrixAt(i,puff.matrix);
      }
      v.smoke.instanceMatrix.needsUpdate=true;
    }
    // Pick the shallowest separating axis of the overlapping car footprints.
    // Only the component closing along this normal transfers momentum.
    function contactNormal(v,x,z,yaw,o) {
      const dx=o.x-x, dz=o.z-z;
      let overlap=Infinity, nx=0, nz=0;
      for (const a of [yaw,yaw+Math.PI/2,o.yaw,o.yaw+Math.PI/2]) {
        const ax=Math.sin(a), az=Math.cos(a), projection=dx*ax+dz*az;
        const radius=(spec,angle)=>(Math.abs(Math.cos(a-angle))*spec.length+Math.abs(Math.sin(a-angle))*spec.width)/2;
        const depth=radius(v.spec,yaw)+radius(o.spec,o.yaw)-Math.abs(projection);
        if (depth<overlap) { overlap=depth; nx=ax*Math.sign(projection || 1); nz=az*Math.sign(projection || 1); }
      }
      return {nx,nz};
    }
    function velocity(v) {
      return v.impact || {vx:Math.sin(v.yaw)*v.speed+(v.recoil?.vx || 0),vz:Math.cos(v.yaw)*v.speed+(v.recoil?.vz || 0)};
    }
    function collide(v,x,z,yaw,o,reported=false) {
      const {nx,nz}=contactNormal(v,x,z,yaw,o);
      const dx=x-o.x, dz=z-o.z;
      // Either car can reach contact first this frame. An oncoming patrol still
      // delivers the ram; a driver rear-ending a departing patrol hits the patrol.
      const patrol=v.police && o===active ? v : o.police && v===active ? o : null;
      let striker=v, ram=false;
      if (patrol?.ramming && !patrol.impact) {
        const towardPlayer=patrol===v ? 1 : -1;
        ram=towardPlayer*patrol.speed*(Math.sin(patrol.yaw)*nx+Math.cos(patrol.yaw)*nz)>.30;
        striker=ram ? patrol : active;
      }
      if (striker===o) transferImpulse(o,v,-nx,-nz,-dx,-dz,ram);
      else transferImpulse(v,o,nx,nz,dx,dz,ram,reported);
    }
    function transferImpulse(v,o,nx,nz,dx,dz,ram,reported=false) {
      const a=velocity(v), b=velocity(o);
      const closing=(a.vx-b.vx)*nx+(a.vz-b.vz)*nz;
      if (closing<=0) return;
      if (v.contacts.has(o) || o===transition?.vehicle) { v.speed=0; return; }
      const m=v.spec.mass, n=o.spec.mass, impulse=1.37*closing/(1/m+1/n);
      // A commanded bumper touch can push a light parked car without damaging it.
      if (closing<.30) { v.speed=0; return; }
      v.contacts.add(o); o.contacts.add(v);
      const dv=impulse/m, otherDv=impulse/n, incoming=v.speed;
      const vx=b.vx+nx*otherDv, vz=b.vz+nz*otherDv;
      const offset=clamp((dx*nz-dz*nx)/(o.spec.length*.5),-1,1);
      const forwarded=K.ambient?.reportCrash(v,o,incoming);
      const before=o.impact;
      if (!forwarded) {
        o.recoil=null; // The skid takes over the total velocity, including small contacts.
        const lift=Math.min(8,Math.max(0,otherDv-5.4)*.45);
        coasting.delete(o);
        o.impact={vx,vz,vy:Math.max(lift,before?.vy || 0),height:before?.height || 0,
          spin:clamp((before?.spin || 0)+offset*otherDv*.18,-3.6,3.6),
          pitch:clamp(-(nx*Math.sin(o.yaw)+nz*Math.cos(o.yaw))*.43,-.43,.43),
          roll:clamp((nx*Math.cos(o.yaw)-nz*Math.sin(o.yaw))*.55,-.55,.55),
          resume:before?.resume || o.mode};
        if (o.mode!=="wreck" && o!==active) o.mode="skidding";
        o.speed=Math.hypot(vx,vz);
        const otherDriver=K.ambient?.remoteDriver(o);
        if (otherDriver && K.net.isHost) {
          K.net.pushCar(otherDriver,K.vehicles.networkId(o),o.impact);
          o.impact=null;
        }
      }
      if (v.impact) { a.vx-=nx*dv; a.vz-=nz*dv; }
      else v.speed-=dv*(nx*Math.sin(v.yaw)+nz*Math.cos(v.yaw));
      // A patrol's push bumper absorbs its own impact and concentrates the
      // damage on the target. The motion still follows the two vehicle masses.
      const strikerPercent=impactSeverity(ram ? dv*.48 : dv);
      const targetPercent=impactSeverity(ram ? Math.max(otherDv,closing*.9) : otherDv);
      if (!reported) loseCondition(v,Math.round(v.maxHp*strikerPercent/100),nx,nz);
      if (!forwarded) loseCondition(o,Math.round(o.maxHp*targetPercent/100),-nx,-nz);
      if ((v===active || o===active) && closing>1.2) {
        // Passive police contact against a stopped player is not a new offense.
        const other=v===active ? o : v;
        if ((other.driver || other.police) && !ram && (v===active || b.vx*nx+b.vz*nz<-.7))
          K.wanted?.report("collision",closing*3.6);
      }
      if (!v.impact && v.hp && Math.abs(v.speed)<.42 && Math.abs(incoming)<1) v.speed=0;
    }
    function finishSkid(v) {
      const previous=v.impact.resume;
      v.impact=null; v.speed=0; v.mesh.rotation.set(0,v.yaw,0,"YXZ"); place(v);
      if (!v.hp) v.mode="wreck";
      else if (v===active) v.mode="player";
      else if (v.police && v.driver) v.mode="patrol";
      else if (v.driver && (previous==="traffic" || previous==="rejoining")) {
        const route=v.route, s=(route.nearest(v.x,v.z)+v.spec.length*1.6)%route.length;
        v.rejoin={s,target:routePose(route,s,v.spec.length),blocked:0};
        if (v.type==="shuttle") setDoorOpen(v,0);
        v.mode="rejoining"; v.pass=null; v.backFor=0; v.wait=0; v.elevationAt=null;
      } else v.mode="parked";
    }
    function slide(v,dt) {
      let p=v.impact;
      const fromX=v.x, fromZ=v.z, speed=Math.hypot(p.vx,p.vz);
      const steps=Math.max(1,Math.ceil((speed+Math.abs(p.spin)*v.spec.length*.5)*dt/.32));
      const slice=dt/steps;
      for (let j=0;j<steps;j++) {
        const x=v.x+p.vx*slice,z=v.z+p.vz*slice,yaw=v.yaw+p.spin*slice;
        if (!clearGround(v,x,z,yaw)) {
          loseCondition(v,impactSeverity(Math.hypot(p.vx,p.vz)),p.vx/(speed || 1),p.vz/(speed || 1));
          p.vx=p.vz=p.spin=0; break;
        }
        const other=fleet.find(o=>o!==v && intersects(v,x,z,yaw,o,0));
        if (other) {
          if (!v.contacts.has(other)) {
            advanceToContact(v,x,z,yaw,other);
            collide(v,x,z,yaw,other);
            // A second ram replaces this skid. Keep its new velocity and lift.
            if (v.impact!==p) { p=v.impact; break; }
          }
          // Allow a previously hit pair to move apart while the bumpers clear.
          if (Math.hypot(x-other.x,z-other.z)<=Math.hypot(v.x-other.x,v.z-other.z)) {
            p.vx=p.vz=p.spin=0; break;
          }
        }
        v.x=x; v.z=z; v.yaw=yaw;
      }
      p.height=Math.max(0,p.height+(p.vy-9.5*dt)*dt);
      p.vy=p.height ? p.vy-19*dt : 0;
      const drag=Math.max(0,1-(p.height ? .22 : 5.5)*dt/(Math.hypot(p.vx,p.vz) || 1));
      p.vx*=drag; p.vz*=drag; p.spin*=Math.exp(-(p.height ? .5 : 3)*dt);
      const bank=Math.min(1,p.height*1.8);
      place(v); v.mesh.position.y+=p.height;
      v.mesh.rotation.set(p.pitch*bank,v.yaw,p.roll*bank,"YXZ");
      if (speed>.2) K.combat.hitByVehicle?.(v,fromX,fromZ,speed);
      v.speed=Math.hypot(p.vx,p.vz);
      if (!p.height && v.speed<.20) finishSkid(v);
    }
    function rejoin(v,dt) {
      const path=v.rejoin,t=path.target, dx=t.x-v.x,dz=t.z-v.z,d=Math.hypot(dx,dz);
      const heading=d>.22 ? Math.atan2(dx,dz) : t.yaw;
      const yaw=face(v.yaw,heading,Math.min(1,2.4*dt));
      const advance=Math.min(d,dt*3)*clamp(Math.cos(heading-yaw),0,1);
      const x=v.x+(dx/(d || 1))*advance,z=v.z+(dz/(d || 1))*advance;
      const blocked=fleet.some(o=>o!==v && intersects(v,x,z,yaw,o)) ||
        (!active && contains({...v,x,z,yaw},P.pos.x,P.pos.z,.4)) || !clearGround(v,x,z,yaw);
      if (blocked) {
        path.blocked+=dt;
        if (path.blocked>7) v.mode="parked";
        v.speed=0; return;
      }
      path.blocked=0; v.x=x; v.z=z; v.yaw=yaw; v.speed=advance/dt; place(v);
      if (d<=.22 && Math.cos(t.yaw-yaw)>.995) {
        v.s=path.s; Object.assign(v,t); v.mode="traffic"; v.rejoin=null; place(v);
        // A collision can carry a bus past a platform. Resume service at the next one ahead.
        if (v.route.stops) {
          const index=v.route.stops.findIndex(stop=>stop.s>=v.s);
          v.nextStop=index<0 ? 0 : index;
        }
      }
    }
    function door(v,side,gap,shift=0) {
      const along = v.type === "shuttle" ? v.spec.length*.39 : v.spec.length*.09;
      return local(v.x,v.z,v.yaw,side*(v.spec.width/2+gap),along+shift);
    }
    function landing(v) {
      // Try both doors, then the rear of either side if parked against a wall.
      for (const shift of [0,-1.2,-v.spec.length*.65]) {
        for (const side of [v.mesh.userData.doorSide,-v.mesh.userData.doorSide]) {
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
        if (v.impact || !v.hp || K.ambient?.remoteDriver(v)) continue;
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
      if (transition) return null;
      if (active) {
        if (!active.speed) return L("하차","Exit vehicle");
        const damage=K.combat.exitDamage(Math.round(Math.abs(active.speed)*3.6));
        return L("뛰어내리기","Jump out") + (damage ? " (−"+damage+" HP)" : "");
      }
      const v=nearest();
      if (!v) return null;
      return v.driver ? L(v.name+" 빼앗기","Take "+v.name) : L(v.name+" 운전","Drive "+v.name);
    }
    function clearFoot(v,x,z,height=v.mesh.position.y) {
      return !P.blocked(x,z) && !fleet.some(o => o !== v && contains(o,x,z,.32)) &&
        Math.abs(K.walkHeightAt(x,z)-height)<.86;
    }
    function entryPath(v,side,stance) {
      const start = {x:P.pos.x,z:P.pos.z};
      const clearSegment = (a,b) => {
        const count = Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.32));
        let height=K.walkHeightAt(a.x,a.z);
        for (let j=1; j<=count; j++) {
          const x=mix(a.x,b.x,j/count), z=mix(a.z,b.z,j/count);
          if (!clearFoot(v,x,z,height) || contains(v,x,z,.18)) return false;
          height=K.walkHeightAt(x,z);
        }
        return true;
      };
      const plans = [[start,stance]];
      // From the opposite side, walk around either bumper to the actual door.
      for (const end of [-1,1]) {
        const z=end*(v.spec.length/2+.57), x=side*(v.spec.width/2+.55);
        const near=local(v.x,v.z,v.yaw,-x,z), far=local(v.x,v.z,v.yaw,x,z);
        plans.push([start,near,far,stance],[start,far,stance]);
      }
      let best=null, minimum=Infinity;
      for (const plan of plans) {
        let length=0;
        for (let i=1; i<plan.length; i++) {
          if (!clearSegment(plan[i-1],plan[i])) { length=Infinity; break; }
          length+=Math.hypot(plan[i].x-plan[i-1].x,plan[i].z-plan[i-1].z);
        }
        if (length<minimum) { best=plan; minimum=length; }
      }
      return best && {points:best,length:minimum};
    }
    function doorLeaf(v,angle) {
      const hinge=v.hinge.position, length=v.mesh.userData.doorLength;
      const pivot=local(v.x,v.z,v.yaw,hinge.x,hinge.z), yaw=v.yaw+angle;
      return {...local(pivot.x,pivot.z,yaw,0,-length/2),yaw,spec:{width:.14,length}};
    }
    function canOpen(v,side) {
      if (v.type==="shuttle") {
        // The panels fold inside. Only the passenger path over the sill needs kerb clearance.
        const z=v.mesh.userData.doorCenterZ;
        for (const gap of [.12,.44,.77]) {
          const p=local(v.x,v.z,v.yaw,side*(v.spec.width/2+gap),z);
          if (P.blocked(p.x,p.z) || fleet.some(o=>o!==v && contains(o,p.x,p.z,.30))) return false;
        }
        return true;
      }
      for (const angle of [.23,.52,.80,1.02,1.19]) {
        const leaf=doorLeaf(v,-side*angle);
        if (fleet.some(o => o!==v && intersects(leaf,leaf.x,leaf.z,leaf.yaw,o))) return false;
        for (const along of [-.49,0,.49]) {
          const p=local(leaf.x,leaf.z,leaf.yaw,0,leaf.spec.length*along);
          if (P.blocked(p.x,p.z)) return false;
        }
      }
      return true;
    }
    function beginEntry(v) {
      const side=v.mesh.userData.doorSide, handle=v.mesh.userData.handleZ;
      const outside=(gap,along) => local(v.x,v.z,v.yaw,side*(v.spec.width/2+gap),along);
      const bus=v.type==="shuttle", center=v.mesh.userData.doorCenterZ;
      const stance=outside(.65,bus ? center : handle-.12);
      const retreat=outside(.92,bus ? center : handle+.10);
      const drop=outside(1.13,bus ? center-.20 : handle-1.35);
      const path=entryPath(v,side,stance);
      const curbY=bus ? K.walkHeightAt(stance.x,stance.z) : v.mesh.position.y;
      const pullClear=(bus && !v.driver) || [retreat,drop].every(p=>clearFoot(v,p.x,p.z,curbY));
      if (!path || !canOpen(v,side) || !pullClear) {
        K.toast?.(L("차문을 열 공간이 필요합니다.","Leave room beside the door."));
        return;
      }
      const seat=v.mesh.userData.seat, seatPos=local(v.x,v.z,v.yaw,seat.x,seat.z);
      const contact=local(v.x,v.z,v.yaw,bus ? -.04 : side*(v.spec.width/2+.10),bus ? seat.z : handle+.29);
      transition={vehicle:v,side,path,stance,retreat,drop,contact,seatPos,seatHead:v.mesh.position.y+seat.y,
        bus,initialOpen:v.doorOpen,occupied:v.driver,phase:"approach",elapsed:0,duration:Math.max(.12,path.length/3.5),initialYaw:P.yaw};
      if (v.police) {
        v.ramming = false;
        if (!v.driver) transition.patrolTheft = K.wanted.takePatrol(v, drop);
      }
      coasting.delete(v);
      v.mode="boarding"; v.speed=0; P.speed=0;
    }
    function showPose(p,y,yaw,lean,arms,knee,stride=0) {
      const mesh=P.mesh, rig=mesh.userData;
      P.pos.set(p.x,y,p.z); P.yaw=yaw;
      mesh.visible=true; mesh.position.copy(P.pos); mesh.rotation.set(lean,yaw,0,"YXZ");
      if (rig.armL) rig.armL.rotation.x=-arms+stride*.5;
      if (rig.armR) rig.armR.rotation.x=-arms-stride*.5;
      const seated=clamp(knee/1.20,0,1);
      if (rig.legL && rig.legR) {
        rig.legL.rotation.x=-knee+stride; rig.legR.rotation.x=-knee-stride;
        rig.legL.position.y=rig.legR.position.y=.36+.70*seated;
      }
      if (rig.body) {
        rig.body.position.y=1+.15*seated;
        rig.body.scale.y=1-.38*seated;
      }
    }
    function animateEntry(dt) {
      if (!transition || transition.exiting) return;
      const t=transition, v=t.vehicle, inside=v.yaw-t.side*Math.PI/2;
      const between=(a,b,f) => ({x:mix(a.x,b.x,f),z:mix(a.z,b.z,f)});
      const ground=p => K.walkHeightAt(p.x,p.z);
      const cabin=v.mesh.position.y-.035;
      const setPhase=(phase,duration) => { t.phase=phase; t.elapsed=0; t.duration=duration; };
      while (transition && dt>0) {
        const slice=Math.min(dt,t.duration-t.elapsed);
        t.elapsed+=slice; dt-=slice;
        const progress=clamp(t.elapsed/t.duration,0,1), f=ease(progress);
        let p;
        switch (t.phase) {
          case "approach": {
            let distance=t.path.length*progress;
            const points=t.path.points;
            for (let i=1; i<points.length; i++) {
              const a=points[i-1], b=points[i], length=Math.hypot(b.x-a.x,b.z-a.z);
              if (distance<=length || i===points.length-1) {
                p=between(a,b,length ? clamp(distance/length,0,1) : 1);
                const heading=length>.08 ? Math.atan2(b.x-a.x,b.z-a.z) : t.initialYaw;
                const yaw=face(heading,inside,ease(clamp((progress-.63)/.37,0,1)));
                showPose(p,ground(p),yaw,0,0,0,Math.sin(t.path.length*progress*5)*.48*(1-progress));
                break;
              }
              distance-=length;
            }
            if (progress===1) setPhase("open",t.bus ? shuttleDoorTime : .42);
            break;
          }
          case "open":
            setDoorOpen(v,t.bus ? mix(t.initialOpen,1,f) : ease(clamp((progress-.18)/.82,0,1)));
            showPose(t.stance,ground(t.stance),inside,t.bus ? 0 : .14*f,t.bus ? 0 : 1.20*f,0);
            if (progress===1) setPhase(t.occupied ? "reach" : "enter",t.occupied ? .35 : .75);
            break;
          case "reach":
            p=between(t.stance,t.contact,f);
            showPose(p,mix(ground(t.stance),cabin+(t.bus ? .48 : -.14),f),inside,.14+.46*f,1.2+.45*f,.25*f);
            if (progress===1) {
              v.occupant.visible=false; v.driver=false;
              if (v.police) K.wanted.takePatrol(v, t.drop);
              else K.combat.ejectDriver(t.drop.x,t.drop.z,v.yaw,-t.side,
                {x:t.seatPos.x,y:t.seatHead-1.47,z:t.seatPos.z});
              setPhase("pull",.60);
            }
            break;
          case "pull":
            p=between(t.contact,t.retreat,f);
            {
              const driver=between(t.seatPos,t.drop,f);
              t.pullYaw=face(inside,Math.atan2(driver.x-p.x,driver.z-p.z),ease(clamp(progress/.24,0,1)));
              showPose(p,mix(cabin+(t.bus ? .48 : -.14),ground(t.retreat),f),t.pullYaw,.60-.80*f,1.65-.85*f,.25*f);
            }
            if (progress===1) setPhase("enter",t.bus ? 1.03 : .78);
            break;
          case "enter": {
            const from=t.occupied ? t.retreat : t.stance;
            const doorZ=t.bus ? v.mesh.userData.doorCenterZ : v.mesh.userData.handleZ+.23;
            const sill=local(v.x,v.z,v.yaw,t.side*(v.spec.width/2+.02),doorZ);
            p=progress<.45 ? between(from,sill,ease(progress/.45)) : between(sill,t.seatPos,ease((progress-.45)/.55));
            const seatedY=t.seatHead-1.47, crouch=ease(clamp(progress/.48,0,1));
            const yaw=progress<.34 ? face(t.pullYaw ?? inside,inside,ease(progress/.34)) :
              face(inside,v.yaw,ease((progress-.34)/.66));
            showPose(p,mix(ground(from),seatedY,crouch),yaw,.15+.32*Math.sin(progress*Math.PI),
              .8-.36*f,1.20*crouch,.30*Math.sin(progress*Math.PI*2));
            if (progress===1) {
              P.mesh.visible=false; P.mesh.rotation.set(0,v.yaw,0,"YXZ");
              const rig=P.mesh.userData;
              for (const joint of [rig.armL,rig.armR,rig.legL,rig.legR]) if (joint) joint.rotation.x=0;
              if (rig.legL && rig.legR) rig.legL.position.y=rig.legR.position.y=.36;
              if (rig.body) { rig.body.position.y=1; rig.body.scale.y=1; }
              v.occupant.children[0].material=driverJacket; v.occupant.visible=true;
              setPhase("close",t.bus ? shuttleDoorTime : .38);
            }
            break;
          }
          case "close":
            setDoorOpen(v,1-f); P.mesh.visible=false;
            P.pos.set(mix(t.seatPos.x,v.x,f),mix(t.seatHead-1.47,cabin,f),mix(t.seatPos.z,v.z,f));
            if (progress===1) {
              v.mode="player"; active=v; transition=null; syncPlayer(v);
              if (t.occupied || t.patrolTheft) K.wanted?.report("theft");
            }
            break;
        }
      }
    }
    let claimedCar=null, pendingClaim=false;
    K.on("netStatus", ({state})=>{
      // A background tab may reconnect without a single animation frame in between.
      if (state!=="online") { claimedCar=null; pendingClaim=false; return; }
      const v=active || transition?.vehicle, key=v && K.vehicles.networkId?.(v);
      if (!key || claimedCar || pendingClaim) return;
      pendingClaim=true;
      K.net.claimVehicle(key,granted=>{
        pendingClaim=false;
        if (granted) {
          if (active===v || transition?.vehicle===v) claimedCar=v;
          else K.net.releaseVehicle(key,v);
        } else if (active===v || transition?.vehicle===v) {
          const exit=landing(v);
          releasePlayer();
          if (exit) P.pos.set(exit.x,K.walkHeightAt(exit.x,exit.z),exit.z);
          else P.respawn();
        }
      });
    });
    function interact() {
      if (pendingClaim) return true;
      if (transition || K.combat.recovering) return true;
      if (active) {
        if (active.speed || active.type==="shuttle") { beginExit(active); return true; }
        const p=landing(active);
        if (!p) { K.toast?.(L("문을 열 공간이 필요합니다.","Leave room to open a door.")); return true; }
        active.occupant.visible=false; active.mode=active.hp ? "parked" : "wreck"; active.speed=0; active=null;
        P.pos.set(p.x,K.walkHeightAt(p.x,p.z),p.z); P.speed=0; return true;
      }
      const v=nearest();
      if (!v) return false;
      const key=K.net?.online && K.vehicles.networkId(v);
      if (key) {
        pendingClaim=true;
        K.net.claimVehicle(key, granted=>{
          pendingClaim=false;
          if (!granted) { K.toast?.(L("이미 다른 플레이어가 타고 있습니다.","Another player has this vehicle.")); return; }
          if (!active && !transition && !K.combat.down && nearest()===v) beginEntry(v);
          if (transition?.vehicle===v) claimedCar=v;
          else K.net.releaseVehicle(key,v);
        });
      } else beginEntry(v);
      return true;
    }
    // The passenger keeps some forward momentum after letting go of the door.
    // Store the takeoff frame so the character is independent of the rolling car.
    function jumpPoint(t, u) {
      const v=t.vehicle, seat=v.mesh.userData.seat;
      const across=ease(Math.min(1,u/.84));
      const side=mix(seat.x,t.side*(v.spec.width/2+(t.stepOff ? .93 : 1.55)),across);
      const along=v.type==="shuttle" ? mix(seat.z,v.mesh.userData.doorCenterZ,Math.min(1,across/.6))
        : mix(seat.z,v.mesh.userData.handleZ+.1,across);
      const p=local(t.x,t.z,t.yaw,side,along), drift=t.travel*(u-.34*u*u);
      return {x:p.x+t.dirX*drift,z:p.z+t.dirZ*drift};
    }
    function planJump(t) {
      const v=t.vehicle;
      t.x=v.x; t.z=v.z; t.yaw=v.yaw; t.floorY=v.mesh.position.y-.035;
      t.flight=t.stepOff ? .85 : .50+Math.min(.16,Math.abs(v.speed)*.006);
      const motion=velocity(v), speed=Math.hypot(motion.vx,motion.vz), travel=speed*t.flight;
      t.dirX=motion.vx/(speed || 1); t.dirZ=motion.vz/(speed || 1);
      // Sweep the arc at sub-metre intervals. Shorten the forward drift if a
      // wall, parked vehicle, bridge edge or water lies beside the roadway.
      for (const fraction of [1,.5,0]) {
        t.travel=travel*fraction;
        const steps=Math.ceil((Math.abs(t.travel)+v.spec.width+2)/.35);
        let previousY=K.walkHeightAt(v.x,v.z), valid=true;
        for (let i=1;i<=steps;i++) {
          const p=jumpPoint(t,i/steps), y=K.walkHeightAt(p.x,p.z);
          if (P.blocked(p.x,p.z) || Math.abs(y-previousY)>.7 ||
              fleet.some(other=>other!==v && contains(other,p.x,p.z,.32))) { valid=false; break; }
          previousY=y;
        }
        if (valid) return true;
      }
      return false;
    }
    function beginExit(v) {
      const t={exiting:true,phase:"exit-open",stepOff:v.type==="shuttle" && !v.speed && !v.impact,vehicle:v,side:v.mesh.userData.doorSide,
        kmh:Math.round(Math.abs(v.speed)*3.6),heading:v.impact ? Math.atan2(v.impact.vx,v.impact.vz) : v.yaw+(v.speed<0 ? Math.PI : 0),elapsed:0};
      if (!canOpen(v,t.side) || !planJump(t)) {
        K.toast?.(L("차문 옆에 공간이 필요합니다.","Leave room beside the door."));
        return;
      }
      transition=t; active=null;
      if (v.impact) v.impact.resume="parked";
      else if (t.stepOff) v.mode="boarding";
      else { v.mode="coasting"; coasting.add(v); }
    }
    function animateExit(t,dt) {
      const v=t.vehicle;
      t.elapsed+=dt;
      if (t.phase==="exit-close") {
        const u=Math.min(1,t.elapsed/shuttleDoorTime);
        setDoorOpen(v,1-ease(u));
        if (u===1) { v.mode=v.hp ? "parked" : "wreck"; transition=null; }
        return;
      }
      if (t.phase==="exit-open") {
        const u=Math.min(1,t.elapsed/(v.type==="shuttle" ? shuttleDoorTime : .22));
        setDoorOpen(v,ease(u));
        syncPlayer(v);
        if (u<1) return;
        if (!planJump(t)) {
          // Traffic can close the gap while the door is opening.
          coasting.delete(v); setDoorOpen(v,0); v.mode=v.hp ? "player" : "wreck";
          active=v; transition=null;
          K.toast?.(L("차문 옆이 막혔습니다.","The exit is blocked."));
          return;
        }
        v.occupant.visible=false; t.phase=t.stepOff ? "step-off" : "leap"; t.elapsed=0;
      }
      const u=Math.min(1,t.elapsed/t.flight), p=jumpPoint(t,u), ground=K.walkHeightAt(p.x,p.z);
      const seatY=t.floorY+.035+v.mesh.userData.seat.y-1.47;
      const jumpHeight=.43*Math.min(1,t.kmh/12)+.003*Math.min(t.kmh,100);
      const lift=4*u*(1-u)*jumpHeight;
      const crouch=1-ease(u);
      const heading=t.stepOff ? t.yaw+t.side*Math.PI/2 : t.heading;
      showPose(p,mix(seatY,ground,u)+lift,face(t.yaw,heading,u),t.stepOff ? 0 : .35*Math.sin(Math.PI*u),
        t.stepOff ? .15*crouch : .40+.9*Math.sin(Math.PI*u),1.2*crouch);
      if (t.stepOff) {
        if (u===1) { P.speed=0; t.phase="exit-close"; t.elapsed=0; }
        return;
      }
      P.mesh.rotation.z=-t.side*.46*Math.sin(Math.PI*u);
      setDoorOpen(v,1-ease(clamp((u-.55)/.45,0,1)));
      if (u===1) {
        P.speed=0; transition=null;
        if (!v.speed) v.mode=v.hp ? "parked" : "wreck";
        K.combat.landFromVehicle(t.kmh,t.heading);
      }
    }
    // Tyres dissipate a small sideways impulse while the driver retains control.
    // An AI driver also eases the offset back onto its scheduled lane.
    function stepRecoil(v,dt) {
      const r=v.recoil, lane=v.mode==="traffic";
      const drag=Math.exp(-5*dt), travel=(1-drag)/5, center=lane ? 1-Math.exp(-3*dt) : 0;
      const dx=r.vx*travel-r.offsetX*center, dz=r.vz*travel-r.offsetZ*center;
      const angle=r.spin*travel-r.angle*center, x=v.x+dx, z=v.z+dz, yaw=v.yaw+angle;
      if (clearGround(v,x,z,yaw) && !fleet.some(other=>other!==v && intersects(v,x,z,yaw,other,0))) {
        v.x=x; v.z=z; v.yaw=yaw;
        if (lane) { r.offsetX+=dx; r.offsetZ+=dz; r.angle+=angle; }
      }
      r.vx*=drag; r.vz*=drag; r.spin*=drag;
      r.vy=(r.vy-r.height*85*dt)*Math.exp(-9*dt);
      r.height+=r.vy*dt;
      if (Math.abs(r.vx)+Math.abs(r.vz)+Math.abs(r.spin)+Math.abs(r.vy)+Math.abs(r.height)<.0001 &&
          (!lane || Math.abs(r.offsetX)+Math.abs(r.offsetZ)+Math.abs(r.angle)<.0001)) v.recoil=null;
      place(v);
    }
    function update(dt) {
      if (claimedCar && active!==claimedCar && transition?.vehicle!==claimedCar) {
        K.net.releaseVehicle(K.vehicles.networkId(claimedCar),claimedCar);
        claimedCar=null;
      }
      ageBlasts(dt);
      for (const v of fleet) {
        for (const other of v.contacts) if (!intersects(v,v.x,v.z,v.yaw,other,.45)) v.contacts.delete(other);
        if (K.ambient?.replica(v)) {
          if (v.smoke && v.mesh.visible) updateSmoke(v,dt);
          continue;
        }
        if (v.recoil) stepRecoil(v,dt);
        if (v.impact) slide(v,dt);
        else if (v.mode==="rejoining") rejoin(v,dt);
        if (v.smoke && v.mesh.visible) updateSmoke(v,dt);
      }
      for (const v of coasting) {
        if (K.ambient?.replica(v)) { coasting.delete(v); continue; }
        v.speed=towards(v.speed,0,dt*(2.9+.055*Math.abs(v.speed)));
        moveVehicle(v,dt,0);
        if (!v.speed) {
          coasting.delete(v);
          if (transition?.vehicle!==v) v.mode=v.hp ? "parked" : "wreck";
        }
      }
      if (transition?.exiting) animateExit(transition,dt);
      else if (transition) animateEntry(dt);
    }
    function drive(dt,steer,throttle,brake) {
      const v=active;
      if (!v) return;
      if (!v.hp || v.impact || (K.shuttleJob?.servicing && K.shuttleJob.vehicle===v)) { syncPlayer(v); return; }
      steer=clamp(steer,-1,1); throttle=clamp(throttle,-1,1);
      v.driverSteer=-steer*.53;
      if (brake) v.speed=towards(v.speed,0,dt*15);
      else if (Math.abs(throttle)>.04) {
        const opposing = throttle*v.speed < 0;
        const power=.58+.42*v.hp/v.maxHp;
        v.speed += throttle*(opposing ? 10 : v.spec.accel*power)*dt;
        v.speed = clamp(v.speed,-5.5,v.spec.max*power);
      } else v.speed = towards(v.speed,0,(1.4+.035*Math.abs(v.speed))*dt);
      moveVehicle(v,dt,steer);
      if (active===v) syncPlayer(v);
    }
    function moveVehicle(v,dt,steer) {
      // Bicycle steering with a bounded turn rate and small swept steps. At
      // walking speed it pivots gradually, and reversing inverts the turn.
      const fromX=v.x,fromZ=v.z,startSpeed=v.speed;
      const distance=v.speed*dt, steps=Math.max(1,Math.ceil(Math.abs(distance)/.36));
      const curvature=Math.tan(steer*.53)/(v.spec.length*.64);
      const rotation=clamp(-distance*curvature,-1.55*dt,1.55*dt)/steps;
      for (let i=0; i<steps && v.speed; i++) {
        const facing=v.yaw+rotation*.5, yaw=v.yaw+rotation;
        const x=v.x+Math.sin(facing)*distance/steps, z=v.z+Math.cos(facing)*distance/steps;
        if (!clearGround(v,x,z,yaw)) {
          const sign=Math.sign(v.speed);
          loseCondition(v,impactSeverity(Math.abs(v.speed)),sign*Math.sin(facing),sign*Math.cos(facing));
          v.speed=0; break;
        }
        const other=fleet.find(o=>o!==v && intersects(v,x,z,yaw,o,0));
        if (other) {
          advanceToContact(v,x,z,yaw,other);
          place(v); collide(v,x,z,yaw,other); break;
        }
        v.x=x; v.z=z; v.yaw=yaw; place(v);
      }
      if (startSpeed) K.combat.hitByVehicle?.(v,fromX,fromZ,startSpeed);
    }
    function openDoor() {
      const v=transition?.vehicle;
      // Only car doors protrude outside the body's existing collision footprint.
      return v && v.type!=="shuttle" && Math.abs(v.hinge.rotation.y)>.08 ? doorLeaf(v,v.hinge.rotation.y) : null;
    }
    function occupiedAt(x,z,padding=.25,ignoreVehicle=null) {
      if (fleet.some(v => v!==ignoreVehicle && contains(v,x,z,padding))) return true;
      const leaf=openDoor();
      return !!leaf && transition.vehicle!==ignoreVehicle && contains(leaf,x,z,padding);
    }
    function createPatrol(x,z,yaw) {
      return spawn("sedan",null,0,{x,z,yaw},true);
    }
    function movePatrol(v,dt,steer=0) {
      if (v.hp && !v.impact) moveVehicle(v,dt,steer);
    }
    function removePatrol(v) {
      if (v.exploded && fleet.includes(v)) {
        if (!retiredPatrols.has(v)) retiredPatrols.set(v,12);
      } else disposePatrol(v);
    }
    function disposePatrol(v) {
      if (v.police) disposeVehicle(v);
    }
    function disposeVehicle(v) {
      const idx=fleet.indexOf(v);
      if (idx<0) return;
      fleet.splice(idx,1); coasting.delete(v);
      for (const o of fleet) o.contacts.delete(v);
      K.scene.remove(v.mesh);
      for (const name of ["bodywork","windows"]) {
        const geo=v.mesh.getObjectByName(name).geometry;
        if (geo!==models.get(v.model).getObjectByName(name).geometry) geo.dispose();
      }
      v.smoke?.dispose();
      v.wheels.dispose();
    }
    // Dispatch a driverless spare at the kerb, clear of the circulating buses.
    let dutyBus=null;
    function dispatchShuttle() {
      if (active || transition) return null;
      const spec=specs.shuttle;
      for (const offset of [-3.7,-13.7,6.5]) {
        const s=stops[0].s+offset, lane=routePose(olev,s,spec.length);
        const bay={...local(lane.x,lane.z,lane.yaw,-.65,0),yaw:lane.yaw,spec,dutyShuttle:true};
        if (contains(bay,P.pos.x,P.pos.z,.28) ||
            fleet.some(o=>o!==dutyBus && intersects(bay,bay.x,bay.z,bay.yaw,o,.38))) continue;
        if (dutyBus) disposeVehicle(dutyBus);
        dutyBus=spawn("shuttle",olev,s,bay);
        dutyBus.driver=false; dutyBus.occupant.visible=false;
        beginEntry(dutyBus);
        return dutyBus;
      }
      return null;
    }
    function releasePlayer() {
      const v=active || transition?.vehicle;
      if (!v) return;
      active=null; transition=null; coasting.delete(v);
      setDoorOpen(v,0); v.occupant.visible=v.driver;
      if (!v.impact) { v.speed=0; v.mode=v.hp ? "parked" : "wreck"; }
      showPose(P.pos,P.pos.y,P.yaw,0,0,0); P.speed=0;
    }
    function setSharedCondition(v,hp) {
      if (v.hp===hp) return;
      v.hp=hp;
      if (!hp && !v.exploded) markWreck(v);
      if (hp<=v.maxHp*.35) showSmoke(v);
      if (hp && v.exploded) {
        // Joining another room may restore a car that was wrecked in this one.
        const model=models.get(v.model), parts=[];
        model.traverse(o=>parts.push(o));
        let i=0;
        v.mesh.traverse(o=>{const original=parts[i++]; if (original && o.isMesh) {o.material=original.material;o.visible=original.visible;}});
        v.exploded=false;
      }
      if (hp>v.maxHp*.35 && v.smoke) { v.mesh.remove(v.smoke);v.smoke.dispose();v.smoke=null; }
    }
    function resumeAmbientCar(v) {
      if (v===active || v===transition?.vehicle || K.ambient?.remoteDriver(v)) return;
      v.pass=null; v.backFor=0; v.elevationAt=null; v.contacts.clear();
      if (v.mode==="coasting") coasting.add(v);
      else if (v.mode==="skidding" || v.mode==="rejoining") {
        // Reacquire the lane from the last shared position after the old host leaves.
        v.impact={resume:v.driver ? "traffic" : "parked"};
        finishSkid(v);
      } else if (v.mode==="player" || v.mode==="boarding") {
        v.mode=v.hp ? "parked" : "wreck"; v.speed=0; setDoorOpen(v,0);
      }
    }
    function reportedCrash(v,o,speed) {
      // A driver stops at the first overlap. Allow for one network sample of motion.
      if (Math.hypot(v.x-o.x,v.z-o.z)>(v.spec.length+o.spec.length)*.52+Math.min(3,Math.abs(speed)*.15)) return;
      const previous=v.speed;
      v.speed=speed; collide(v,v.x,v.z,v.yaw,o,true); v.speed=previous;
    }
    K.vehicles={ clonePatrol: () => cloneVehicleModel("sedan", true), setSharedCondition, resumeAmbientCar, reportedCrash, hurtSharedCar:(v,n)=>loseCondition(v,n,0,1), bodyPoint, hitBody, birdImpact, fleet, shuttle, shuttles, stops, get active() { return active; }, get transition() { return transition; },
      prompt, interact, animateEntry, drive, occupiedAt, update, createPatrol, movePatrol, removePatrol, releasePlayer,
      dispatchShuttle, shuttleDoorTime, setDoorOpen, canOpenDoor: v=>canOpen(v,v.mesh.userData.doorSide) };
    // If an abandoned car occupies a lane, move out and rejoin gradually.
    // A manoeuvre is checked against the mapped carriageway before it starts.
    function passPoint(route,s,pass) {
      const p=route.at(s);
      if (!pass) return p;
      const d=(s-pass.start+route.length)%route.length;
      if (d>pass.end) return p;
      const f=ease(clamp(Math.min(d/pass.ramp,(pass.end-d)/pass.ramp),0,1));
      const before=route.at(s-.5), after=route.at(s+.5);
      const yaw=Math.atan2(after.x-before.x,after.z-before.z);
      return local(p.x,p.z,yaw,pass.offset*f,0);
    }
    function trafficPose(v,s,pass=v.pass) {
      if (!pass) return routePose(v.route,s,v.spec.length);
      const c=passPoint(v.route,s,pass);
      const a=passPoint(v.route,s+v.spec.length*.36,pass);
      const b=passPoint(v.route,s-v.spec.length*.36,pass);
      return {...c,yaw:Math.atan2(a.x-b.x,a.z-b.z)};
    }
    function lanePose(v,s) {
      const p=trafficPose(v,s);
      if (v.recoil) { p.x+=v.recoil.offsetX; p.z+=v.recoil.offsetZ; p.yaw+=v.recoil.angle; }
      return p;
    }
    const carriageways=new Set(["unclassified","tertiary","residential","service"]);
    function planPass(v,other) {
      let first=Infinity,last=0;
      for (let d=1; d<=39; d++) {
        const p=routePose(v.route,v.s+d,v.spec.length);
        if (!intersects(v,p.x,p.z,p.yaw,other)) continue;
        first=Math.min(first,d); last=d;
      }
      if (first>20) return null;
      // A car can be abandoned immediately in front of an approaching driver.
      // Leave space to steer around it, backing up only into a clear lane.
      if (first<6) {
        v.backFor=7-first;
        return null;
      }
      const p=routePose(v.route,v.s+(first+last)/2,v.spec.length);
      const angle=p.yaw-other.yaw;
      const margin=(v.spec.width+other.spec.width*Math.abs(Math.cos(angle))+other.spec.length*Math.abs(Math.sin(angle)))/2+.52;
      const side=(other.x-p.x)*Math.cos(p.yaw)-(other.z-p.z)*Math.sin(p.yaw);
      const ramp=Math.min(first-1,8);
      const pass={start:v.s,ramp,end:last+2+ramp,offset:side+margin,pending:true};
      for (let d=0; d<=pass.end; d+=1.3) {
        const next=trafficPose(v,v.s+d,pass);
        if (intersects(v,next.x,next.z,next.yaw,other)) return null;
        for (const edge of [-.44,.44]) {
          const q=local(next.x,next.z,next.yaw,v.spec.width*edge,0);
          if (P.blocked(q.x,q.z) || !carriageways.has(K.roadAt(q.x,q.z)?.type)) return null;
        }
      }
      return pass;
    }
    function oncoming(v) {
      const sin=Math.sin(v.yaw),cos=Math.cos(v.yaw);
      return fleet.some(o => {
        if (o===v || o.mode!=="traffic" || Math.cos(o.yaw-v.yaw)>-.45) return false;
        const dx=o.x-v.x,dz=o.z-v.z, ahead=dx*sin+dz*cos;
        return ahead>-4 && ahead<v.pass.end+Math.max(18,o.speed*4) && Math.abs(dx*cos-dz*sin)<6;
      });
    }
    function displayTraffic(v) {
      const pos=v.mesh.position, dx=P.pos.x-v.x, dz=P.pos.z-v.z;
      const range=K.mobile || K.tier==="low" ? 340 : 530;
      v.mesh.visible=dx*dx+dz*dz<range*range;
      // Terrain/road lookup dominates the pose update. Keep horizontal motion
      // smooth every frame and resample height when crossing a metre of road.
      if (!v.elevationAt || Math.hypot(v.x-v.elevationAt.x,v.z-v.elevationAt.z)>.85) {
        v.elevationAt={x:v.x,z:v.z,y:K.walkHeightAt(v.x,v.z)+.035};
      }
      pos.set(v.x,v.elevationAt.y+(v.recoil?.height || 0),v.z); v.mesh.rotation.y=v.yaw;
    }
    function makeRoom(v,dt) {
      const d=Math.min(v.backFor,dt*1.5), s=(v.s-d+v.route.length)%v.route.length;
      const p=lanePose(v,s);
      const noRoom=fleet.some(o => o!==v && intersects(v,p.x,p.z,p.yaw,o)) ||
        (!active && contains({...v,...p},P.pos.x,P.pos.z,.45));
      if (noRoom) { v.backFor=0; v.checkIn=1; return; }
      v.s=s; Object.assign(v,p); v.backFor-=d;
      displayTraffic(v);
    }
    function checkParked(v,dt) {
      if (v.backFor>0) { makeRoom(v,dt); return true; }
      if (v.pass) {
        if ((v.s-v.pass.start+v.route.length)%v.route.length>v.pass.end) v.pass=null;
      } else {
        v.checkIn=Math.max(0,(v.checkIn||0)-dt);
        if (v.checkIn>0) return false;
        v.checkIn=.48;
        for (const other of fleet) {
          if (other.mode!=="parked" && other.mode!=="wreck" && !(other.mode==="player" && Math.abs(other.speed)<.3)) continue;
          if (Math.hypot(other.x-v.x,other.z-v.z)>34) continue;
          v.pass=planPass(v,other);
          if (v.pass) break;
        }
      }
      if (!v.pass?.pending) return false;
      if (oncoming(v)) return true;
      v.pass.pending=false;
      return false;
    }

    // Reserve the crossing before entering. Turning across the opposing lane
    // must not strand a bus and a turning car nose to nose in the intersection.
    // The longer clearances cover the shuttle's swept body at bends and junctions
    // where the ordinary routes cross it, including the tight W11 and KISTI turns.
    const crossings=[[-117.7,-81],[-61.8,-31.8],[-20.3,14.1],[26.5,-16.2],[222,422],[150.3,310.9],
      [25.9,-179.6,17],[194.4,-78.4,17],[472.6,9.3,17],[550.6,127.9,17],[408.4,343.8,17],
      [-25.5,618.8,17],[-140.5,713.3,17],[-293.5,450.9,17],[-507.2,-162.3,17],[-345.5,-196.6,17]
    ].map(([x,z,clearance=8])=>({x,z,clearance,owner:null}));
    function yieldAtCrossing(v,next) {
      for (const cross of crossings) {
        const range=cross.clearance+v.spec.length/2;
        const dx=next.x-cross.x, dz=next.z-cross.z, after=dx*dx+dz*dz;
        if (after>=range*range) continue;
        if (after>=(v.x-cross.x)**2+(v.z-cross.z)**2) continue;
        if (cross.owner && cross.owner!==v) return true;
        cross.owner=v;
      }
      return false;
    }
    K.onFrame(dt => {
      const leaf=openDoor();
      for (const cross of crossings) {
        const o=cross.owner;
        if (!o) continue;
        cross.idle=o.speed<.1 ? (cross.idle||0)+dt : 0;
        if (o.mode!=="traffic" || cross.idle>1.8 || Math.hypot(o.x-cross.x,o.z-cross.z)>cross.clearance+1+o.spec.length/2) {
          cross.owner=null; cross.idle=0;
        }
      }
      for (const v of fleet) {
        if (K.ambient?.replica(v)) continue;
        if (v.mode !== "traffic") { v.mesh.visible=true; continue; }
        // A stationary bus still needs to reappear when the player approaches.
        if (!v.speed) displayTraffic(v);
        if (v.wait > 0) {
          v.wait=Math.max(0,v.wait-dt);
          if (v.type==="shuttle") setDoorOpen(v,Math.min(1,v.doorOpen+dt/shuttleDoorTime,v.wait/shuttleDoorTime));
          continue;
        }
        if (checkParked(v,dt)) { v.speed=0; continue; }
        const route=v.route, isBus=v.type==="shuttle";
        const stop = isBus && route.stops[v.nextStop];
        const remaining=stop ? (stop.s-v.s+route.length)%route.length : Infinity;
        const cruise=isBus ? 8 : route===forecourt ? 5 : route===research || route===clinic ? 7 : 9;
        const target=Math.min(cruise,Math.sqrt(2*2.8*remaining));
        const speed=towards(v.speed,target,dt*(target<v.speed ? 3.2 : v.spec.accel));
        const gap=v.spec.length*.5+1.8+speed*.8;
        const ahead=passPoint(route,v.s+gap,v.pass);
        const occupied=fleet.some(o => o!==v && contains(o,ahead.x,ahead.z,o.mode==="traffic" ? .36 : .12));
        const onFoot=!active && Math.hypot(P.pos.x-ahead.x,P.pos.z-ahead.z)<1.55;
        const advance=Math.min(speed*dt,remaining);
        const s=(v.s+advance)%route.length, next=lanePose(v,s);
        const nextBody={...next,spec:v.spec};
        let playerInPath=!active && contains(nextBody,P.pos.x,P.pos.z,.4);
        if (K.net?.isHost && !playerInPath) {
          for (const peer of K.net.peers.values()) {
            if (peer.hp && !peer.pose.vehicle && (Math.hypot(peer.position.x-ahead.x,peer.position.z-ahead.z)<1.55 ||
                contains(nextBody,peer.position.x,peer.position.z,.4))) { playerInPath=true; break; }
          }
        }
        const doorInPath=leaf && intersects(v,next.x,next.z,next.yaw,leaf);
        if (occupied || onFoot || playerInPath || doorInPath || K.waterbirds?.shouldYield(v) ||
            fleet.some(o => o!==v && intersects(v,next.x,next.z,next.yaw,o)) || yieldAtCrossing(v,next)) {
          v.speed=0; continue;
        }
        const fromX=v.x,fromZ=v.z;
        v.speed=speed; v.s=s; Object.assign(v,next); displayTraffic(v);
        if (v.mesh.visible) K.combat.hitByVehicle?.(v,fromX,fromZ,speed);
        if (stop && remaining-advance < .08) {
          v.speed=0; v.s=stop.s; v.wait=5.5; v.nextStop=(v.nextStop+1)%route.stops.length;
        }
      }
      // Sample the actual displacement once per frame so brakes, reversing and
      // yielding traffic all agree with the visible wheels.
      for (const v of fleet) {
        const last=v.lastWheelPose, dx=v.x-last.x, dz=v.z-last.z;
        const travel=dx*Math.sin(v.yaw)+dz*Math.cos(v.yaw);
        const angle=v.yaw-last.yaw, turn=Math.atan2(Math.sin(angle),Math.cos(angle));
        last.x=v.x; last.z=v.z; last.yaw=v.yaw;
        if (v.exploded || !v.mesh.visible) continue;
        let steer=v.steerAngle;
        if (v===active && !v.impact) steer=v.driverSteer || 0;
        else if (!v.impact && Math.abs(travel)>.001)
          steer=clamp(Math.atan(v.spec.length*.64*turn/travel),-.53,.53);
        if (travel===0 && steer===v.steerAngle) continue;
        v.steerAngle=steer;
        v.rollAngle=(v.rollAngle+travel/v.mesh.userData.wheelRadius)%(2*Math.PI);
        setWheels(v);
      }
    });
  });
})();
