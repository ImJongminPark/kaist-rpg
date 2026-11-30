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
  const shelter = {custom:true,skirt:false,floors:1,height:2.8,detail(c) {
    supports(c,2.65);outline(c,2.63,2.8,"#858b80","#879181");
  }};
  add([1524704605,1526678771,1526678772,1526854067,1527188982,1527194899,1527429164,1527562688,1527738752,
    1527898785,1528041913,1529689575,1530017732],shelter);
  add([1528380344],{custom:true,skirt:false,floors:1,height:3.15,detail(c){supports(c,3);outline(c,2.98,3.15,"#aaa9a3","#9c5649");}});
  add([503665280],{custom:true,skirt:false,floors:1,height:15.8,detail(c){outline(c,11.5,15.8,"#aeb2ad","#898f8e");}});
  // 대운동장 관람석. 트랙은 동쪽, 보행로와 지붕 받침은 서쪽에 있다.
  add([540132003],{custom:true,skirt:false,front:57,floors:1,height:6.3,detail(c){
    const w=c.width, tread=.72;
    for(let i=0;i<8;i++) {
      const z=(i+.5)*tread;
      c.box(0,-.18,z,w,i*.32+.42,tread+.02,"#b6afa5");
      for(let block=0;block<5;block++) c.box(w*((block+.5)/5-.5),i*.32+.24,z,w/5-1.4,.09,.35,"#9a9e97");
    }
    // The covered bay is confined to the wider centre on the street side.
    const cover=w*.31;
    for(let i=0;i<4;i++){
      const x=(i/3-.5)*cover,foot=c.groundAt(x,7)-.1;
      c.box(x,foot,7,.23,6.05-foot,.26,"#7e8787");
      c.face([[x-.10,5.18,7],[x+.10,5.18,7],[x+.10,6.04,2],[x-.10,6.04,2]],"#929b9a");
    }
    c.box(0,6.04,4,cover+.85,.24,7.6,"#b7c1bd");
  }});
  add([1524527051],{custom:true,front:"W",floors:3,height:9.4,detail(c){
    for(const y of [.18,3.25,6.35,9.15]) outline(c,y-.18,y,"#b4b5af","#8f9391");
    for(const side of [-1,1]){
      const rowZ=c.depth*(side===1?.24:.77);
      for(let i=-5;i<=5;i++) c.box(i*2.6,9.16,rowZ,.09,.025,4.8,"#d4d2c2");
      c.box(0,9.16,rowZ+side*2.4,26,.025,.09,"#d4d2c2");
    }
    for(let i=0;i<c.polygon.length;i++) {
      const a=c.polygon[i],b=c.polygon[(i+1)%c.polygon.length],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/2.05);
      for(let j=0;j<n;j++){const t=j/n,x=a[0]+t*(b[0]-a[0]),z=a[1]+t*(b[1]-a[1]);
        if(j%4===0)c.box(x,0,z,.3,9.15,.32,"#80888e");
        c.box(x,3.45,z,.16,5.9,.22,"#a1adb4");}
    }
  }});
  // 번호와 층수를 알 수 없는 소형 창고, 설비동은 사진에서 확인되는 외피와 지붕색을 쓴다.
  function shell(ids,style,wall,roof,floors,height,plain=false) {
    add(ids,{style,wall,roof,glass:"#638088",trim:wall,bay:3.5,floors,height,plain});
  }
  shell([49931908],"ribbon","#a9acad","#808681",3,12.6);
  shell([78058748,78058750,78058760],"panel","#d2d0c7","#a4a6a0",1,4.5);
  shell([468197980],"utility","#b5b0a8","#929780",1,4,true);
  shell([1524521675,1524845048],"utility","#b6bab3","#949b93",1,3.6,true);
  shell([1524542411],"brick","#ad7452","#91957a",1,4,true);
  shell([1524577604,1524702807],"panel","#bcbdba","#a4a8a3",1,3.6,true);
  shell([1524891713],"ribbon","#c1c3be","#9c9c95",1,4.6);
  shell([1524906895],"panel","#c6c4b6","#899b8c",2,8.3);
  shell([1524922891],"utility","#b0a399","#8c7a6c",1,2.8,true);
  shell([1525077034],"panel","#c9c9c1","#999e9c",2,8);
  shell([1525253289],"panel","#c2c5bf","#818783",2,8.2);
  shell([1526087617],"ribbon","#c4c9c9","#9aa791",3,12.2);
  shell([1526677023],"utility","#a7a69e","#898781",1,3.5,true);
  shell([1526854068],"ribbon","#bbbab4","#989890",2,8.3);
  shell([1527188981],"utility","#c9c9c2","#8ba8b6",1,4.2);
  shell([1527194901],"panel","#cbccc4","#79847e",1,4);
  shell([1527207787,1527207795],"utility","#bbc0be","#78848d",1,3,true);
  shell([1527207788],"ribbon","#b6bbc0","#949996",3,12);
  shell([1527474566],"utility","#c1c4be","#b8bcb4",1,4);
  add([1529364868],{style:"utility",wall:"#c3c7c3",roof:"#a6aca8",front:"W",plain:true,floors:1,height:4.1,
    detail(c){
      const w=Math.min(3.4,c.width*.66);
      c.box(0,.05,-.06,w+.16,2.85,.13,"#959b98");
      c.box(0,.06,-.14,w,2.72,.10,"#b9bfbb");
      for(let y=.2;y<2.73;y+=.17) c.box(0,y,-.203,w,.024,.035,"#959d98");
    }});
  shell([1527734614,1527734615,1530021962,1530021964],"utility","#c0c3c0","#879eb0",1,3.1,true);
  shell([1527734616],"utility","#9a9893","#a09c8c",1,2.8,true);
  shell([1528380341],"utility","#b7b8ae","#84a288",1,3.3,true);
  shell([1529386250],"utility","#b3aa9e","#9f857e",1,3.6,true);
  shell([1534507353],"utility","#c4c1b5","#829a91",2,7.6);
  add([1533770046,1533770047],{custom:true,height:2.5,floors:1,detail(c){
    for(let i=0;i<c.polygon.length;i++){
      const a=c.polygon[i],b=c.polygon[(i+1)%c.polygon.length];
      c.face([[a[0],0,a[1]],[b[0],0,b[1]],[b[0],2.5,b[1]],[a[0],2.5,a[1]]],"#b8bdb9");
    }
  }});
  add([1534507881],{custom:true,height:7.1,floors:1,detail(c){
    const p=c.polygon, cx=p.reduce((v,q)=>v+q[0]/p.length,0),cz=p.reduce((v,q)=>v+q[1]/p.length,0);
    for(let level=0;level<8;level++) {
      const slice=(q,n)=>{const a=n*Math.PI/16;return [cx+(q[0]-cx)*Math.cos(a),.5+6.6*Math.sin(a),cz+(q[1]-cz)*Math.cos(a)];};
      for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length]; c.face([slice(a,level),slice(b,level),slice(b,level+1),slice(a,level+1)],"#e3e5e1");}
    }
    outline(c,0,.5,"#bcc4bd","#bfc6bf");
  }});
})();
