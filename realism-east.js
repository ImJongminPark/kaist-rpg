/* KAIST Daejeon east campus. Coordinates in plans are campus.json metres. */
(() => {
  const profiles = {};
  const hex = {
    tile: '#d3d3c9', slate: '#778084', clear: '#608487', white: '#dedfd6',
    mullion: '#8b979a', darkGlass: '#35505b', gray: '#aaaeb1', metal: '#677478'
  };
  function profile(style, wall, roof, glass, bay, front, floors, detail) {
    return {style, wall, roof, glass, bay, front, floors, ...(detail && {detail})};
  }
  function custom(floors, height, front, detail) {
    return {style: 'hall', wall: hex.tile, roof: hex.slate, glass: hex.clear, front, floors, height, custom: true, detail};
  }
  function worldPlan(c, points) { return points.map(([x,z]) => c.localPoint(x,z)); }
  function center(points) {
    return points.reduce(([x,z], p) => [x+p[0]/points.length,z+p[1]/points.length], [0,0]);
  }
  function scale(points, factor) {
    const [cx,cz] = center(points);
    return points.map(([x,z]) => [cx+(x-cx)*factor,cz+(z-cz)*factor]);
  }
  function tween(a,b,t) { return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]; }
  function side(c,a,b,lo,hi,color) {
    c.face([[a[0],lo,a[1]],[b[0],lo,b[1]],[b[0],hi,b[1]],[a[0],hi,a[1]]],color);
  }
  function triangulate(points) {
    return THREE.ShapeUtils.triangulateShape(points.map(([x,z]) => new THREE.Vector2(x,z)), []);
  }
  function cap(c,points,y,col) {
    for (const tri of triangulate(points)) c.face(tri.map(i => [points[i][0],y,points[i][1]]), col);
  }
  // Walls follow each return of the mapped footprint. Replace its own face with
  // the constituent pieces so glazing and spandrels never share a depth plane.
  function shell(c,points,lo,hi,wall,roof,glass,rows=0,pitch=3,vertical=.12,spandrel=.2) {
    for (let i=0;i<points.length;i++) {
      const a=points[i], b=points[(i+1)%points.length];
      if (!rows || Math.hypot(b[0]-a[0],b[1]-a[1])<1.2) {side(c,a,b,lo,hi,wall);continue;}
      const count=Math.max(1,Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/pitch));
      const floor=(hi-lo)/rows;
      for (let row=0;row<rows;row++) {
        const y=lo+row*floor, glassTop=y+floor*(1-spandrel);
        side(c,a,b,glassTop,y+floor,wall);
        for (let n=0;n<count;n++) {
          const start=tween(a,b,n/count), mid=tween(a,b,(n+1-vertical)/count), end=tween(a,b,(n+1)/count);
          side(c,start,mid,y,glassTop,glass);
          side(c,mid,end,y,glassTop,wall);
        }
      }
    }
    cap(c,points,hi,roof);
  }
  function beam(c,a,b,r,color){
    const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b);
    const dir=end.clone().sub(start).normalize();
    const across=dir.clone().cross(Math.abs(dir.y)<.9 ? new THREE.Vector3(0,1,0) : new THREE.Vector3(1,0,0)).normalize().multiplyScalar(r);
    const up=dir.clone().cross(across);
    const corner=(p,i)=>p.clone().addScaledVector(across,i===0||i===3?-1:1).addScaledVector(up,i<2?-1:1).toArray();
    for(let i=0;i<4;i++)c.face([corner(start,i),corner(start,(i+1)%4),corner(end,(i+1)%4),corner(end,i)],color);
  }
  function panel(c,x,z,w,y,h,color,barColor,bays,rows) {
    c.box(x,y,z,w,h,.18,color);
    for(let i=1;i<bays;i++) c.box(x+w*(i/bays-.5),y,z-.15,.12,h,.16,barColor);
    for(let i=1;i<rows;i++) c.box(x,y+h*i/rows,z-.15,w,.12,.16,barColor);
  }
  function canopy(c,x,w,projection,columns,color) {
    c.box(x,3.4,-projection/2,w,.38,projection,color);
    if (columns) for (const side of [-1,1]) c.box(x+side*(w/2-.27),0,-projection+.28,.33,3.4,.33,color);
  }
  function glazingBay(c,fraction,heightFraction,color) {
    const w=c.width*fraction; panel(c,0,-.15,w,.3,c.height*heightFraction,color,hex.mullion,Math.max(2,Math.round(w/1.7)),c.floors);
  }
  const lab = (front,floors,detail) => profile('panel','#b76b50','#8c8e87','#48585a',3.45,front,floors,detail);
  // The end stairs are tall grey metal shells after the 2022 terracotta refit.
  function stairEnd(c,worldX,worldZ,r) {
    const [x,z]=c.localPoint(worldX,worldZ);
    c.cylinder(x,0,z,r,c.height+.6,'#74787c',16);
  }

  profiles.E1 = profile('ribbon','#d4d3ca','#a5a9a4','#587071',2.05,148,1,c => {
    c.box(0,c.height-.63,c.depth/2,c.width+1,.71,c.depth+1,'#babdb7');
    // These paired portals stand beside the two carriageways, well south of the booth.
    for(const [cx,cz] of [[240.55,467.6],[260.0,455.1]]) {
      const base=c.groundOffset(cx,cz);
      const rect=(s,t,halfWidth)=>worldPlan(c,[[s,-halfWidth],[t,-halfWidth],[t,halfWidth],[s,halfWidth]].map(
        ([along,across])=>[cx+.54*along+.842*across,cz+.842*along-.54*across]));
      for(const [s,t] of [[-2.8,-1.45],[1.45,2.8]]) {
        shell(c,rect(s-.15,t+.15,.98),base-.22,base+1.65,'#b6b2a8','#ccc8bd');
        const stone=rect(s,t,.84);
        for(let i=0;i<9;i++){
          const y=base+1.65+i*1.13;
          shell(c,stone,y,y+1.10,'#d2cec3','#ccc9c0');
          shell(c,stone,y+1.10,y+1.13,'#aba99f','#b4b1a7');
        }
      }
      shell(c,rect(-2.79,2.79,.84),base+8.02,base+9.08,'#c8c5b8','#ccc9bf');
      shell(c,rect(-2.8,2.8,.84),base+11.81,base+12.55,'#cccac0','#c4c5bb');
      shell(c,rect(-2.83,2.83,.87),base+12.55,base+12.66,'#666862','#6a6a62');
    }
    const [x,z]=c.localPoint(250.5,461.8), y=c.groundOffset(250.5,461.8);
    // Photo of the south entrance: a planted median runs out from the name stone.
    const bedLength=13.6, half=2.5, run=(d)=>z-d;
    for(let row=0;row<12;row++){
      const a=run(row*bedLength/12), b=run((row+1)*bedLength/12);
      const grade=(px,pz)=>c.groundAt(px,pz);
      for(const [l,r,tint,h] of [[-half,-half+.13,'#a5a499',.12],[-half+.13,-1.74,'#c7a83a',.33],
        [-1.74,1.74,'#4c6b37',.42],[1.74,half-.13,'#d6b23c',.33],[half-.13,half,'#a5a499',.12]]){
        const top=[[x+l,grade(x+l,a)+h,a],[x+r,grade(x+r,a)+h,a],[x+r,grade(x+r,b)+h,b],[x+l,grade(x+l,b)+h,b]];
        c.face(top,tint);
        for(const edge of [[0,3],[1,2],...(row===11?[[2,3]]:[])]) {
          const [u,v]=edge.map(i=>top[i]);c.face([u,v,[v[0],v[1]-h-.12,v[2]],[u[0],u[1]-h-.12,u[2]]],tint);
        }
      }
    }
    c.box(x,y-.12,z,5.15,1.55,.65,'#bbbab2');
    c.sign('KAIST  한국과학기술원',x,y+.87,z-.34,4.75,.55);
  });
  const industrial = front => profile('ribbon','#c6c7c2','#8d9696','#536668',3.5,front,4);
  profiles.E2 = industrial(147);
  profiles['E2-1'] = industrial(147);
  profiles['E2-2'] = industrial(328);
  profiles.E3 = profile('ribbon','#a9afa9','#7a8382','#506564',3.2,237,4,c => {
    canopy(c,0,Math.min(c.width*.56,15),2.7,true,'#888b7d');
  });
  // The 2026 campus map shows the two departmental wings and enclosed links
  // as members of E3. These OSM ways do not carry their campus numbers.
  profiles['osm:543304601'] = profile('ribbon','#bcc4c1','#858e92','#576e72',3.3,147,7);
  profiles['osm:543304602'] = profile('panel','#c7c8bf','#909796','#526266',3.5,147,5);
  profiles['osm:543304604'] = profile('panel','#c4c6bd','#9ba09c','#576b6e',3.25,147,4,c => {
    const w=Math.min(10,c.width*.7); canopy(c,0,w,2.6,true,'#babcaf');
    c.box(0,3.32,-1.8,w-.28,.14,2.9,'#b56b34');
  });
  for (const id of [543304600,543304603,543304606]) {
    profiles['osm:'+id] = profile('ribbon','#bac1bb','#888f8c','#778b89',3.8,147,id===543304600?2:3);
  }
  profiles['E3-3'] = profile('panel','#b1bbc2','#899394','#6f8b9b',4.6,235,4,c => {
    const w=Math.min(10,c.width*.45);
    c.box(-c.width*.2,0,-.62,w,c.height+1.3,1.4,'#707f87');
    panel(c,-c.width*.2,-1.36,w*.6,2.7,c.height-3.1,hex.darkGlass,'#85969c',3,4);
  });
  profiles['E3-4'] = profile('utility','#c7ccc6','#929b96','#758582',5.6,238,2,c => {
    const w=Math.min(c.width*.65,11); canopy(c,0,w,2.8,false,'#cbd0c9');
    c.box(0,.05,-.11,w*.5,3.25,.22,'#9aa7ac');
  });
  profiles['E3-5'] = custom(6,23.8,78,c => {
    // The six-storey slab abuts the older E3 to the north. The long wing down
    // the street on the south is only two storeys tall in the completion photo.
    const tower=worldPlan(c,[[375.5,243.7],[381.0,216.7],[363.2,210.4],[356.8,239.8]]);
    const low=worldPlan(c,[[347.8,236.3],[375.7,281.8],[392.6,271.6],[375.5,243.7],[359.2,229.5]]);
    function glazing(a,b,lo,hi,rows,bays){
      const frame='#a6b4b7',tints=['#598794','#4f7888','#6c9497','#456d81'];
      for(let f=0;f<rows;f++){
        const y=lo+(hi-lo)*f/rows,top=lo+(hi-lo)*(f+1)/rows;
        side(c,a,b,top-.10,top,frame);
        for(let k=0;k<bays;k++){
          const l=tween(a,b,k/bays),m=tween(a,b,(k+.95)/bays),r=tween(a,b,(k+1)/bays);
          side(c,l,m,y,top-.10,tints[(k+f*3)%4]);side(c,m,r,y,top-.10,frame);
        }
      }
    }
    shell(c,scale(low,.96),0,3.7,'#8d8175','#888a82','#4d6567',1,2.4,.15,.1);
    for(let i=0;i<low.length;i++){
      const a=low[i],b=low[(i+1)%low.length];
      if(i===2) {glazing(a,b,3.7,6.25,1,9);side(c,a,b,6.25,9.2,'#d4d6cc');}
      else {
        const l=tween(a,b,.18),r=tween(a,b,.72);
        side(c,a,b,3.7,5.5,'#d1d2c8');side(c,a,b,6.8,9.2,'#d1d2c8');
        side(c,a,l,5.5,6.8,'#d1d2c8');glazing(l,r,5.5,6.8,1,7);side(c,r,b,5.5,6.8,'#d1d2c8');
      }
    }
    cap(c,low,9.2,'#a3a69e');cap(c,tower,c.height,'#a7aca7');
    for(let i=1;i<4;i++){
      const a=tower[i],b=tower[(i+1)%4];
      if(i===3)glazing(a,b,0,c.height,6,8);
      else {
        side(c,a,b,0,c.height,'#cacec7');
        const section=t=>tween(center(tower),tween(a,b,t),1.004);
        glazing(section(.13),section(.76),4,c.height-1.4,5,6);
      }
    }
    const [a,b]=tower,left=tween(a,b,.245),right=tween(a,b,.952);
    glazing(a,left,0,c.height,12,5);
    glazing(left,right,0,7.3,4,11);
    side(c,right,b,0,c.height,'#d6d9d1');
    glazing(left,right,c.height-1.35,c.height,1,11);
    for(let row=0;row<4;row++){
      const y=7.3+row*(c.height-8.65)/4, step=(c.height-8.65)/4;
      side(c,left,right,y,y+.50,'#d1d5cb');side(c,left,right,y+step-.6,y+step,'#d1d5cb');
      const edgeA=tween(center(tower),left,1.012),edgeB=tween(center(tower),right,1.012);
      for(const band of [y+.07,y+.35]){
        side(c,edgeA,edgeB,band,band+.10,'#bdc6c5');
        c.face([[left[0],band+.1,left[1]],[right[0],band+.1,right[1]],[edgeB[0],band+.1,edgeB[1]],[edgeA[0],band+.1,edgeA[1]]],'#e0e3d9');
      }
      for(let k=0;k<8;k++){
        const l=tween(left,right,k/8),j=tween(left,right,(k+.25)/8),r=tween(left,right,(k+1)/8);
        side(c,l,j,y+.50,y+step-.6,'#d4d7cf');glazing(j,r,y+.50,y+step-.6,1,2);
      }
    }
    const upperPlant=worldPlan(c,[[363,225],[369,226],[372,213],[366,212]]);
    shell(c,upperPlant,c.height,c.height+1.35,'#c5c7bd','#bcc0b8');
  });
  profiles.E4 = custom(5,23.8,235,c => {
    const outer=worldPlan(c,[[208,191],[247,250],[306,212],[268,153]]);
    const podium=scale(outer,.72);
    shell(c,podium,0,7.6,'#8e999a','#9da5a1','#39494b',2,4,.16,.12);
    shell(c,scale(outer,.88),3.8,4.46,'#e2e2d9',hex.white);
    for(const sideIndex of [0,1,2,3]) {
      for(const t of [.15,.5,.85]) {
        const p=tween(outer[sideIndex],outer[(sideIndex+1)%4],t);
        const [x,z]=tween(p,center(outer),.13); c.cylinder(x,0,z,.72,7.7,'#cdd0ca',10);
      }
    }
    const skylight=worldPlan(c,[[226,194],[236,207],[270,185],[259,163],[237,177]]);
    const ridge=c.localPoint(246,178);
    for(let i=0;i<skylight.length;i++){
      const a=skylight[i], b=skylight[(i+1)%skylight.length];
      const low=[a[0],c.height+.16,a[1]],peak=[ridge[0],c.height+3.43,ridge[1]];
      c.face([low,[b[0],c.height+.14,b[1]],peak],['#49646a','#738c90','#55727b','#739297','#587179'][i]);
      beam(c,low,peak,.105,'#c4ceca');
    }
    const rampA=worldPlan(c,[[214,192],[218,189],[241,224],[237,227]]);
    const [a,b,d,e]=rampA;
    c.face([[a[0],.4,a[1]],[b[0],.4,b[1]],[d[0],4.5,d[1]],[e[0],4.5,e[1]]],'#cccec3');
    for(const [low,high] of [[a,e],[b,d]]) {
      c.face([[low[0],.23,low[1]],[high[0],4.32,high[1]],[high[0],5.19,high[1]],[low[0],1.1,low[1]]],'#d6d7cd');
    }
    cap(c,outer,7.7,'#414c4c');
    cap(c,outer,c.height,'#8d9c98');
    const frontEdge=scale(outer,1.014);
    const shades=['#476570','#527482','#3e5969','#5a7d85','#506d79'];
    for(let i=0;i<4;i++) {
      const j=(i+1)%4, a=outer[i], b=outer[j], length=Math.hypot(a[0]-b[0],a[1]-b[1]);
      const bays=Math.round(length/1.46), story=(c.height-7.7)/3;
      for(let k=0;k<bays;k++){
        const start=tween(a,b,k/bays), stop=tween(a,b,(k+.93)/bays), end=tween(a,b,(k+1)/bays);
        for(let f=0;f<3;f++){
          const y=7.7+story*f, upper=y+story*.73;
          side(c,start,stop,y,upper,shades[(k*17+f*3+i)%5]);
          side(c,start,stop,upper,upper+.1,'#77898d');
          side(c,start,stop,upper+.1,y+story-.28,shades[(k*17+f*3+i+1)%5]);
          side(c,start,stop,y+story-.28,y+story,'#8d999a');
        }
        side(c,stop,end,7.7,c.height,'#819398');
        const tip=tween(frontEdge[i],frontEdge[j],(k+.9)/bays), lip=tween(frontEdge[i],frontEdge[j],(k+1)/bays);
        const low=7.7+(k%5===0?story*.22:0), high=c.height-(k%7===0?story*.33:0);
        side(c,stop,tip,low,high,'#415560');
        side(c,tip,lip,low,high,k%3===0?'#91a2a7':'#687d83');
        side(c,lip,end,low,high,'#4a626b');
      }
    }
  });
  profiles.E5 = profile('glass','#c0cbc9','#969e9c','#50899b',2.4,235,3,c => {
    c.box(0,c.height*.42,-.2,c.width,.92,.6,'#c6cac3');
  });
  profiles.E6 = lab(100,4,c=>{stairEnd(c,321,30,5.6);});
  profiles['E6-1'] = lab(188,3,c => {stairEnd(c,338,64,4.05);canopy(c,0,Math.min(8,c.width*.65),1.85,false,'#70675f');});
  profiles['E6-2'] = lab(280,4,c => {stairEnd(c,245,11,4);canopy(c,0,Math.min(7,c.width*.7),1.3,false,'#dfdfd4');});
  profiles['E6-3'] = lab(190,4,c => {
    stairEnd(c,393,11,4);
    const w=Math.min(7,c.width*.7);canopy(c,0,w,1.3,false,'#b8a993');
    for (const s of [-1,1]) c.box(s*w*.42,0,-.5,.47,3.4,.8,'#797b77');
  });
  profiles['E6-4'] = lab(282,5,c => {
    const w=Math.min(7,c.width*.75), y=3.5;
    for (const s of [-1,1]) {
      c.face([[s*w/2,y,0],[0,y+1.1,0],[0,y+1.1,-4.1],[s*w/2,y,-4.1]],'#b5c5c4');
      for(const z of [-.35,-2.05,-3.9]) c.box(s*w*.47,0,z,.13,y,.13,hex.metal);
    }
  });
  profiles['E6-5'] = custom(7,27.1,258,c => {
    const north=worldPlan(c,[[219,-58.6],[254.7,-51.4],[251.0,-33.8],[215.9,-40.2]]);
    shell(c,north,0,c.height,'#a7b3a7','#8f9a98','#6d918a',7,1.85,.1,.15);
    const wing=worldPlan(c,[[240.6,-35.2],[255.1,-33],[247.8,2.4],[234.3,-4.5]]);
    shell(c,wing,4.1,8.2,'#adb7ad','#9da69e','#6a918c',1,2.15,.08,.12);
    cap(c,wing,4.1,'#c8cebf');
    for(const i of [0,1,2,3]){
      const a=wing[i],b=wing[(i+1)%4],count=Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/7);
      for(let k=0;k<count;k++) {const [x,z]=tween(a,b,k/count);c.box(x,0,z,.42,4.1,.42,'#b8bfb2');}
    }
  });
  profiles['E6-6'] = profile('ribbon','#a8b1b5','#8e9b9d','#5b727d',2.9,0,6,c => {
    for(let i=0;i<c.polygon.length;i++) {
      const a=c.polygon[i], b=c.polygon[(i+1)%c.polygon.length], len=Math.hypot(a[0]-b[0],a[1]-b[1]);
      if(len<11) continue;
      const n=Math.round(len/.96);
      for(let k=0;k<n;k++) {
        const [x,z]=tween(a,b,(k+.5)/n);
        c.box(x,2.9,z,.15,c.height-2.9,.28,'#bec6c9');
      }
    }
  });
  profiles.E7 = profile('panel','#cfcdc7','#8d9496','#778e92',3.45,238,8,c => {
    const w=c.width*.14;
    c.box(-c.width*.41,0,-.12,w,c.height+.95,.84,'#a49990');
    c.box(0,c.height-.36,-.4,c.width+.6,.78,1.65,'#655d58');
    canopy(c,0,Math.min(6,c.width*.48),1.9,true,'#d1d0c8');
    c.sign('E7',-c.width*.41,c.height-1.15,-.63,1.6,.65);
  });
  // A hipped roof with actual ridge and eaves. A dormer has a front, glazing,
  // paired roof pitches and side cheeks sunk into the main roof.
  function hipped(c,a,b,w,y,rise,roof,dormers=false) {
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const tx=(b[0]-a[0])/length, tz=(b[1]-a[1])/length;
    const v=(s,t,h)=>[a[0]+tx*s-tz*t,h,a[1]+tz*s+tx*t];
    const e=w/2,hip=Math.min(e*.72,length*.18),r0=v(hip,0,y+rise),r1=v(length-hip,0,y+rise);
    for (const s of [-1,1]) {
      c.face([v(0,s*e,y),v(length,s*e,y),r1,r0],roof);
      if(!dormers) continue;
      const n=Math.max(0,Math.floor((length-4)/6));
      for(let i=0;i<n;i++){
        const u=(i+1)*length/(n+1), outer=s*e*.86,inner=s*e*.31;
        const front=[v(u-1.05,outer,y+.28),v(u+1.05,outer,y+.28),v(u+1.05,outer,y+1.95),v(u-1.05,outer,y+1.95)];
        c.face(front,'#dcd9c8');
        c.face([v(u-.75,outer+s*.025,y+.4),v(u+.75,outer+s*.025,y+.4),v(u+.75,outer+s*.025,y+1.8),v(u-.75,outer+s*.025,y+1.8)],'#567179');
        c.face([front[3],front[2],v(u,outer,y+2.85)],'#e0dcca');
        for(const sign of [-1,1]){
          c.face([v(u+sign*1.16,outer,y+1.94),v(u,outer,y+2.9),v(u,inner,y+2.9),v(u+sign*1.16,inner,y+1.94)],roof);
          c.face([v(u+sign*1.04,outer,y+.3),v(u+sign*1.04,inner,y+.3),v(u+sign*1.04,inner,y+1.92),v(u+sign*1.04,outer,y+1.92)],'#c1bfae');
        }
      }
    }
    c.face([v(0,-e,y),v(0,e,y),r0],roof);
    c.face([v(length,e,y),v(length,-e,y),r1],roof);
  }
  profiles.E8 = profile('dorm','#d6d1ba','#5c625e','#687877',3.9,147,3,c => {
    const wings=[
      [[410,-143],[434,-138]],[[434,-138],[459,-153]],[[459,-153],[478,-162]],[[478,-162],[498,-158]],
      [[431,-110],[455,-105]],[[455,-105],[475,-117]],[[458,-150],[482,-115]],
      [[533,-184],[560,-178]],[[560,-178],[581,-147]],
      [[510,-155],[534,-150]],[[534,-150],[547,-132]],
      [[519,-108],[534,-89]],[[534,-89],[554,-85]],
      [[549,-132],[565,-111]],[[565,-111],[587,-107]]
    ];
    for(const [a,b] of wings) hipped(c,c.localPoint(...a),c.localPoint(...b),12.3,c.height+.03,3.55,'#555d59',true);
  });
  profiles.E8.height=11.1;
  profiles.E9 = custom(5,24.2,148,c => {
    const p=c.polygon, ground=scale(p,.93);
    shell(c,ground,0,3.85,'#9b9b93','#abaaa0','#45575a',1,3.6,.1,.08);
    shell(c,p,3.85,4.68,'#c7c4b9','#ccc9bc');
    shell(c,scale(p,.975),4.68,8.1,'#bab6a9','#b2afa4','#575953',1,5.8,.14,.15);
    shell(c,p,8.1,16.25,'#d9d8cb','#a6a598','#465358',7,1.52,.27,.37);
    const tip=worldPlan(c,[[148,141],[165,145],[184,64],[167,60]]);
    const heel=tip.slice();
    heel[0]=tween(tip[0],tip[3],.19);heel[1]=tween(tip[1],tip[2],.19);
    c.face([[tip[0][0],18.3,tip[0][1]],[tip[1][0],18.3,tip[1][1]],[heel[1][0],15.8,heel[1][1]],[heel[0][0],15.8,heel[0][1]]],'#a2876c');
    for(const [a,b] of [[0,3],[1,2]]) {
      c.face([[tip[a][0],18.3,tip[a][1]],[heel[a][0],15.8,heel[a][1]],[tip[b][0],15.8,tip[b][1]],[tip[b][0],18.3,tip[b][1]]],'#706355');
      side(c,tip[a],tip[b],18.3,c.height,'#675e55');
    }
    side(c,tip[2],tip[3],15.8,c.height,'#786c5d');cap(c,tip,c.height,'#4a4745');
    const [a,b]=tip;
    side(c,a,b,18.3,18.92,'#514b45');side(c,a,b,c.height-.6,c.height,'#514b45');
    side(c,a,tween(a,b,.055),18.92,c.height-.6,'#57514a');side(c,tween(a,b,.945),b,18.92,c.height-.6,'#57514a');
    for(let i=0;i<8;i++) {
      const t=.055+.89*i/8,mid=t+.89/8-.009;
      side(c,tween(a,b,t),tween(a,b,mid),18.92,c.height-.6,'#496674');
      side(c,tween(a,b,mid),tween(a,b,t+.89/8),18.92,c.height-.6,'#979792');
    }
  });
  const warehouse=()=>profile('utility','#d4d6cb','#a6aaaa','#617676',4.9,149,2,c => {
    c.box(0,c.height-.5,-.26,c.width,.54,.82,'#e4e1d6');
  });
  profiles.E10=profile('brick','#865f50','#8b8980','#74827d',4.5,148,2,c=>{
    const w=c.width*.32;
    c.box(-c.width*.32,0,-.18,w,c.height,.51,'#deddd1');
    c.box(0,c.height-.82,-.08,c.width,.82,.35,'#d8d7c9');
    for(const t of [-.32,-.16,.02,.22]){
      const x=c.width*t,z=c.depth*.56;
      c.cylinder(x,c.height,z,.1,2.8,'#a3a8a3',6);
      c.box(x,c.height+.8,z,.43,1.55,.32,'#c8cbc2');
    }
  });
  profiles['osm:1525077033']=warehouse();
  profiles.E11=profile('ribbon','#d0c6b7','#9ca59e','#6f9b99',2.95,148,5,c => {
    panel(c,-c.width*.29,-.12,c.width*.13,.28,c.height-.6,'#628b9b','#97aaa9',4,5);
    for(let i=1;i<5;i++) c.box(0,c.height*i/5,-.2,c.width,.34,.72,'#b8c5bc');
  });
  profiles.E12=profile('utility','#867568','#a6a49b','#596566',6,148,2,c => {
    const [x,z]=c.localPoint(311,-145);
    c.box(0,c.height-1.38,-.22,c.width,1.42,.55,'#d2d1c5');
    c.cylinder(x,c.height,z,1.35,10.2,'#928278',12);
    c.cylinder(x,c.height+10.2,z,1.47,.32,'#635d58',12);
  });
  profiles.E13=profile('ribbon','#cbcac0','#9b9e98','#617d90',3.65,180,3,c => {
    glazingBay(c,.23,1.02,'#51758a');
    // Satellite ground-station dish, west end of the building in the map.
    const [x,z]=c.localPoint(438,-285);
    const base=c.height, r=3.75, h=base+3.15;
    c.cylinder(x,base,z,1.05,.5,'#bebfb6',12);
    c.cylinder(x,base+.45,z,.65,2.55,'#a3ada9',12);
    const dish=(i,j)=>{
      const angle=i*Math.PI*2/16, rad=r*j/3, lift=1.45*(j/3)**2, tilt=.56;
      const u=rad*Math.cos(angle), v=rad*Math.sin(angle);
      return [x+u,h+v*Math.sin(tilt)+lift*Math.cos(tilt),z+v*Math.cos(tilt)-lift*Math.sin(tilt)];
    };
    for(let i=0;i<16;i++){
      for(let j=0;j<3;j++){
        const verts=[dish(i,j),dish(i,j+1),dish(i+1,j+1)];
        if(j>0)verts.push(dish(i+1,j));
        c.face(verts,(i+j)%2?'#dadbd1':'#c7c9bd');
      }
      const rim=dish(i,3);
      beam(c,rim,dish(i+1,3),.065,'#a0a59d');
      if(i%2===0)beam(c,[x,h-.74,z],rim,.085,'#939c95');
      if(i%4===0)beam(c,rim,[x,h+2.57,z-1.25],.055,'#b4b9ad');
    }
    const [cx,cz]=c.localPoint(493,-291), radius=6.5;
    c.cylinder(cx,base,cz,radius,1.3,'#d0d2cc',20);
    const globe=(j,i)=>{
      const a=j*Math.PI*2/20,t=i*Math.PI/8;
      return [cx+radius*Math.cos(a)*Math.cos(t),base+1.3+radius*Math.sin(t),cz+radius*Math.sin(a)*Math.cos(t)];
    };
    for(let i=0;i<4;i++) for(let j=0;j<20;j++){
      const quad=[globe(j,i),globe(j+1,i),globe(j+1,i+1)];
      if(i<3) quad.push(globe(j,i+1));
      c.face(quad,'#e3e4db');
    }
  });
  profiles.E14=profile('ribbon','#d1d2c9','#9a9d96','#4e585a',4.25,148,4,c=>{
    const w=Math.min(c.width*.56,17);
    panel(c,0,-.22,w,0,c.height*.52,'#597781','#98a5a6',Math.ceil(w/2),2);
    for (const s of [-1,1]) c.box(s*(w/2+.3),0,-.36,.64,c.height*.56,1,'#42536b');
    canopy(c,0,w*.75,3.35,true,'#dbd9cd');
  });
  profiles.E15=profile('hall','#84695b','#79564a','#615d55',5.6,0,2,c=>{
    cap(c,c.polygon,c.height+.025,'#904838');
    const clerestory=worldPlan(c,[[151,-252],[161,-262],[170,-254],[183,-254],[183,-231],[157,-231],[157,-248]]);
    const eaves=scale(clerestory,1.47), top=c.height+3.8;
    shell(c,clerestory,c.height,top,'#7e6051','#c4c0b3');
    for(let i=0;i<eaves.length;i++){
      const j=(i+1)%eaves.length;
      c.face([[eaves[i][0],c.height+.3,eaves[i][1]],[eaves[j][0],c.height+.3,eaves[j][1]],
        [clerestory[j][0],top,clerestory[j][1]],[clerestory[i][0],top,clerestory[i][1]]],'#964b3d');
    }
    hipped(c,c.localPoint(205,-222),c.localPoint(205,-190),32,c.height+.05,2.1,'#975043');
    canopy(c,0,Math.min(c.width*.8,12),3,true,'#716e62');
    c.sign('E15',c.width*.4,c.height*.65,-.06,1.9,.65);
  });
  profiles.E16=custom(11,42.4,236,c=>{
    shell(c,c.polygon,0,8.1,'#b2927f','#aba396','#586c68',2,3.8,.44,.42);
    const tower=worldPlan(c,[[58,-178],[98,-207],[102,-195],[66,-169]]);
    shell(c,tower,8.1,c.height,'#9eaaa6','#aeb7b0','#537c7c',9,2.05,.15,.13);
    for(const i of [1,3]) {
      const end=scale(tower,1.008);
      side(c,end[i],end[(i+1)%4],8.1,c.height,'#d0c8bb');
    }
  });
  profiles['E16-1']=profile('stone','#d7cabe','#aaa599','#789999',3.6,234,5,c=>{
    const w=c.width*.59;
    panel(c,0,-.14,w,c.height*.42,c.height*.53,'#719595','#adbbaf',Math.max(3,Math.round(w/1.45)),2);
    c.box(0,c.height*.26,-.18,c.width,.65,.65,'#ba9981');
  });
  profiles.E18=profile('panel','#c3c8c9','#a2aaac','#56879d',3.75,147,4,c=>{
    const w=c.width*.44;
    c.box(c.width*.2,c.height*.18,-.24,w,c.height*.72,.72,'#b3b7ba');
    for(let i=0;i<8;i++) c.box(c.width*.2,c.height*(.23+i*.079),-.65,w*.82,.12,.18,'#939ca0');
  });
  profiles.E19=custom(9,35.8,147,c=>{
    shell(c,c.polygon,0,10.9,'#c9ceca','#acb7b3','#718e96',2,5,.28,.48);
    const tower=worldPlan(c,[[496,223],[507,239],[563,204],[552,188]]);
    shell(c,tower,10.9,c.height,'#c6d0cf','#aab5b4','#638391',6,2.3,.07,.30);
    const spine=worldPlan(c,[[494,222],[498,228],[555,192],[551,186]]);
    shell(c,spine,10.9,c.height+2.35,'#c6c9c4','#aaaead','#7e9397',1,6,.69,.56);
  });
  profiles.E20=profile('stone','#cbb18d','#766858','#839289',3.8,180,2,c=>{
    hipped(c,c.localPoint(528,-285),c.localPoint(547,-285),10,c.height,.95,'#706455');
  });
  profiles.E21=custom(3,14.6,235,c=>{
    const p=c.polygon;
    shell(c,scale(p,.94),0,4.1,'#bfc6bc','#bcc1b5','#568a96',1,2.05,.085,.06);
    shell(c,p,4.1,4.62,'#d9dbcd','#afb9af');
    shell(c,p,4.62,c.height-.85,'#8fa7a5','#b6bbae','#4a8190',2,2.05,.08,.12);
    shell(c,p,c.height-.85,c.height,'#d7dace','#b7baaf');
    const ends=[[[757.9,88.1],[767.1,99.9]],[[761.3,40.4],[770.4,32.7]]];
    for(const endsWorld of ends) {const [a,b]=worldPlan(c,endsWorld);side(c,a,b,4.1,c.height,'#cccec1');}
    const [x,z]=c.localPoint(780,63.9);
    c.cylinder(x,0,z,2.65,c.height,'#d6d6c7',20);
    for(const [ax,az,bx,bz] of [[763,40,781,64],[758,88,781,64]]) {
      const a=c.localPoint(ax,az),b=c.localPoint(bx,bz);
      side(c,a,b,c.height-.09,c.height+.72,'#dedfd2');
    }
  });
  profiles.E22=profile('glass','#b5bfc0','#a8afa8','#536d73',2.35,237,6,c=>{
    const poly=c.polygon;
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length],l=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if(l<11)continue;
      const n=Math.round(l/2.45);
      for(let k=0;k<n;k++){
        const q=tween(a,b,(k+.5)/n);
        c.box(q[0],3.8,q[1],.51,c.height-3.65,.51,'#c3cac3');
      }
    }
  });
  profiles['폐기물 처리장 및 냉각가스 보관소']=profile('utility','#b7bdb6','#a7afa8','#6f8181',5.5,147,1);
  profiles['카이스트약국']=profile('glass','#d1d0bd','#a0a399','#68827d',2.15,235,1,c=>{
    canopy(c,0,c.width+.35,1.3,true,'#cccbbc');
    c.box(0,c.height-.65,-.28,c.width+.55,.69,.64,'#c8c6b2');
  });
  profiles['캘리포니아 베이커리&카페']=profile('glass','#d7d5c8','#adb3aa','#647c79',2.5,280,1,c=>{
    c.box(0,c.height-.96,-.18,c.width,.74,.44,'#ebe2d0');
    c.box(0,c.height-.24,-.23,c.width,.15,.5,'#aa4b2f');
    c.box(0,c.height-1.04,-.23,c.width,.12,.5,'#aa4b2f');
    c.sign('California',0,c.height-.59,-.44,c.width*.8,.58);
  });
  profiles['캘리포니아 베이커리&카페'].height=4.05;
  profiles['KAIST 미술관']=custom(3,13.6,56,c=>{
    const p=c.polygon;
    shell(c,scale(p,.76),0,3.8,'#a7aaa2','#bdbaae','#526666',1,3.1,.12,.07);
    shell(c,p,3.8,c.height,'#d4cec0','#aaa89d');
    const pa=c.localPoint(154,-11), pb=c.localPoint(188,38);
    for(let k=0;k<6;k++) {
      const q=tween(pa,pb,(k+.5)/6);c.cylinder(q[0],0,q[1],.50,3.8,'#babcb4',12);
    }
    const a=c.localPoint(154,-11),b=c.localPoint(188,38),ctr=center(p);
    const outside=q=>tween(ctr,q,1.003);
    const start=outside(tween(a,b,.31)),end=outside(tween(a,b,.54));
    for(let i=0;i<5;i++){
      const l=tween(start,end,i/5),r=tween(start,end,(i+.94)/5);
      side(c,l,r,4.35,8.22,'#59716d');side(c,l,r,8.40,c.height-.78,'#608680');
    }
    for (const t of [.73,.90]) side(c,outside(tween(a,b,t)),outside(tween(a,b,t+.014)),8.1,9.6,'#605d54');
  });
  (window.KAIST_REALISM ||= {}).east = profiles;
})();
