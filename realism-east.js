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
  function side(c,a,b,lo,hi,color,finish) {
    c.face([[a[0],lo,a[1]],[b[0],lo,b[1]],[b[0],hi,b[1]],[a[0],hi,a[1]]],color,finish);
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
  // Distances along a facade are measured in metres. Positive depth is outside.
  function edges(c, polygon, visit) {
    const winding=Math.sign(polygon.reduce((sum,a,i)=>{
      const b=polygon[(i+1)%polygon.length];return sum+a[0]*b[1]-b[0]*a[1];
    },0));
    polygon.forEach((a,i)=>{
      const b=polygon[(i+1)%polygon.length], length=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if(length<.05) return;
      const dx=(b[0]-a[0])/length, dz=(b[1]-a[1])/length;
      const point=(u,y,out=0)=>[a[0]+dx*u+dz*winding*out,y,a[1]+dz*u-dx*winding*out];
      const rect=(l,r,bottom,top,out,col,finish)=>{
        if(r-l>.008 && top-bottom>.008) c.face([point(l,bottom,out),point(r,bottom,out),point(r,top,out),point(l,top,out)],col,finish);
      };
      visit({length,point,rect,a,b},i);
    });
  }
  function ledge(c,e,l,r,y,h,out,col) {
    e.rect(l,r,y,y+h,out,col);
    for(const level of [y,y+h])
      c.face([e.point(l,level),e.point(r,level),e.point(r,level,out),e.point(l,level,out)],col);
    for(const u of [l,r])
      c.face([e.point(u,y),e.point(u,y+h),e.point(u,y+h,out),e.point(u,y,out)],col);
  }
  function windowRun(c,e,l,r,bottom,top,glass,pitch=1.55,depth=.15,transom=true) {
    // Face returns bound a real hole in the masonry. The sash sits in front of the glazing.
    const n=Math.max(1,Math.round((r-l)/pitch)),back=-depth;
    e.rect(l,r,bottom,top,back,glass,'glass');
    for(const u of [l,r])
      c.face([e.point(u,bottom),e.point(u,top),e.point(u,top,back),e.point(u,bottom,back)],'#818a86');
    for(const y of [bottom,top])
      c.face([e.point(l,y),e.point(r,y),e.point(r,y,back),e.point(l,y,back)],'#979e99');
    for(let k=1;k<n;k++) {
      const u=l+(r-l)*k/n;
      e.rect(u-.038,u+.038,bottom,top,back+.045,'#859697');
    }
    if(transom) {
      const y=bottom+(top-bottom)*.69;
      e.rect(l,r,y,y+.06,back+.052,'#859697');
    }
  }
  function glazingRows(c,p,lo,hi,{rows,bay,opening,sill,head,wall,glass,depth=.14}) {
    edges(c,p,e=>{
      const n=Math.max(1,Math.round(e.length/bay)),width=e.length/n;
      for(let f=0;f<rows;f++) {
        const floor=(hi-lo)/rows,y=lo+f*floor,bottom=y+sill*floor,top=y+head*floor;
        e.rect(0,e.length,y,bottom,0,wall);e.rect(0,e.length,top,y+floor,0,wall);
        let last=0;
        for(let j=0;j<n;j++) {
          const l=width*(j+(1-opening)/2),r=width*(j+(1+opening)/2);
          e.rect(last,l,bottom,top,0,wall);
          windowRun(c,e,l,r,bottom,top,glass,1.4,depth,false);last=r;
        }
        e.rect(last,e.length,bottom,top,0,wall);
      }
    });
  }
  // A tagged entrance can lie on a return wall. Project it onto its nearest
  // footprint segment and draw the leaves parallel to that segment.
  function entranceWall(c,worldX,worldZ,plan=c.polygon) {
    const [x,z]=c.localPoint(worldX,worldZ);
    let nearest,miss=Infinity;
    edges(c,plan,e=>{
      const u=Math.min(e.length,Math.max(0,((x-e.a[0])*(e.b[0]-e.a[0])+(z-e.a[1])*(e.b[1]-e.a[1]))/e.length));
      const p=e.point(u,0),d=Math.hypot(p[0]-x,p[2]-z);
      if(d<miss){nearest={e,u};miss=d;}
    });
    return nearest;
  }
  function doorLeaves(c,worldX,worldZ,width=3.2,out=.14,top=2.85,service=false,plan=c.polygon) {
    const {e,u}=entranceWall(c,worldX,worldZ,plan),left=u-width/2,right=u+width/2;
    const at=(l,r,b,t,d,color,finish)=>e.rect(u+l,u+r,b,t,d,color,finish);
    const half=width/2,leaves=service?half:Math.min(.98,half-.045);
    const head=service?top:2.18,metal=service?'#8b969c':'#aeb6af';
    ledge(c,e,left-.045,right+.045,.03,top+.06,out,'#626966');
    at(-half,half,.05,top,out+.014,service?'#aab3bc':'#40595d',service?'paint':'glass');
    for(const k of [-half+.025,-leaves,leaves,half-.025])at(k-.027,k+.027,.05,top,out+.022,metal,'paint');
    const single=width<1.55;
    if(!single)at(-.025,.025,.05,head,out+.03,metal,'paint');
    for(const y of [.06,head-.045,top-.04])at(-half,half,y,y+.048,out+.035,metal,'paint');
    for(const sign of single?[1]:[-1,1]){
      const a=sign*(single?half-.14:.135);
      beam(c,e.point(u+a,.90,out+.08),e.point(u+a,1.20,out+.08),.018,'#d0d3cb');
      const mid=single?0:sign*leaves*.5,foot=single?leaves:leaves*.48;
      at(mid-foot,mid+foot,.07,.15,out+.027,metal,'paint');
    }
  }
  function raisedDrum(c,worldX,worldZ,r) {
    stairEnd(c,worldX,worldZ,r);
    const [x,z]=c.localPoint(worldX,worldZ);
    for(let f=0;f<c.floors;f++) {
      const y=(f+.2)*c.height/c.floors;
      c.cylinder(x,y,z,r+.035,.08,'#5b6469',16);
    }
  }
  // A course can combine different opening widths without stretching the sashes.
  function course(c,e,l,r,lo,hi,{wall,glass='#35464f',finish='stone',weights=[1],pitch=4.1,gap=.57,sill=.27,head=.74}) {
    const w=r-l;
    if(w<1.7){e.rect(l,r,lo,hi,0,wall,finish);return;}
    const n=Math.max(1,Math.round(w/pitch)), units=Array.from({length:n},(_,j)=>weights[j%weights.length]);
    const total=units.reduce((a,b)=>a+b),bottom=lo+(hi-lo)*sill,top=lo+(hi-lo)*head;
    e.rect(l,r,lo,bottom,0,wall,finish);e.rect(l,r,top,hi,0,wall,finish);
    let last=l;
    for(const unit of units){
      const next=last+w*unit/total,margin=Math.min(gap/2,(next-last)*.23);
      e.rect(last,last+margin,bottom,top,0,wall,finish);
      windowRun(c,e,last+margin,next-margin,bottom,top,glass,1.35,.26,false);
      e.rect(next-margin,next,bottom,top,0,wall,finish);
      last=next;
    }
  }
  // Punched end walls have isolated slots separated by a broad expanse of stone.
  function pairedSlots(c,e,lo,hi,wall,two=true) {
    const mid=e.length/2,sw=Math.min(two?.75:1.47,e.length*.14);
    const centers=two?[mid-sw*.82,mid+sw*.82]:[mid],bottom=lo+(hi-lo)*.23,top=lo+(hi-lo)*.78;
    e.rect(0,e.length,lo,bottom,0,wall,'panel');e.rect(0,e.length,top,hi,0,wall,'panel');
    let last=0;
    for(const x of centers){
      e.rect(last,x-sw/2,bottom,top,0,wall,'panel');
      windowRun(c,e,x-sw/2,x+sw/2,bottom,top,'#374348',2,.22,false);last=x+sw/2;
    }
    e.rect(last,e.length,bottom,top,0,wall,'panel');
  }
  function lab(front,floors,height,detail) {
    const block=custom(floors,height,front,c=>{
      const facade='#b47962',story=c.height/floors;
      edges(c,c.polygon,e=>{
        if(floors>3){
          course(c,e,0,e.length,0,story,{wall:'#434442',glass:'#303c3f',sill:.12,head:.84,pitch:5.3,gap:.54});
        }
        for(let f=floors>3?1:0;f<floors;f++){
          const y=f*story;
          const opening={wall:facade,glass:'#2e404b',weights:[1.6,.85,.75,1.25],pitch:4.0,gap:.71,sill:.23,head:.72,finish:'panel'};
          // Long terracotta wings are broken by a narrow, dark full-height joint.
          if(e.length>43){
            const l=e.length*.62,r=l+1.52;
            course(c,e,0,l,y,y+story,opening);course(c,e,r,e.length,y,y+story,opening);
            e.rect(l,r,y,y+story,-.045,'#41454b','panel');
          }else course(c,e,0,e.length,y,y+story,opening);
          if(e.length>7)for(const fraction of [.08,.16,.83,.93]){
            const joint=y+fraction*story;
            e.rect(0,e.length,joint,joint+.032,.012,'#936652');
          }
        }
      });
      cap(c,c.polygon,c.height,'#92978f');detail(c);
    });
    block.wall='#505350';return block;
  }
  // The end stairs are tall grey metal shells after the 2022 terracotta refit.
  function stairEnd(c,worldX,worldZ,r) {
    const [x,z]=c.localPoint(worldX,worldZ);
    const foot=Math.min(0,...Array.from({length:8},(_,i)=>c.groundAt(x+r*Math.cos(i*Math.PI/4),z+r*Math.sin(i*Math.PI/4))))-.1;
    c.cylinder(x,foot,z,r,c.height+.6-foot,'#abb0b4',16);
    // A recessed stair light runs down the street-facing side of the stair drum.
    const q=c.localPoint(worldX,worldZ+1),dx=q[0]-x,dz=q[1]-z;
    const v=(t,y)=>[x+dx*(r+.035)+dz*t,y,z+dz*(r+.035)-dx*t];
    c.face([v(-.53,.8),v(.53,.8),v(.53,c.height-.89),v(-.53,c.height-.89)],'#434c56','paint');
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
    const letters=[
      [[0,0,0,1],[0,.45,.8,1],[.25,.62,.85,0]],[[0,0,.38,1],[.38,1,.79,0],[.15,.40,.63,.40]],
      [[.38,0,.38,1]],[[.77,1,.07,1],[.07,1,.07,.54],[.07,.54,.73,.54],[.73,.54,.73,0],[.73,0,0,0]],
      [[0,1,.85,1],[.425,1,.425,0]]
    ];
    const faceZ=run(bedLength-.62), soil=c.groundAt(x,faceZ)+.40;
    letters.forEach((strokes,i)=>strokes.forEach(([a,b,d,e])=>{
      const stem=(u,v)=>[x-1.97+i*.81+u*.74,soil+v*.70,faceZ+v*.26];
      beam(c,stem(a,b),stem(d,e),.10,'#547436');
    }));
    c.box(x,y-.12,z,5.15,1.55,.65,'#bbbab2');
    c.sign('KAIST  한국과학기술원',x,y+.87,z-.34,4.75,.55);
  });
  // Parking-court photographs show a two-storey grey link between taller white wings.
  profiles.E2=custom(2,8.2,147,c=>{
    edges(c,c.polygon,e=>{
      for(let f=0;f<2;f++)course(c,e,0,e.length,f*4.1,(f+1)*4.1,{
        wall:'#84838a',glass:'#303941',pitch:f?7.8:9.8,gap:f?.68:1.6,sill:f?.39:.05,head:f?.64:.56,finish:'panel'
      });
    });cap(c,c.polygon,c.height,'#939395');
  });
  profiles['E2-1']=custom(4,15.8,147,c=>{
    edges(c,c.polygon,e=>{
      for(let f=0;f<4;f++){
        const y=f*3.95;
        course(c,e,0,e.length,y,y+3.95,{wall:'#d4d4cd',pitch:3.55,gap:.74,sill:f?.25:.12,head:f?.69:.79});
        if(f>0 && e.length>15 && e.point(0,0,1)[2]<e.point(0,0)[2]){
          for(let k=0;k<3;k++)ledge(c,e,0,e.length,y+2.63+k*.12,.053,.33,'#b6b8b4');
        }
      }
    });cap(c,c.polygon,c.height,'#989b95');
    c.sign('E2-1',c.width*.38,c.height-.75,-.08,2.1,.72);
  });
  profiles['E2-2']=custom(4,15.8,328,c=>{
    // The north-east nose is two storeys high. Its white upper end is set back.
    const upper=worldPlan(c,[[237.6,295.9],[271.5,274],[269.8,271.4],[284.7,261.9],
      [296.4,279.9],[251.9,309.1],[249.3,305.1],[242.1,309.6],[237.5,302.3],[240.5,300.3]]);
    const wing=worldPlan(c,[[284.7,261.9],[290.4,258.3],[295.2,260.7],[298,265.1],
      [300.1,263.8],[306.8,274.1],[296.4,279.9]]);
    const end=entranceWall(c,290.55,270.9,upper).e;
    edges(c,upper,e=>{
      const isEnd=Math.hypot(e.a[0]-end.a[0],e.a[1]-end.a[1])<.15;
      for(let f=0;f<4;f++){
        if(isEnd)pairedSlots(c,e,f*3.95,(f+1)*3.95,'#d2d1ca',false);
        else course(c,e,0,e.length,f*3.95,(f+1)*3.95,{wall:'#d2d1ca',pitch:3.65,gap:.77,sill:.26,head:.71});
      }
    });cap(c,upper,c.height,'#979993');
    edges(c,wing,e=>{for(let f=0;f<2;f++)course(c,e,0,e.length,f*4.2,(f+1)*4.2,{
      wall:'#86858a',glass:'#343d46',pitch:7,gap:.69,sill:.19,head:.61,finish:'panel'});});
    cap(c,wing,8.4,'#98999b');
    const core=worldPlan(c,[[237.6,295.9],[240.1,294.3],[249.6,308.9],[242.1,309.6],[237.5,302.3],[240.5,300.3]]);
    shell(c,core,0,16.45,'#757572','#8d8c86');
  });
  profiles.E3=profile('ribbon','#aaaead','#808783','#414d52',3.2,237,4,c=>{
    canopy(c,0,Math.min(c.width*.56,15),2.7,true,'#888b7d');
    edges(c,c.polygon,e=>{
      if(e.length<9) return;
      const n=Math.floor(e.length/.79);
      for(const [bottom,top] of [[c.height*.49,c.height*.65],[c.height*.78,c.height+.4]]) {
        for(let j=0;j<n;j++){
          const u=(j+.5)*e.length/n;
          c.face([e.point(u,bottom,.01),e.point(u,bottom,.38),e.point(u,top,.38),e.point(u,top,.01)],'#d1d3c8');
          e.rect(u-.055,u+.055,bottom,top,.38,'#c4c7bd');
        }
      }
    });
  });
  profiles.E3.openings={sill:.21,head:.79,sash:'pair'};
  // Surveyed E3 connectors share their neighbours' axes but have separate floor levels.
  profiles['osm:543304601']=custom(7,27.2,237,c=>{
    const story=c.height/7;
    edges(c,c.polygon,e=>{
      if(e.length<22){
        for(let f=0;f<7;f++)pairedSlots(c,e,f*story,(f+1)*story,'#cececa');
        return;
      }
      const piers=[[.07,.19],[.71,.84]];
      for(let f=0;f<7;f++){
        let left=0;
        for(const [low,high] of [...piers,[1,1]]){
          const a=e.length*low,b=e.length*high,y=f*story;
          if(a-left>.5){
            course(c,e,left,a,y,y+story,{wall:'#a3a4a4',pitch:3.7,gap:.56,sill:.22,head:.71});
            for(let k=0;k<3;k++)ledge(c,e,left,a,y+2.78+k*.12,.06,.46,'#aeb1af');
          }
          if(b>a){
            e.rect(a,b,y,y+story,.09,'#696b70','panel');
            const off=f%2?.25:.57;
            e.rect(a+(b-a)*off,a+(b-a)*(off+.23),y+1.30,y+1.67,.12,'#2b3338','glass');
          }
          left=b;
        }
      }
    });cap(c,c.polygon,c.height,'#909593');
  });
  profiles['osm:543304602']=profile('stone','#c7c7bd','#969a90','#576970',4.5,147,5,c=>{
    const w=Math.min(c.width*.67,6.4);
    doorLeaves(c,437.9,139.15,w,.25,2.93);
    for(const side of [-1,1])c.box(side*(w/2+.28),.02,-.62,.55,3.28,1.3,'#c1c2b9','stone');
    c.box(0,3.01,-.65,w+.98,.29,1.36,'#b7b9b2','stone');
    for(let k=0;k<9;k++)c.box(0,2.985,-.12-.145*k,w,.028,.033,'#808781');
  });
  profiles['osm:543304602'].anchor=[438.43,140.0];
  profiles['osm:543304602'].openings={bay:4.3,width:.64,sill:.23,head:.83,sash:'pair'};
  profiles['osm:543304604']=profile('stone','#d1d2c9','#969e95','#546a72',4.7,147,4,c=>{
    doorLeaves(c,420.1,228.6,4.15,.19,2.88);
    // The entrance photograph shows light aluminium louvres spanning each row,
    // with narrow projecting brackets at the jambs of the classroom windows.
    edges(c,c.polygon,e=>{
      if(e.length<6)return;
      const n=Math.max(1,Math.round(e.length/4.3)),bay=e.length/n;
      for(let f=1;f<c.floors;f++){
        const upper=c.height*(f+.81)/c.floors;
        for(let j=0;j<n;j++){
          const a=j*bay+.04,b=(j+1)*bay-.04;
          for(let k=0;k<4;k++){
            const y=upper+k*.094-.17;
            c.face([e.point(a,y,.10),e.point(b,y,.10),e.point(b,y-.038,.39),e.point(a,y-.038,.39)],'#c1c7c3','paint');
            e.rect(a,b,y-.066,y-.034,.39,'#a4ada8','paint');
          }
          e.rect(a,a+.047,upper-.27,upper+.29,.40,'#c8cdc8','paint');
        }
      }
    });
  });
  profiles['osm:543304604'].anchor=[419.9,229.6];
  profiles['osm:543304604'].openings={bay:4.3,width:.79,sill:.29,head:.8,sash:'triple'};
  profiles['osm:543304600']=custom(2,8.4,327,c=>{
    edges(c,c.polygon,e=>{
      course(c,e,0,e.length,0,3.55,{wall:'#737479',pitch:4.8,gap:.64,sill:.04,head:.90});
      course(c,e,0,e.length,3.55,c.height,{wall:'#77777c',pitch:6,gap:.82,sill:.37,head:.63});
    });cap(c,c.polygon,c.height,'#85868a');
    const {e,u}=entranceWall(c,332.87,141.92),w=Math.min(e.length*.85,5.3);
    doorLeaves(c,332.87,141.92,w-.55,.27,2.89);
    ledge(c,e,u-w/2-.24,u+w/2+.24,2.91,1.02,.83,'#67504b');
    for(const t of [u-w/2,u+w/2])ledge(c,e,t-.24,t+.24,.02,2.89,.78,'#65504c');
  });
  profiles['osm:543304603']=custom(3,12,147,c=>{
    edges(c,c.polygon,e=>{for(let f=0;f<3;f++)course(c,e,0,e.length,f*4,(f+1)*4,{
      wall:'#777579',glass:'#323c43',pitch:3.8,gap:.83,sill:.23,head:.74,finish:'panel'});});
    cap(c,c.polygon,c.height,'#8b8a8a');
    doorLeaves(c,400.73,120.93,3.6,.12,2.65);
  });
  profiles['osm:543304606']=custom(2,8.0,147,c=>{
    const elbow=c.localPoint(431,185);
    edges(c,c.polygon,e=>{
      const mid=e.point(e.length*.5,0),end=Math.hypot(mid[0]-elbow[0],mid[2]-elbow[1])<10;
      for(let f=0;f<2;f++){
        if(end)pairedSlots(c,e,f*4,(f+1)*4,'#c8c9c8',false);
        else course(c,e,0,e.length,f*4,(f+1)*4,{wall:'#868386',glass:'#405051',pitch:6,gap:.92,sill:.35,head:.7});
      }
    });
    cap(c,c.polygon,c.height,'#959693');
    // A glazed ridge follows the narrow link visible above the parking-side parapet.
    const [a,b]=worldPlan(c,[[429.1,179.6],[412.3,153.7]]);
    hipped(c,a,b,3.3,c.height+.04,1.28,'#84a5a4');
    const len=Math.hypot(b[0]-a[0],b[1]-a[1]),nx=(b[1]-a[1])/len,nz=(a[0]-b[0])/len;
    for(let j=1;j<15;j++){const [x,z]=tween(a,b,j/15);
      for(const sign of [-1,1])beam(c,[x,c.height+1.31,z],[x+nx*sign*1.65,c.height+.06,z+nz*sign*1.65],.042,'#aeb9b4');
    }
  });
  profiles['E3-3']=profile('panel','#b3b9bc','#969da0','#4f7382',4.4,235,4,c=>{
    const w=Math.min(8,c.width*.31),[x,z]=c.localPoint(477.3,133.4);
    c.box(x,0,z-.66,w,c.height+1.05,1.47,'#bfc3c6');
    panel(c,x+w*.36,z-1.45,w*.20,1,c.height-.35,'#455660','#768489',1,5);
    c.box(x-.25,3.4,z-2,w*.71,.42,2.4,'#a0a9ab');
    c.box(x-.25,3.53,z-3.18,w*.7,.45,.10,'#52738b');
    doorLeaves(c,477.3,133.4,2.10,1.46,2.64);
    c.sign('E3-3',x,c.height+.03,z-1.49,w*.60,.75,{paper:null,ink:'#a77442'});
    const origin=c.localPoint(0,0),south=c.localPoint(0,1);
    edges(c,c.polygon,e=>{
      const on=e.point(0,0),out=e.point(0,0,1);
      if((out[0]-on[0])*(south[0]-origin[0])+(out[2]-on[2])*(south[1]-origin[1])<.71) return;
      e.rect(0,e.length,0,c.height,.032,'#b7bfc1','panel');
      const left=e.length*.035,right=e.length*.965;
      e.rect(left,right,c.height*.56,c.height*.76,.070,'#4b7183','glass');
      const count=Math.max(1,Math.round((right-left)/1.78));
      for(let i=1;i<count;i++) {
        const u=left+(right-left)*i/count;
        e.rect(u-.045,u+.045,c.height*.56,c.height*.76,.079,'#86959a');
      }
      ledge(c,e,left,right,c.height*.55,.12,.21,'#969fa1');
    });
  });
  profiles['E3-3'].anchor=[475.3,134.7];
  profiles['E3-3'].openings={width:.92,bay:3.2,sill:.39,head:.81,sash:'pair'};
  profiles['E3-3'].elevations={S:{blank:true},front:{width:.46,sill:.55,head:.82}};
  profiles['E3-4']=profile('utility','#c7ccc6','#929b96','#66808b',5.8,238,2,c=>{
    const body=worldPlan(c,[[469.4,60.9],[471.4,63.9],[476,60.9],[473.9,57.8],[481.2,53.1],[501.3,83.4],[493.6,88.5],[491.9,86],[488.1,88.5],[490,91.3],[473.2,102.3],[464.1,88.5],[460.1,82],[453.2,71.6]]);
    const bay=worldPlan(c,[[464.1,88.5],[452.3,96.3],[447.4,88.8],[450.7,86.7],[450.5,82.5],[453.8,80.4],[456.5,84.4],[460.1,82]]);
    glazingRows(c,body,0,c.height,{rows:2,bay:5.8,opening:.64,sill:.46,head:.78,wall:'#bfc2bb',glass:'#607682'});
    cap(c,body,c.height,'#929b96');
    shell(c,bay,0,4.98,'#c1c4bc','#a0a59d');
    const {e,u}=entranceWall(c,455.9,93.9,bay);
    edges(c,bay,edge=>{
      for(let h=.56;h<4.9;h+=1.15)for(let x=.45;x<edge.length;x+=.85)
        edge.rect(x,x+.041,h,h+.041,.016,'#878e88');
    });
    doorLeaves(c,455.9,93.9,3.0,.18,3.22,true,bay);
    ledge(c,e,0,e.length,3.69,1.29,.85,'#c6cbc4');
    const a=e.point(u-1.73,.12,.2),b=e.point(u+1.73,.12,.2);
    const l=e.point(u-1.73,0,2.65),r=e.point(u+1.73,0,2.65);
    l[1]=c.groundAt(l[0],l[2])+.055;r[1]=c.groundAt(r[0],r[2])+.055;
    c.face([a,b,r,l],'#a29f96','stone');
    for(let i=0,n=Math.ceil(e.length/2.2);i<=n;i++) {
      const f=e.point(e.length*i/n,4.98);beam(c,f,[f[0],f[1]+.74,f[2]],.029,'#7b8887');
    }
    beam(c,e.point(0,5.69),e.point(e.length,5.69),.035,'#7b8887');
  });
  profiles['E3-4'].anchor=[456.45,94.74];
  profiles['E3-4'].custom=true;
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
    const base=scale(low,.96);
    shell(c,base,0,3.7,'#8d8175','#888a82','#4d6567',1,2.4,.15,.1);
    doorLeaves(c,360.7,257.4,3.15,.16,2.8,false,base);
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
  profiles['E3-5'].anchor=[359.85,257.92];
  profiles.E4 = custom(5,23.8,235,c => {
    const outer=worldPlan(c,[[208,191],[247,250],[306,212],[268,153]]);
    const podium=scale(outer,.63);
    shell(c,podium,0,7.6,'#7e8b89','#9da5a1','#344849',2,3.3,.07,.085);
    // The pond-side corner and the two returns share one continuous raised white gallery.
    const deck=scale(outer,.91), inner=scale(outer,.77);
    for(let i=0;i<4;i++){
      const j=(i+1)%4, y=4.05;
      const runs=i===3?[[0,.5],[.83,1]]:[[0,1]];
      for(const [start,end] of runs){
        const a=tween(deck[i],deck[j],start),b=tween(deck[i],deck[j],end);
        const u=tween(inner[i],inner[j],start),v=tween(inner[i],inner[j],end);
        side(c,a,b,y-.49,y+.53,'#e0dfd2');
        c.face([[a[0],y,a[1]],[b[0],y,b[1]],[v[0],y,v[1]],[u[0],y,u[1]]],'#bdbeb7');
      }
      for(const t of [0,.34,.67]){
        const [x,z]=tween(deck[i],deck[j],t),base=c.groundAt(x,z)-.12;
        c.cylinder(x,base,z,.66,7.72-base,'#d9d9cf',12);
      }
    }
    // Broad steps run up the northwest side of the corner. Their solid cheeks meet
    // the terrace fascia, whose level does not follow the sloping earth.
    const stairPoint=(u,v)=>[outer[0][0]+(outer[3][0]-outer[0][0])*u+(outer[1][0]-outer[0][0])*v,
      outer[0][1]+(outer[3][1]-outer[0][1])*u+(outer[1][1]-outer[0][1])*v];
    const left=-.027,right=.102,nose=.45;
    const bottom=stairPoint(nose,left), toe=Math.min(3.8,c.walkAt(...bottom)+.035), rise=4.05-toe;
    const steps=Math.max(2,Math.ceil(rise/.17)), run=Math.min(.30,steps*.54/70), landU=nose-run;
    for(let j=0;j<steps;j++){
      const u=nose-j*run/steps,v=nose-(j+1)*run/steps,h=toe+rise*(j+1)/steps;
      const q=[stairPoint(u,left),stairPoint(u,right),stairPoint(v,right),stairPoint(v,left)];
      cap(c,q,h,'#7f817d');side(c,q[0],q[1],h-rise/steps-.025,h,'#9a9c94');
    }
    cap(c,[stairPoint(.055,left),stairPoint(landU,left),stairPoint(landU,right),stairPoint(.055,right)],4.05,'#b5b6ad');
    // The white parapet follows the access terrace down to the plaza without hiding the steps.
    for(const v of [left,right]){
      const q=(u,h,delta=0)=>{const t=stairPoint(u,v+delta);return [t[0],h,t[1]];};
      const stations=[[.055,4.05],[landU,4.05],[nose,toe]],inset=v===left?.006:-.006;
      for(let j=0;j<2;j++){
        const [u,y]=stations[j],[r,t]=stations[j+1];
        c.face([q(u,y-.35),q(r,t-.35),q(r,t+.74),q(u,y+.74)],'#e5e3d6');
        c.face([q(u,y+.74),q(r,t+.74),q(r,t+.74,inset),q(u,y+.74,inset)],'#eeeade');
        c.face([q(u,y+.74,inset),q(r,t+.74,inset),q(r,t,inset),q(u,y,inset)],'#d2d2c5');
      }
    }
    const center=(left+right)/2;
    const railAt=t=>{const q=stairPoint(nose-run*t,center);return [q[0],toe+rise*t+.85,q[1]];};
    beam(c,railAt(0),railAt(1),.032,'#777f7d');
    for(const t of [0,.33,.66,1]){const q=railAt(t);beam(c,[q[0],q[1]-.87,q[2]],q,.027,'#7b8580');}
    const skylight=worldPlan(c,[[238,214],[249,190],[268,176],[277,186],[274,189],[277,204],[244,223]]);
    const ridge=c.localPoint(258.6,189.5),peak=[ridge[0],c.height+3.68,ridge[1]];
    for(let i=0;i<skylight.length;i++){
      const a=skylight[i],b=skylight[(i+1)%skylight.length],height=c.height+.30;
      c.face([[a[0],height,a[1]],[b[0],height,b[1]],peak],i%3===0?'#46616b':'#5a7780','glass');
      for(let n=0;n<3;n++){const v=tween(a,b,n/3);beam(c,[v[0],height+.055,v[1]],peak,n===0?.085:.036,'#a0b2b4');}
    }
    for(const [wx,wz] of [[227,195],[233,188],[265,172],[279,192],[282,201],[270,214],[255,224],[248,228]]){
      const [x,z]=c.localPoint(wx,wz);
      c.box(x,c.height+.02,z,3.50,.90,1.80,'#b5bcb5','panel');
      for(const u of [-.82,.82])c.cylinder(x+u,c.height+.92,z,.48,.06,'#697574',10);
    }
    cap(c,outer,7.7,'#414c4c');
    cap(c,outer,c.height,'#79998a');
    edges(c,outer,e=>ledge(c,e,0,e.length,c.height-.06,.19,.11,'#b5c3ba'));
    const frontEdge=scale(outer,1.008);
    const shades=['#436875','#527889','#496d7f','#577b86','#365965'];
    for(let i=0;i<4;i++) {
      const j=(i+1)%4, a=outer[i], b=outer[j], length=Math.hypot(a[0]-b[0],a[1]-b[1]);
      const bays=Math.round(length/1.46), story=(c.height-7.7)/3;
      for(let k=0;k<bays;k++){
        const start=tween(a,b,k/bays), stop=tween(a,b,(k+.93)/bays), end=tween(a,b,(k+1)/bays);
        for(let f=0;f<3;f++){
          const y=7.7+story*f, upper=y+story*.73;
          const shade=shades[(k*7+i)%5];
          side(c,start,stop,y,upper,shade,'glass');
          side(c,start,stop,upper,upper+.1,'#77898d');
          side(c,start,stop,upper+.1,y+story-.28,shade,'glass');
          if((k+f*9+i*4)%21===0){
            const left=tween(frontEdge[i],frontEdge[j],k/bays),right=tween(frontEdge[i],frontEdge[j],(k+.93)/bays);
            c.face([[start[0],upper,start[1]],[stop[0],upper,stop[1]],[right[0],upper-.51,right[1]],[left[0],upper-.51,left[1]]],'#354c53','glass');
            side(c,left,right,upper-.55,upper-.51,'#8b9b9d');
          }
          side(c,start,stop,y+story-.28,y+story,'#738488');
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
  profiles.E5=custom(3,12.5,232,c=>{
    const long=worldPlan(c,[[188.2,55.5],[213.1,39.8],[222.9,55.2],[222,65],[229.1,75.1],
      [238,76.8],[222.5,93.5],[207.2,85.2]]);
    const dining=worldPlan(c,[[222.5,93.5],[238,76.8],[261.7,80.6],[260.5,88.1],[274.1,108.6],
      [261.4,116.9],[253.2,115.6],[246,118],[238.7,116.5],[233.2,111.7],[222,96.9]]);
    glazingRows(c,long,0,12.5,{rows:3,bay:5.05,opening:.63,sill:.24,head:.80,wall:'#c7c9c4',glass:'#568296'});
    cap(c,long,12.5,'#949f9b');
    const foot=scale(dining,.83);
    shell(c,foot,0,4.25,'#b9c1b8','#b2bab0','#447789',1,2.1,.12,.11);
    shell(c,dining,4.25,5.23,'#d4d7cb','#c1c8bf');
    shell(c,dining,5.23,10.2,'#98aeb3','#a2aeab','#3e8b9f',2,1.9,.08,.075);
    shell(c,dining,10.2,10.62,'#cdd1c8','#a2aba6');
    edges(c,dining,e=>{
      if(e.length<8)return;
      for(let j=0;j<Math.floor(e.length/5);j++){
        const [x,,z]=e.point((j+.5)*e.length/Math.floor(e.length/5),0,-.6);
        c.cylinder(x,0,z,.28,4.28,'#bbbfaf',8);
      }
    });
  });
  profiles.E6 = custom(3,11.9,100,c=>{
    edges(c,c.polygon,e=>{
      for(let f=0;f<3;f++){
        const y=f*c.height/3;
        course(c,e,0,e.length,y,y+c.height/3,{wall:'#b8babe',glass:'#394950',pitch:8.5,gap:.22,sill:.18,head:.68,finish:'panel'});
      }
    });cap(c,c.polygon,c.height,'#949b9a');
    const [x,z]=c.localPoint(321,30);
    c.cylinder(x,c.height,z,4.8,4.55,'#aaaeb3',18);
    doorLeaves(c,324.3,17.7,2.58,.18,2.75);
  });
  profiles.E6.anchor=[325.28,17.89];
  profiles['E6-1'] = lab(188,3,13.8,c => {
    raisedDrum(c,338,64,4.05);
    const {e,u}=entranceWall(c,303.6,70.7);
    doorLeaves(c,303.6,70.7,4.3,.18,2.90);
    ledge(c,e,u-5.75,u+5.75,3.07,.55,2.75,'#555351');
    for(const delta of [-5.35,5.35])ledge(c,e,u+delta-.28,u+delta+.28,.02,3.05,1.42,'#896f65');
  });
  profiles['E6-1'].anchor=[303.4,71.7];
  profiles['E6-2'] = lab(280,5,19.1,c => {
    raisedDrum(c,245.9,13.8,3.65);doorLeaves(c,246.9,7.4,2.24,.20,2.66);
  });
  profiles['E6-2'].anchor=[245.92,7.21];
  profiles['E6-3'] = lab(190,5,19.1,c => {
    raisedDrum(c,393,11,4);doorLeaves(c,396.6,9.3,2.24,.20,2.66);
  });
  profiles['E6-3'].anchor=[397.58,9.49];
  profiles['E6-4'] = lab(282,5,19.1,c => {doorLeaves(c,258.6,-56.1,2.4,.20,2.72);});
  profiles['E6-4'].anchor=[257.62,-56.29];
  profiles['E6-5'] = custom(7,27.1,258,c => {
    const north=worldPlan(c,[[219,-58.6],[254.7,-51.4],[251.0,-33.8],[215.9,-40.2]]);
    shell(c,north,0,c.height,'#9baea9','#a2aba3','#739793',7,1.75,.065,.13);
    edges(c,north,(e,i)=>{
      if(i!==0 && i!==2)return;
      for(const [row,left,right] of [[2,.06,.57],[3,.44,.94],[4,.16,.72],[6,.52,.95]]) {
        const y=row*c.height/7;
        e.rect(e.length*left,e.length*right,y,y+.91,.08,'#b5c5b9');
        ledge(c,e,e.length*left,e.length*right,y+.91,.17,.42,'#c7d1c0');
      }
      ledge(c,e,0,e.length,c.height-.24,.24,.27,'#afbeb2');
    });
    const wing=worldPlan(c,[[240.6,-35.2],[255.1,-33],[247.8,2.4],[234.3,-4.5]]);
    // The shop underneath has a different terrain datum from the distant tower.
    const underpass=c.groundOffset(237.4,-19.9)+4.1;
    shell(c,wing,underpass,underpass+4.1,'#adb7ad','#9da69e','#6a918c',1,2.15,.08,.12);
    cap(c,wing,underpass,'#c8cebf');
    const storefront=c.localPoint(238.4,-19.65);
    for(const i of [0,1,2,3]){
      const a=wing[i],b=wing[(i+1)%4],count=Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/7);
      for(let k=0;k<count;k++) {
        const [x,z]=tween(a,b,k/count);
        if(i===3 && Math.hypot(x-storefront[0],z-storefront[1])<7.4)continue;
        const foot=c.groundAt(x,z)-.12;
        c.box(x,foot,z,.42,underpass-foot,.42,'#b8bfb2');
      }
    }
  });
  profiles['E6-6'] = profile('ribbon','#a8b1b5','#8e9b9d','#5b727d',2.9,0,6,c => {
    // The chemistry department and the north approach show two different solar screens.
    const origin=c.localPoint(0,0), north=c.localPoint(0,-1), east=c.localPoint(1,0);
    const end=c.localPoint(391,-85);
    edges(c,c.polygon,e=>{
      const mid=e.point(e.length/2,0), off=e.point(e.length/2,0,1);
      const nx=off[0]-mid[0], nz=off[2]-mid[2];
      const facing=q=>nx*(q[0]-origin[0])+nz*(q[1]-origin[1]);
      if(facing(east)>.75 && Math.hypot(mid[0]-end[0],mid[2]-end[1])<22){
        e.rect(0,e.length,.16,c.height+.1,.32,'#ad9187','stone');
        const x=e.length*.30;
        e.rect(x,x+.78,2.8,c.height-1.65,.34,'#405661','glass');
        for(let k=1;k<6;k++)e.rect(x,x+.78,k*c.height/6,k*c.height/6+.13,.36,'#a8a5a0');
      }else if((facing(north)>.55 || facing(east)<-.55) && e.length>3.5){
        const n=Math.ceil(e.length/.58),story=c.height/6;
        for(let f=1;f<6;f++){
          const y=f*story,top=Math.min(c.height,y+.86*story);
          for(let k=0;k<n;k++){
            const x=(k+.5)*e.length/n;
            e.rect(x-.065,x+.065,y-.23,top,.37,'#b6c0c4');
            c.face([e.point(x,y-.23),e.point(x,y-.23,.37),e.point(x,top,.37),e.point(x,top)],'#929fa5');
          }
        }
        e.rect(0,e.length,0,story-.21,.10,'#a7a8a6','stone');
        if(e.length>10){
          const a=e.length*.26,b=e.length*.69;
          if(facing(east)<-.55){
            e.rect(a,b,.06,2.85,.14,'#343b3c');
            ledge(c,e,a-.22,b+.22,2.85,.53,.48,'#c8cccc');
          }else for(let k=1;k<e.length/4;k++)e.rect(k*4,k*4+.35,.8,2.9,.14,'#3c4c51','glass');
        }
      }else if(facing(north)<-.55 && e.length>4){
        const story=c.height/6;
        for(let k=0;k<6;k++)for(let j=0;j<4;j++)
          ledge(c,e,0,e.length,k*story+.18+j*.43,.13,.35,'#587d98');
      }
    });
    const {e,u}=entranceWall(c,355.77,-73.08);
    const [px,,pz]=e.point(u,0),lower=Math.min(-.04,c.groundAt(px,pz));
    e.rect(u-4.3,u+4.3,lower,3.28,.41,'#414649','paint');
    for(const t of [-4.36,0,4.36])ledge(c,e,u+t-.16,u+t+.16,lower,3.32-lower,.62,'#c6c9c7');
    ledge(c,e,u-4.52,u+4.52,3.28,.29,.66,'#c4c8c8');
    const array=worldPlan(c,[[339,-104],[371,-97.4],[368,-84.4],[336,-91]]);
    for(let k=0;k<6;k++) {
      const l=(k+.06)/6,r=(k+.88)/6;
      const strip=[tween(array[0],array[1],l),tween(array[0],array[1],r),tween(array[3],array[2],r),tween(array[3],array[2],l)];
      cap(c,strip,c.height+.06,'#536871');
    }
  });
  profiles['E6-6'].openings={bay:3.1,width:.96,sill:.37,head:.70,sash:'single'};
  profiles.E7=custom(8,30.7,237,c=>{
    const tower=worldPlan(c,[[392.5,-44],[414.7,-58.1],[423.9,-43.9],[402.3,-30.6],[394.3,-34.3],[395.4,-39.4]]);
    const low=worldPlan(c,[[394.3,-34.3],[402.3,-30.6],[401.6,-26.4],[404.1,-21],[402.2,-17.1],
      [397.7,-13.5],[389.8,-12.6],[385.1,-15],[382,-17.9],[380,-23.6],[383.9,-28.7],[389.2,-30.8],[393.5,-30.4]]);
    glazingRows(c,low,0,9.7,{rows:2,bay:4.5,opening:.78,sill:.19,head:.83,wall:'#a59b91',glass:'#6c8e90'});
    cap(c,low,9.7,'#9b9c94');
    shell(c,tower,0,7.5,'#8d8883','#a69f95','#667f82',2,3.5,.38,.36);
    glazingRows(c,tower,7.5,29.9,{rows:6,bay:3.4,opening:.65,sill:.23,head:.76,wall:'#d0ccc0',glass:'#809da2'});
    shell(c,scale(tower,1.035),29.9,30.6,'#77716b','#a6aaa3');
    edges(c,tower,(e,i)=>{
      if(i!==0) return;
      e.rect(0,e.length*.21,7.5,29.9,.1,'#d3cfc5');
      e.rect(e.length*.21,e.length*.27,7.5,29.9,.12,'#577385');
      for(let k=1;k<6;k++)e.rect(e.length*.21,e.length*.27,7.5+k*3.73,7.69+k*3.73,.15,'#879398');
    });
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
      [[431,-110],[455,-105]],[[455,-105],[475,-117]],
      [[533,-184],[560,-178]],[[560,-178],[581,-147]],
      [[510,-155],[534,-150]],[[534,-150],[547,-132]],
      [[519,-108],[534,-89]],[[534,-89],[554,-85]],
      [[549,-132],[565,-111]],[[565,-111],[587,-107]]
    ];
    for(const [a,b] of wings) hipped(c,c.localPoint(...a),c.localPoint(...b),12.3,c.height+.03,3.55,'#555d59',true);
    hipped(c,c.localPoint(457.1,-149.4),c.localPoint(479.4,-117.7),8.2,c.height+.03,3.05,'#555d59',true);
    // The low tiled porch crosses the courtyard in front of the fan-shaped lobby.
    const eaves=worldPlan(c,[[475.9,-103.9],[489.1,-107.8],[499.2,-105.7],[516.4,-100.0]]);
    const back=worldPlan(c,[[477.1,-111.0],[490.3,-114.9],[500.4,-112.8],[517.6,-107.1]]);
    const door=c.localPoint(495.5,-111.1),base=c.walkAt(...door),edgeY=base+3.08,ridge=base+5.54;
    for(let k=0;k<eaves.length-1;k++){
      const point=(u,v,h=0)=>{
        const front=tween(eaves[k],eaves[k+1],u),rear=tween(back[k],back[k+1],u),p=tween(front,rear,v);
        return [p[0],edgeY+(ridge-edgeY)*(1-Math.abs(1-2*v))+h,p[1]];
      };
      const patch=(l,r,near,far,h,col,finish)=>c.face([point(l,near,h),point(r,near,h),point(r,far,h),point(l,far,h)],col,finish);
      for(const end of [0,.5])patch(0,1,end,end+.5,0,'#625f62','paint');
      for(let n=1;n<7;n++)patch(0,1,n/14,n/14+.006,.009,'#535258','paint');
      const n=Math.round(Math.hypot(eaves[k+1][0]-eaves[k][0],eaves[k+1][1]-eaves[k][1])/1.15);
      for(let j=0;j<n;j++){
        const l=j/n,r=(j+1)/n;
        if(l>.06 && r<.94){
          const near=k===1 && l>.23 && r<.78?.19:.30;
          patch(l,r,near,.46,.028,'#aeb5af','paint');
          patch(l+.002,r-.002,near+.012,.448,.042,'#728f96','glass');
        }
      }
      beam(c,point(0,0),point(1,0),.092,'#576c78');
      beam(c,point(0,.5),point(1,.5),.068,'#838382');
      for(const u of (k===1?[.04,.96]:[.24,.79])){
        const pos=point(u,.065),foot=c.groundAt(pos[0],pos[2])-.10;
        c.pier(pos[0],foot,pos[2],.24,pos[1]-foot,.30,'#596f7a','paint');
      }
      if(k===0||k===eaves.length-2){
        const u=k===0?0:1;c.face([point(u,0),point(u,1),point(u,.5)],'#968776');
      }
    }
  });
  // Trace the two residential wings on the original counter-clockwise OSM ring.
  // Between them the same footprint contains only the porch, whose piers block walking.
  profiles.E8.wallSections=outline=>{
    const nearest=q=>outline.reduce((best,p,i)=>Math.hypot(p[0]-q[0],p[1]-q[1])<
      Math.hypot(outline[best][0]-q[0],outline[best][1]-q[1])?i:best,0);
    const span=(start,end)=>{
      const a=nearest(start),b=nearest(end),n=outline.length;
      return Array.from({length:(b-a+n)%n+1},(_,j)=>outline[(a+j)%n]);
    };
    return [
      [[483.0,-119.7],...span([476.2,-105.3],[464.7,-146.4])],
      [[515.0,-117.5],...span([536.6,-132.1],[515.8,-101.8])]
    ];
  };
  profiles.E8.height=11.1;
  profiles.E8.openings={width:.56,bay:3.65,sill:.24,head:.81,sash:'transom'};
  profiles.E9 = custom(5,24.2,148,c => {
    const p=c.polygon, ground=scale(p,.86),mezzanine=scale(p,.82);
    shell(c,ground,0,3.85,'#a8aaa3','#abaaa0','#46595e',1,2.2,.055,.06);
    shell(c,p,3.85,4.68,'#d6d5c9','#ccc9bc');
    shell(c,mezzanine,4.68,8.1,'#b8bab1','#b2afa4','#435457',1,3.3,.075,.09);
    const pond=c.localPoint(155,150);
    edges(c,p,e=>{
      const middle=e.point(e.length/2,0),pondSide=Math.hypot(middle[0]-pond[0],middle[2]-pond[1])<82;
      if(pondSide){
        const count=Math.max(1,Math.round(e.length/6.7));
        for(let k=0;k<count;k++){
          const pos=e.point((k+.5)*e.length/count,0,-.69),base=c.groundAt(pos[0],pos[2])-.08;
          c.cylinder(pos[0],base,pos[2],.36,8.12-base,'#d2d1c5',10);
        }
        e.rect(0,e.length,4.68,5.48,-.07,'#859194','glass');
        ledge(c,e,0,e.length,5.46,.065,.09,'#a9afaa');
      }
      // Three continuous sets of faces give the small square openings deep jambs
      // and undersides, without duplicating a mesh or a pane for each opening.
      const lo=pondSide?8.10:1.02,hi=17.35,rowCount=pondSide?11:19;
      const cols=Math.max(1,Math.round(e.length/.98)),step=e.length/cols,depth=.29;
      e.rect(0,e.length,lo,hi,-depth,'#4f6568','glass');
      for(let k=0;k<=cols;k++){
        const l=Math.max(0,(k-.155)*step),r=Math.min(e.length,(k+.155)*step);
        e.rect(l,r,lo,hi,.012,'#dfdfd3');
        for(const u of [l,r])c.face([e.point(u,lo,.012),e.point(u,hi,.012),e.point(u,hi,-depth),e.point(u,lo,-depth)],'#b2b6ac');
      }
      for(let k=0;k<=rowCount;k++){
        const base=lo+(hi-lo)*k/rowCount,bot=Math.max(lo,base-.12),top=Math.min(hi,base+.12);
        e.rect(0,e.length,bot,top,0,'#dfdfd4');
        for(const y of [top,bot])c.face([e.point(0,y),e.point(e.length,y),e.point(e.length,y,-depth),e.point(0,y,-depth)],'#bcc1b5');
      }
    });
    cap(c,p,17.35,'#bcbcb1');
    const tip=worldPlan(c,[[148,141],[165,145],[184,64],[167,60]]);
    const heel=tip.slice();
    heel[0]=tween(tip[0],tip[3],.19);heel[1]=tween(tip[1],tip[2],.19);
    c.face([[tip[0][0],18.3,tip[0][1]],[tip[1][0],18.3,tip[1][1]],[heel[1][0],15.8,heel[1][1]],[heel[0][0],15.8,heel[0][1]]],'#a2876c');
    for(const [a,b] of [[0,3],[1,2]]) {
      c.face([[tip[a][0],18.3,tip[a][1]],[heel[a][0],15.8,heel[a][1]],[tip[b][0],15.8,tip[b][1]],[tip[b][0],18.3,tip[b][1]]],'#706355');
      side(c,tip[a],tip[b],18.3,c.height,'#675e55');
    }
    cap(c,[heel[0],heel[1],tip[2],tip[3]],15.8,'#836b57');
    cap(c,tip,c.height,'#4a4745');
    for(let j=0;j<25;j++){
      const a=(j+.65)/26,b=(j+1.12)/26,at=(t,u)=>tween(tween(tip[0],tip[3],t),tween(tip[1],tip[2],t),u);
      const row=[at(a,.045),at(a,.955),at(b,.955),at(b,.045)];
      const low=c.height+.06,high=c.height+.30;
      c.face([[row[0][0],high,row[0][1]],[row[1][0],high,row[1][1]],[row[2][0],low,row[2][1]],[row[3][0],low,row[3][1]]],'#b4b8b4','panel');
      side(c,row[0],row[1],low,high,'#7e8684');
    }
    const [a,b]=tip;
    side(c,a,b,18.3,18.92,'#514b45');side(c,a,b,c.height-.6,c.height,'#514b45');
    side(c,a,tween(a,b,.055),18.92,c.height-.6,'#57514a');side(c,tween(a,b,.945),b,18.92,c.height-.6,'#57514a');
    edges(c,tip,(e,i)=>{
      if(i===2){
        // The inland end is a copper panel wall punched with a staggered array of small lights.
        const cols=17,base=15.8,top=c.height,w=e.length/cols,h=(top-base)/9;
        const pattern=['00000000000000000','00000000000000000','00100100100100100','01011011101101010','00101101101101100','00001001000100100','00000000000000000','00000000000000000','00000000000000000'];
        for(let row=0;row<pattern.length;row++)for(let col=0;col<cols;col++){
          const l=w*col,r=l+w,b=top-(row+1)*h,t=b+h;
          const copper=(row+col)%5===0?'#a47e69':'#a78370';
          if(pattern[row][col]==='0'){e.rect(l,r,b,t,0,copper,'panel');continue;}
          const x0=l+w*.24,x1=r-w*.24,y0=b+h*.22,y1=t-h*.22;
          e.rect(l,r,b,y0,0,copper,'panel');e.rect(l,r,y1,t,0,copper,'panel');
          e.rect(l,x0,y0,y1,0,copper,'panel');e.rect(x1,r,y0,y1,0,copper,'panel');
          windowRun(c,e,x0,x1,y0,y1,'#506669',1.5,.18,false);
        }
      }
      if(i!==0)return;
      const l=e.length*.055,r=e.length*.945,lo=18.92,hi=c.height-.6;
      windowRun(c,e,l,r,lo,hi,'#456676',1.85,.60,false);
      for(let j=0;j<4;j++){
        const x=l+(r-l)*j/4;
        const y=j%2===0?lo+.28:hi-.38;
        beam(c,e.point(x,y,-.32),e.point(x+(r-l)/4,j%2===0?hi-.38:lo+.28,-.32),.045,'#9fa8a4');
      }
    });
  });
  function gable(c,a,b,width,y,rise) {
    const l=Math.hypot(b[0]-a[0],b[1]-a[1]),dx=(b[1]-a[1])*width/(2*l),dz=(a[0]-b[0])*width/(2*l);
    const end=(q,t)=>[q[0]+t*dx,y+(1-Math.abs(t))*rise,q[1]+t*dz];
    for(const q of [a,b])c.face([end(q,-1),end(q,0),end(q,1)],'#bebfc1','panel');
    for(const t of [-1,1])c.face([end(a,t),end(b,t),end(b,0),end(a,0)],'#b8b9bb','metal');
  }
  const warehouse=()=>custom(2,6.45,149,c=>{
    const metal='#bdbfc2';
    edges(c,c.polygon,e=>{
      e.rect(0,e.length,0,c.height,0,metal,'panel');
      for(let y=.22;y<c.height;y+=.31)e.rect(0,e.length,y,y+.028,.011,'#9ea3a5');
      ledge(c,e,0,e.length,c.height-.16,.18,.14,'#868b8b');
      if(e.length<5) return;
      const opening=(t,w,y,h)=>{
        const x=t*e.length,l=x-w/2,r=x+w/2;
        e.rect(l-.072,r+.072,y-.072,y+h+.072,.024,'#ecece4');
        e.rect(l,r,y,y+h,.037,'#405057','glass');
        e.rect(x-.032,x+.032,y,y+h,.052,'#cacdc8');
      };
      if(e.length>12){
        opening(.30,1.20,4.35,1.28);opening(.69,1.20,4.35,1.28);
        opening(.29,.75,1.02,.68);opening(.82,.61,2.55,1.25);
      }else opening(.42,.82,1.07,.92);
    });
    cap(c,c.polygon,c.height,metal);
    const roof=worldPlan(c,[[355.45,-176.8],[348.6,-188.3],[363.25,-197.0]]);
    gable(c,roof[0],roof[1],6.15,c.height,.94);gable(c,roof[1],roof[2],6.15,c.height,.94);
    for(const at of [[346.84,-185.2],[361.8,-192.6],[356,-189.1]]){
      const {e,u}=entranceWall(c,...at);
      doorLeaves(c,...at,1.33,.08,2.18,true);
      ledge(c,e,u-1.05,u+1.05,2.35,.17,.88,'#999c9d');
    }
  });
  profiles.E10=profile('brick','#865f50','#8b8980','#74827d',4.5,148,2,c=>{
    const w=c.width*.32;
    c.box(-c.width*.32,0,-.18,w,c.height,.51,'#deddd1');
    c.box(0,c.height-.82,-.08,c.width,.82,.35,'#d8d7c9');
    c.box(c.width*.18,3.01,-1.16,c.width*.50,.38,2.32,'#e1ded0');
    for(const t of [-.02,.37])c.box(c.width*t,0,-2.14,.34,3.01,.34,'#c9c6b7');
    c.sign('E10',c.width*.36,c.height-.51,-.27,1.48,.49,{paper:null,ink:'#36434b'});
    for(const t of [-.32,-.16,.02,.22]){
      const x=c.width*t,z=c.depth*.56;
      c.cylinder(x,c.height,z,.1,2.8,'#a3a8a3',6);
      c.box(x,c.height+.8,z,.43,1.55,.32,'#c8cbc2');
    }
  });
  profiles.E10.openings={bay:6.1,width:.82,sill:.29,head:.82,sash:'triple'};
  profiles['osm:1525077033']=warehouse();
  profiles.E11=custom(5,20.8,148,c=>{
    const p=c.polygon;
    const xmin=Math.min(...p.map(q=>q[0])),xmax=Math.max(...p.map(q=>q[0]));
    const strip=xmin+(xmax-xmin)*.26;
    const glazing='#5e9596', stone='#c6b8a9';
    shell(c,scale(p,.935),0,4.05,stone,'#a6aca1','#526f6c',1,2.3,.14,.19);
    shell(c,p,4.05,4.8,'#b6a395','#bbaba0');
    edges(c,p,e=>{
      const grey=(e.a[0]+e.b[0])/2<strip;
      if(grey){
        e.rect(0,e.length,4.8,c.height,0,stone);
        if(e.length>7)for(let row=0;row<4;row++){
          const y=5.4+row*3.52;
          e.rect(e.length*.19,e.length*.77,y,y+1.75,.045,'#587d8b');
          ledge(c,e,e.length*.17,e.length*.78,y-.35,.50,.52,'#41648a');
        }
      } else {
        for(let row=0;row<4;row++) {
          const y=4.8+row*4;
          windowRun(c,e,0,e.length,y,y+3.63,glazing,1.75,.09);
          ledge(c,e,0,e.length,y+3.63,.37,.34,'#929e96');
          ledge(c,e,0,e.length,y+.70,.15,.18,'#a3b1a7');
        }
        if(e.length>10) {
          const n=Math.max(2,Math.round(e.length/7));
          for(let k=0;k<n;k++){
            const [x,,z]=e.point((k+.5)*e.length/n,0,-.48);
            c.box(x,0,z,.70,4.08,.7,'#b4a194');
          }
        }
      }
    });
    cap(c,p,c.height,'#a1a79f');
  });
  profiles.E12=custom(2,7.4,148,c=>{
    const [x,z]=c.localPoint(307,-156);
    edges(c,c.polygon,e=>{
      e.rect(0,e.length,0,c.height,0,'#d9dbd7','paint');
      if(e.length<8)return;
      const l=.6,r=e.length-.55;
      e.rect(l,r,.42,3.71,.025,'#725a53','brick');
      e.rect(l,r,3.83,4.87,.025,'#3e494e','glass');
      for(let u=l+3.55;u<r;u+=3.55)e.rect(u-.048,u+.048,3.83,4.87,.043,'#999e98');
      ledge(c,e,l,r,3.71,.12,.13,'#dfe0da');
    });cap(c,c.polygon,c.height,'#a7aaa6');
    const [m,n]=worldPlan(c,[[309,-158],[330,-126]]);
    hipped(c,m,n,5,c.height+.08,1.43,'#bbbeb8');
    const mech=worldPlan(c,[[300,-154],[309,-159],[319,-143],[310,-138]]);
    shell(c,mech,c.height,c.height+2.05,'#949a9c','#acb2ae');
    edges(c,mech,e=>{for(let u=0;u<e.length;u+=.65)e.rect(u,u+.11,c.height+.19,c.height+1.98,.042,'#717c80');});
    // The parking-lot elevation resolves a flared, faceted shroud and a red cap.
    const ring=(r,y)=>Array.from({length:8},(_,k)=>[x+r*Math.cos(k*Math.PI/4),c.height+y,z+r*Math.sin(k*Math.PI/4)]);
    const bands=[[1.61,0],[1.61,14.0],[2.43,15.16],[2.43,16.35],[1.51,18.52],[1.51,20.2],[1.10,20.76]];
    for(let j=1;j<bands.length;j++){
      const lo=ring(...bands[j-1]),hi=ring(...bands[j]);
      for(let k=0;k<8;k++)c.face([lo[k],lo[(k+1)%8],hi[(k+1)%8],hi[k]],j>=5?'#98565c':j>1?'#747e86':'#a3a6a7');
    }
    c.face(ring(1.1,20.76),'#82474f');
  });
  profiles.E13=custom(3,13.9,0,c=>{
    const west=worldPlan(c,[[434.3,-289.7],[439.7,-289.8],[439.7,-295],[454.8,-295],[454.8,-269.1],[434.5,-269.1]]);
    const block=worldPlan(c,[[454.8,-295],[460.7,-295.1],[460.7,-291.9],[477.1,-292],[477.1,-269.5],[454.8,-269.1]]);
    const east=worldPlan(c,[[477.1,-292],[481.8,-293.5],[481.8,-297.2],[487.9,-297.3],[487.9,-301.9],[501.6,-302],
      [501.7,-294.4],[507.5,-294.4],[507.7,-269.7],[477.1,-269.5]]);
    for(const [part,high] of [[west,9.45],[block,13.9],[east,10.4]]) {
      const floors=part===block?3:2;
      glazingRows(c,part,0,high,{rows:floors,bay:11,opening:.965,sill:.33,head:.73,wall:'#c8c8bf',glass:'#4f748c'});
      cap(c,part,high,'#a3a9a0');
      edges(c,part,e=>{
        if(e.length<6) return;
        for(let j=1;j<floors;j++) e.rect(0,e.length,j*high/floors,j*high/floors+.047,.04,'#afb1aa');
      });
    }
    const entrance=worldPlan(c,[[455,-295.3],[460.6,-295.4],[460.6,-294.7],[455,-294.7]]);
    shell(c,entrance,0,13.4,'#697f8f','#98aaa9','#527a93',4,1.58,.07,.07);
    const plate=c.localPoint(451.9,-295.03);
    c.sign('E13',plate[0],8.8,plate[1]-.055,2.18,.87,{paper:null,ink:'#b88141'});
    // Satellite ground-station dish, west end of the building in the map.
    const [x,z]=c.localPoint(438,-285);
    const base=9.45, r=3.75, h=base+3.15;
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
    const domeBase=10.4;
    c.cylinder(cx,domeBase,cz,radius,1.3,'#d0d2cc',20);
    const globe=(j,i)=>{
      const a=j*Math.PI*2/20,t=i*Math.PI/8;
      return [cx+radius*Math.cos(a)*Math.cos(t),domeBase+1.3+radius*Math.sin(t),cz+radius*Math.sin(a)*Math.cos(t)];
    };
    for(let i=0;i<4;i++) for(let j=0;j<20;j++){
      const quad=[globe(j,i),globe(j+1,i),globe(j+1,i+1)];
      if(i<3) quad.push(globe(j,i+1));
      c.face(quad,'#e3e4db');
    }
  });
  profiles.E14=profile('stone','#d3d2c8','#a1a59e','#49575b',7.75,148,4,c=>{
    const w=Math.min(c.width*.47,18),h=c.height*.54;
    const [cx,z]=c.localPoint(30.9,-52.7);
    panel(c,cx,z-.33,w,0,h,'#628791','#adb2a9',6,3);
    for(const side of [-1,1]) c.box(cx+side*(w/2+.32),0,z-.49,.72,h+.58,1.03,'#334e78');
    c.box(cx,h,z-.49,w+.98,.6,1.03,'#334e78');
    const cw=w*.76, projection=4.5;
    const slab=(x,depth,w,d)=>c.box(cx+x,3.65,z-depth,w,.34,d,'#dadacf');
    slab(0,.35,cw,.70);
    slab(0,projection-.27,cw,.54);
    for(const k of [-.5,-1/6,1/6,.5]){
      const width=Math.abs(k)===.5?.46:.36;
      slab(k*(cw-.46),(projection+.16)/2,width,projection-1.24);
    }
    for(const t of [-1/3,0,1/3])c.box(cx+t*(cw-.46),3.85,z-(projection+.16)/2,(cw-.46)/3-.34,.045,projection-1.23,'#839a9e','glass');
    for(const u of [-.42,-.2,.2,.42]) {
      beam(c,[cx+cw*u,h,z-.53],[cx+cw*u,3.98,z-projection+.19],.065,'#c4c6bf');
    }
    doorLeaves(c,30.9,-52.7,4.45,.63,2.89);
    c.sign('E14',-c.width*.46,c.height-.75,-.08,2.05,.73);
  });
  profiles.E14.anchor=[31.52,-51.8];
  profiles.E14.openings={bay:7.25,width:.87,sill:.27,head:.77,sash:'triple'};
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
    glazingRows(c,c.polygon,0,8.1,{rows:2,bay:4.25,opening:.73,sill:.14,head:.84,wall:'#b79987',glass:'#496d71'});
    cap(c,c.polygon,8.1,'#a8aca3');
    const tower=worldPlan(c,[[58,-178],[98,-207],[102,-195],[66,-169]]);
    edges(c,tower,(e,i)=>{
      if(i%2===1) {
        e.rect(0,e.length*.34,8.1,c.height,0,'#ddd6c9');
        e.rect(e.length*.51,e.length,8.1,c.height,0,'#ddd6c9');
        for(let n=0;n<9;n++){
          const base=8.1+n*(c.height-8.1)/9,step=(c.height-8.1)/9;
          e.rect(e.length*.34,e.length*.51,base,base+step*.25,0,'#ddd6c9');
          windowRun(c,e,e.length*.34,e.length*.51,base+step*.25,base+step*.81,'#48717b',1,.16,false);
          e.rect(e.length*.34,e.length*.51,base+step*.81,base+step,0,'#ddd6c9');
        }
      } else {
        windowRun(c,e,0,e.length,8.1,c.height,'#4b8181',1.8,.12,false);
        for(let n=0;n<9;n++){
          const y=8.1+n*(c.height-8.1)/9;
          ledge(c,e,0,e.length,y,.24,.16,'#829998');
        }
        ledge(c,e,0,e.length,c.height-.34,.34,.25,'#678982');
      }
    });
    cap(c,tower,c.height,'#aeb9af');
  });
  profiles['E16-1']=custom(5,20.2,234,c=>{
    const p=c.polygon;
    // Map vertices 85,-144 to 147,-101 describe the bowed street elevation.
    const frontPanels=worldPlan(c,[[94,-134],[105,-123],[114,-117],[117,-115],[131,-108]]);
    const street=worldPlan(c,[[85.5,-144.1],[89.4,-139.2],[94,-133.6],[105.3,-123.2],[114.1,-117],[116.9,-115],[131.4,-108.1],[147.4,-101.2]]);
    const atStreet=q=>street.some(t=>Math.hypot(t[0]-q[0],t[1]-q[1])<1.45);
    function onAtrium(a) {return frontPanels.some(t=>Math.hypot(t[0]-a[0],t[1]-a[1])<1.4);}
    edges(c,p,e=>{
      const n=Math.max(1,Math.round(e.length/3.6)),w=e.length/n;
      e.rect(0,e.length,0,.36,0,'#a68977');
      for(let k=0;k<n;k++){
        const a=k*w,b=(k+1)*w;
        e.rect(a,a+.18*w,.36,4.25,0,'#b99782');
        windowRun(c,e,a+.18*w,b,.36,4.25,'#496771',1.5,.32);
      }
      const gallery=atStreet(e.a)&&atStreet(e.b);
      const nearLeft=q=>Math.hypot(q[0]-street[0][0],q[1]-street[0][1]);
      const stoneWing=gallery && (nearLeft(e.a)+nearLeft(e.b))/2<31;
      if(gallery && !stoneWing){
        // Recessed gallery, with round supports at the street edge.
        windowRun(c,e,0,e.length,4.25,8.0,'#4c676e',2.1,1.45);
        ledge(c,e,0,e.length,4.25,.49,.52,'#ba9c8d');
        ledge(c,e,0,e.length,5.47,.09,.32,'#b2b8b6');
        const count=Math.max(1,Math.round(e.length/5.5));
        for(let k=0;k<count;k++){
          const q=e.point((k+.5)*e.length/count,0,.06);
          c.cylinder(q[0],4.74,q[2],.21,3.2,'#d9d2c8',10);
        }
      }else e.rect(0,e.length,4.25,8.0,0,'#b7998d');
      ledge(c,e,0,e.length,7.94,.26,.17,'#ccb8a8');
      if(onAtrium(e.a)&&onAtrium(e.b)){
        windowRun(c,e,0,e.length,8.25,19.85,'#6297a2',1.45,.10,false);
        for(const y of [11.95,15.95]) ledge(c,e,0,e.length,y,.22,.09,'#99acac');
        e.rect(0,e.length,19.85,20.2,0,'#c8bdb0');
      } else {
        for(let f=0;f<3;f++){
          const base=8.18+4*f;
          e.rect(0,e.length,base,base+.92,0,'#d4c9be');e.rect(0,e.length,base+2.95,base+4.02,0,'#d4c9be');
          for(let k=0;k<n;k++){
            const a=k*w,b=(k+1)*w;
            e.rect(a,a+w*.35,base+.92,base+2.95,0,'#d4c9be');
            windowRun(c,e,a+w*.35,b,base+.92,base+2.95,'#688a91',1.2,.16,false);
          }
        }
      }
      if(stoneWing){
        // Punched windows in the projecting rose-stone panel flank the curved curtain wall.
        const count=Math.max(1,Math.round(e.length/4.55)),width=e.length/count;
        ledge(c,e,0,e.length,4.25,4.73,.56,'#ae8d7e');
        ledge(c,e,0,e.length,10.22,2.10,.56,'#b49687');
        for(let k=0;k<count;k++){
          const l=k*width,r=(k+1)*width,center=(l+r)/2,half=Math.min(.46,width*.18);
          ledge(c,e,l,center-half,8.98,1.24,.56,'#af9081');
          ledge(c,e,center+half,r,8.98,1.24,.56,'#af9081');
          e.rect(center-half,center+half,8.98,10.22,.09,'#455d61','glass');
        }
      }
    });
    cap(c,p,c.height,'#b0b2a8');
    doorLeaves(c,114.1,-117,3.35,.13,2.86);
  });
  profiles['E16-1'].anchor=[113.52,-116.18];
  profiles.E18=custom(4,17.0,266,c=>{
    const rear=worldPlan(c,[[596.6,202],[684.6,151.4],[691,161.4],[664.2,178.4],[665.7,180.8],[636.7,199.3],[638.6,202.2],[608.6,221.3]]);
    const wing=worldPlan(c,[[615.9,171],[655.7,145.8],[665.1,160.2],[624.2,186.2]]);
    shell(c,rear,0,15.0,'#b5bfc4','#9da7a9','#42849d',4,2.2,.09,.22);
    edges(c,wing,(e,i)=>{
      const w=e.length, l=w*.12, r=w*.87;
      if(i===1||i===2) {
        e.rect(0,w,0,17,0,'#bec2bf');
        if(i===2)for(let f=1;f<=3;f++)
          e.rect(w*.13,w*.87,f*4+.36,f*4+1.60,.07,'#637983');
        return;
      }
      e.rect(0,w,0,4.3,0,'#949da0');e.rect(0,w,4.3,5.1,0,'#dadbd3');
      e.rect(0,w,15.1,17,0,'#e2e2db');
      e.rect(0,l,5.1,15.1,0,'#deded7');e.rect(r,w,5.1,15.1,0,'#deded7');
      e.rect(l,r,5.1,15.1,-.14,'#788087');
      const cols=Math.max(3,Math.round((r-l)/1.4));
      for(let j=0;j<=cols;j++){
        const s=l+(r-l)*j/cols;
        e.rect(s-.025,s+.025,5.1,15.1,-.09,'#9fa6a6');
      }
      for(let j=0;j<17;j++){
        const y=5.1+j*.59;e.rect(l,r,y,y+.055,-.08,'#aab0ad');
      }
      if(i===3) {
        windowRun(c,e,w*.17,w*.85,.45,3.75,'#547a80',1.5,-.07);
        ledge(c,e,w*.07,w*.93,3.85,.29,1.9,'#d1d4ce');
      }
    });
    cap(c,wing,17,'#b9c1be');
  });
  profiles.E19=custom(9,39,147,c=>{
    const tower=worldPlan(c,[[496,223],[507,239],[563,204],[552,188]]);
    const fab=worldPlan(c,[[470,185],[517,155],[540.9,193.2],[494,224]]);
    const fabGreen=worldPlan(c,[[470,185],[517,155],[532.2,179.1],[485.3,209.1]]);
    const plant=worldPlan(c,[[517,155],[540.2,141.6],[561.5,175.8],[539,190.7]]);
    shell(c,fab,0,11.5,'#b6bebd','#bcbdb4');
    cap(c,fabGreen,11.53,'#628c79');
    edges(c,fab,e=>{
      for(let x=2;x<e.length;x+=3.2)e.rect(x,x+.05,0,11.5,.025,'#929c9d');
      for(let y=1.8;y<11.5;y+=1.8)e.rect(0,e.length,y,y+.055,.03,'#9ca4a3');
    });
    shell(c,plant,0,17.1,'#8e979c','#a7aeaa');
    edges(c,plant,(e,i)=>{
      e.rect(0,e.length*.71,0,17.1,.05,i===2?'#59656f':'#839097');
      if(i===2)for(const h of [4.2,8.4,12.6]){
        e.rect(e.length*.21,e.length*.53,h,h+1.37,.11,'#49575f');
        ledge(c,e,e.length*.18,e.length*.57,h,.22,1.0,'#adb4b0');
      }
    });
    edges(c,tower,(e,i)=>{
      const w=e.length;
      if(i===1) {
        const split=w*.215;
        windowRun(c,e,0,split,0,39,'#306579',2.15,.08,false);
        windowRun(c,e,split,w,0,39,'#4b8191',2.3,.11,false);
        for(let f=0;f<9;f++) {
          const y=f*4.33;
          ledge(c,e,split,w,y+3.08,1.24,.075,'#dce0d8');
          e.rect(0,split,y,y+.10,.02,'#527884');
        }
        e.rect(0,split,38.7,39,.1,'#bfc9c7');
      } else if(i===0) {
        windowRun(c,e,0,w,0,39,'#547d88',1.8,.16,false);
        for(let f=0;f<9;f++) e.rect(0,w*.73,f*4.33+3.2,f*4.33+4.32,.08,'#d7dcd5');
      } else {
        e.rect(0,w,0,39,0,'#bbc5c5');
        for(let f=0;f<9;f++)e.rect(0,w,f*4.33,f*4.33+.05,.045,'#9ea9a9');
      }
    });
    doorLeaves(c,536.4,222,3.66,.19,3.01,false,tower);
    cap(c,tower,39,'#75858b');
    // Cream projecting bay in front of the uninterrupted blue corner glazing.
    const bay=worldPlan(c,[[493.2,226.5],[496.9,232.5],[501.5,229.6],[497.8,223.6]]);
    shell(c,bay,0,24.6,'#d3d5c9','#b1bbb3');
    edges(c,bay,(e,i)=>{if(i===0)for(let f=0;f<6;f++)
      e.rect(e.length*.14,e.length*.84,f*4.06+.87,f*4.06+2.96,.05,'#536e79');});
    const walkSign=(t,text,width,h,ink)=>{
      const p=tween(tower[1],tower[2],t);
      c.sign(text,p[0],38.16,p[1]-.12,width,h,{paper:null,ink});
    };
    walkSign(.112,'KAIST',5.35,1.45,'#f3f2e9');
    walkSign(.45,'나노종합기술원',11.4,1.05,'#414b50');
    const core=worldPlan(c,[[493.2,222.5],[496.3,227.5],[500.7,224.7],[497.6,219.6]]);
    shell(c,core,0,39.85,'#d9ded8','#b8c5be');
    edges(c,core,(e,i)=>{if(i===1)e.rect(.38,e.length-.38,1,38.9,.06,'#567b88');});
  });
  profiles.E19.anchor=[536.93,222.85];
  profiles.E20=custom(2,7.9,180,c=>{
    const low=worldPlan(c,[[529.5,-287.8],[539.4,-287.8],[539.4,-275.4],[529.5,-275.4]]);
    const main=worldPlan(c,[[536,-291.5],[544.8,-293.2],[553.5,-290.5],[553.5,-280.8],[536,-280.9]]);
    // The west and east ends of the mapped house differ by ~7 m in the game DEM.
    // Each wing meets the slope independently, keeping the low roof and its doors visible.
    const pad=Math.max(0,c.groundOffset(542,-283.5));
    const lowPad=Math.max(0,c.groundOffset(530,-278));
    function footing(plan,level){
      edges(c,plan,e=>{
        const steps=Math.max(1,Math.ceil(e.length/2.2));
        for(let i=0;i<steps;i++) {
          const a=e.point(i*e.length/steps,0),b=e.point((i+1)*e.length/steps,0),grade=v=>c.groundAt(v[0],v[2])-.18;
          if(grade(a)>=level && grade(b)>=level)continue;
          c.face([[a[0],Math.min(grade(a),level),a[2]],[b[0],Math.min(grade(b),level),b[2]],
            [b[0],level,b[2]],[a[0],level,a[2]]],'#a89e8b','stone');
        }
      });
    }
    footing(low,lowPad);footing(main,pad);
    glazingRows(c,main,pad,pad+7.48,{rows:2,bay:4.6,opening:.74,sill:.10,head:.83,wall:'#bf9572',glass:'#8a9994',depth:.18});
    shell(c,scale(main,1.065),pad+7.48,pad+7.81,'#b6a58d','#79796e');
    glazingRows(c,low,lowPad,lowPad+3.36,{rows:1,bay:4.7,opening:.78,sill:.08,head:.89,wall:'#ac7858',glass:'#82958e',depth:.14});
    hipped(c,c.localPoint(528.9,-281.5),c.localPoint(540.1,-281.5),13.5,lowPad+3.36,1.15,'#646b6d');
    edges(c,main,e=>{if(e.length>9)for(const u of [e.length*.08,e.length*.93]){
      const [x,,z]=e.point(u,0,.14);c.box(x,pad,z,.31,7.48,.31,'#e2d9bd');
    }});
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
    // The athletics-field elevation steps back at the middle storey.
    const wingFaces=worldPlan(c,[[758.4,88.4],[774.3,75],[781.6,63.5],[761.7,40.6]]);
    for(const [a,b] of [[wingFaces[0],wingFaces[1]],[wingFaces[2],wingFaces[3]]]) {
      const start=tween(a,b,.07),stop=tween(a,b,.9),innerStart=tween(center(p),start,1.015),innerEnd=tween(center(p),stop,1.015);
      side(c,innerStart,innerEnd,6.27,8.55,'#405354');
      side(c,innerStart,innerEnd,5.94,6.27,'#d3dace');
      side(c,innerStart,innerEnd,8.55,8.87,'#d3dace');
      for(const u of [.14,.50,.85]){
        const q=tween(innerStart,innerEnd,u);c.cylinder(q[0],6.26,q[1],.16,2.31,'#b9c1b8',8);
      }
    }
    for(const [ax,az,bx,bz] of [[763,40,781,64],[758,88,781,64]]) {
      const a=c.localPoint(ax,az),b=c.localPoint(bx,bz);
      side(c,a,b,c.height-.09,c.height+.72,'#dedfd2');
      for(const u of [.23,.49,.74]){
        const t=tween(a,b,u),inner=tween(t,center(p),.2);
        beam(c,[t[0],c.height+.48,t[1]],[inner[0],c.height+.23,inner[1]],.116,'#cbd3c7');
      }
    }
  });
  profiles.E22=custom(6,26.3,237,c=>{
    const left=worldPlan(c,[[493.7,25.2],[513,12.3],[536.7,51.9],[518,64.3]]);
    const right=worldPlan(c,[[533.7,85.2],[579.3,55.3],[596.4,72.5],[546.5,104.4]]);
    const spine=worldPlan(c,[[527.8,7.5],[563.5,-11.4],[596.4,72.5],[575.7,85.5]]);
    const atrium=worldPlan(c,[[517.1,49.7],[553.5,26.6],[577.8,64.6],[540.4,89.9]]);
    shell(c,atrium,0,23.7,'#788a8a','#a1afaa','#48696c',6,2.2,.045,.07);
    shell(c,spine,0,26.3,'#b6beb8','#b5bab1','#728789',6,4.0,.13,.30);
    for(const [wing,top] of [[left,26.3],[right,22.2]]) {
      const under=scale(wing,.85),levels=wing===left?5:4;
      shell(c,under,0,4.3,'#c1c6bb','#b2b9ae','#718786',1,2.7,.07,.08);
      cap(c,wing,4.3,'#c1c8c1');
      edges(c,wing,(e,i)=>{
        const w=e.length,n=Math.max(1,Math.round(w/2.25));
        if(i===3 || (wing===left && i===0)) {
          e.rect(0,w,4.3,5.0,0,'#d2d7d0');e.rect(0,w,top-.45,top,0,'#d6d9d1');
          for(let k=0;k<n;k++){
            const a=w*k/n,b=w*(k+1)/n,glassStart=a+.42*(b-a);
            e.rect(a,glassStart,5,top-.45,0,'#d1d6cf');
            windowRun(c,e,glassStart,b,5,top-.45,'#576e76',5,.29,false);
            for(let j=1;j<levels;j++)e.rect(glassStart,b,5+j*(top-5)/levels,5+j*(top-5)/levels+.42,-.2,'#798c91');
          }
        } else {
          e.rect(0,w,4.3,top,0,'#a8b4b1');
          for(let j=1;j<levels;j++)e.rect(0,w,4.3+j*(top-4.3)/levels,4.38+j*(top-4.3)/levels,.02,'#929f9f');
        }
        if(w>14)for(let k=0;k<Math.round(w/6.6);k++){
          const [x,,z]=e.point((k+.5)*w/Math.round(w/6.6),0,-.65);
          c.box(x,0,z,.59,4.3,.59,'#c3c9bf');
        }
      });
      cap(c,wing,top,'#adb7ae');
      shell(c,scale(wing,.63),top,top+2.9,'#c0c7be','#adb7ac');
    }
  });
  profiles['폐기물 처리장 및 냉각가스 보관소']=custom(1,3.6,327,c=>{
    edges(c,c.polygon,e=>{
      e.rect(0,e.length,0,2.96,0,'#d3d4d0','panel');
      ledge(c,e,0,e.length,2.96,.64,.11,'#51585c');
      if(e.length>8) e.rect(0,Math.min(1.2,e.length*.1),.02,2.98,.045,'#596166','metal');
    });cap(c,c.polygon,c.height,'#778081');
    for(const at of [[595.8,211.7],[593.4,219.5]]){
      const {e,u}=entranceWall(c,...at);
      doorLeaves(c,...at,1.92,.11,2.47,true);
      ledge(c,e,u-1.54,u+1.54,2.58,.38,.65,'#51585c');
    }
  });
  profiles['카이스트약국']=profile('glass','#d1d0bd','#a0a399','#68827d',2.15,235,1,c=>{
    canopy(c,0,c.width+.35,1.3,true,'#cccbbc');
    c.box(0,c.height-.65,-.28,c.width+.55,.69,.64,'#c8c6b2');
    c.box(0,0,-.17,c.width,.88,.36,'#d7d8c9');
    const n=Math.round(c.width/.95);
    for(let k=0;k<n;k++) c.box(c.width*((k+.5)/n-.5),.15,-.37,c.width/n*.70,.51,.08,'#45565b');
    doorLeaves(c,758.9,105.2,1.06,.43,2.27);
    c.sign('약',0,c.height-.31,-.65,.76,.54,{ink:'#b95f6a',paper:null});
  });
  profiles['카이스트약국'].anchor=[759.1,104.3];
  profiles['캘리포니아 베이커리&카페']=profile('glass','#d7d5c8','#adb3aa','#647c79',2.5,280,1,c=>{
    c.box(0,c.height-.96,-.18,c.width,.74,.44,'#ebe2d0');
    c.box(0,c.height-.24,-.23,c.width,.15,.5,'#aa4b2f');
    c.box(0,c.height-1.04,-.23,c.width,.12,.5,'#aa4b2f');
    const bay=c.width*.43;
    for(const side of [-1,1]){
      const x=side*c.width*.252;
      panel(c,x,-.17,bay,.22,c.height-1.42,'#414c50','#969d96',3,1);
      c.box(x,.09,-.32,bay,.15,.52,'#817969');
    }
    c.box(0,0,-.31,c.width*.076,c.height-1.04,.5,'#dddccc');
    doorLeaves(c,239.6,-12.1,1.78,.19,2.4);
    c.sign('California  bakery & cafe',0,c.height-.59,-.44,c.width*.75,.55,{ink:'#62534a',paper:null});
  });
  profiles['캘리포니아 베이커리&카페'].anchor=[237.4,-19.9];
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
