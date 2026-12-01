/* 번호가 없는 부속동. OSM way 키는 campus.json 배열 순서가 바뀌어도 유지된다. */
(() => {
  const annex = (window.KAIST_REALISM ||= {}).annex = {};
  function add(ids, spec) { for (const id of ids) annex["osm:"+id]=spec; }
  function outline(c, bottom, top, wall, roof) {
    const p=c.polygon;
    for(let i=0;i<p.length;i++) {
      const a=p[i],b=p[(i+1)%p.length];
      c.face([[a[0],bottom,a[1]],[b[0],bottom,b[1]],[b[0],top,b[1]],[a[0],top,a[1]]],wall);
    }
    for(const tri of THREE.ShapeUtils.triangulateShape(p.map(q=>new THREE.Vector2(...q)),[])) {
      c.face(tri.map(i=>[p[i][0],top,p[i][1]]),roof);
      if(bottom>0) c.face(tri.map(i=>[p[i][0],bottom,p[i][1]]),wall);
    }
  }
  function supports(c,h) {
    const cx=c.polygon.reduce((v,p)=>v+p[0]/c.polygon.length,0);
    const cz=c.polygon.reduce((v,p)=>v+p[1]/c.polygon.length,0);
    for(const [x,z] of c.polygon) {
      const px=cx+.87*(x-cx),pz=cz+.87*(z-cz),foot=c.groundAt(px,pz)-.16;
      c.box(px,foot,pz,.15,h-foot,.15,"#6c6d63");
    }
  }
  function windowBay(c,x,y,z,w,h,columns=2) {
    const frame="#aab3b5";
    c.box(x,y,z,w,h,.09,frame,"paint");
    const inset=.055, step=(w-inset)/columns;
    for(let i=0;i<columns;i++) {
      c.box(x-w/2+inset+(i+.5)*step,y+inset,z-.054,step-inset,h-2*inset,.035,"#45626d","glass");
    }
  }
  function entranceStairs(c,x,width,landingDepth,count,run,rise) {
    const toe=-landingDepth-count*run;
    const pavement=c.walkAt(x,toe), landing=pavement+count*rise;
    for (let i=0;i<count;i++) {
      c.tread(x,toe+(i+.5)*run,width,run,pavement+(i+1)*rise,"#b5b4ae");
    }
    c.tread(x,-landingDepth/2,width,landingDepth,landing,"#adada7");
    return landing;
  }
  // A glazed vestibule may span several metres. Only the two centre leaves open;
  // the upper pane and sidelights remain fixed at the photographed frame lines.
  function glazedEntrance(c,x,y,z,w,top) {
    const clear=Math.min(w-.16,1.82),head=Math.min(top-.055,2.12),frame="#a5acac";
    const left=x-w/2,right=x+w/2;
    c.box(x,y,z,w,top,.10,"#394f55","glass");
    const vertical=(u,lo,hi)=>c.box(u,y+lo,z-.065,.048,hi-lo,.046,frame,"paint");
    const rail=(cx,level,width)=>c.box(cx,y+level,z-.066,width,.048,.048,frame,"paint");
    for(const u of [left+.024,right-.024,x-clear/2,x+clear/2])vertical(u,0,top);
    vertical(x,0,head);rail(x,0,w);rail(x,head,w);rail(x,top-.048,w);
    for(const side of [-1,1]){
      const handle=x+side*.125;
      c.box(handle,y+.86,z-.139,.030,.38,.033,"#c9cecc","paint");
      for(const level of [.87,1.21])c.box(handle,y+level,z-.111,.032,.03,.07,frame,"paint");
    }
  }

  // Locate a mapped door on the actual wall even when the main elevation faces another way.
  function mappedDoor(c,worldX,worldZ,width,head=2.12) {
    const [px,pz]=c.localPoint(worldX,worldZ);
    let wall,minimum=Infinity;
    for(let i=0;i<c.polygon.length;i++) {
      const a=c.polygon[i],b=c.polygon[(i+1)%c.polygon.length];
      const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      if(len<.01)continue;
      const t=Math.max(0,Math.min(1,((px-a[0])*dx+(pz-a[1])*dz)/(len*len)));
      const x=a[0]+dx*t,z=a[1]+dz*t,dist=Math.hypot(x-px,z-pz);
      if(dist<minimum){minimum=dist;wall={x,z,dx:dx/len,dz:dz/len};}
    }
    if(!wall)return;
    const {x,z,dx,dz}=wall;
    const at=(u,y,depth)=>[x+dx*u-dz*depth,y,z+dz*u+dx*depth];
    const foot=c.groundAt(x-dz*.6,z+dx*.6);
    const panel=(l,r,lo,hi,dep,tint,finish)=>c.face([at(l,lo,dep),at(r,lo,dep),at(r,hi,dep),at(l,hi,dep)],tint,finish);
    const half=width/2;
    panel(-half-.055,half+.055,foot,foot+head+.055,.045,"#a3a8a7","paint");
    panel(-half,half,foot+.045,foot+head,.056,"#56686c","glass");
    if(width>1.45)panel(-.018,.018,foot+.045,foot+head,.062,"#a5aaa8","paint");
    panel(half*.69,half*.69+.035,foot+.88,foot+1.19,.084,"#b3b9b8","paint");
  }
  function portal(c,x,w,h,z=0) {
    glazedEntrance(c,x,.035,z-.11,w-.38,h-.25);
    c.box(x-w/2,.02,z-.29,.22,h,.56,"#80888a");
    c.box(x+w/2,.02,z-.29,.22,h,.56,"#80888a");
    c.box(x,h-.25,z-.31,w+.23,.27,.65,"#969d9c");
  }
  function shutter(c,x,w,h,tint="#bac0be") {
    c.box(x,.03,-.09,w+.14,h+.1,.22,"#898f8d");
    c.box(x,.05,-.22,w,h,.08,tint);
    for(let y=.18;y<h;y+=.2)c.box(x,y,-.271,w,.023,.024,"#919895");
    c.box(x,h+.12,-.31,w+.6,.22,.66,"#d2d3cc");
  }
  function dimensions(c) {
    const xs=c.polygon.map(p=>p[0]),zs=c.polygon.map(p=>p[1]);
    return {l:Math.min(...xs),r:Math.max(...xs),a:Math.min(...zs),b:Math.max(...zs)};
  }
  function gable(c,rise,tint,wall) {
    const {l,r,a,b}=dimensions(c),mid=(l+r)/2,top=c.height,peak=top+rise;
    for(const x of [l-.18,r+.18]) c.face([[x,top,a-.18],[mid,peak,a-.18],[mid,peak,b+.18],[x,top,b+.18]],tint,"paint");
    for(const z of [a,b]) c.face([[l,top,z],[r,top,z],[mid,peak,z]],wall,"paint");
  }
  function fascia(c,x,y,z,w,h,tint) {
    c.box(x,y,z-.08,w,h,.16,tint,"paint");
  }
  const shelter = {custom:true,skirt:false,floors:1,height:2.8,detail(c) {
    supports(c,2.65);outline(c,2.63,2.8,"#858b80","#879181");
  }};
  function picnic(c, paved=false) {
    const {l,r,a,b}=dimensions(c),cx=(l+r)/2,cz=(a+b)/2,edge=2.18,peak=3.05;
    for(const [x,z] of [[l,a],[r,a],[r,b],[l,b]]) {
      const px=x+(cx-x)*.15,pz=z+(cz-z)*.15,y=c.groundAt(px,pz)-.1;
      if(paved){
        c.pier(px,y,pz,.22,edge-y,.22,"#75695a");
        c.box(px,y,pz,.34,.29,.34,"#a19a8b","stone");
      }else c.box(px,y,pz,.18,edge-y,.18,"#665143");
    }
    if(paved)c.tread(cx,cz,r-l+.48,b-a+.48,c.walkAt(cx,cz)+.075,"#aca99e","stone");
    const e=[[l-.23,a-.23],[r+.23,a-.23],[r+.23,b+.23],[l-.23,b+.23]];
    for(let i=0;i<4;i++){
      const p=e[i],q=e[(i+1)%4];
      c.face([[p[0],edge,p[1]],[q[0],edge,q[1]],[cx,peak,cz]],"#65575c","paint");
      c.face([[p[0],edge-.12,p[1]],[q[0],edge-.12,q[1]],[q[0],edge,q[1]],[p[0],edge,p[1]]],"#51473f");
    }
    const w=(r-l)*.65;
    c.box(cx,.76,cz,w,.09,.68,"#896e54");
    for(const side of [-1,1]){
      c.box(cx,.40,cz+side*.68,w,.10,.32,"#80634b");
      for(const x of [cx-.35*w,cx+.35*w])c.box(x,0,cz+side*.46,.105,.75,.14,"#635448");
    }
  }
  function latticeShelter(c) {
    const {l,r,a,b}=dimensions(c), wood="#795f46", height=2.13;
    const panel=(x,z,dx,dz)=>{
      const len=Math.hypot(dx,dz),point=(t,y)=>[x+dx*t/len,y,z+dz*t/len];
      c.face([point(0,.08),point(len,.08),point(len,.24),point(0,.24)],wood);
      c.face([point(0,height-.18),point(len,height-.18),point(len,height),point(0,height)],wood);
      // 두 방향 살을 각각 끝점에서 잘라 실제로 투과되는 마름모 격자를 만든다.
      const low=.24,high=height-.18;
      for(const dir of [-1,1])for(let origin=-high;origin<len+high;origin+=.21){
        const left=Math.max(0,Math.min(origin+low*dir,origin+high*dir));
        const right=Math.min(len,Math.max(origin+low*dir,origin+high*dir));
        if(right<left+.03)continue;
        const y0=(left-origin)*dir,y1=(right-origin)*dir;
        c.face([point(left,y0),point(right,y1),point(right,y1+.044),point(left,y0+.044)],wood,"paint");
      }
    };
    panel(l,a,r-l,0);panel(l,b,0,a-b);panel(r,a,0,b-a);
    for(const x of [l,r])for(const z of [a,b]){
      const y=c.groundAt(x,z)-.12;c.box(x,y,z,.14,2.62-y,.14,"#5f503e");
    }
    outline(c,2.07,2.17,"#6e5b49","#938878");
    for(const x of [l,r])c.box(x,2.54,(a+b)/2,.15,.12,b-a+.13,wood);
    c.box((l+r)/2,2.54,a,r-l+.13,.12,.14,wood);
    c.box((l+r)/2,.41,a+.38,(r-l)*.72,.1,.37,"#876751");
  }
  add([1526854067,1530017732],shelter);
  add([1524704605],{custom:true,skirt:false,height:3.05,floors:1,detail:picnic});
  add([1526678772],{custom:true,skirt:false,height:2.66,floors:1,front:60,detail:latticeShelter});
  function bikeRacks(c) {
    const {l,r,a,b}=dimensions(c),across=r-l>=b-a,run=across?r-l:b-a;
    const count=Math.max(2,Math.floor((run-.3)/.67));
    const point=(u,v)=>[(l+r)/2+(across?u:v),(a+b)/2+(across?v:u)];
    for(let i=0;i<count;i++){
      const u=((i+.5)/count-.5)*(run-.30),[x,z]=point(u,0),y=c.groundAt(x,z);
      for(const end of [-.20,.20]){
        const [px,pz]=point(u,end),start=c.groundAt(px,pz)-.04;
        c.box(px,start,pz,.036,y+.49-start,.036,"#858e90","paint");
      }
      c.box(x,y+.47,z,across?.036:.43,.038,across?.43:.036,"#8e9696","paint");
    }
  }
  // 서측의 거치대 지붕은 보행자 키보다 조금 높고 양끝에서 낮아진다.
  add([1527562688],{custom:true,skirt:false,height:2.68,floors:1,detail(c){
    const {l,r,a,b}=dimensions(c),cy=(a+b)/2,half=(b-a)/2+.12;
    const stations=[-.98,-.66,-.33,0,.33,.66,.98];
    const point=(x,t,base)=>[x,c.groundAt(x,cy)+base+.28*(1-t*t),cy+t*half];
    for(let i=1;i<stations.length;i++){
      const t=stations[i-1],u=stations[i];
      c.face([point(l-.12,t,2.21),point(r+.12,t,2.21),point(r+.12,u,2.21),point(l-.12,u,2.21)],"#b6b6ae","corrugated");
      for(const x of [l-.12,r+.12])c.face([point(x,t,2.15),point(x,t,2.22),point(x,u,2.22),point(x,u,2.15)],"#888f90","paint");
    }
    for(const x of [l+.15,r-.15])for(const z of [a+.15,b-.15]){
      const y=c.groundAt(x,z)-.06,head=c.groundAt(x,cy)+2.27;
      c.box(x,y,z,.09,head-y,.11,"#899193","paint");
    }
    bikeRacks(c);
  }});
  add([1527738752],{custom:true,skirt:false,front:"N",floors:1,height:2.66,detail:latticeShelter});
  // The N21 courtyard was landscaped between the winter and November panoramas.
  add([1527898785],{custom:true,skirt:false,openPassage:true,floors:1,height:.48,detail(c){
    const {l,r,a,b}=dimensions(c),z=(a+b)/2;
    c.tread((l+r)/2,z,r-l,b-a,c.walkAt((l+r)/2,z)+.025,"#b8b7af","stone");
    const foot=c.groundAt(l,z)-.09;
    c.pier(l+.18,foot,z,.36,.55,b-a,"#a7a49a","stone");
  }});
  add([1529689575],{custom:true,skirt:false,openPassage:true,floors:1,height:2.65,detail(c){
    const {l,r,a,b}=dimensions(c),top=2.51,wood="#675142";
    for(const x of [l+.14,r-.14])for(const z of [a+.16,(a+b)/2,b-.16]){
      const foot=c.groundAt(x,z)-.08;c.pier(x,foot,z,.18,top-foot,.18,wood);
    }
    for(const x of [l+.14,r-.14])c.box(x,top-.12,(a+b)/2,.21,.20,b-a+.36,wood);
    for(let z=a;z<=b+.01;z+=(b-a)/13)c.box((l+r)/2,top+.06,z,r-l+.46,.10,.13,"#62503d");
    // Vines cross the outer joists; leave gaps through which the light reaches the benches.
    for(let j=0;j<24;j++){
      const x=l+((j*7)%13)/12*(r-l),z=a+((j*11)%19)/18*(b-a);
      const y=top+.18+Math.sin(j)*.09,span=.47+(j%3)*.15;
      c.face([[x-span,y,z-.28],[x-.27,y+.11,z-.59],[x+span,y+.07,z-.23],[x+.32,y-.02,z+.50],[x-.40,y-.03,z+.45]],j%3?"#67734d":"#536448","paint");
    }
    for(const x of [l+.43,r-.43]){
      c.box(x,.44,(a+b)/2,.49,.09,(b-a)*.67,"#846c52");
      for(const t of [.22,.78])c.box(x,0,a+(b-a)*t,.29,.44,.13,"#514c43");
    }
  }});
  add([1527188982],{custom:true,skirt:false,height:3.05,floors:1,detail:picnic});
  add([1527194899],{custom:true,skirt:false,openPassage:true,height:3.05,floors:1,detail(c){picnic(c,true);}});
  add([1526678771,1527429164,1528041913],{custom:true,skirt:false,height:2.66,floors:1,detail:latticeShelter});
  add([1528380344],{custom:true,skirt:false,floors:1,height:3.15,detail(c){
    supports(c,3);outline(c,2.98,3.15,"#aaa9a3","#9c5649");
    for(let i=0;i<c.polygon.length;i++){
      const a=c.polygon[i],b=c.polygon[(i+1)%c.polygon.length],n=Math.ceil(Math.hypot(a[0]-b[0],a[1]-b[1])/5.2);
      for(let j=1;j<n;j++){
        const x=a[0]+(b[0]-a[0])*j/n,z=a[1]+(b[1]-a[1])*j/n,foot=c.groundAt(x,z)-.1;
        c.box(x,foot,z,.12,3-foot,.12,"#858884");
      }
    }
  }});
  add([503665280],{openPassage:true,custom:true,skirt:false,floors:2,height:15.8,front:"W",detail(c){
    const {l,r,a,b}=dimensions(c);
    // Two open galleries between the red-brick wings; the sky is visible above the parapets.
    for(const y of [7.95,11.63]){
      outline(c,y,y+.29,"#a18e7c","#a59a89");
      for(const z of [a+.14,b-.14]){
        c.box((l+r)/2,y+.29,z,r-l,1.10,.28,"#985c49","brick");
        c.box((l+r)/2,y+1.38,z,r-l,.07,.32,"#977767");
      }
    }
    for(const x of [l+.18,r-.18])for(const z of [a+.15,b-.15])
      c.box(x,8.24,z,.36,7.38,.32,"#925b49","brick");
    outline(c,15.62,15.8,"#856f65","#a69e91");
  }});
  // 대운동장 관람석. 트랙은 동쪽, 보행로와 지붕 받침은 서쪽에 있다.
  add([540132003],{custom:true,skirt:false,front:57,floors:1,height:8.1,detail(c){
    const w=c.width, tread=.72;
    for(let i=0;i<8;i++) {
      const z=(i+.5)*tread;
      c.box(0,-.18,z,w,i*.32+.42,tread+.02,"#b6afa5");
      for(let block=0;block<5;block++) c.box(w*((block+.5)/5-.5),i*.32+.24,z,w/5-1.4,.09,.35,"#9a9e97");
    }
    // The covered bay is confined to the wider centre on the street side.
    const cover=w*.34;
    for(let i=0;i<4;i++){
      const x=(i/3-.5)*cover,foot=c.groundAt(x,8.2)-.12;
      c.box(x,foot,8.2,.72,7.55-foot,.85,"#bbbdba");
      c.face([[x-.36,7.55,7.78],[x-.36,7.55,8.62],[x-.36,8.1,8.25]],"#c2c4c0","paint");
      c.face([[x-.10,5.18,7],[x+.10,5.18,7],[x+.10,6.04,2],[x-.10,6.04,2]],"#929b9a");
    }
    for(const y of [3.75,5.32,6.55])c.box(0,y,8.22,cover+.42,.38,.47,"#b7bab6");
    c.box(0,6.64,4.9,cover+1.15,.52,7.8,"#c0c5c0");
  }});
  add([1524527051],{custom:true,front:327,anchor:[572.1,123.6],floors:3,height:9.4,detail(c){
    const concrete="#a6a8a3", steel="#67767b";
    for(const y of [.18,3.25,6.35,9.15]) outline(c,y-.19,y,concrete,"#81888a");
    for(const z of [c.depth*.24,c.depth*.77]){
      for(let i=-5;i<=5;i++) c.box(i*2.6,9.16,z,.09,.02,4.8,"#e4e1d1");
      c.box(0,9.16,z+(z<c.depth/2?-2.4:2.4),26,.02,.09,"#e4e1d1");
    }
    const gateWidth=Math.min(c.width*.42,11),gateX=c.width*.23;
    for(let i=0;i<c.polygon.length;i++){
      const a=c.polygon[i],b=c.polygon[(i+1)%c.polygon.length],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      const ux=dx/len,uz=dz/len, perimeter=(t,y,offset=0)=>[a[0]+dx*t+uz*offset,y,a[1]+dz*t-ux*offset];
      for(const y of [3.75,4.2,6.85,7.3,9.62])
        c.face([perimeter(0,y),perimeter(1,y),perimeter(1,y+.09),perimeter(0,y+.09)],steel,"paint");
      const fins=Math.max(1,Math.round(len/.63));
      for(let j=0;j<fins;j++){
        const t=(j+.5)/fins, [x,,z]=perimeter(t,0);
        if(j%10===0 && (Math.abs(z)>.3 || Math.abs(x-gateX)>gateWidth/2+.4))
          c.box(x,0,z,.32,9.1,.36,concrete);
        const low=Math.abs(z)<.35 && Math.abs(x-gateX)<gateWidth*.55?3.9:2.65;
        const shade=["#9eacc8","#6a91b6","#b3bac3","#b6b48e","#7a8fa9"][j%5];
        c.face([perimeter(t,low,-.22),perimeter(t,low,.22),perimeter(t,9.86,.22),perimeter(t,9.86,-.22)],shade,"paint");
        c.face([perimeter(t,low,.22),perimeter(t+.085/len,low,.22),perimeter(t+.085/len,9.86,.22),perimeter(t,9.86,.22)],shade,"paint");
      }
    }
    const green="#376358";
    c.box(gateX,2.45,-.5,gateWidth,1.48,.8,green,"paint");
    for(const side of [-1,1])c.box(gateX+side*(gateWidth-.38)/2,0,-.5,.38,2.5,.8,green,"paint");
    c.sign("PARKING",gateX,3.50,-.92,gateWidth*.76,.92,{paper:null});
    c.sign("OUT   ←    2.0 M    IN →",gateX,2.79,-.92,gateWidth*.91,.64,{paper:null});
  }});
  // 번호와 층수를 알 수 없는 소형 창고, 설비동은 사진에서 확인되는 외피와 지붕색을 쓴다.
  function shell(ids,style,wall,roof,floors,height,plain=false) {
    add(ids,{style,wall,roof,glass:"#638088",trim:wall,bay:3.5,floors,height,plain});
  }
  add([1524891713],{front:192,anchor:[495.5,-111.1],style:"panel",finish:"paint",wall:"#d6d2c5",trim:"#babdb5",roof:"#adb1a8",
    plain:true,height:4.48,floors:1,detail(c){
      const [x,z]=c.localPoint(495.5,-111.1);
      glazedEntrance(c,x,.03,z-.09,3.13,2.72);
      c.box(x,1.09,z-.24,3.0,.06,.018,"#365978");
      for(const right of [false,true]){
        const e=right?edgeFace(c,[508.5,-119.8],[499.8,-112.7],141):
          edgeFace(c,[491.8,-114.4],[486.5,-124.5],242);
        for(const t of [.29,.73])e(t-.025,t+.025,.81,2.65,.023,"#668080","glass");
      }
    }});
  add([1524922891],{custom:true,front:"E",floors:1,height:3.23,anchor:[222.3,-220.17],detail(c){
    const {l,r,a,b}=dimensions(c),w=r-l,mid=(l+r)/2;
    outline(c,0,.20,"#aaa99f","#9da49d");
    outline(c,.20,2.65,"#4a6466","#647578");
    const east=edgeFace(c,[223.8,-220.1],[223.8,-211.4],90);
    for(let j=0;j<5;j++)east((j+.03)/5,(j+.97)/5,.25,2.54,.025,"#3a5558","glass");
    east(0,1,1.97,2.03,.040,"#7a9190","paint");
    mappedDoor(c,222.3,-220.17,.94);
    // The two separated winter views place the pediment on the east return.
    const entry=c.localPoint(223.8,-217.0)[0],half=1.13;
    glazedEntrance(c,entry,.10,a-.12,1.75,2.46);
    for(const side of [-1,1]){
      const eave=entry+side*half;
      c.face([[eave,2.60,a-.32],[entry,3.23,a-.32],[entry,3.23,a+.73],[eave,2.60,a+.73]],"#72878a");
    }
    c.face([[entry-half,2.60,a-.32],[entry+half,2.60,a-.32],[entry,3.23,a-.32]],"#577174");
    c.box(mid,2.57,(a+b)/2,w+.11,.08,b-a,"#74898b");
  }});
  shell([1526677023],"utility","#a7a69e","#898781",1,3.5,true);
  shell([1526854068],"ribbon","#bbbab4","#989890",2,8.3);
  add([1527207795],{custom:true,skirt:false,front:35,floors:1,height:2.72,detail(c){
    const {l,r,a,b}=dimensions(c),cx=(l+r)/2,peak=c.height+1.10;
    gable(c,1.10,"#49796d","#33685f");
    for(const x of [l+.07,r-.07])for(const z of [a+.06,b-.06]){
      const base=c.groundAt(x,z)-.1;c.box(x,base,z,.095,c.height-base,.095,"#788786");
    }
    for(const z of [a-.02,b+.02]){
      for(let y=.14;y<1.51;y+=.19)c.box(cx,y,z,r-l,.154,.076,"#664c41");
      c.box(cx,c.height-.04,z,r-l+.32,.075,.085,"#ced3ca");
      c.box(cx,c.height,z,.055,peak-c.height,.07,"#b8c1b7");
    }
    for(const x of [l,r])for(let y=.14;y<1.51;y+=.19)c.box(x,y,(a+b)/2,.085,.154,b-a,"#604a40");
    for(let j=0;j<=7;j++){
      const z=a+(b-a)*j/7;
      for(const x of [l-.18,r+.18])c.face([[x,c.height+.012,z],[cx,peak+.012,z],[cx,peak+.012,z+.046],[x,c.height+.012,z+.046]],"#a0b1a9");
    }
  }});
  add([1529364868],{anchor:[219.85,-622.17],style:"utility",finish:"corrugated",wall:"#d0d2ce",roof:"#a6aca8",front:"W",plain:true,floors:1,height:4.1,
    detail(c){
      const w=Math.min(3.4,c.width*.66);
      c.box(0,.015,-.58,w+.45,.06,1.18,"#a5a6a1","stone");
      c.box(0,.06,-.06,w+.16,2.47,.13,"#959b98");
      for(const side of [-1,1]){
        c.box(side*w*.25,.075,-.14,w*.49,2.36,.10,"#afb5b4","paint");
        c.box(side*.15,1.13,-.216,.043,.31,.074,"#6b7274");
      }
      c.box(0,2.53,-.32,w+.48,.14,.68,"#a6afad");
      gable(c,.54,"#a6aca8","#c8cbc6");
    }});
  shell([1527734615],"utility","#c0c3c0","#879eb0",1,3.1,true);
  add([1530021962],{style:"utility",plain:true,wall:"#deded4",roof:"#567b92",finish:"corrugated",floors:1,height:2.68,detail(c){
    const {l,r,a,b}=dimensions(c),y=c.height;
    c.face([[l-.15,y+.15,a-.15],[r+.15,y+.15,a-.15],[r+.15,y+.03,b+.15],[l-.15,y+.03,b+.15]],"#5d859c","corrugated");
    for(const z of [a-.14,b+.14])c.box((l+r)/2,y-.015,z,r-l+.30,z<a?.17:.07,.075,"#55758b");
  }});
  add([1527734616],{custom:true,skirt:false,floors:1,height:2.6,detail(c){
    const {l,r,a,b}=dimensions(c);
    const ridge=z=>.44*(1-((2*z-a-b)/(b-a))**2);
    const roof=(x,z)=>c.groundAt(x,(a+b)*.5)+2.23+ridge(z);
    for(const x of [l+.14,r-.14])for(const z of [a+.16,b-.16]){
      const y=c.groundAt(x,z)-.09;c.box(x,y,z,.11,roof(x,z)-y,.11,"#777e79");
    }
    for(let i=0;i<8;i++){
      const z=a+(b-a)*i/8,v=a+(b-a)*(i+1)/8;
      c.face([[l,roof(l,z),z],[r,roof(r,z),z],[r,roof(r,v),v],[l,roof(l,v),v]],"#bbc2c0","corrugated");
    }
    for(const x of [l,r])for(let y=.13;y<1.29;y+=.19)c.box(x,y,(a+b)/2,.085,.16,b-a,"#624c42");
    for(const z of [a,b])c.face([[l,roof(l,z),z],[r,roof(r,z),z],[r,roof(r,z)-.09,z],[l,roof(l,z)-.09,z]],"#788281","paint");
    bikeRacks(c);
  }});
  shell([1534507353],"utility","#d4d4ca","#88ad92",2,7.6);

  add([49931908],{style:"panel",floors:3,height:12.6,front:85,
    wall:"#848591",roof:"#83838b",trim:"#90909a",glass:"#393b49",
    openings:{sill:.48,head:.70,width:.72,bay:2.45,sash:"single"},elevations:{front:{blank:true}},
    detail(c){
      const w=c.width;
      for(let story=1;story<=2;story++){
        const y=story*4.12+1.54,left=-w*.31,right=w*.50;
        c.box((left+right)/2,y,-.035,right-left,.99,.09,"#434452","glass");
        for(let x=left+.08,i=0;x<right-.20;x+=1.48,i++){
          const width=Math.min(1.34,right-x);
          if(i%4===1)c.box(x+width/2,y+.02,-.10,width,.97,.06,"#777782","panel");
          else windowBay(c,x+width/2,y+.23,-.10,width,.69,1);
        }
      }
      const sx=w*.18;
      shutter(c,sx,Math.min(5.05,w*.32),4.32,"#8d9198");
      c.box(sx,4.51,-.53,Math.min(6.0,w*.36),.24,1.12,"#c8cbcc");
      const x=-w*.30,foot=c.groundAt(x,-.65);
      glazedEntrance(c,x,foot+.04,-.14,1.57,2.17);
      c.box(x,foot+2.36,-.55,2.28,.15,1.13,"#c7cbc8","paint");
      for(const pos of [-.12,.38])windowBay(c,pos*w,1.09,-.10,w*.11,1.10,2);
    }});
  add([78058748],{style:"panel",roof:"#a4a6a0",glass:"#638088",trim:"#d2d0c7",bay:3.5,floors:1,height:4.5,
    front:"N",plain:true,finish:"paint",wall:"#a1988d",detail(c){
      c.box(0,c.height-.91,-.025,c.width,.76,.05,"#a38686","paint");
    }});
  add([78058750],{anchor:[-249.4,-329.1],style:"panel",roof:"#a4a6a0",trim:"#d2d0c7",bay:3.5,floors:1,height:4.5,
    front:"S",wall:"#dddcd5",glass:"#416065",openings:{width:.85,sill:.15,head:.77,bay:5.9,sash:"pair"},
    detail(c){portal(c,c.width*.03,3.65,3.08);}});
  add([78058760],{style:"panel",roof:"#a4a6a0",trim:"#d2d0c7",bay:3.5,floors:1,height:4.5,
    front:"S",wall:"#dfded6",glass:"#51666a",openings:{width:.84,sill:.20,head:.77,bay:5,sash:"transom"},
    detail(c){
      const w=3.95, cx=-c.width*.34;
      const landing=entranceStairs(c,cx,w+.74,1.54,3,.35,.15);
      glazedEntrance(c,cx,landing,-.10,w-.22,2.72);
      for(const side of [-1,1])c.box(cx+side*(w/2+.38),landing,-.75,.67,2.90,1.5,"#a3a29c");
      c.box(cx,landing+2.90,-.88,w+1.65,.6,1.85,"#c2c1bd");
    }});
  // The north retaining wall has a person-sized opening onto the sheltered paving.
  add([468197980],{custom:true,openPassage:true,skirt:false,front:"N",floors:1,height:3.45,detail(c){
    const {l,r,a,b}=dimensions(c),entrance=c.localPoint(397.0,-497.65)[0];
    const doorWidth=2.75,foot=c.walkAt(entrance,a-.25),head=foot+2.32,top=foot+c.height;
    const left=entrance-doorWidth/2,right=entrance+doorWidth/2;
    const base=Math.min(foot,...c.polygon.map(([x,z])=>c.groundAt(x,z)))-.24;
    const wall="#b1aa9e",depth=b-a;
    // From the northern path the opening frames the IT building across the courtyard.
    for(const z of [a+.16,b-.16]){
      for(const [lo,hi] of [[l,left],[right,r]])
        c.pier((lo+hi)/2,base,z,hi-lo,top-base,.32,wall,"panel");
      c.box(entrance,head,z,doorWidth,top-head,.32,wall,"panel");
    }
    for(const x of [l+.16,r-.16])c.pier(x,base,(a+b)/2,.32,top-base,depth,wall,"panel");
    // Form ties in the cast north wall follow each full panel and stop at the opening.
    for(let x=l+.57;x<r-.18;x+=1.2){
      for(let y=foot+.46;y<top-.10;y+=.74){
        if(x>left-.04 && x<right+.04 && y<head+.04)continue;
        const size=.024;
        c.face([[x-size,y,a-.013],[x,y-size,a-.013],[x+size,y,a-.013],[x,y+size,a-.013]],"#7c776f");
      }
    }
    c.box((l+r)/2,top-.16,(a+b)/2,r-l,.16,depth,"#83886d");
    c.box((l+r)/2,top,(a+b)/2,r-l-.70,.10,depth-.65,"#707f59");
    const stations=Math.ceil(depth/1.5);
    const pavement=(x,z)=>[x,c.groundAt(x,z)+.018,z];
    for(let i=0;i<stations;i++){
      const z0=a+depth*i/stations,z1=a+depth*(i+1)/stations;
      c.face([pavement(left,z0),pavement(right,z0),pavement(right,z1),pavement(left,z1)],"#aaa7a0","stone");
    }
  }});
  add([1524521675],{style:"utility",roof:"#a7aaa4",trim:"#bdc1bb",floors:1,height:3.6,plain:true,
    front:325,finish:"paint",wall:"#e4e4df",detail(c){
      const {l,r,a,b}=dimensions(c),w=r-l,doorZ=(a+b)/2;
      // The assembly-point plaque is on the blank parking wall; the barred windows face the road.
      const signX=l+w*.19;
      c.box(signX,1.73,a-.051,1.04,.72,.09,"#e6e6df");
      c.sign("비상대피집결지",signX,2.30,a-.104,1.02,.19,{ink:"#ffffff",paper:"#26416b"});
      c.box(signX-.29,1.81,a-.109,.34,.36,.019,"#297751","paint");
      for(let j=0;j<3;j++)c.box(signX+.20,1.86+.10*j,a-.108,.42,.026,.018,"#818c8b");
      c.box(l-.051,.035,doorZ,.095,2.14,1.81,"#4a555b","paint");
      c.box(l-.107,.065,doorZ,.021,2.05,.027,"#30383d");
      c.box(l-.53,2.32,doorZ,1.09,.12,2.25,"#aeb5b5");
      c.box(l+.18,2.29,a-.08,.12,.30,.17,"#353b39");
      for(const [fraction,width] of [[.24,1.70],[.73,1.33]]){
        const x=l+w*fraction;
        c.box(x,.77,b+.032,width,1.03,.08,"#8c908a");
        c.box(x,.82,b+.085,width-.11,.92,.037,"#4d514e","glass");
        for(let u=-width/2+.12;u<width/2-.04;u+=.115)
          c.box(x+u,.80,b+.126,.018,.97,.027,"#93928b");
        c.box(x,1.27,b+.128,width,.026,.029,"#94968e");
      }
    }});
  add([1524845048],{custom:true,front:327,floors:1,height:2.75,detail(c){
    const {l,r,a,b}=dimensions(c),w=4.35,d=3.25,cx=r-w/2-.30,cz=a+d/2+.22;
    outline(c,0,1.41,"#aead9f","#a8a9a1");
    // Short glazed lantern above the concrete plinth, visible from both parking aisles.
    const rim=[[cx-w/2,cz-d/2],[cx+w/2,cz-d/2],[cx+w/2,cz+d/2],[cx-w/2,cz+d/2]];
    for(let i=0;i<4;i++){
      const u=rim[i],v=rim[(i+1)%4],point=(t,y,scale=1)=>[
        cx+(u[0]+t*(v[0]-u[0])-cx)*scale,y,cz+(u[1]+t*(v[1]-u[1])-cz)*scale];
      c.face([point(0,1.41),point(1,1.41),point(1,2.24),point(0,2.24)],"#939d9c");
      const panes=i%2===0?4:3;
      for(let j=0;j<panes;j++){
        const x=(j+.045)/panes,x2=(j+.955)/panes;
        c.face([point(x,1.54,1.004),point(x2,1.54,1.004),point(x2,2.11,1.004),point(x,2.11,1.004)],"#3c5758","glass");
      }
      c.face([point(0,2.24,1.06),point(1,2.24,1.06),point(1,2.75,.15),point(0,2.75,.15)],"#688b83","paint");
    }
    c.box(cx,2.73,cz,w*.15,.04,d*.15,"#6b8b85");
    const z=(b+a)*.5+.95,len=Math.min(b-a-3.8,5.5);
    c.box(r+.02,.43,z,.08,.79,len,"#969997");
    for(let j=0;j<4;j++)
      c.box(r+.070,.49,z+len*((j+.5)/4-.5),.035,.66,len/4-.07,"#414b4b","glass");
    c.face([[r,1.42,z-len/2-.11],[r,1.42,z+len/2+.11],
      [r+.55,1.24,z+len/2+.11],[r+.55,1.24,z-len/2-.11]],"#6a6b64");
  }});
  add([1524542411],{anchor:[762.36,32.28],floors:1,height:4,
    front:141,custom:true,skirt:false,detail(c){
    const top=3.14,points=c.polygon;
    outline(c,top,top+.48,"#c3c4bc","#8c9b78");
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      const p=(t,y)=>[a[0]+t*dx,y,a[1]+t*dz];
      if(Math.abs(a[1])+Math.abs(b[1])>.3)
        c.face([[a[0],c.groundAt(...a)-.17,a[1]],[b[0],c.groundAt(...b)-.17,b[1]],p(1,top),p(0,top)],"#ae7350","brick");
      for(const h of [.38,.72,.99])c.face([p(0,top+h+.48),p(1,top+h+.48),p(1,top+h+.52),p(0,top+h+.52)],"#717878","paint");
      const posts=Math.ceil(len/2.55);
      for(let j=0;j<posts;j++){const [x,,z]=p(j/posts,0);c.box(x,top+.48,z,.06,1.04,.06,"#787e7d");}
    }
    c.box(0,0,c.depth*.68,Math.min(5,c.width*.77),top,.25,"#74797a");
  }});
  // The portico and the school share a threshold. Open bays lead all the way
  // to the glazed entrance on the E3-1 footprint behind this separate way.
  add([1524577604],{openPassage:true,floors:1,anchor:[419.9,229.6],
    front:191,custom:true,skirt:false,height:4.8,detail(c){
    const {l,r,a,b}=dimensions(c),w=r-l,mid=(l+r)/2;
    // The path narrows inside the covered passage. Sample across it as well as
    // along it so the paving clears the existing footpath at its crown.
    const pavingRow=z=>{
      let lift=0;
      for(let k=0;k<=8;k++){
        const u=l+w*k/8;
        lift=Math.max(lift,c.walkAt(u,z)-c.groundAt(u,z));
      }
      return [l,r].map(x=>[x,c.groundAt(x,z)+lift+.018,z]);
    };
    let prev=pavingRow(a-2.2);
    for(let z=a-2.2;z<b;z+=.66){
      const cur=pavingRow(Math.min(b,z+.66));
      c.face([prev[0],prev[1],cur[1],cur[0]],"#a46e62","brick");
      prev=cur;
    }
    outline(c,4.13,4.66,"#b46739","#a5a49d");
    for(const x of [l+.55,r-.20]){
      const pier=x<mid?1.1:.40;
      for(const z of [a+.41,b-1.1]){
        const base=c.groundAt(x,z)-.16;
        c.pier(x,base,z,pier,4.14-base,.84,"#bcbcb4","stone");
      }
    }
    for(const z of [a+(b-a)*.34,a+(b-a)*.67]){
      const x=l+.34,base=c.groundAt(x,z)-.1;
      c.pier(x,base,z,.36,4.14-base,.43,"#c6c8bc","stone");
    }
    for(let z=a+.65;z<b-.2;z+=1.1)c.box(mid,4.095,z,w-.23,.04,.075,"#d79a63");
    c.box(mid,4.36,a-.06,w,.27,.15,"#4c5454");
    c.sign("School of Computing",mid,4.69,a-.15,w*.97,.55,{paper:null,ink:"#f7f6ed"});
  }});
  add([1524702807],{openPassage:true,floors:1,anchor:[257.62,-56.29],
    front:11,custom:true,skirt:false,height:6.97,detail(c){
    const p=c.polygon;
    outline(c,3.72,3.90,"#c1c6c8","#bfc4c3");
    outline(c,3.90,6.77,"#477778","#a0aba6");
    outline(c,6.77,6.97,"#c4cacc","#aeb5b1");
    const mid=p.reduce((v,q)=>[v[0]+q[0]/p.length,v[1]+q[1]/p.length],[0,0]);
    for(let i=0;i<p.length;i++){
      const a=p[i],b=p[(i+1)%p.length],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
      const px=mid[0]+.89*(a[0]-mid[0]),pz=mid[1]+.89*(a[1]-mid[1]),base=c.groundAt(px,pz)-.16;
      if(length>2.1)c.pier(px,base,pz,.51,3.73-base,.58,"#c8c9ca","stone");
      const edge=(t,y)=>{
        const x=a[0]+t*(b[0]-a[0]),z=a[1]+t*(b[1]-a[1]);
        return [x+(x-mid[0])*.008,y,z+(z-mid[1])*.008];
      };
      for(const [lo,hi,col] of [[3.90,4.34,"#79a8a1"],[6.27,6.77,"#78a69f"],[4.32,4.38,"#53666a"],[5.32,5.37,"#53666a"],[6.24,6.30,"#53666a"]])
        c.face([edge(0,lo),edge(1,lo),edge(1,hi),edge(0,hi)],col,"paint");
      for(let n=0,bays=Math.max(1,Math.round(length/1.06));n<bays;n++) {
        const [x,,z]=edge(n/bays,0);
        c.box(x,3.90,z,.053,2.87,.053,"#4d676a","paint");
      }
    }
  }});
  // Detail on short returns is positioned on the surveyed OSM edge rather than the bounding box.
  function edgeFace(c,from,to,heading) {
    const a=c.localPoint(...from),b=c.localPoint(...to),angle=heading*Math.PI/180;
    const n=c.localPoint(from[0]+Math.sin(angle),from[1]-Math.cos(angle));
    const point=(t,y,d)=>[a[0]+(b[0]-a[0])*t+(n[0]-a[0])*d,y,a[1]+(b[1]-a[1])*t+(n[1]-a[1])*d];
    return (l,r,lo,hi,d,col,finish)=>c.face([point(l,lo,d),point(r,lo,d),point(r,hi,d),point(l,hi,d)],col,finish);
  }
  add([1524906895],{style:"panel",trim:"#bfbbb3",front:150,floors:2,height:11.15,
    wall:"#d1c8bb",roof:"#a5a59b",plain:true,detail(c){
      // The southeast loading dock turns the corner into the east stair and stacked shutters.
      const front=c.width;
      c.box(0,.0,-.66,front-.36,.71,1.30,"#aaa69c","stone");
      for(const u of [-.22,.18]){
        const x=front*u,w=front*.24;
        c.box(x,.73,-.065,w,5.49,.12,"#bcb4a0","corrugated");
        c.box(x,6.17,-.23,w+.25,.28,.50,"#a49c8d");
      }
      const east=edgeFace(c,[289.6,-166.9],[292.8,-161.4],60);
      east(.035,.28,.66,2.81,.032,"#3a5255","glass");
      const [x,z]=c.localPoint(290.1,-166.0);
      // The two main edges meet at right angles, so canopy depth runs along local X.
      const landing=c.walkAt(x+1.9,z)+.47;
      c.box(x+1.30,landing+2.28,z,2.76,.51,3.16,"#c2c9c7","panel");
      for(let j=0;j<3;j++){
        const d=2.52-j*.30;c.tread(x+d/2,z,d,3.05-j*.10,landing-(2-j)*.15,"#b8b2a8");
      }
      const slit=edgeFace(c,[290.5,-170.3],[291.7,-168.1],61);
      slit(.30,.70,.76,10.98,.038,"#55696d","glass");
      for(let y=.83;y<10.91;y+=.71)slit(.30,.70,y,y+.042,.055,"#c1c3bf","paint");
      const service=edgeFace(c,[288.6,-180.9],[293.7,-172.2],60);
      for(const y of [.09,5.36]){
        service(.15,.71,y,y+4.10,.045,"#d39a41","paint");
        for(let level=y+.1;level<y+4.05;level+=.19)
          service(.15,.71,level,level+.018,.053,"#9e743a","paint");
      }
      const [sx,sz]=c.localPoint(291.15,-176.55);
      c.box(sx+.65,4.63,sz,1.55,.49,9.82,"#b8a68a","stone");
      for(const dz of [-4.66,4.66])c.box(sx+1.28,0,sz+dz,.42,10.88,.44,"#bea98a");
      c.box(sx+1.28,10.72,sz,.42,.54,9.76,"#bca88c");
      for(const y of [5.43,5.73,6.05])c.box(sx+1.31,y,sz,.028,.032,9.48,"#777e78");
    }});
  add([1525077034],{style:"panel",trim:"#b2b6b9",front:203,floors:3,height:14.20,
    wall:"#cfd2d6",roof:"#a0a6aa",plain:true,detail(c){
      const w=c.width,entry=-w*.29;
      glazedEntrance(c,entry,.05,-.15,2.42,2.50);
      c.box(entry,2.63,-.61,3.45,.25,1.29,"#51545b");
      for(const x of [-.34,-.21])windowBay(c,w*x,4.68,-.085,1.09,1.58,1);
      windowBay(c,-w*.34,9.19,-.085,1.19,1.60,1);
      for(const x of [-.34,-.21])c.box(x*w,5.92,-.15,1.08,.035,.033,"#aab5b7");
      c.sign("E10-1",-w*.26,13.25,-.11,4.24,1.45,{paper:null,ink:"#b35533"});
      const stair=edgeFace(c,[374.3,-180.3],[377.8,-178.8],203);
      stair(.04,.96,0,14.19,.018,"#484b54","panel");
      stair(.13,.63,.35,13.51,.035,"#4b6572","glass");
      for(let y=.47;y<13.5;y+=.88)stair(.13,.63,y,y+.047,.051,"#aab6bb");
      stair(.365,.378,.35,13.51,.053,"#aab6bb");
      const returnWall=edgeFace(c,[377.8,-178.8],[376.8,-176.4],293);
      returnWall(0,1,0,14.20,.02,"#535660","panel");
      const [x,z]=c.localPoint(377.45,-180.23);
      c.box(x,14.16,z,3.5,.84,2.90,"#565961","panel");
      const vent=edgeFace(c,[374,-184.1],[375.6,-183.4],204);
      vent(.07,.92,5.13,6.05,.026,"#879095");
      for(let y=5.19;y<6.05;y+=.11)vent(.07,.92,y,y+.038,.05,"#a4a6a6");
    }});
  add([1525253289],{floors:2,
    front:29,height:7.2,custom:true,detail(c){
    outline(c,0,3.4,"#b9bab9","#9a9c97");
    const n=Math.max(2,Math.floor(c.width/4));
    for(let i=0;i<n;i++)windowBay(c,c.width*((i+.5)/n-.5),.32,-.055,c.width/n*.76,1.92,3);
    for(let i=0;i<=n*2;i++){
      const x=c.width*(i/(n*2)-.5);
      c.box(x,3.4,.15,.048,1.04,.048,"#626768");
    }
    for(const y of [3.61,3.94,4.39])c.box(0,y,.15,c.width,.045,.05,"#626768");
    c.box(0,3.35,c.depth*.43,c.width,.12,c.depth*.86,"#979997");
    for(const side of [-1,1]){
      c.box(side*(c.width/2-.24),3.4,c.depth*.63,.48,3.25,c.depth*.73,"#b8b6b3","stone");
      c.box(side*c.width*.50,6.38,c.depth*.43,.45,.63,c.depth*.88,"#45494f");
    }
    for(let x=-c.width/2+.65;x<c.width/2;x+=1.18){
      c.box(x,6.59,c.depth*.43,.095,.19,c.depth*.84,"#717577");
    }
    for(const x of [-.34,0,.34])c.box(c.width*x,6.34,c.depth*.43,.44,.39,c.depth*.84,"#44484e");
    c.box(0,6.36,-.06,c.width+.44,.63,.66,"#43484e");
    c.box(0,6.36,c.depth*.86,c.width+.3,.63,.48,"#53565a");
    c.box(c.width*.31,.15,-.12,.095,3.06,.12,"#777c7c");
  }});
  add([1526087617],{anchor:[95.52,496.2],roof:"#9aa791",bay:3.5,
    front:188,floors:4,height:16.5,style:"glass",wall:"#dadbd7",glass:"#719db1",trim:"#d4d9d5",
    openings:{width:.97,sill:.085,head:.85,bay:2.5,sash:"single"},
    detail(c){
      const n=Math.max(3,Math.round(c.width/4.2));
      for(let j=0;j<n;j++){
        const x=c.width*((j+.5)/n-.5);
        c.box(x,3.59,-.10,.36,c.height-3.76,.19,"#a45d55");
      }
      const x=c.localPoint(95.52,496.2)[0],w=c.width*.43;
      glazedEntrance(c,x,.04,-.15,w,2.83);c.box(x,2.91,-.83,w+.6,.27,1.73,"#9e494a");
    }});
  add([1527188981],{anchor:[-140.56,44.73],style:"utility",roof:"#8ba8b6",glass:"#638088",trim:"#c9c9c2",bay:3.5,floors:1,
    front:165,finish:"corrugated",wall:"#c9cbc6",height:4.15,openings:{width:.36,sill:.29,head:.65,bay:3.9},
    elevations:{front:{blank:true}},detail(c){
      gable(c,1.49,"#96a8b1","#c9cbc6");shutter(c,0,c.width*.26,3.15);
      for(const side of [-1,1])windowBay(c,c.width*.30*side,1.04,-.08,1.13,1.17);
    }});
  add([1527194901],{anchor:[-22.73,42.26],style:"panel",roof:"#79847e",trim:"#cbccc4",bay:3.5,floors:1,
    front:327,wall:"#d3d4cc",glass:"#75918a",height:4.18,
    openings:{sill:.33,head:.71,width:.55},elevations:{front:{blank:true}},
    detail(c){mappedDoor(c,-22.73,42.26,1.75);windowBay(c,-c.width*.07,.50,-.13,c.width*.69,1.78,4);c.box(0,2.92,-.49,c.width*.91,.24,.95,"#a6aca5");}});
  add([1527207787],{front:146,custom:true,floors:1,height:1.46,detail(c){
    const {l,r,a,b}=dimensions(c),cx=(l+r)/2,cz=(a+b)/2;
    outline(c,0,.31,"#b4b2ae","#a6a5a3");
    outline(c,.31,.89,"#61676b","#999d9f");
    const p=c.polygon;
    for(let i=0;i<p.length;i++){
      const u=p[i],v=p[(i+1)%p.length],len=Math.hypot(v[0]-u[0],v[1]-u[1]);
      // Rectangular cap and two courses of glass. The hip bars stop at the cap.
      const at=(t,h)=>{
        const x=u[0]+(v[0]-u[0])*t,z=u[1]+(v[1]-u[1])*t;
        return [cx+(x-cx)*(1-.74*h),.89+.57*h,cz+(z-cz)*(1-.79*h)];
      };
      const bays=Math.max(2,Math.round(len/1.0));
      for(let j=0;j<bays;j++)for(const h of [0,.48]){
        const h2=h===0?.48:1,t=j/bays,t2=(j+1)/bays;
        c.face([at(t,h),at(t2,h),at(t2,h2),at(t,h2)],"#c3c8c9");
        const panel=[at(t+.008,h+.018),at(t2-.008,h+.018),at(t2-.008,h2-.018),at(t+.008,h2-.018)];
        panel.forEach(q=>q[1]+=.006);c.face(panel,"#404f69","glass");
      }
      const lower=(t,y,out)=>{
        const x=u[0]+(v[0]-u[0])*t,z=u[1]+(v[1]-u[1])*t;
        return [x+(x-cx)*out,y,z+(z-cz)*out];
      };
      for(let j=0;j<bays;j++){
        const t=(j+.08)/bays,t2=(j+.92)/bays;
        c.face([lower(t,.41,.016),lower(t2,.41,.016),lower(t2,.79,.016),lower(t,.79,.016)],"#42494f","glass");
        if(j===bays-1)for(let k=0;k<5;k++){
          const y=.44+k*.064;
          c.face([lower(t,y,.025),lower(t2,y,.025),lower(t2,y+.025,.025),lower(t,y+.025,.025)],"#939899");
        }
      }
    }
    c.box(cx,1.435,cz,(r-l)*.26,.025,(b-a)*.21,"#657078","glass");
  }});
  add([1527207788],{anchor:[-156.17,-26.78],roof:"#949996",trim:"#b6bbc0",bay:3.5,floors:3,height:12,
    front:143,style:"stone",wall:"#bab8b1",glass:"#5c849b",openings:{width:.61,sill:.23,head:.80},
    detail(c){
      const x=c.localPoint(-156.17,-26.78)[0],w=Math.min(6.2,c.width*.55);
      const landing=entranceStairs(c,x,w+.64,2.12,4,.34,.15);
      glazedEntrance(c,x,landing,-.12,w,2.74);
      c.box(x,landing+2.89,-1.12,w+1.25,.18,2.38,"#8fa7ae","glass");
      for(const side of [-1,1])c.box(x+side*(w+.42)/2,landing,-1.92,.20,2.90,.23,"#939c9e");
    }});
  // North loading bay and west-facing paired awning windows of the service shed.
  add([1527474566],{custom:true,openPassage:true,skirt:false,front:"W",floors:1,height:4.45,detail(c){
    const {l,r,a,b}=dimensions(c),w=r-l,depth=b-a,mid=(a+b)/2,eave=3.72,peak=4.45;
    const base=Math.min(...c.polygon.map(([x,z])=>c.groundAt(x,z)))-.14;
    const sheet="#b6babe",steel="#82898a",bay=a+depth*.47;
    for(const z of [a+.09,b-.09])c.pier((l+r)/2,base,z,w,eave-base,.18,sheet,"panel");
    c.pier(r-.09,base,mid,.18,eave-base,depth,sheet,"panel");
    c.pier(l+.09,base,(bay+b)/2,.18,eave-base,b-bay,sheet,"panel");
    c.box(l+.09,3.03,(a+bay)/2,.18,eave-3.03,bay-a,sheet,"panel");
    c.box(l-.018,2.94,(a+bay)/2,.15,.23,bay-a,"#35569a","paint");
    for(const x of [l,r])c.face([[x,eave,a],[x,peak,mid],[x,eave,b]],sheet,"panel");
    for(const z of [a-.17,b+.17]){
      c.face([[l-.17,eave,z],[r+.17,eave,z],[r+.17,peak,mid],[l-.17,peak,mid]],"#a1a6a8","corrugated");
      c.box((l+r)/2,eave-.09,z,w+.35,.11,.075,steel);
    }
    // Relief from the horizontal siding continues around the closed part of the gable.
    for(let y=.25;y<eave;y+=.24){
      for(const z of [a-.012,b+.012])c.box((l+r)/2,y,z,w,.021,.026,"#9ea4a6");
      c.box(l-.01,y,(bay+b)/2,.025,.021,b-bay,"#9ea4a6");
    }
    c.box(r-.21,base+.015,mid,.05,eave-base-.05,depth-.38,"#4b5051","paint");
    for(const z of [a+.21,b-.21])c.box((l+r)/2,base+.015,z,w-.39,eave-base-.06,.04,"#5a6060","paint");
    for(const x of [l+w*.22,l+w*.50,l+w*.78])c.box(x,eave-.19,mid,.13,.18,depth-.36,"#5b6263");
    c.tread((l+r)/2,mid,w-.32,depth-.34,c.walkAt(l,(a+bay)/2)+.03,"#828380","stone");
    for(const x of [l,l+w/3,l+2*w/3,r])c.box(x,base,a-.05,.12,eave-base,.12,steel);
    for(const t of [.077,.252,.418,.583]){
      const x=l+w*t,width=w*.139;
      windowBay(c,x,1.03,a-.07,width,1.10,2);
      for(const side of [-1,1]){
        const center=x+side*width*.25,half=width*.235,top=2.12;
        const sash=(margin,out,tint)=>c.face([[center-half+margin,top-.65+margin,a-.47-out],[center+half-margin,top-.65+margin,a-.47-out],[center+half-margin,top-margin,a-.15-out],[center-half+margin,top-margin,a-.15-out]],tint,"paint");
        sash(0,0,"#cdd0ce");sash(.05,.008,"#50545a");
      }
    }
    windowBay(c,l+w*.84,1.27,a-.07,.83,.69,1);
  }});
  add([1528380341],{wall:"#945d51",trim:"#597969",roof:"#738478",front:"N",style:"brick",floors:1,height:3.15,plain:true,detail(c){
    const w=c.width;
    c.box(0,2.93,-.06,w+.12,.23,.22,"#617e69");
    for(const x of [-.33,-.14])windowBay(c,w*x,1.06,-.065,1.32,1.20,2);
    for(const x of [-.25,-.005])fascia(c,w*x,.05,0,.90,2.12,"#776e65");
  }});
  add([1529386250],{style:"brick",wall:"#a36c60",roof:"#805950",trim:"#855d51",front:"S",floors:1,plain:true,height:2.91,detail(c){
    const {l,r,a,b}=dimensions(c),y=c.height,mid=(a+b)/2;
    const bottom=[[l-.64,a-.64],[r+.64,a-.64],[r+.64,b+.64],[l-.64,b+.64]];
    const top=[[l+.65,a+.65],[r-.65,a+.65],[r-.65,b-.65],[l+.65,b-.65]];
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      const course=(n,t)=>[bottom[n][0]+t*(top[n][0]-bottom[n][0]),y+t*1.16,bottom[n][1]+t*(top[n][1]-bottom[n][1])];
      for(let n=0;n<9;n++){
        const t=n/9,u=(n+1)/9;
        c.face([course(i,t),course(j,t),course(j,u),course(i,u)],n%2?"#5c4342":"#654845");
        const lip=t+.026;c.face([course(i,t),course(j,t),course(j,lip),course(i,lip)],"#62473f");
      }
    }
    c.box((l+r)/2,y+1.14,mid,r-l-1.3,.03,b-a-1.3,"#815c51");
    windowBay(c,(l+r)/2-.43,.93,a-.07,3.22,1.33,3);
    const sideWindow=(z,width)=>{
      c.box(r+.03,1.13,z,.11,1.22,width,"#bab9a7");
      for(const n of [-1,1])c.box(r+.092,1.19,z+n*width*.24,.045,1.09,width*.46,"#53736e","glass");
    };
    sideWindow(mid+1.9,2.16);sideWindow(mid-1.85,1.46);
    const courtDoor=a+(b-a)*.29;
    c.box(l-.04,.05,courtDoor,.12,2.12,.94,"#a7aa98");
    c.box(l-.112,.12,courtDoor,.036,1.96,.81,"#59746e","glass");
    for(const t of [.46,.72]){
      const z=a+(b-a)*t;
      c.box(l-.04,.95,z,.12,1.26,2.32,"#c2bba9");
      for(const side of [-1,1])c.box(l-.115,1.01,z+.55*side,.036,1.13,1.02,"#60796e","glass");
    }
  }});
  add([1527734614],{style:"utility",wall:"#c0c3c0",roof:"#879eb0",glass:"#638088",trim:"#c0c3c0",bay:3.5,floors:1,height:3.1,plain:true,
    front:227,detail(c){
      fascia(c,c.width*.14,.05,0,.86,2.03,"#525759");
      const {l,r,a,b}=dimensions(c),peak=c.height+.29,mid=(l+r)/2;
      for(const x of [l-.12,r+.12]){
        c.face([[x,c.height,a-.12],[mid,peak,a-.12],[mid,peak,b+.12],[x,c.height,b+.12]],"#60869c","corrugated");
        c.box(x,c.height-.07,(a+b)/2,.055,.11,b-a+.24,"#567b91");
      }
    }});
  add([1530021964],{style:"stone",roof:"#b3b0af",wall:"#b9b6b8",trim:"#b5b1b4",front:"E",floors:1,height:3.55,plain:true,detail(c){
    for(const [z,out,width] of [[0,-1,c.width*.64],[c.depth,1,c.width*.44]]){
      const head=c.height-.27;
      c.box(0,.16,z+out*.035,width,head-.16,.095,"#535458","paint");
      for(let y=.22;y<head-.06;y+=.112){
        c.face([[-width/2,y,z+out*.13],[width/2,y,z+out*.13],[width/2,y+.062,z+out*.065],[-width/2,y+.062,z+out*.065]],"#a9aaab","paint");
      }
    }
  }});
  add([1533770046,1533770047],{custom:true,skirt:false,height:2.5,floors:1,detail(c){
    for(let i=0;i<c.polygon.length;i++){
      const a=c.polygon[i],b=c.polygon[(i+1)%c.polygon.length],dx=b[0]-a[0],dz=b[1]-a[1];
      const panels=Math.ceil(Math.hypot(dx,dz)/2);
      for(let j=0;j<panels;j++){
        const q=[a[0]+dx*j/panels,a[1]+dz*j/panels],v=[a[0]+dx*(j+1)/panels,a[1]+dz*(j+1)/panels];
        const lo=c.groundAt(...q)-.09,hi=c.groundAt(...v)-.09;
        c.face([[q[0],lo,q[1]],[v[0],hi,v[1]],[v[0],hi+2.5,v[1]],[q[0],lo+2.5,q[1]]],"#bbc3c3","corrugated");
        c.box(q[0],lo,q[1],.063,2.52,.063,"#989d98");
      }
    }
  }});
  add([1534507881],{anchor:[-30.66,-525.35],custom:true,front:"S",height:7.8,floors:1,detail(c){
    const p=c.polygon, {l,r,a,b}=dimensions(c),cx=(l+r)/2,cz=(a+b)/2, spring=2.85;
    outline(c,0,spring,"#afb4b5","#a5b0b1");
    const slice=(q,n)=>{const t=n*Math.PI/20;return [cx+(q[0]-cx)*Math.cos(t),spring+4.95*Math.sin(t),cz+(q[1]-cz)*Math.cos(t)];};
    for(let i=0;i<p.length;i++){
      const u=p[i],v=p[(i+1)%p.length],count=Math.max(1,Math.round(Math.hypot(v[0]-u[0],v[1]-u[1])/3.35));
      for(let j=0;j<count;j++){
        const along=t=>[u[0]+(v[0]-u[0])*t,u[1]+(v[1]-u[1])*t];
        const q=along(j/count),seam=along((j+.026)/count),end=along((j+1)/count);
        for(let row=0;row<10;row++){
          const patch=(start,stop,tint)=>c.face([slice(start,row),slice(stop,row),slice(stop,row+1),slice(start,row+1)],tint,"paint");
          patch(q,seam,"#a0b0bb");patch(seam,end,row<3?"#bfccd7":"#c9d7e2");
        }
      }
    }
    const w=2.55;
    glazedEntrance(c,0,.035,-.12,w,2.08);
    for(const side of [-1,1])windowBay(c,side*c.width*.39,1.02,-.07,1.1,.69,2);
    for(let j=0;j<10;j++){
      const arch=n=>{const t=n*Math.PI/10;return [-w*.56*Math.cos(t),2.15+.88*Math.sin(t)];};
      const v=arch(j),q=arch(j+1);
      c.face([[...v,-1.09],[...q,-1.09],[...q,.04],[...v,.04]],"#5e8eb9","paint");
      c.face([[0,2.15,-1.09],[...v,-1.09],[...q,-1.09]],"#6294c2","paint");
    }
  }});
})();
