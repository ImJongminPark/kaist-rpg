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
  function picnic(c) {
    const {l,r,a,b}=dimensions(c),cx=(l+r)/2,cz=(a+b)/2,edge=2.18,peak=3.05;
    for(const [x,z] of [[l,a],[r,a],[r,b],[l,b]]) {
      const px=x+(cx-x)*.15,pz=z+(cz-z)*.15,y=c.groundAt(px,pz)-.1;
      c.box(px,y,pz,.18,edge-y,.18,"#665143");
    }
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
  add([1524704605,1526678772,1526854067,1527898785,1529689575,1530017732],shelter);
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
  add([1527738752],{...shelter,detail(c){shelter.detail(c);bikeRacks(c);}});
  add([1527188982,1527194899],{custom:true,skirt:false,height:3.05,floors:1,detail:picnic});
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
  add([503665280],{openPassage:true,custom:true,skirt:false,floors:1,height:15.8,detail(c){outline(c,11.5,15.8,"#aeb2ad","#898f8e");}});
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
  shell([1524891713],"ribbon","#c1c3be","#9c9c95",1,4.6);
  add([1524922891],{style:"utility",wall:"#b0a399",roof:"#8c7a6c",floors:1,height:2.8,
    anchor:[222.3,-220.17],plain:true,detail(c){mappedDoor(c,222.3,-220.17,.94);}});
  shell([1526677023],"utility","#a7a69e","#898781",1,3.5,true);
  shell([1526854068],"ribbon","#bbbab4","#989890",2,8.3);
  add([1527207795],{style:"utility",wall:"#9b9184",roof:"#69796e",front:35,floors:1,height:2.8,plain:true,
    detail(c){gable(c,1.08,"#628174","#687e70");}});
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
  shell([1527734615,1530021962],"utility","#c0c3c0","#879eb0",1,3.1,true);
  add([1527734616],{custom:true,skirt:false,floors:1,height:2.6,detail(c){
    const {l,r,a,b}=dimensions(c);
    const roof=(x,z)=>c.groundAt(x,(a+b)*.5)+2.56-.18*(z-a)/(b-a);
    for(const x of [l+.14,r-.14])for(const z of [a+.16,b-.16]){
      const y=c.groundAt(x,z)-.09;c.box(x,y,z,.11,roof(x,z)-y,.11,"#777e79");
    }
    c.face([[l,roof(l,a),a],[r,roof(r,a),a],[r,roof(r,b),b],[l,roof(l,b),b]],"#acb1af","corrugated");
    for(const z of [a,b])c.face([[l,roof(l,z),z],[r,roof(r,z),z],[r,roof(r,z)-.09,z],[l,roof(l,z)-.09,z]],"#788281","paint");
    bikeRacks(c);
  }});
  shell([1534507353],"utility","#c4c1b5","#829a91",2,7.6);

  // 주차장 정면의 좁은 검은 창띠, 큰 셔터와 차양. 나머지 면은 같은 층선을 공유한다.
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
    plain:true,wall:"#c0c2bf"});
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
    const wall="#a69f94",depth=b-a;
    // From the northern path the opening frames the IT building across the courtyard.
    for(const z of [a+.16,b-.16]){
      for(const [lo,hi] of [[l,left],[right,r]])
        c.pier((lo+hi)/2,base,z,hi-lo,top-base,.32,wall,"stone");
      c.box(entrance,head,z,doorWidth,top-head,.32,wall,"stone");
    }
    for(const x of [l+.16,r-.16])c.pier(x,base,(a+b)/2,.32,top-base,depth,wall,"stone");
    c.box((l+r)/2,top-.16,(a+b)/2,r-l,.16,depth,"#83886d");
    c.box((l+r)/2,top,(a+b)/2,r-l-.70,.10,depth-.65,"#707f59");
    const stations=Math.ceil(depth/1.5);
    const pavement=(x,z)=>[x,c.groundAt(x,z)+.018,z];
    for(let i=0;i<stations;i++){
      const z0=a+depth*i/stations,z1=a+depth*(i+1)/stations;
      c.face([pavement(left,z0),pavement(right,z0),pavement(right,z1),pavement(left,z1)],"#aaa7a0","stone");
    }
  }});
  add([1524521675],{style:"utility",roof:"#949b93",glass:"#638088",trim:"#b6bab3",bay:3.5,floors:1,height:3.6,plain:true,
    front:331,wall:"#d0d3ca",detail(c){windowBay(c,0,1.32,-.05,1.46,.83);}});
  add([1524845048],{style:"utility",roof:"#949b93",glass:"#638088",trim:"#b6bab3",bay:3.5,floors:1,height:3.6,
    front:298,plain:true,wall:"#c2c8c5",detail(c){
    const w=c.width*.68; windowBay(c,0,.48,-.37,w,.77,4);
    c.box(0,1.23,-.24,w+.18,.13,.50,"#a7bbb3");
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
    front:11,custom:true,skirt:false,height:4.95,detail(c){
    const p=c.polygon;
    outline(c,2.97,3.22,"#bfc7bf","#c5c9c1");
    outline(c,3.22,4.83,"#66989a","#9badab");
    outline(c,4.83,4.95,"#a7b7b1","#9eaaa2");
    const mid=p.reduce((v,q)=>[v[0]+q[0]/p.length,v[1]+q[1]/p.length],[0,0]);
    for(let i=0;i<p.length;i++){
      const a=p[i],b=p[(i+1)%p.length],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
      const px=mid[0]+.92*(a[0]-mid[0]),pz=mid[1]+.92*(a[1]-mid[1]),base=c.groundAt(px,pz)-.16;
      c.pier(px,base,pz,.30,2.98-base,.36,"#c0c5bf","paint");
      for(let n=0,bays=Math.max(1,Math.round(length/1.3));n<bays;n++) {
        const x=a[0]+(b[0]-a[0])*n/bays,z=a[1]+(b[1]-a[1])*n/bays;
        c.box(x,3.20,z,.065,1.65,.065,"#567579","paint");
      }
    }
  }});
  add([1524906895],{style:"panel",glass:"#638088",trim:"#c6c4b6",bay:3.5,
    front:160,floors:1,height:4.8,wall:"#cbbd9e",roof:"#899d85",plain:true,detail(c){
    for(let i=0;i<3;i++)c.box(-c.width*.4,.04+i*.14,-.16,Math.min(4.5,c.width*.3),.07,.21,"#96988e");
  }});
  add([1525077034],{style:"panel",glass:"#638088",trim:"#c9c9c1",bay:3.5,floors:2,height:8,
    front:222,finish:"corrugated",wall:"#c5c9ca",roof:"#a0a8a6",
    openings:{width:.51,sill:.30,head:.70,bay:4.6,sash:"pair"},elevations:{front:{blank:true}},
    detail(c){for(let i=0;i<2;i++)windowBay(c,-c.width*.24,.85+i*3.5,-.06,1.35,1.12);}});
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
  add([1527474566],{style:"utility",roof:"#b8bcb4",glass:"#638088",trim:"#c1c4be",bay:3.5,floors:1,
    front:270,wall:"#c2c5c4",finish:"corrugated",plain:true,height:3.8,
    detail(c){
      const n=Math.max(3,Math.floor(c.width/3.55));
      for(let i=0;i<n;i++)windowBay(c,c.width*((i+.5)/n-.5),1.49,-.065,1.34,.75);
      c.box(0,3.72,c.depth*.5,c.width+.4,.15,c.depth+.43,"#9a9da1");
    }});
  add([1528380341],{glass:"#638088",trim:"#b7b8ae",bay:3.5,floors:1,height:3.3,plain:true,
    front:"N",style:"brick",wall:"#9b6d56",roof:"#7e9381",
    detail(c){for(const t of [-.25,.05,.35])windowBay(c,c.width*t,1.05,-.06,1.2,1.0);}});
  add([1529386250],{roof:"#9f857e",glass:"#638088",trim:"#b3aa9e",bay:3.5,floors:1,plain:true,
    style:"brick",wall:"#976b5a",front:"S",height:3.8,detail(c){gable(c,1.75,"#826a65","#966a58");}});
  add([1527734614],{style:"utility",wall:"#c0c3c0",roof:"#879eb0",glass:"#638088",trim:"#c0c3c0",bay:3.5,floors:1,height:3.1,plain:true,
    front:227,detail(c){fascia(c,c.width*.14,.05,0,.86,2.03,"#5e6768");}});
  add([1530021964],{style:"utility",roof:"#879eb0",glass:"#638088",trim:"#c0c3c0",bay:3.5,floors:1,height:3.1,plain:true,
    front:"E",wall:"#bfc3bc",detail(c){
    const w=Math.min(1.6,c.width*.72);
    fascia(c,0,.12,0,w,2.35,"#7e8584");
    for(let y=.22;y<2.46;y+=.14)c.box(0,y,-.19,w,.046,.11,"#c0c2bd");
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
