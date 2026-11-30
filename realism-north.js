// KAIST 북측 캠퍼스. 사진 번호와 관찰 방향은 docs/realism-north.md 참조.
(() => {
  const north = (window.KAIST_REALISM ||= {}).north = {};
  const stone = '#c9c6b8', silver = '#bbc0bc', charcoal = '#454c4c';
  const copper = '#734b44', blue = '#47626c';
  const limits = (c, axis) => {
    const values = c.polygon.map(p => p[axis]);
    return [Math.min(...values), Math.max(...values)];
  };
  function pane(c, x, y, z, width, height, cols, rows, glass = blue, frame = silver) {
    c.box(x, y, z, width, height, .21, glass);
    for (let i = 0; i <= cols; i++) {
      c.box(x + width * (i / cols - .5), y, z - .13, .105, height, .11, frame);
    }
    for (let i = 0; i <= rows; i++) {
      c.box(x, y + height * i / rows, z - .13, width, .105, .11, frame);
    }
  }
  function canopy(c, x, w, projection, color = stone, y = 3.4) {
    c.box(x, y, -projection / 2, w, .38, projection + .14, color);
    for (const side of [-1, 1]) {
      c.box(x + side * (w / 2 - .38), 0, -projection + .45, .4, y, .48, color);
    }
  }
  function eaves(c, color, overhang = .65) {
    // Each strip follows its own footprint edge, including the re-entrant courtyard.
    const p = c.polygon;
    let twiceArea = 0;
    for (let i = 0; i < p.length; i++) {
      const [x,z] = p[i], [xx,zz] = p[(i+1)%p.length];
      twiceArea += x * zz - xx * z;
    }
    const outward = Math.sign(twiceArea);
    for (let i = 0; i < p.length; i++) {
      const [x,z] = p[i], [xx,zz] = p[(i+1)%p.length], len = Math.hypot(xx-x,zz-z);
      if (len < .05) continue;
      const dx = outward * (zz-z) * overhang / len, dz = outward * (x-xx) * overhang / len, h = c.height;
      c.face([[x,h,z],[xx,h,zz],[xx+dx,h+.11,zz+dz],[x+dx,h+.11,z+dz]], color);
      c.face([[x+dx,h+.11,z+dz],[xx+dx,h+.11,zz+dz],[xx+dx,h-.23,zz+dz],[x+dx,h-.23,z+dz]], color);
      c.face([[x,h-.23,z],[xx,h-.23,zz],[xx+dx,h-.23,zz+dz],[x+dx,h-.23,z+dz]], '#ad9a84');
    }
  }
  function portico(c, w, shade, capColor, label) {
    w = Math.min(w, c.width * .88);
    pane(c, 0, .06, -.22, w * .82, 3.05, 5, 1, shade);
    canopy(c, 0, w, 2.25, capColor);
    if (label) c.sign(label, 0, 3.64, -2.36, w * .84, .57);
  }
  function copperRoof(c, wall = copper) { eaves(c, wall, 1.05); }
  function floorBeam(c, x, y, z, w, color) { c.box(x, y, z, w, .22, .37, color); }

  // Displaced pairs of two-storey brise-soleil frames leave the office glazing visible behind them.
  function itBuilding(c) {
    const [xmin,xmax] = limits(c,0), [front,back] = limits(c,1);
    const w = xmax-xmin, mid=(xmin+xmax)/2, d=back-front, h=c.height, level=h/10;
    // The west end of the surveyed footprint steps back behind the lawn.
    const notch = w*.175, west=xmin+notch, westSetback=d*.23;
    function glazedBlock(x,z,width,depth,height,color) {
      c.box(x,0,z,width,height,depth,color);
      for (let i=1;i<Math.round(height/level);i++) {
        c.box(x,i*level-.32,z,width+.13,.48,depth+.13,'#a5aaa6');
      }
      const nx=Math.max(2,Math.round(width/3.4)), nz=Math.max(2,Math.round(depth/3.4));
      for (let i=0;i<=nx;i++) {
        for (const side of [-1,1]) c.box(x+width*(i/nx-.5),0,z+side*depth/2,.115,height,.17,silver);
      }
      for (let i=0;i<=nz;i++) {
        for (const side of [-1,1]) c.box(x+side*width/2,0,z+depth*(i/nz-.5),.17,height,.115,silver);
      }
      c.box(x,height,z,width+.18,.22,depth+.18,'#b8b8b1');
    }
    glazedBlock((xmin+west)/2, (back+front+westSetback)/2, notch, d-westSetback, h*.97, '#68808a');
    const gapLeft = mid-w*.08, gapRight = mid+w*.045;
    glazedBlock((west+gapLeft)/2,(front+back)/2,gapLeft-west,d,h,'#677f89');
    glazedBlock((gapRight+xmax)/2,(front+back)/2,xmax-gapRight,d,h,'#677f89');
    glazedBlock((gapLeft+gapRight)/2,(front+2.0+back-1.8)/2,gapRight-gapLeft,d-3.8,h*.86,'#789097');
    for (let i=1;i<=4;i++) {
      const y=level*(2*i-.02), screenH=level*1.94;
      for (const [sideMin,sideMax,shift] of [[xmin,gapLeft,-1],[gapRight,xmax,1]]) {
        const stagger=(i%2?.075:.015)*w, left=sideMin+(shift<0?stagger:0);
        const right=sideMax-(shift>0?stagger:0), width=right-left, x=(left+right)/2;
        const z=front-.85;
        for (const yy of [y,y+screenH]) c.box(x,yy,z+.36,width,.26,1.42,'#a0a59f');
        for (const end of [left,right]) c.box(end,y,z+.36,.19,screenH,1.42,'#969c96');
        const pitch=Math.ceil(width/1.22);
        for (let k=1;k<pitch;k++) c.box(left+width*k/pitch,y,z,.09,screenH,.7,'#959e9a');
        for (let k=1;k<4;k++) floorBeam(c,x,y+screenH*k/4,z-.13,width,'#a5aba6');
      }
    }
    const doorX=gapLeft+(gapRight-gapLeft)*.5, roadZ=front-4.4;
    pane(c,doorX,.06,front+1.79,gapRight-gapLeft-1.1,level*.86,4,1,'#698084');
    // A diagonal paved approach climbs the lawn to the central glazed lobby.
    const landW=Math.min(7,gapRight-gapLeft), rampW=2.9, startX=doorX-w*.25;
    const streetHeight=c.groundAt(startX,roadZ-2)+.12;
    c.box(doorX,-.20,(roadZ+front+1.7)/2,landW,.24,front+1.7-roadZ,'#b3b5a7');
    for(const edgeZ of [roadZ,roadZ+rampW]) {
      c.face([[startX,streetHeight-.23,edgeZ],[doorX,-.20,edgeZ],[doorX,.04,edgeZ],[startX,streetHeight,edgeZ]],'#9faba4');
    }
    c.face([[startX,streetHeight,roadZ],[doorX,.04,roadZ],[doorX,.04,roadZ+rampW],[startX,streetHeight,roadZ+rampW]],'#b4b5aa');
    c.sign('N1',xmax-w*.045,h*.92,front-.34,3.2,1.45);
  }

  // The arena has a broad straight west wall and a curved east wall. Split the surveyed
  // sides into glazing bays, then sweep the shoulder and diagonal spandrel around that outline.
  function arena(c) {
    const p=c.polygon, [xmin,xmax]=limits(c,0), [zmin,zmax]=limits(c,1);
    const cx=(xmin+xmax)/2, cz=(zmin+zmax)/2, h=c.height;
    const point=(p,y,scale=1)=>[cx+(p[0]-cx)*scale,y,cz+(p[1]-cz)*scale];
    const shellScale=y=>.94+.06*Math.max(0,y/h-.34)/.66;
    const onWall=(p,y,scale)=>point(p,y,scale<.8?scale:scale*shellScale(y));
    const band=(a,b,y1,y2,y3,y4,scale,color)=>c.face([onWall(a,y1,scale),onWall(b,y2,scale),onWall(b,y3,scale),onWall(a,y4,scale)],color);
    // The reference roof is a shallow metal vault. The bearings follow the existing plan.
    for (let i=0;i<p.length;i++) {
      const a=p[i], b=p[(i+1)%p.length], len=Math.hypot(a[0]-b[0],a[1]-b[1]);
      if (len < .08) continue;
      const divisions=Math.max(1,Math.ceil(len/1.85));
      c.face([point(a,h),point(b,h),[cx,h+1.05,cz]],'#a3a9a7');
      c.face([onWall(a,h*.34,1),onWall(b,h*.34,1),point(b,h*.34,.75),point(a,h*.34,.75)],'#8e918a');
      band(a,b,0,0,h*.35,h*.35,.75,'#34484a');
      for (let j=0;j<divisions;j++) {
        const mix=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
        const u=mix(j/divisions), v=mix((j+1)/divisions), mull=mix((j+.065)/divisions);
        const sweep=q=>Math.exp(-Math.pow(((q[0]-cx)/(xmax-xmin)-.31)/.082,2));
        // The metal-clad northeast flank faces the plaza, while the field and south road look into the hall.
        const solidFlank=(u[0]+v[0])/2<cx-(xmax-xmin)*.09 && (u[1]+v[1])/2>cz;
        const lower=q=>solidFlank?h*.875:h*(.44+.37*sweep(q));
        band(u,v,h*.34,h*.34,lower(v),lower(u),1,'#b3ac97');
        band(u,v,lower(u),lower(v),h*.88,h*.88,1,'#3c5966');
        band(u,v,h*.88,h*.88,h,h,1,'#a9a595');
        band(u,mull,lower(u),lower(mull),h*.88,h*.88,1.002,'#cad0c7');
        if(!solidFlank)band(u,v,h*.69,h*.69,h*.696,h*.696,1.001,'#a5b5b3');
        if (j%6===0 && (j>0 || len>5)) {
          const base=point(u,0,.91);
          c.cylinder(base[0],0,base[2],.52,h*.35,'#b2ac9d',8);
        }
      }
    }
  }

  function entranceSteps(c,width,landing) {
    // Attach the landing to the door at y=0 and run down to the local DEM at the foot.
    const localGround=distance=>c.groundAt(0,-distance), footSlope=1.8;
    let drop=Math.max(.15,-localGround(landing));
    for(let i=0;i<3;i++)drop=Math.max(.15,-localGround(landing+drop*footSlope));
    const count=Math.max(1,Math.min(55,Math.ceil(drop/.18))), tread=drop*footSlope/count;
    const landingBottom=Math.min(-.12,localGround(landing)-.12);
    c.box(0,landingBottom,-landing/2,width,-landingBottom+.04,landing+.06,'#bdb8aa');
    for(let i=0;i<count;i++){
      const z=-landing-(i+.5)*tread, top=-drop*i/count;
      const bottom=Math.min(c.groundAt(0,z)-.12,top-.16);
      c.box(0,bottom,z,width,top-bottom,tread+.015,i%2===0?'#afa99e':'#b9b3a7');
    }
  }
  function dormHall(c,label,color,open) {
    const w=Math.min(9.4,c.width*.86), floor=c.height/c.floors;
    for (let f=1;f<c.floors;f++) {
      pane(c,0,f*floor+.23,-.27,w-.6,floor*.77,4,1,'#506874','#a2a9a6');
      if (open) {
        c.box(0,f*floor-.04,-.81,w,.24,1.63,'#aaa69a');
        c.box(0,f*floor+.17,-1.57,w,.85,.22,color);
        for (const side of [-1,1]) c.box(side*(w/2-.1),f*floor+.17,-.82,.21,.85,1.5,color);
      } else c.box(0,f*floor-.06,-.43,w,floor*.28,.7,color);
    }
    if(label==='성실관'){
      c.box(w*.59,0,-.24,1.18,c.height+.67,.80,'#c7a642');
      c.box(w*.59,c.height-.88,-.13,1.64,1.56,1.25,'#d4b354');
    }
    portico(c,w+1.4,'#516a70',color,label);
    c.box(0,c.height,-.38,w+.8,.25,1.12,'#b6b5a6');
    entranceSteps(c,w+1.4,2.52);
  }
  function archedHall(c) {
    const w=Math.min(c.width*.84,12), r=w*.36, base=4.1, crown=c.height+.75, spring=crown-r-1.05;
    // Recessed semicircle cut out of the brickwork, with radial fanlight mullions.
    const front=-1.16, glassZ=-.79, light='#67919b', frame='#47585c', archBrick='#9b6255';
    for (const sign of [-1,1]) c.box(sign*(w/2+r)/2,0,front,(w/2-r),crown,.77,archBrick);
    pane(c,0,base,glassZ,r*2,spring-base,4,5,light,frame);
    for (let i=0;i<16;i++) {
      const onArc=t=>[r*Math.cos(t),spring+r*Math.sin(t)];
      const a=onArc(Math.PI*i/16), b=onArc(Math.PI*(i+1)/16);
      c.face([[0,spring,glassZ],[a[0],a[1],glassZ],[b[0],b[1],glassZ]],light);
      c.face([[a[0],a[1],front-.39],[b[0],b[1],front-.39],[b[0],crown,front-.39],[a[0],crown,front-.39]],archBrick);
      c.face([[a[0],a[1],front-.39],[b[0],b[1],front-.39],[b[0],b[1],glassZ],[a[0],a[1],glassZ]],'#754c46');
      if(i%2===0) c.face([[-.055,spring,glassZ-.035],[.055,spring,glassZ-.035],[a[0]+.055,a[1],glassZ-.035],[a[0]-.055,a[1],glassZ-.035]],frame);
    }
    pane(c,0,.06,-.25,w*.83,3.15,6,1,'#526d72');
    c.box(0,3.17,-.85,w,.98,1.6,archBrick);
    c.sign('아름관',0,3.66,-1.73,w*.68,.72);
    entranceSteps(c,w,1.95);
  }
  // Anchor a motif at the actual outer wall even if the facade is split over several OSM edges.
  function atFront(c, fraction, fn) {
    const [left,right]=limits(c,0), x=left+(right-left)*fraction, intersections=[];
    for (let i=0;i<c.polygon.length;i++) {
      const a=c.polygon[i], b=c.polygon[(i+1)%c.polygon.length];
      if ((a[0]<=x && b[0]>x) || (b[0]<=x && a[0]>x)) {
        intersections.push(a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]));
      }
    }
    if (!intersections.length) return;
    const z=Math.min(...intersections);
    fn({...c,width:right-left,
      groundAt:(xx,zz)=>c.groundAt(x+xx,z+zz),
      box:(xx,y,zz,...rest)=>c.box(x+xx,y,z+zz,...rest),
      cylinder:(xx,y,zz,...rest)=>c.cylinder(x+xx,y,z+zz,...rest),
      face:(pts,col)=>c.face(pts.map(([xx,y,zz])=>[x+xx,y,z+zz]),col),
      sign:(label,xx,y,zz,...rest)=>c.sign(label,x+xx,y,z+zz,...rest)
    });
  }
  function pitchedRoof(c,color,rise=1.25) {
    const poly=c.polygon, h=c.height, T=window.THREE;
    let area=0;
    for(let i=0;i<poly.length;i++){
      const a=poly[i],b=poly[(i+1)%poly.length];
      area+=a[0]*b[1]-b[0]*a[1];
    }
    const sign=Math.sign(area), setback=Math.min(3.5,c.depth*.31,c.width*.31);
    const edges=poly.map((a,i)=>{
      const b=poly[(i+1)%poly.length], dx=b[0]-a[0], dz=b[1]-a[1], len=Math.hypot(dx,dz);
      return {nx:-sign*dz/len,nz:sign*dx/len,len};
    });
    // Intersect adjoining offset eaves. Shared vertices close the hips and valleys at each bend.
    const ridge=poly.map(([x,z],i)=>{
      const a=edges[(i+poly.length-1)%poly.length], b=edges[i], dot=a.nx*b.nx+a.nz*b.nz;
      const move=Math.min(setback,Math.min(a.len,b.len)*.36)/Math.max(.25,1+dot);
      return [x+(a.nx+b.nx)*move,z+(a.nz+b.nz)*move];
    });
    for(let i=0;i<poly.length;i++){
      const j=(i+1)%poly.length, a=poly[i],b=poly[j],r=ridge[i],q=ridge[j];
      c.face([[a[0],h+.07,a[1]],[b[0],h+.07,b[1]],[q[0],h+rise,q[1]],[r[0],h+rise,r[1]]],color);
    }
    for(const t of T.ShapeUtils.triangulateShape(ridge.map(q=>new T.Vector2(...q)),[])) {
      c.face(t.map(i=>[ridge[i][0],h+rise,ridge[i][1]]),color);
    }
    eaves(c,color,.72);
  }
  function labEntry(c,label){
    const w=Math.min(c.width*.6,7.2);
    pane(c,0,.12,-.2,w,3,4,1,'#4f6367');
    c.box(0,3.02,-.76,w+.94,.43,1.53,charcoal);
    if(label) c.sign(label,0,3.32,-1.56,w,.46);
  }
  function dorm(code,label,front,color,open,frac){
    north[code]={style:'dorm',wall:'#947868',roof:'#8f8981',glass:'#566572',trim:'#c9c5b5',bay:3.64,floors:5,front,
      detail(c){eaves(c,'#8e8779',.53);atFront(c,frac,d=>dormHall(d,label,color,open));}};
  }
  function lab(code,front,floors,entry){
    north[code]={style:'panel',wall:'#cececa',roof:'#969a96',glass:'#5f7883',trim:'#aeb4b0',bay:3.3,floors,front,
      detail(c){
        if(code==='N7')return;
        const [left,right]=limits(c,0), length=right-left, [zf,zb]=limits(c,1), z=(zf+zb)/2;
        // Raised open service screen along each laboratory wing's longitudinal parapet.
        for (const zz of [z-c.depth*.27,z+c.depth*.27]) {
          c.box((left+right)/2,c.height+1.55,zz,length*.88,.18,.2,'#798584');
          const bays=Math.max(2,Math.floor(length/5.8));
          for(let i=0;i<=bays;i++) c.box(left+length*(.06+.88*i/bays),c.height,zz,.15,1.55,.16,'#9ba6a4');
        }
        if(entry) atFront(c,.51,d=>labEntry(d,entry));
      }};
  }
  function glassSpine(c,frac,width,top,glass){
    atFront(c,frac,d=>pane(d,0,.18,-.37,Math.min(width,d.width*.61),c.height*top,4,c.floors+1,glass,'#879b9d'));
  }

  north.N0={style:'brick',wall:'#744e43',roof:'#765048',glass:'#56676c',bay:3.5,floors:1,front:'S',blank:['S'],detail(c){
    pitchedRoof(c,'#805245',.85);
    atFront(c,.5,d=>pane(d,0,.9,-.18,Math.min(d.width*.8,5.6),1.27,3,1));
  }};
  north.N1={style:'glass',custom:true,wall:'#c0c2bd',roof:'#aaaead',glass:'#667f88',floors:10,front:'S',detail:itBuilding};
  north.N2={style:'brick',wall:'#945e4e',roof:'#805650',glass:'#5a7377',trim:'#9b9183',bay:5.9,floors:3,front:'S',detail(c){
    pitchedRoof(c,'#805248',1.42);atFront(c,.5,d=>portico(d,10,'#486367','#885849'));
  }};
  north.N3={style:'glass',custom:true,wall:'#a6aaa4',roof:'#a7afab',glass:'#3e5c68',floors:3,height:19,front:'W',detail:arena};
  north.N4={style:'brick',wall:'#98654e',roof:'#78504d',glass:'#567d7d',trim:'#b1a99c',bay:4.5,floors:4,front:'W',detail(c){
    pitchedRoof(c,copper);glassSpine(c,.53,5.35,.97,'#56858b');atFront(c,.53,d=>portico(d,9.3,'#47727a','#706e64'));
  }};
  north.N5={style:'brick',wall:'#9c6b56',roof:'#87594d',glass:'#596b67',trim:'#a69179',bay:4.9,floors:3,front:'W',detail(c){
    pitchedRoof(c,'#8a5e4e');atFront(c,.77,d=>portico(d,7.5,'#5c716e','#826052'));
  }};
  north.N6={style:'brick',wall:'#9e6d55',roof:'#8c6b58',glass:'#667c82',trim:'#a69f89',bay:5.3,floors:3,front:'S',detail(c){
    copperRoof(c,'#b9ae94');
    atFront(c,.53,d=>{pane(d,0,.14,-.4,d.width*.265,c.height*.9,3,4,'#6693a0');canopy(d,0,d.width*.30,2.05,'#a3b5b0');});
  }};
  lab('N7','E',4,null); lab('N7-1','S',4,'원자력 및 양자공학과');
  lab('N7-2','S',4,null); lab('N7-3','S',5,'기계공학과'); lab('N7-4','S',5,null);
  north['N7-5']={style:'panel',wall:'#a2a5a2',roof:'#778477',glass:'#627b86',trim:'#949994',bay:4.5,floors:4,front:'S',detail(c){
    const [a,b]=limits(c,0),[f,r]=limits(c,1),x=(a+b)/2,z=(f+r)/2;
    glassSpine(c,.17,7.3,.97,'#547b89');atFront(c,.65,d=>{const w=d.width*.56;pane(d,0,.10,-.33,w,c.height*.45,8,3,'#729199');});
    c.box(x,c.height,z,(b-a)*.7,.31,(r-f)*.67,'#486752');
    for(let i=1;i<6;i++)c.box(a+(b-a)*(.15+i*.7/6),c.height+.31,z,.13,.095,(r-f)*.67,'#748377');
  }};
  north.N9={style:'utility',wall:'#976d58',roof:'#a79e90',glass:'#586966',bay:5.5,floors:1,front:'S',detail(c){
    const [left,right]=limits(c,0),[f,b]=limits(c,1),x=(left+right)/2,z=(f+b)/2;
    for(let i=0;i<5;i++)c.box(x+(right-left)*(i-2)*.18,c.height+.015,z,(right-left)*.043,.10,(b-f)*.9,'#997d70');
    atFront(c,.5,d=>portico(d,7.3,'#415050','#7d796b'));
  }};
  north.N10={style:'brick',wall:'#b68b67',roof:'#875e49',glass:'#6e786e',trim:'#b9a487',bay:4.1,floors:2,front:'S',detail(c){
    pitchedRoof(c,'#88634c');const [l,r]=limits(c,0),[f,b]=limits(c,1);
    c.box((l+r)/2,c.height+1.26,(f+b)/2,(r-l)*.39,.16,(b-f)*.42,'#6d927d');
    c.box((l+r)/2,c.height+1.45,(f+b)/2,(r-l)*.20,.11,(b-f)*.22,'#79989e');
  }};
  north.N11={style:'brick',wall:'#9d705b',roof:'#966753',glass:'#617b7e',trim:'#ad9e8a',bay:4.8,floors:2,front:'E',detail(c){
    eaves(c,'#986c55');atFront(c,.57,d=>portico(d,7.3,'#496873','#986f5d','카이마루'));
  }};
  north.N12={style:'brick',wall:'#995f50',roof:'#84594c',glass:'#657b81',trim:'#b4a998',bay:4.1,floors:3,front:'S',detail(c){
    pitchedRoof(c,'#85594c');atFront(c,.6,d=>labEntry(d));
  }};
  north['N12-1']={style:'panel',wall:'#c4c1b6',roof:'#bbb8a9',glass:'#668186',bay:3.15,floors:1,front:315,detail(c){
    const w=c.width*.93;
    pane(c,0,.09,-.16,w,c.height*.79,7,2,'#4e7886');
    c.box(0,c.height*.84,-.24,w+.18,.38,.63,'#494e50');
    c.sign('통합생활지원실',0,2.74,-.35,3.35,.39);
  }};
  north.N13={footprint:{outer:[[-103.9,-324.7],[-95.2,-324.7],[-95.2,-328.1],[-68.9,-328.0],[-68.8,-331.1],[-63.9,-332.7],[-63.7,-344.2],[-68.5,-344.2],[-68.4,-347.3],[-68.4,-364.5],[-71.6,-364.5],[-71.5,-382.3],[-77.7,-382.4],[-80.7,-382.4],[-80.7,-372.1],[-89.3,-372.1],[-95.1,-372.1],[-95.1,-375.2],[-100.2,-375.2],[-104.7,-375.2],[-109.4,-375.3],[-109.5,-346.3],[-109.7,-339.1],[-109.6,-328.4],[-103.9,-328.4]],holes:[[[-80.8,-365.0],[-80.9,-347.5],[-80.9,-346.1],[-89.4,-346.1],[-90.7,-346.1],[-90.7,-350.6],[-95.2,-350.6],[-95.1,-364.9],[-89.4,-365.0]]]},
    style:'brick',wall:'#9c6454',roof:'#85978a',glass:'#66818a',trim:'#b0a89a',bay:5.1,floors:4,front:'E',detail(c){
    atFront(c,.67,d=>{pane(d,0,2.9,-.28,Math.min(12,d.width*.44),2,5,1,'#63858b');canopy(d,0,Math.min(10,d.width*.45),2.1,'#9a9485');});
  }};
  north['N13-1']={style:'brick',wall:'#b86446',roof:'#989c97',glass:'#68858a',trim:'#aaa99b',bay:4.2,floors:3,front:'S',detail(c){
    atFront(c,.52,d=>{
      const w=d.width*.91;pane(d,0,.12,-.42,w,c.height*.60,Math.ceil(w/2.1),2,'#687f7c','#b3b9ab');
      for(const s of [.64,.70,.92,.97])floorBeam(d,0,c.height*s,-.16,w,'#914c39');
      const n=Math.max(2,Math.floor(w/2.55));
      for(let i=0;i<=n;i++)d.box(w*(i/n-.5),c.height,-.08,.075,.85,.07,'#a0aba9');
      d.box(0,c.height+.83,-.08,w,.075,.08,silver);
    });
  }};
  dorm('N14','사랑관','S','#d6d9c8',true,.49);
  north.N15={style:'brick',wall:'#8c6358',roof:'#9d9390',glass:'#65777e',bay:3.75,floors:2,front:'S',detail(c){
    eaves(c,'#aa9d90',.46);atFront(c,.54,copperRoofEntrance);
  }};
  function copperRoofEntrance(c) {
    pane(c,0,.05,-.2,2.3,2.45,2,1);c.box(0,2.5,-.52,3.45,.40,1.05,'#c4bdb0');
  }
  dorm('N16','소망관','S','#d6d8c8',true,.50);
  dorm('N17','성실관','S','#d7b362',true,.48);
  dorm('N18','진리관','S','#80a5b9',true,.50);
  north.N19={footprint:{outer:[[-356.7,-459.5],[-357.0,-434.0],[-357.5,-412.9],[-378.8,-413.2],[-383.7,-413.3],[-390.2,-413.4],[-396.0,-413.5],[-397.5,-413.6],[-413.8,-413.8],[-413.0,-460.5]],holes:[[[-403.7,-450.2],[-368.6,-449.6],[-368.9,-425.0],[-404.1,-425.5]]]},
    style:'brick',wall:'#9d6759',roof:'#8c998e',glass:'#627780',trim:'#c4beae',bay:3.85,floors:4,front:'S',detail(c){
    eaves(c,'#b6b3a0',.48);atFront(c,.50,archedHall);
  }};
  dorm('N20','신뢰관','E','#b0b3aa',false,.51);
  dorm('N21','지혜관','S','#7194a9',false,.49);
  north.N22={style:'ribbon',wall:'#c3bfb1',roof:'#aaa99f',glass:'#526d78',trim:'#a8aba4',bay:3.2,floors:6,front:'N',detail(c){
    atFront(c,.31,d=>{const w=Math.min(11.2,d.width*.45),h=c.height*.53;
      pane(d,0,.1,-.40,w,h,4,4,'#5f8190');
      for(const s of [-1,1])d.box(s*w/2,0,-.8,.66,h,1.8,stone);
      d.box(0,h,-.82,w+.6,.62,1.85,stone);canopy(d,0,w*.82,1.86,'#bbb8a6');
    });
  }};
  north.N23={style:'stone',wall:'#c8c2ae',roof:'#b4b4a8',glass:'#607779',trim:'#afa995',bay:4.1,floors:1,height:5.3,front:'S',detail(c){
    atFront(c,.58,d=>{const radius=Math.min(3.5,d.width*.33), z=radius*.34;
      d.cylinder(0,0,z,radius,c.height+.68,'#a65942',24);
      for(const angle of [-.82,0,.82]) {
        const x=radius*Math.sin(angle), zz=z-radius*Math.cos(angle);
        const across=[.56*Math.cos(angle),.56*Math.sin(angle)];
        d.face([[x-across[0],1.05,zz-across[1]],[x+across[0],1.05,zz+across[1]],[x+across[0],3.28,zz+across[1]],[x-across[0],3.28,zz-across[1]]],'#4d6870');
      }
      d.sign('N23',0,c.height-.35,z-radius-.09,2.6,.92);
    });
  }};
  north.N24={style:'stone',wall:'#b9b8b0',roof:'#a5a69d',glass:'#516875',trim:'#8c9594',bay:4.05,floors:4,front:'S',detail(c){
    atFront(c,.42,d=>{const w=Math.min(18,d.width*.35),h=c.height*.49;
      d.box(0,.1,-.86,w,h,1.76,'#a4624f');
      d.face([[-w*.15,h*.19,-1.76],[w*.16,h*.19,-1.76],[0,h*.74,-1.76]],'#4b6672');
    });
    atFront(c,.91,d=>{const w=Math.min(d.width*.10,6);
      for(const s of [.38,.63])d.box(0,c.height*s,-.85,w,c.height*.12,1.74,'#a26957');
    });
  }};
  north.N25={style:'brick',wall:'#a16856',roof:'#8f6255',glass:'#6c8582',trim:'#b0a897',bay:4.6,floors:4,front:'S',detail(c){
    pitchedRoof(c,'#906051');atFront(c,.28,d=>{pane(d,0,.06,-.25,Math.min(15,d.width*.35),3.18,6,1,'#617d80');});
  }};
  // Deep brick screen around tall arched openings. The glazing is set back behind the perforations.
  function designCentre(c) {
    const poly=c.polygon, [left,right]=limits(c,0), [front,back]=limits(c,1);
    const cx=(left+right)*.5, cz=(front+back)*.5;
    for(let i=0;i<poly.length;i++){
      const a=poly[i], b=poly[(i+1)%poly.length], dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
      if(length<6)continue;
      const midX=(a[0]+b[0])*.5, midZ=(a[1]+b[1])*.5;
      if(midZ>cz && midX<cx)continue;
      let nx=dz/length,nz=-dx/length;
      if((midX-cx)*nx+(midZ-cz)*nz<0){nx=-nx;nz=-nz;}
      const project=(x,y,offset)=>[a[0]+dx*x/length+nx*offset,y,a[1]+dz*x/length+nz*offset];
      const openingCount=Math.max(1,Math.round(length/11.0)), span=length/openingCount;
      const radius=span*.36, spring=c.height*.44, rows=Math.ceil(c.height/.44);
      function overOpening(x,y) {
        const offset=Math.abs(x%span-span/2);
        return offset<radius && y<spring+Math.sqrt(radius*radius-offset*offset);
      }
      for(let row=0;row<rows;row++) {
        const y=row*c.height/rows, module=.87, shift=(row%2)*module*.5;
        for(let col=-1;col*module+shift<length;col++) {
          const l=Math.max(0,col*module+shift),r=Math.min(length,(col+1)*module+shift-.12);
          if(r<=l+.035||overOpening((l+r)*.5,y+.13))continue;
          const t=Math.min(c.height,y+.31),offset=.57,shade=row%4===0?'#88594f':'#765046';
          c.face([project(l,y,offset),project(r,y,offset),project(r,t,offset),project(l,t,offset)],shade);
          c.face([project(l,t,offset),project(r,t,offset),project(r,t,.22),project(l,t,.22)],'#714d45');
        }
      }
      for(let aBay=0;aBay<openingCount;aBay++){
        const center=(aBay+.5)*span;
        for(let j=0;j<20;j++){
          const t=j*Math.PI/20,u=(j+1)*Math.PI/20;
          const arc=(angle,rad)=>project(center+rad*Math.cos(angle),spring+rad*Math.sin(angle),.62);
          c.face([arc(t,radius-.055),arc(u,radius-.055),arc(u,radius+.11),arc(t,radius+.11)],'#69463b');
        }
      }
    }
  }
  north['N25-1']={style:'glass',wall:'#654d46',roof:'#8b766d',glass:'#45545e',trim:'#727b7a',bay:3.4,floors:3,front:'W',detail:designCentre};
  north.N26={style:'ribbon',wall:'#c6c2b6',roof:'#b2b1a8',glass:'#497783',trim:'#a7a9a0',bay:3.6,floors:4,front:'S',detail(c){
    glassSpine(c,.51,15.8,.93,'#4f808f');atFront(c,.52,d=>{canopy(d,0,12.5,3.1,'#aeada8');});
  }};
  north.N27={style:'ribbon',wall:'#d7d6d1',roof:'#849a91',glass:'#4b7185',trim:'#a8b5b3',bay:4.4,floors:6,front:'S',detail(c){
    atFront(c,.125,d=>{const w=d.width*.12;
      d.box(0,.10,-.41,w,c.height,.86,'#666d6d');d.box(0,c.height*.83,-.79,w+1.15,c.height*.21,1.68,'#b3b5ae');
      for(let i=1;i<5;i++)floorBeam(d,0,c.height*i/6,-.88,w,stone);
    });
  }};
  north.N28={style:'stone',wall:'#bebdb1',roof:'#a7a89d',glass:'#566e7c',trim:'#979f9d',bay:3.6,floors:4,front:'S',detail(c){
    atFront(c,.67,d=>{const w=Math.min(10,d.width*.23),h=c.height*.86,z=-.72;
      pane(d,0,.1,z,w,h,4,5,'#4b788a','#738181');
      d.face([[-w/2,h,z-.11],[w/2,h,z-.11],[0,c.height+.24,z-.11]],'#547b89');
      d.box(0,h,z-.23,w,.16,.18,silver);canopy(d,0,w*1.24,2.4,'#b5ae9f');
    });
  }};
  // N29 viewed from the west plaza: glazed podium, lower full-width laboratory wing,
  // and a setback, predominantly white upper block. Nine floors in the construction brief.
  north['osm:1501660296']={style:'glass',custom:true,wall:'#c3c6c3',roof:'#b1b6b1',glass:'#667f84',floors:9,front:'S',detail(c){
    const [l,r]=limits(c,0), [f,b]=limits(c,1), w=r-l,d=b-f,h=c.height, level=h/9;
    const center=(l+r)/2, z=(f+b)/2;
    c.box(center,0,z,w-1.3,level,d-1.3,'#57717b');
    c.box(center,level,z,w,level*5,d,'#627f8a');
    for(const s of [-1,1]){
      const wallZ=z+s*d/2;
      for(let row=1;row<=5;row++){
        c.box(center,level*row,wallZ,w,level*.44,.22,'#cdd0c9');
      }
      const count=Math.ceil(w/2.25);
      for(let i=0;i<=count;i++)c.box(l+w*i/count,level,wallZ,.085,level*5,.28,'#a5b0b0');
      const sideX=center+s*w/2,n=Math.ceil(d/1.4);
      for(let i=0;i<=n;i++)c.box(sideX,level,f+d*i/n,.30,level*5,.095,'#a6b7b4');
      for(let i=0;i<4;i++) c.box(l+w*(i+.3)/3.6,0,z+s*(d*.43),.58,level,.58,'#c7c9c2');
    }
    c.box(center,h*2/3,z,w+.34,.26,d+.32,'#b9c3bd');
    const tw=w*.83, td=d*.77, tx=r-tw/2-.22, tz=b-td/2-.22;
    c.box(tx,level*6,tz,tw,level*3,td,'#c1c8c4');
    for(const side of [-1,1]){
      for(let i=0;i<Math.round(tw/2.1);i++){
        const x=tx-tw/2+i*2.1+.48;
        c.box(x,level*6,tz+side*td/2,i%6<2?.92:.18,level*3,.21,i%6<2?'#617e87':'#9daaad');
      }
      for(let i=0;i<Math.round(td/1.9);i++){
        const zz=tz-td/2+i*1.9+.45;
        c.box(tx+side*tw/2,level*6,zz,.2,level*3,i%6<3?.84:.16,i%6<3?'#5f7f85':'#a4aeae');
      }
    }
    c.sign('N29',tx-tw*.44,h-.94,tz-td/2-.17,2.5,.95);
  }};
  north['북문 경비실']={style:'stone',wall:'#b7b5a8',roof:'#aaa99e',glass:'#617675',bay:3.25,floors:1,height:3.45,front:135,detail(c){
    atFront(c,.5,d=>{pane(d,0,.95,-.22,d.width*.71,1.58,3,1,'#456267');d.box(0,c.height,-.59,d.width+.42,.45,1.47,'#b9b8a9');});
  }};
  north['자전거 매장']={style:'utility',wall:'#b2b4ad',roof:'#b4bdb7',glass:'#63797d',bay:3.9,floors:1,front:'S',detail(c){eaves(c,'#909d94',.37);}};
  north['카이라운지']={style:'brick',wall:'#986856',roof:'#95624f',glass:'#627873',bay:3.4,floors:1,front:'S',detail(c){pitchedRoof(c,'#905e4d',.57);}};
})();
