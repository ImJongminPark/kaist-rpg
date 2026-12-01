/* 오리연못에서 헤엄치는 오리 가족과 거위, 서쪽 횡단보도를 오가는 거위 무리. */
(() => {
  "use strict";
  const T = window.THREE;
  const tau = Math.PI * 2;

  // Sections follow the silhouette from tail to breast or from breast to crown.
  // Body, folded wings, bill and eyes share one vertex-coloured mesh per bird.
  function plumage(kind) {
    const position = [], indices = [], colors = [];
    const young = kind === "young", goose = kind === "goose" || kind === "grey";
    const grey = kind === "grey";
    const feather = grey ? "#827767" : young ? "#e9d790" : "#ece8d9";
    const wing = grey ? "#716b61" : young ? "#e0cb87" : "#e1dfd0";
    const quill = grey ? "#514e47" : "#c8c9be";
    const neck = goose ? .92 : young ? .61 : .69;
    const body = [
      [-.51,.42,.01,.015],[-.42,.36,.09,.063],[-.27,.33,.155,.128],
      [-.07,.33,.196,.164],[.12,.34,.183,.16],[.24,.37,.138,.136],[.30,.40,.045,.080]
    ];
    function loft(sections, upright, color, sides = 14, offsetX = 0) {
      const first = position.length / 3, tint = new T.Color(color);
      for (const [axis,center,rx,r] of sections) {
        for (let j=0; j<sides; j++) {
          const a = tau*j/sides;
          position.push(offsetX + rx*Math.cos(a),
            upright ? axis : center+r*Math.sin(a), upright ? center-r*Math.sin(a) : axis);
          colors.push(tint.r,tint.g,tint.b);
        }
      }
      for (let k=0; k<sections.length-1; k++) {
        for (let j=0; j<sides; j++) {
          const a=first+k*sides+j, b=first+k*sides+(j+1)%sides;
          indices.push(a,b,a+sides,b,b+sides,a+sides);
        }
      }
      const end = first + (sections.length-1)*sides;
      for (let j=1; j<sides-1; j++) indices.push(first,first+j+1,first+j,end,end+j,end+j+1);
    }
    function oval(x,y,z,rx,ry,rz,color) {
      const rings = [];
      for (let k=0; k<=6; k++) {
        const a = Math.PI*k/6, s = Math.sin(a);
        rings.push([y-ry*Math.cos(a), z, rx*s, rz*s]);
      }
      loft(rings,true,color,10,x);
    }
    loft(body,false,feather,18);
    for (const side of [-1,1]) {
      loft([[-.44,.395,.004,.004],[-.29,.384,.036,.044],[-.09,.38,.061,.074],
        [.06,.39,.054,.082],[.13,.40,.025,.054],[.16,.405,.002,.008]],
        false,wing,12,side*.132);
      if (!young) {
        // The overlapping dark-edged tips run from the shoulder towards the tail.
        for(let j=0;j<3;j++) {
          const z=-.18+j*.048, y=.39+j*.014;
          loft([[z-.157,y-.013,.001,.001],[z-.065,y-.006,.013,.009],
            [z+.044,y+.015,.019,.014],[z+.068,y+.025,.002,.001]],
            false,grey ? "#a39b84" : "#d2d2c6",8,side*(.164+j*.004));
        }
        loft([[-.45,.39,.001,.002],[-.32,.369,.014,.010],[-.20,.370,.016,.012],[-.12,.39,.002,.002]],
          false,quill,8,side*.162);
      }
    }
    const crown = neck;
    const profile = goose ? [[.34,.171,.116,.116],[.46,.221,.091,.105],[.55,.246,.069,.078],
      [.66,.242,.057,.061],[.76,.258,.050,.059]] :
      [[.36,.15,.116,.125],[.44,.183,.098,.096],[crown-.116,.21,.076,.080]];
    const headZ = goose ? .276 : .222;
    profile.push([crown-.123,headZ,.058,.078],[crown-.085,headZ+.016,.077,.10],
      [crown-.043,headZ+.026,.074,.095],[crown-.012,headZ+.016,.049,.067],[crown,headZ+.01,.002,.004]);
    loft(profile,true,grey ? "#a49a84" : feather,16);
    if(grey) {
      const stripe=profile.slice(2,-2).map(([y,z,rx,rz])=>[y,z-rz+.008,rx*.35,.013]);
      loft(stripe,true,"#645e4d",8);
    }
    const billY = crown-.077, billZ = headZ+.077;
    const billTip=new T.Vector3(0,billY-.026,billZ+.121);
    loft([[billZ-.024,billY+.005,.045,.030],[billZ+.028,billY-.008,.047,.025],
      [billZ+.078,billY-.023,.044,.014],[billZ+.115,billY-.027,.027,.008],[billTip.z,billTip.y,.007,.004]],
      false,grey ? "#524738" : young ? "#bb9260" : "#d88c37",12);
    for (const side of [-1,1]) {
      oval(side*.067,crown-.060,headZ+.064,.010,.012,.012,"#282721");
      oval(side*.037,billY+.001,billZ+.035,.004,.004,.007,"#825631");
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position",new T.Float32BufferAttribute(position,3));
    geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    geometry.userData.billTip=billTip;
    geometry.userData.headCenter=new T.Vector3(0,crown-.077,headZ+.020);
    return geometry;
  }

  // Three joints per leg skin the whole flock in a single draw. Webs can stay
  // flat on the paving while the hocks flex and the body rolls above them.
  function makeLegs(flock,material) {
    const pos=[], colors=[], joints=[], weights=[], indices=[], bones=[];
    const shank=new T.Color("#cf813b"), ankle=new T.Color("#bf692a");
    const web=new T.Color("#ed973f"), sole=new T.Color("#bf6a30"), toes=new T.Color("#f6b563");
    const outline=[[-.019,-.029],[-.042,.012],[-.083,.111],[-.079,.124],[-.039,.098],
      [-.022,.103],[-.005,.148],[.005,.155],[.022,.103],[.040,.098],
      [.077,.124],[.082,.115],[.044,.012],[.019,-.029]];
    function vertex(x,y,z,color,bone) {
      pos.push(x,y,z);colors.push(color.r,color.g,color.b);
      joints.push(bone,0,0,0);weights.push(1,0,0,0);
      return pos.length/3-1;
    }
    for(const bird of flock) {
      bird.legs=[];
      for(const side of [-1,1]) {
        const joint=bones.length;
        const heel=new T.Bone(),hock=new T.Bone(),hip=new T.Bone();
        hock.position.set(0,.125,-.055);hip.position.set(0,.245,0);
        bird.legs.push({side,heel,hock,hip});bones.push(heel,hock,hip);
        const top=vertex(0,.026,.021,web,joint),bottom=vertex(0,.004,.021,sole,joint);
        const rim=pos.length/3, n=outline.length;
        for(const [x,z] of outline) {
          vertex(x,.012,z,web,joint);vertex(x,.004,z,sole,joint);
        }
        for(let i=0;i<n;i++) {
          const a=rim+2*i,b=rim+2*((i+1)%n);
          indices.push(top,a,b,bottom,b+1,a+1,a,a+1,b,b,a+1,b+1);
        }
        // Three raised toe rays hold the thin web and remain visible edge-on.
        for(const [x,z] of [[-.080,.119],[.004,.153],[.079,.119]]) {
          const a=vertex(-.009,.021,.016,toes,joint);
          vertex(.009,.021,.016,toes,joint);
          vertex(x*.40,.034,z*.43,toes,joint);vertex(x,.014,z,toes,joint);
          indices.push(a,a+2,a+1,a,a+3,a+2,a+1,a+2,a+3);
        }
        let previous=null;
        for(const [y,z,r,j] of [[.018,.000,.031,0],[.045,-.005,.023,0],
          [.108,-.052,.020,1],[.130,-.055,.030,1],[.149,-.050,.026,1],
          [.226,-.007,.033,2],[.254,.000,.038,2]]) {
          const start=pos.length/3;
          for(let i=0;i<8;i++) {
            const angle=tau*i/8;
            vertex(r*Math.cos(angle),y,z-r*Math.sin(angle),j===1?ankle:shank,joint+j);
          }
          if(previous!==null)for(let i=0;i<8;i++) {
            const next=(i+1)%8;
            indices.push(previous+i,previous+next,start+i,previous+next,start+next,start+i);
          }
          previous=start;
        }
      }
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute("position",new T.Float32BufferAttribute(pos,3));
    geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
    geometry.setAttribute("skinIndex",new T.Uint16BufferAttribute(joints,4));
    geometry.setAttribute("skinWeight",new T.Float32BufferAttribute(weights,4));
    geometry.setIndex(indices);geometry.computeVertexNormals();
    const mesh=new T.SkinnedMesh(geometry,material);
    mesh.name="pond-webbed-feet";mesh.add(...bones);mesh.updateMatrixWorld(true);
    mesh.bind(new T.Skeleton(bones));
    return mesh;
  }

  function wakeGeometry() {
    const p=[], idx=[];
    for(const side of [-1,1]) {
      const start=p.length/3;
      for(let j=0;j<=12;j++) {
        const u=j/12,x=side*(.145+.35*u+.10*Math.sin(u*Math.PI*.8));
        const width=.019*Math.sin(Math.PI*u);
        p.push(x-width,0,.07-u*1.42,x+width,0,.07-u*1.42);
        if(j) {const n=start+2*j;idx.push(n-2,n-1,n,n,n-1,n+1);}
      }
    }
    const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(p,3));
    g.setIndex(idx);return g;
  }

  function crossingSign(K, crossing) {
    const canvas=document.createElement("canvas");
    canvas.width=320; canvas.height=352;
    const c=canvas.getContext("2d");
    const polygon=(pts,color)=>{
      c.beginPath();c.moveTo(...pts[0]);for(const pt of pts.slice(1))c.lineTo(...pt);
      c.closePath();c.fillStyle=color;c.fill();
    };
    function outline(margin,color) {
      c.save();c.translate(160,177);c.scale(1-margin,1-margin);c.translate(-160,-177);
      polygon([[148,10],[155,5],[162,5],[168,9],[311,244],[313,250],[313,339],
        [309,345],[12,345],[7,341],[7,250],[9,243]],color);c.restore();
    }
    outline(0,"#eee8d6");outline(.024,"#ae302d");
    polygon([[160,49],[280,250],[280,311],[39,311],[39,250]],"#f4bc3b");
    for(const x of [71,119,167,215])polygon([[x+14,239],[x+40,239],[x+27,263],[x-2,263]],"#282b29");
    function silhouette(x,y,s) {
      c.save();c.translate(x,y);c.scale(s,s);c.fillStyle="#222724";c.beginPath();
      c.moveTo(0,1);c.bezierCurveTo(8,0,11,-7,18,-4);c.bezierCurveTo(36,3,25,32,31,43);
      c.bezierCurveTo(38,55,58,58,67,68);c.lineTo(77,76);c.lineTo(58,74);
      c.quadraticCurveTo(53,84,36,82);c.lineTo(35,93);c.lineTo(31,94);
      c.lineTo(31,81);c.lineTo(24,79);c.lineTo(21,91);c.lineTo(17,92);c.lineTo(18,76);
      c.bezierCurveTo(7,66,10,51,15,40);c.bezierCurveTo(20,29,23,15,19,11);
      c.quadraticCurveTo(16,6,10,7);c.lineTo(-2,5);c.closePath();c.fill();c.restore();
    }
    silhouette(112,141,1.08);silhouette(175,171,.75);
    c.font="bold 27px Arial, sans-serif";c.fillStyle="#252724";c.textAlign="center";c.fillText("GEESE CROSSING",159,298);
    const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
    const sign=new T.Mesh(new T.PlaneGeometry(.85,.94),
      new T.MeshStandardMaterial({map:texture,alphaTest:.45,side:T.DoubleSide,roughness:.78}));
    sign.material.onBeforeCompile = shader => {
      shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",
        "#include <map_fragment>\nif(!gl_FrontFacing) diffuseColor.rgb=vec3(.27,.28,.28);");
    };
    const metal=new T.MeshStandardMaterial({color:"#747977",roughness:.71,metalness:.32});
    const post=new T.Mesh(new T.CylinderGeometry(.029,.036,2.36,8),metal);
    // West verge, looking across the marked footway from the November 2026 panorama.
    const x=83.6,z=211.8,ground=K.hAt(x,z),cx=crossing.p[1][0],cz=crossing.p[1][1];
    post.position.set(x,ground+1.18,z);sign.rotation.y=Math.atan2(cx-x,cz-z);
    sign.position.set(x+Math.sin(sign.rotation.y)*.041,ground+1.94,z+Math.cos(sign.rotation.y)*.041);
    sign.name="pond-geese-crossing-sign";post.name="pond-geese-crossing-post";
    sign.castShadow=post.castShadow=true;K.scene.add(sign,post);
  }

  window.KRPG.onBuilt(K=>{
    const crossing=K.D.r.find(r=>r.n==="거위들의 횡단보도");
    if(!crossing || !K.waterAt)return;
    crossingSign(K,crossing);
    const track=(points)=>new T.CatmullRomCurve3(points.map(([x,z])=>new T.Vector3(x,0,z)),true);
    const [west,mid,east]=crossing.p;
    // The two return lanes share the same zebra. Turns occur on the verges.
    const walk=track([[89.7,211.8],west,mid,east,[105.6,203.0],[109.6,211.1],[115.5,222.8],
      [117.8,224.1],[116.8,220.5],[111.4,211.2],[106.4,201.6],[103.1,202.25],
      [97.3,205.4],[91.6,208.5],[88.8,209.3]]);
    const ducks=track([[133,237.1],[139.3,236.6],[143.6,239.5],[141.3,244.1],[135.7,247.0],[130.4,243.0]]);
    const bank=track([[132,229.1],[139,230.6],[136,227.3],[123,222.1],[117,222.7],[124,226.0]]);
    const geese=track([[104.1,261.7],[104.7,256.8],[108.2,254.3],[110.8,257.6],[111.2,263.8],
      [106.7,269.6],[100.6,272.2],[99.0,269.5]]);
    // Swim inside the two open bays, clear of the fountain island and bridge piers.
    const northBay=track([[148,149],[154,153],[157,159],[151,163],[142,164],[142,157]]);
    const eastBay=track([[175,239],[180,238],[184,236.6],[188,235.2],[186.5,239.5],[178,246],[174,246]]);
    const northInlet=track([[154,177],[157,173.8],[162,175.4],[166.8,181.6],
      [163.5,187.3],[156.2,189.4],[151.9,186.5]]);
    const islandApproach=track([[177.2,201.4],[179.6,196.3],[184,196.5],[190.2,204.5],
      [191.4,209.3],[185.2,211.9],[180.7,209.6]]);
    const southCove=track([[81.2,291.3],[87.7,288.6],[93.7,288.8],[96.8,291.1],
      [94.1,296.1],[89,301],[81.5,301.5],[78.9,296.2]]);
    const southOfIsland=track([[157.8,249.4],[162,247.4],[168.5,247.8],[174.7,250.3],
      [180.4,251.8],[180.8,255.4],[174.9,255.2],[167,252.4],[160.1,253]]);
    const swimmingPaths=new Set([ducks,geese,northBay,eastBay,northInlet,islandApproach,southCove,southOfIsland]);
    // The grass inside the western point and the paved E9 promenade are on dry land.
    const westLawn=track([[117.5,215.6],[121.4,213.3],[126.5,215.4],[129,218.7],
      [126.3,219.9],[121.1,218.8],[118.2,218]]);
    const innerBank=track([[140.6,222.3],[144.7,220.8],[148.2,222],[149,225.1],
      [145.3,227.3],[141.1,226.2],[139,224.3]]);
    const promenade=track([[172.5,154.7],[176.2,158.6],[179.9,164.5],[179.8,169.5],
      [176.5,167.9],[173.4,162.8],[171.5,158.1]]);
    const flock=[], family=[], districts=[];
    function districtAt(x,z) {
      const district={id:districts.length,x,z,birds:[],anger:0,focus:"",elapsed:0,draw:null};
      districts.push(district);
      return district;
    }
    const pond=districtAt(116,239);
    const center={x:mid[0],z:mid[1]};
    const span=Math.hypot(east[0]-west[0],east[1]-west[1]);
    const acrossX=(east[0]-west[0])/span, acrossZ=(east[1]-west[1])/span;
    const verge=span/2+1.45, spacing=1.04;
    const crossingState={active:false,center};
    const turnRadius=1.16, halfLap=2*verge+Math.PI*turnRadius;
    let crossingStart=0, crossed=0, armed=true, waited=0, yieldingBus=null, safe=true;
    function add(kind,path,scale,station,offset,speed,district=pond) {
      const i=flock.length, maxHp=kind==="young"?48:84;
      const bird={
        kind,path,scale,station,offset,speed,district,length:path.getLength(),phase:i*2.17,
        approachAngle:i*Math.PI*(3-Math.sqrt(5)),
        position:new T.Vector3(), yaw:0, swimming:swimmingPaths.has(path), mode:"patrol", trail:[],
        radius:kind==="young"?.32:.45, bodyRadius:.21*scale, massKg:kind==="young"?.24:kind==="duck"?1.4:4.8,
        velocity:new T.Vector3(), recoil:null, maxHp, hp:maxHp, flinch:0, rest:0,
        attackPhase:"approach", attackTarget:null, course:new T.Vector3(), runSpeed:0,
        pitch:0, hop:0, stride:(i*.347)%1, gait:0, phaseTime:0, waterline:(kind==="young"?.258:.269)*scale,
        get hitHeight() { return scale*(this.swimming ? .18 : .42); },
        name:()=>kind==="duck"?I18N.L("오리","Duck"):kind==="young"?I18N.L("새끼 오리","Duckling"):I18N.L("거위","Goose"),
        onVehicleHit(event) {
          const v=event.vehicle;
          if(!this.hp)return false;
          const belly=bodyCenter.copy(this.position);
          belly.y+=this.hop+.35*this.scale-(this.swimming?this.waterline:0);
          const outgoing=bodyImpact(this,v,belly,event);
          if(!outgoing)return false;
          if(this.mode==="patrol")remember(this);
          bump(this,v,outgoing);
          // Vehicle motion is stepped first. The bird starts at the contact site
          // and travels with its new velocity for the remaining part of this tick.
          this.recoil.remaining=event.remaining;
          return true;
        },
        onHit(amount,source) {
          bird.hp=Math.max(0,bird.hp-amount);
          bird.flinch=.28;
          bird.attackPhase="approach";bird.pitch=0;bird.hop=0;
          alarm(bird.position,source);
          if(!bird.hp) { bird.mode="rest";bird.rest=9; }
        }
      };
      flock.push(bird);district.birds.push(bird);
      return bird;
    }
    add("goose",walk,1.03,9.2,-.16,.63);add("grey",walk,.95,7.6,.14,.63);
    add("goose",walk,.91,6.2,.07,.63);
    // An adult waddles on the accessible bank beside the crossing.
    add("duck",bank,.81,0,0,.53);
    add("duck",ducks,.75,0,0,.35);add("young",ducks,.44,-1.05,-.36,.35);
    add("young",ducks,.42,-1.55,.32,.35);add("young",ducks,.40,-2.34,-.12,.35);
    add("goose",geese,.98,1.3,.08,.41);add("goose",geese,.92,-.7,-.55,.41);

    // A separate family waits at the mapped zebra. The swimming family keeps its pond route.
    for(let i=0;i<4;i++) {
      const bird=add(i ? "young" : "duck",walk,i ? .50-i*.02 : .88,0,0,1.45);
      bird.crossingIndex=i;family.push(bird);
    }

    add("duck",northBay,.84,0,-.25,.44);add("duck",northBay,.78,-1.7,.65,.44);
    add("young",northBay,.45,-3.3,-.12,.44);add("young",northBay,.42,-4.5,.38,.44);
    add("duck",eastBay,.83,0,0,.39);add("duck",eastBay,.76,-1.8,.58,.39);
    add("duck",eastBay,.79,-3.6,-.38,.39);add("duck",eastBay,.74,-5,.32,.39);

    // Offsets stagger neighbours across each route. Group speed keeps the young
    // with the adults and keeps these gaps through bends and after a full lap.
    function addFlock(path,speed,gap,members) {
      members.forEach(([kind,offset],i)=>{
        const adultScale=kind==="duck"?.82:.98;
        const scale=(kind==="young"?.44:adultScale)+.035*Math.sin(i*2.3);
        add(kind,path,scale,-gap*i,offset,speed);
      });
    }
    addFlock(northInlet,.45,1.6,[
      ["goose",0],["grey",.95],["goose",-.55],["goose",1.35],["grey",-.9],["goose",.42],["grey",-.45]
    ]);
    addFlock(islandApproach,.38,1.2,[["duck",0],["young",-.4],["young",.47],["duck",-.65],["duck",.8]]);
    addFlock(southCove,.42,1.5,[["grey",.1],["goose",-.8],["goose",.52],["grey",-1.1],["goose",.93],["goose",-.2]]);
    addFlock(southOfIsland,.41,1.4,[["duck",.1],["duck",-.8],["duck",.9],["duck",-.24],["duck",.65]]);
    addFlock(westLawn,.55,1.6,[["goose",0],["grey",.72],["goose",-.77],["grey",1.05],["goose",-.25]]);
    addFlock(promenade,.5,1.65,[["duck",0],["duck",-.72],["duck",.52],["duck",-.3]]);
    addFlock(innerBank,.53,1.6,[["duck",.25],["duck",-.4]]);

    // Grass plots beside mapped campus walkways. Each loop fits between tree
    // trunks and buildings, with room on both sides for staggered walking pairs.
    // Lawn centre (x,z), long and short radii in metres, heading in degrees.
    const lawns=[
      [32.3,-.6,16,6,150], [24.2,328.1,16,6,180], [56.5,488.9,16,6,30], // E14, W2, W1
      [-338.4,233.1,16,6,0], [-379.7,113.1,9,3.2,0], [-260,-42.4,16,6,30], // W4, W5, W9
      [-270.5,-265.7,16,6,120], [-264,-367.3,16,6,0], [-162.7,-560,16,6,60], // N7, N7-5, N20
      [-16.3,-472.9,16,6,60], [51.5,-361,12,4.5,210], [147.2,-542.3,16,6,30], // N10, N25-1, N28
      [399.7,-421.3,16,6,120], [179,-296.3,16,6,0], [277.6,33.5,16,6,180], // N1, N2, E6
      [450.1,138.9,13,4.5,150], [750.1,120.5,7.5,2.8,150] // E3-3, E21 clinic lawn
    ];
    for(const [x,z,major,minor,heading] of lawns) {
      const district=districtAt(x,z), angle=heading*Math.PI/180, c=Math.cos(angle),s=Math.sin(angle);
      const points=[];
      for(let j=0;j<8;j++) {
        const t=tau*j/8, u=major*Math.cos(t), v=minor*Math.sin(t)*(1+.14*Math.cos(t));
        points.push([x+c*u-s*v,z+s*u+c*v]);
      }
      const path=track(district.id%2 ? points : points.reverse());
      const start=path.getLength()*(district.id*.381966%1),speed=.49+.09*(district.id%4);
      const offsets=[0,.64,-.54,.72,-.28,.12];
      offsets.forEach((offset,i)=>add("duck",path,.77+.09*Math.sin(i+district.id),start-1.72*i,offset,speed,district));
    }

    const bodyMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.89});
    const feetMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.85});
    const wakeShape=wakeGeometry(),wakeMaterial=new T.MeshBasicMaterial({
      color:"#d7e1d7",transparent:true,opacity:.34,depthWrite:false,side:T.DoubleSide});
    const skins=new Map();
    for(const bird of flock) {
      if(!skins.has(bird.kind))skins.set(bird.kind,plumage(bird.kind));
      const shape=skins.get(bird.kind);
      bird.billTip=shape.userData.billTip.clone().multiplyScalar(bird.scale);
      bird.headCenter=shape.userData.headCenter.clone().multiplyScalar(bird.scale);
    }
    // One tapered, feathered wing, mirrored for the left side and flapped at the shoulder.
    const wingGeometry=new T.BufferGeometry();
    const outline=[[0,.13],[.28,.17],[.49,.11],[.67,-.04],[.76,-.19],[.59,-.13],[.63,-.24],
      [.46,-.17],[.46,-.26],[.29,-.19],[.20,-.22],[0,-.14]];
    const vertices=[.24,.055,-.02],wingColors=[.96,.93,.83],wingIndices=[];
    for(const [x,z] of outline) {
      vertices.push(x,0,z); const tint=x>.54 ? .65 : .89;wingColors.push(tint,tint,.92*tint);
    }
    for(let i=0;i<outline.length;i++)wingIndices.push(0,i+1,1+(i+1)%outline.length);
    wingGeometry.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
    wingGeometry.setAttribute("color",new T.Float32BufferAttribute(wingColors,3));
    wingGeometry.setIndex(wingIndices);wingGeometry.computeVertexNormals();
    const wingMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.86,side:T.DoubleSide});
    function buildRig(district) {
      const birds=district.birds,rig=new T.Group(),flockBox=new T.Box3(),flockSphere=new T.Sphere();
      rig.name=district===pond ? "pond-waterbirds" : "lawn-waterbirds-"+district.id;
      function instances(name,geometry,material,count) {
        const mesh=new T.InstancedMesh(geometry,material,count);
        mesh.name=name;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        mesh.boundingSphere=flockSphere;rig.add(mesh);return mesh;
      }
      const bodies=new Map();
      for(const bird of birds) {
        if(!bodies.has(bird.kind)) {
          const count=birds.filter(b=>b.kind===bird.kind).length;
          const mesh=instances("pond-"+bird.kind,skins.get(bird.kind),bodyMaterial,count);
          mesh.castShadow=true;bodies.set(bird.kind,{mesh,next:0});
        }
        const batch=bodies.get(bird.kind);
        bird.mesh=batch.mesh;bird.index=batch.next++;
      }
      const feet=makeLegs(birds,feetMaterial);
      feet.boundingSphere=flockSphere;rig.add(feet);
      const wake=instances("pond-duck-wakes",wakeShape,wakeMaterial,birds.length);
      const flightWings=instances("pond-flight-wings",wingGeometry,wingMaterial,birds.length*2);
      flightWings.castShadow=true;
      return {rig,flockBox,flockSphere,bodies,wake,flightWings};
    }

    const sample=new T.Vector3(),direction=new T.Vector3(),pose=new T.Object3D();
    let time=0;
    const opponent=district=>K.ambient?.followPeer(district.focus);
    const opponentPos=district=>opponent(district)?.position || K.player.pos;
    const opponentCar=district=>opponent(district) ? K.ambient.carFor(district.focus) : K.vehicles.active;
    function alarm(at,source) {
      const focus=source || K.net?.id || "";
      let first=false;
      for(const bird of flock) {
        if(bird.hp<=0 || bird.mode==="rest" || bird.position.distanceTo(at)>75)continue;
        const district=bird.district;
        if(district===pond && crossingState.active)safe=false;
        first ||= !district.anger;
        district.anger=18;district.focus=focus;
        if(bird.mode==="chase")continue;
        if(!bird.trail.length)bird.trail.push(bird.position.clone());
        bird.mode="chase";bird.attackTarget=null;bird.attackPhase="approach";
      }
      if(first)K.toast?.(I18N.L("꽥! 근처의 오리 떼가 몰려옵니다!","Quack! The nearby flock is coming!"));
    }

    function disperse(district) {
      district.anger=0;district.focus="";
      for(const bird of district.birds) {
        if(bird.mode==="chase") { bird.mode="return";bird.attackPhase="approach";bird.attackTarget=null;bird.pitch=0;bird.hop=0; }
      }
    }
    K.on("health",({down})=>{
      if(down)for(const district of districts)if(district.anger && !opponent(district))disperse(district);
    });

    // Distances along/across the driver's heading, measured from the zebra.
    function approach(v) {
      const dx=center.x-v.x,dz=center.z-v.z,s=Math.sin(v.yaw),c=Math.cos(v.yaw);
      return {ahead:(dx*s+dz*c)*(v.speed<-.2 ? -1 : 1),side:Math.abs(dx*c-dz*s),
        onHeading:Math.abs(s*acrossX+c*acrossZ)<.58};
    }
    function shouldYield(v) {
      if(!crossingState.active)return false;
      const a=approach(v);
      // Traffic already straddling the zebra must clear it before the family reaches its lane.
      const bumper=a.ahead-v.spec.length/2;
      return a.onHeading && bumper>1.6 && bumper<12 && a.side<5 &&
        family.some(b=>b.mode==="patrol" && Math.hypot(b.position.x-center.x,b.position.z-center.z)<verge+.7);
    }
    function queuedAtCrossing(bus,bumper) {
      if(bumper<20)return true;
      if(bumper>36)return false;
      // A stopped bus or car can occupy the space immediately before the zebra.
      return K.vehicles.fleet.some(other=>{
        if(other===bus || !other.hp || Math.abs(other.speed)>.45 || Math.cos(other.yaw-bus.yaw)<.8)return false;
        const dx=other.x-bus.x,dz=other.z-bus.z,s=Math.sin(bus.yaw),c=Math.cos(bus.yaw);
        const gap=dx*s+dz*c-(bus.spec.length+other.spec.length)/2;
        const front=approach(other).ahead-other.spec.length/2;
        return gap>=-.15 && gap<8 && Math.abs(dx*c-dz*s)<1.8 && front>0 && front<17;
      });
    }
    function advanceCrossing(dt) {
      let v=K.vehicles.active;
      if (K.net?.isHost) {
        // Pick the closest driver approaching the crossing, even if the host is elsewhere.
        let closest=v ? Math.hypot(v.x-center.x,v.z-center.z) : Infinity;
        for (const peer of K.net.peers.values()) {
          const car=K.ambient.carFor(peer.id);
          if (!car || !approach(car).onHeading) continue;
          const dist=Math.hypot(car.x-center.x,car.z-center.z);
          if (dist<closest) {v=car;closest=dist;}
        }
      }
      if(v && Math.hypot(v.x-center.x,v.z-center.z)>90)armed=true;
      if(!crossingState.active && armed && !pond.anger && v && Math.abs(v.speed)>.65 && v.hp) {
        const a=approach(v);
        const lead=Math.min(73,Math.max(24,Math.abs(v.speed)*3.8+11));
        if(a.onHeading && a.ahead>3 && a.ahead<lead && a.side<5+a.ahead*.16 && family.every(b=>b.mode==="patrol")) {
          crossingState.active=true;armed=false;crossed=0;safe=true;waited=0;yieldingBus=null;
          K.toast?.(I18N.L("오리 가족이 건너요. 횡단보도 앞에 멈춰 주세요.","Duck family crossing. Stop before the zebra."));
        }
      }
      if(!crossingState.active || pond.anger || family.some(b=>b.mode!=="patrol"))return;
      let waiting=false;
      if(v?.type==="shuttle") {
        const a=approach(v), bumper=a.ahead-v.spec.length/2;
        waiting=a.onHeading && bumper>1.6 && a.side<5 && Math.abs(v.speed)<.45 && queuedAtCrossing(v,bumper);
        if(waiting) { yieldingBus??=v;waited+=dt; }
      }
      if(yieldingBus && (!waiting || v!==yieldingBus))safe=false;
      crossed+=dt*1.45;
      if(crossed<halfLap)return;
      crossed=0;crossingStart=crossingStart===0 ? halfLap : 0;crossingState.active=false;
      if(safe && waiting && waited>=1.5 && yieldingBus===v) {
        const reason=I18N.L("오리 가족에게 양보","Yielded to the duck family");
        const guest=K.ambient?.remoteDriver(v);
        if (guest) K.net.rewardYield(guest);
        else {K.rpg.addXP(5,reason);K.toast?.(reason+" +5 XP",true);}
      }
    }

    function patrol(bird,dt) {
      if(bird.crossingIndex!==undefined) {
        // The amber ducklings follow their mother around a tight U-turn on
        // each verge, so she leads in both directions without moving anyone instantly.
        const station=T.MathUtils.euclideanModulo(crossingStart+crossed-bird.crossingIndex*spacing,2*halfLap);
        const sign=station<halfLap ? 1 : -1, t=station%halfLap;
        const angle=Math.max(0,(t-2*verge)/turnRadius);
        const u=sign*(t<2*verge ? verge-t : -verge-turnRadius*Math.sin(angle));
        const lane=sign*turnRadius*Math.cos(angle);
        const x=center.x+acrossX*u-acrossZ*lane, z=center.z+acrossZ*u+acrossX*lane;
        bird.position.set(x,K.walkHeightAt(x,z),z);bird.swimming=false;
        bird.yaw=Math.atan2(sign*(-acrossX*Math.cos(angle)+acrossZ*Math.sin(angle)),
          sign*(-acrossZ*Math.cos(angle)-acrossX*Math.sin(angle)));
        return;
      }
      // Freeze this station during a fight. On the way home, retrace the chase
      // and rejoin the exact water/foot route where this bird left it.
      bird.station=(bird.station+dt*bird.speed)%bird.length;
      const u=T.MathUtils.euclideanModulo(bird.station/bird.length,1);
      bird.path.getPointAt(u,sample);bird.path.getTangentAt(u,direction);
      const x=sample.x+direction.z*bird.offset,z=sample.z-direction.x*bird.offset;
      bird.swimming=swimmingPaths.has(bird.path);
      bird.position.set(x,bird.swimming?K.waterAt(x,z):K.walkHeightAt(x,z),z);
      bird.yaw=Math.atan2(direction.x,direction.z);
    }

    // Water is open to the flock, while a bridge or stepping stones carry
    // walking birds at deck height just like the player.
    function move(bird,x,z,speed,dt) {
      const p=bird.position,dx=x-p.x,dz=z-p.z,d=Math.hypot(dx,dz);
      if(d<.02)return;
      const yaw=Math.atan2(dx,dz),step=Math.min(d,speed*dt);
      for(const turn of [0,.65,-.65,1.3,-1.3]) {
        const a=yaw+turn,nx=p.x+Math.sin(a)*step,nz=p.z+Math.cos(a)*step;
        if(K.buildingAt(nx,nz,true))continue;
        const water=K.waterAt(nx,nz),road=water===null?null:K.roadAt(nx,nz);
        // A swimmer keeps following the water under a high bridge. A bird
        // approaching at road height can waddle onto the deck.
        const onDeck=(road?.bridge || road?.waterCrossing) && Math.abs(road.surfaceY-p.y)<=1.25;
        const wet=water!==null && !onDeck;
        const y=wet?water:K.walkHeightAt(nx,nz);
        if(Math.abs(y-p.y)>1.25)continue;
        bird.swimming=wet;bird.yaw=a;p.set(nx,y,nz);
        return;
      }
    }
    function remember(bird) {
      const last=bird.trail[bird.trail.length-1];
      if(!last || last.distanceToSquared(bird.position)>1)bird.trail.push(bird.position.clone());
    }
    function fly(bird,x,z,height,speed,dt,verticalSpeed=4) {
      const p=bird.position,dx=x-p.x,dz=z-p.z,d=Math.hypot(dx,dz),step=Math.min(d,speed*dt);
      if(d>.02) {
        const a=Math.atan2(dx,dz);
        for(const turn of [0,.7,-.7,1.25,-1.25]) {
          const yaw=a+turn,nx=p.x+Math.sin(yaw)*step,nz=p.z+Math.cos(yaw)*step;
          if(K.buildingAt(nx,nz,true))continue;
          p.x=nx;p.z=nz;bird.yaw=yaw;break;
        }
      }
      const floor=K.waterAt(p.x,p.z)??K.walkHeightAt(p.x,p.z);
      const target=Math.max(height,floor+.22);
      p.y+=T.MathUtils.clamp(target-p.y,-dt*verticalSpeed,dt*verticalSpeed);
      bird.swimming=false;bird.flying=true;
    }
    function land(bird,dt,glide=false) {
      const p=bird.position,water=K.waterAt(p.x,p.z),road=water===null ? null : K.roadAt(p.x,p.z);
      const aboveDeck=(road?.bridge || road?.waterCrossing) && p.y>=road.surfaceY-.2;
      const wet=water!==null && !aboveDeck, floor=wet ? water : K.walkHeightAt(p.x,p.z);
      if(glide && p.y>floor+.32) {
        fly(bird,p.x+Math.sin(bird.yaw),p.z+Math.cos(bird.yaw),floor,3.2,dt,6);
        return false;
      }
      p.y=Math.max(floor,p.y-4*dt);
      if(p.y>floor+.015)return false;
      p.y=floor;bird.flying=false;bird.swimming=wet;return true;
    }
    const bill=new T.Vector3(),bodyCenter=new T.Vector3(),head=new T.Vector3(),oldPosition=new T.Vector3(),incoming=new T.Vector3();
    function billTip(bird) {
      // Use the same scale, lean and hop as the rendered body.
      const c=Math.cos(bird.pitch),s=Math.sin(bird.pitch);
      const forward=c*bird.billTip.z+s*bird.billTip.y;
      const y=c*bird.billTip.y-s*bird.billTip.z-(bird.swimming?bird.waterline:0);
      return bill.set(bird.position.x+Math.sin(bird.yaw)*forward,bird.position.y+bird.hop+y,
        bird.position.z+Math.cos(bird.yaw)*forward);
    }

    function recoilFrom(bird,v,outgoing,strike) {
      if(bird.mode==="patrol")bird.mode="return";
      if(!strike) { bird.attackPhase="approach";bird.pitch=0; }
      // Keep the outgoing velocity until feet, water drag or wingbeats take over.
      // Flight restarts sooner after a glancing bill strike than a full bumper hit.
      bird.velocity.copy(outgoing);
      bird.recoil={vehicle:v,age:0,duration:strike?.16:Math.min(.7,.23+outgoing.length()*.023),airborne:false};
    }

    function drift(bird,dt) {
      const p=bird.position,velocity=bird.velocity,kick=bird.recoil;
      dt*=kick.remaining ?? 1;
      kick.remaining=1;
      const slices=Math.max(1,Math.ceil(velocity.length()*dt/.22));
      const step=dt/slices;
      for(let i=0;i<slices;i++) {
        kick.age+=step;
        const x=p.x+velocity.x*step,z=p.z+velocity.z*step;
        // Take small steps along the impulse so a wall can arrest the slide.
        if(K.buildingAt(x,z,true)) { velocity.x=0;velocity.z=0; }
        else { p.x=x;p.z=z; }
        const water=K.waterAt(p.x,p.z),road=water===null?null:K.roadAt(p.x,p.z);
        const deck=(road?.bridge || road?.waterCrossing) && p.y>=road.surfaceY-.25;
        const wet=water!==null && !deck, floor=wet?water:K.walkHeightAt(p.x,p.z);
        p.y=Math.max(floor,p.y+velocity.y*step);
        kick.airborne=p.y>floor+.025;
        bird.swimming=wet && !kick.airborne;
        if(!kick.airborne && velocity.y<=0)velocity.y=0;
        else velocity.y-=9.81*step;
        const drag=bird.swimming?4.5:kick.airborne?.32:2.5;
        const damping=Math.exp(-drag*step);
        velocity.x*=damping;velocity.z*=damping;
      }
      // The body tips while the momentum still carries it away from contact.
      bird.pitch=T.MathUtils.clamp(-velocity.y*.065,-.58,.58);
      if(bird.mode==="chase")remember(bird);
      if(kick.age>=kick.duration && (!kick.airborne || bird.flying)) {
        bird.recoil=null;bird.pitch=0;
      }
    }

    function bodyImpact(bird,v,belly,sweep) {
      // The torso can pass below a bus sill while the raised head meets its
      // bumper. Both probes follow the actual mesh dimensions and orientation.
      const c=Math.cos(bird.pitch),s=Math.sin(bird.pitch);
      const forward=c*bird.headCenter.z+s*bird.headCenter.y;
      head.set(belly.x+Math.sin(bird.yaw)*forward,
        belly.y+c*bird.headCenter.y-s*bird.headCenter.z-.35*bird.scale,
        belly.z+Math.cos(bird.yaw)*forward);
      return K.vehicles.birdImpact(v,head,bird.massKg,bird.velocity,.083*bird.scale,sweep) ||
        K.vehicles.birdImpact(v,belly,bird.massKg,bird.velocity,bird.bodyRadius,sweep);
    }

    function bump(bird,v,outgoing) {
      // Either body can take the last step into contact. Attribute a road hit only
      // when the driver's chassis is actually travelling into the struck surface.
      const driver=K.ambient?.remoteDriver(v);
      if((v===K.vehicles.active || driver) && bird.recoil?.vehicle!==v) {
        const dx=outgoing.x-bird.velocity.x,dy=outgoing.y-bird.velocity.y,dz=outgoing.z-bird.velocity.z;
        const vx=v.impact?.vx ?? Math.sin(v.yaw)*v.speed+(v.recoil?.vx || 0);
        const vz=v.impact?.vz ?? Math.cos(v.yaw)*v.speed+(v.recoil?.vz || 0);
        const normalSpeed=(vx*dx+vz*dz)/Math.hypot(dx,dy,dz);
        if(normalSpeed>.25)bird.onHit(Math.max(4,Math.min(38,Math.round(normalSpeed*3.6*.65))),driver);
      }
      recoilFrom(bird,v,outgoing,false);
    }

    function sweptBirdContact(bird,start,height) {
      const p=bird.position,dx=p.x-start.x,dy=p.y-start.y,dz=p.z-start.z;
      const endHeight=bird.hop+.35*bird.scale-(bird.swimming?bird.waterline:0);
      const distance=Math.hypot(dx,dy+endHeight-height,dz);
      if(distance<.001)return;
      const slices=Math.ceil(distance/.17);
      for(const v of K.vehicles.fleet) {
        if(!v.mesh.visible || !v.hp)continue;
        const radius=Math.hypot(v.spec.width,v.spec.length)/2+bird.bodyRadius;
        if(Math.abs(v.x-(start.x+p.x)/2)>radius+Math.abs(dx)/2 ||
           Math.abs(v.z-(start.z+p.z)/2)>radius+Math.abs(dz)/2)continue;
        // Both a walking bird and one sent skidding can run into a parked car.
        for(let i=1;i<=slices;i++) {
          const t=i/slices;
          bodyCenter.set(start.x+t*dx,start.y+height+t*(dy+endHeight-height),start.z+t*dz);
          const outgoing=bodyImpact(bird,v,bodyCenter);
          if(!outgoing)continue;
          if(bird.mode==="patrol")bird.trail.push(start.clone());
          p.set(bodyCenter.x,start.y+t*dy,bodyCenter.z);
          bump(bird,v,outgoing);
          return;
        }
      }
    }

    function recover(bird,v,hit) {
      const p=bird.position;
      let angle=bird.yaw;
      if(hit) {
        // Leave the struck face along an outward, glancing course. The exit point
        // stays in the world even if the driver accelerates or changes direction.
        if(v) {
          const s=Math.sin(v.yaw),c=Math.cos(v.yaw),dx=p.x-v.x,dz=p.z-v.z;
          const side=dx*c-dz*s,along=dx*s+dz*c;
          angle=v.yaw+(Math.abs(side)/v.spec.width>Math.abs(along)/v.spec.length
            ? Math.sign(side)*Math.PI/2 : along<0?Math.PI:0);
        } else angle=Math.atan2(p.x-opponentPos(bird.district).x,p.z-opponentPos(bird.district).z);
        angle+=.5*Math.cos(bird.approachAngle);
      }
      const distance=bird.flying?6.5:2.5;
      bird.course.set(p.x+Math.sin(angle)*distance,p.y+(bird.flying?2.3:0),p.z+Math.cos(angle)*distance);
      bird.attackPhase="recover";bird.phaseTime=0;
    }

    function runOut(bird,dt) {
      const p=bird.position,q=bird.course;
      bird.phaseTime+=dt;
      // Recoil first, then turn the body towards the exit course.
      const yaw=bird.yaw;
      bird.pitch=bird.flying?-.22:-.12;
      bird.hop=Math.max(0,bird.hop-1.6*dt);
      if(bird.flying)fly(bird,q.x,q.z,q.y,12.5,dt,6);
      else move(bird,q.x,q.z,5,dt);
      const turn=Math.atan2(Math.sin(bird.yaw-yaw),Math.cos(bird.yaw-yaw));
      bird.yaw=yaw+T.MathUtils.clamp(turn,-dt*10,dt*10);
      if(Math.hypot(p.x-q.x,p.z-q.z)<.14 || bird.phaseTime>1.05) {
        bird.attackPhase="approach";bird.pitch=0;
      }
    }

    function rush(bird,v,dt) {
      const p=bird.position,q=bird.course;
      // Sweep in short steps so the bill cannot tunnel through a door at low FPS.
      const slices=Math.max(1,Math.ceil(bird.runSpeed*dt/.13));
      for(let i=0;i<slices;i++) {
        const gap=Math.hypot(q.x-p.x,q.z-p.z);
        const step=dt/slices;
        bird.phaseTime+=step;
        incoming.set(p.x,p.y+bird.hop,p.z);
        if(bird.flying) {
          bird.pitch=T.MathUtils.clamp(Math.atan2(p.y-q.y,Math.max(.3,gap)),.03,.55);
          const height=p.y+(q.y-p.y)*Math.min(1,bird.runSpeed*step/Math.max(.02,gap));
          fly(bird,q.x,q.z,height,bird.runSpeed,step,12);
        } else {
          bird.pitch=v && bird.kind==="young"?-.08:.17;
          if(v && bird.kind==="young")bird.hop=Math.min(.24,bird.hop+step*1.4);
          move(bird,q.x,q.z,bird.runSpeed,step);
        }
        const tip=billTip(bird);
        let hit=false;
        if(v) {
          incoming.set((p.x-incoming.x)/step,(p.y+bird.hop-incoming.y)/step,(p.z-incoming.z)/step);
          const outgoing=K.vehicles.birdImpact(v,tip,bird.massKg,incoming,.085);
          if(outgoing) {
            K.vehicles.hitBody(v,tip,bird.kind==="young"?2:5,.085);
            if(bird.mode==="chase")recover(bird,v,true);
            recoilFrom(bird,v,outgoing,true);
            return;
          }
        } else {
          const player=opponentPos(bird.district);
          hit=Math.hypot(tip.x-player.x,tip.z-player.z)<.34 && tip.y>player.y+.01 &&
            tip.y<player.y+1.8 && !K.buildingAt((tip.x+player.x)/2,(tip.z+player.z)/2,true);
          if(hit)K.ambient.hurt(bird.district.focus,bird.kind==="young"?8:15);
        }
        if(bird.mode!=="chase")return;
        if(hit || gap<=.15 || bird.phaseTime>1.65) { recover(bird,v,hit);return; }
      }
    }

    // Horizontal speeds in m/s. A full-speed shuttle can pull away from the
    // flock but a bird already ahead of it can still make a short diving pass.
    const flightChaseSpeed=13, diveSpeed=18;
    function attack(bird,v,dt) {
      const target=v || opponentPos(bird.district),p=bird.position;
      if(bird.attackTarget!==target) {
        bird.attackTarget=target;bird.attackPhase="approach";bird.pitch=0;bird.hop=0;
      }
      if(bird.attackPhase==="recover") { runOut(bird,dt);return; }
      if(bird.attackPhase==="rush") { rush(bird,v,dt);return; }

      const dx=p.x-target.x,dz=p.z-target.z;
      const flight=v && bird.kind!=="young" && (Math.abs(v.speed)>5 || bird.flying && Math.abs(v.speed)>2);
      if(bird.flying && !flight) {
        // Set down beyond the last pass before running at a stopped car or a driver on foot.
        land(bird,dt,true);
        return;
      }
      let x,z,aimX=target.x,aimZ=target.z,aimY=target.y;
      if(v) {
        const s=Math.sin(v.yaw),c=Math.cos(v.yaw),localX=dx*c-dz*s,localZ=dx*s+dz*c;
        // Stage outside the near flank; disperse the flock along the length of the body.
        const sign=Math.sign(localX) || Math.sign(Math.cos(bird.approachAngle));
        const side=sign*(v.spec.width/2+(flight?4.4:2.25));
        const along=.40*v.spec.length*Math.cos(bird.approachAngle);
        // Go round the nose/tail on the way out if the car has just clipped us.
        const clearAlong=Math.abs(localX)<v.spec.width/2+.45 && Math.abs(localZ)>v.spec.length/2-.45
          ? Math.sign(localZ)*(v.spec.length/2+.45):along;
        const lead=flight?v.speed*.30:0;
        x=v.x+c*side+s*(clearAlong+lead);z=v.z-s*side+c*(clearAlong+lead);
        const panel=sign*(v.spec.width*.40);
        aimX=v.x+c*panel+s*along;aimZ=v.z-s*panel+c*along;
        aimY=v.mesh.position.y+Math.max(.92,v.spec.height*.52)-bird.billTip.y;
      } else {
        const angle=bird.approachAngle,here=Math.atan2(dx,dz);
        const arc=Math.atan2(Math.sin(angle-here),Math.cos(angle-here));
        const radius=2.05+.45*Math.cos(angle);
        const toward=here+T.MathUtils.clamp(arc,-.65,.65);
        x=target.x+radius*Math.sin(toward);z=target.z+radius*Math.cos(toward);
        // The next arc waypoint may be close on the inside of a tight turn.
        if(Math.abs(arc)>.70) {
          move(bird,x,z,5.9,dt);
          return;
        }
      }

      bird.pitch=0;
      const gap=Math.hypot(x-p.x,z-p.z);
      if(flight) {
        fly(bird,x,z,aimY+1.8+.5*Math.cos(bird.approachAngle),flightChaseSpeed,dt,6.5);
      } else move(bird,x,z,bird.swimming?5.1:5.9,dt);
      if(gap>(flight?1.2:.38) || flight && p.y<aimY+.8)return;

      bird.runSpeed=flight?diveSpeed:7.6;
      if(v) {
        // Intercept the current velocity once. A driver can turn or accelerate
        // out of this pass; no part of the charge is parented to the vehicle.
        const vx=Math.sin(v.yaw)*v.speed,vz=Math.cos(v.yaw)*v.speed;
        const rx=aimX-p.x,rz=aimZ-p.z,along=rx*vx+rz*vz;
        const distanceSq=rx*rx+rz*rz;
        const discriminant=along*along+(bird.runSpeed**2-v.speed**2)*distanceSq;
        const closing=discriminant>=0 ? Math.sqrt(discriminant)-along : 0;
        // An oncoming car can reach the bill even when it is faster than a dive.
        // A receding car with no intercept leaves the bird aiming at its old panel.
        const t=closing>.001 ? Math.min(1.35,distanceSq/closing) : 0;
        aimX+=vx*t;aimZ+=vz*t;
      }
      bird.course.set(aimX,aimY,aimZ);
      bird.attackPhase="rush";bird.phaseTime=0;
    }

    function advance(bird,dt) {
      const p=bird.position;
      bird.flinch=Math.max(0,bird.flinch-dt);
      if(bird.recoil) { drift(bird,dt);return; }
      if(bird.mode==="patrol") { patrol(bird,dt);return; }
      if(bird.mode==="rest") {
        if(bird.flying)land(bird,dt);
        bird.rest-=dt;
        if(bird.rest<=0) { bird.hp=bird.maxHp;bird.mode="return"; }
        return;
      }
      if(bird.mode==="return") {
        const previous=bird.trail[bird.trail.length-1];
        if(previous && Math.hypot(p.x-previous.x,p.z-previous.z)>.12) {
          if(bird.flying)fly(bird,previous.x,previous.z,previous.y,10,dt);
          else move(bird,previous.x,previous.z,4.2,dt);
        } else if(previous) {
          bird.trail.pop();
        } else {
          if(bird.flying && !land(bird,dt))return;
          bird.mode="patrol";bird.hp=bird.maxHp;patrol(bird,0);
        }
        return;
      }
      if(bird.flinch>0)return;
      const car=opponentCar(bird.district);
      attack(bird,car?.hp?car:null,dt);
      remember(bird);
    }

    const hipPoint=new T.Vector3();
    const soleContacts=[[-.019,-.029],[.019,-.029],[0,.021],[-.079,.124],[.077,.124],[.005,.155]];
    function soleHeight(x,z) {
      return K.walkHeightAt(x,z)+K.pondMarkingLiftAt(x,z);
    }
    function poseLegs(bird,cycleLength,airborne) {
      const {scale,yaw,position:p}=bird,dx=Math.sin(yaw),dz=Math.cos(yaw);
      // A running bird spends less of each cycle on the ground. During stance
      // the foot travels backwards in body space exactly as fast as the hips advance.
      const stance=Math.min(.56,.26*scale/cycleLength);
      for(const {side,heel,hock,hip} of bird.legs) {
        const phase=(bird.stride+(side<0?0:.5))%1;
        hip.position.set(side*.093,.245,-.048).applyMatrix4(pose.matrix);
        let pitch;
        if(airborne || bird.swimming || bird.mode==="rest") {
          const paddle=bird.swimming?Math.sin(time*5+bird.phase+side*Math.PI/2):0;
          heel.position.set(side*.105,.215+.034*paddle,-.255+.085*paddle).applyMatrix4(pose.matrix);
          hock.position.set(side*.10,.167,-.162).applyMatrix4(pose.matrix);
          pitch=bird.swimming?1.4-.7*paddle:2.74;
        } else {
          const swing=Math.max(0,(phase-stance)/(1-stance));
          const reach=stance*cycleLength*.5/scale;
          const ease=swing*swing*(3-2*swing);
          const forward=-.048+bird.gait*reach*(swing?2*ease-1:1-2*phase/stance);
          const lift=bird.gait*Math.sin(Math.PI*swing);
          const lateral=side*(.107+.013*lift);
          const x=p.x+(forward*dx+lateral*dz)*scale, z=p.z+(forward*dz-lateral*dx)*scale;
          const toeYaw=yaw+side*.11,tx=Math.sin(toeYaw),tz=Math.cos(toeYaw);
          const ground=K.walkHeightAt(x,z),toeLength=.155*scale;
          const toeGround=K.walkHeightAt(x+toeLength*tx,z+toeLength*tz);
          pitch=Math.atan2(ground-toeGround,toeLength)+.68*lift*(1-1.7*swing);
          const sin=Math.sin(pitch),cos=Math.cos(pitch);
          let floor=Math.max(ground,toeGround+sin*toeLength);
          // At touchdown the heel, palm and three separate toe tips can
          // straddle asphalt, a raised stripe, or the edge of the sidewalk.
          if(lift<.55)for(const [sx,sz] of soleContacts) {
            const along=scale*(cos*sz+sin*.004),across=scale*sx;
            const y=soleHeight(x+tx*along+tz*across,z+tz*along-tx*across);
            floor=Math.max(floor,y+scale*sz*sin);
          }
          heel.position.set(x,floor+bird.hop+.107*scale*lift,z);
          // Solve the two segments in the bird's sagittal plane. The hock
          // folds towards the tail as the airborne foot is drawn forwards.
          hipPoint.subVectors(hip.position,heel.position);
          const along=hipPoint.x*dx+hipPoint.z*dz,up=hipPoint.y;
          const distance=Math.max(.001,Math.hypot(along,up));
          const t=T.MathUtils.clamp((distance*distance+scale*scale*(.144**2-.154**2))/(2*distance*distance),0,1);
          const bend=Math.sqrt(Math.max(0,(.144*scale)**2-(t*distance)**2))/distance;
          hock.position.copy(heel.position).addScaledVector(hipPoint,t);
          hock.position.x-=dx*bend*up;hock.position.z-=dz*bend*up;hock.position.y+=bend*along;
        }
        heel.rotation.set(pitch,yaw+side*.11,0,"YXZ");
        hock.rotation.y=hip.rotation.y=yaw;
        heel.scale.setScalar(scale);hock.scale.setScalar(scale);hip.scale.setScalar(scale);
      }
    }

    function animate(district,dt,draw,simulate,replica) {
      if(!draw && !simulate) {
        if(!replica)for(const bird of district.birds)patrol(bird,dt);
        return;
      }
      let wakeIndex=0,wingIndex=0;
      draw?.flockBox.makeEmpty();
      for(const bird of district.birds) {
        oldPosition.copy(bird.position);
        const height=bird.hop+.35*bird.scale-(bird.swimming?bird.waterline:0);
        const priorKick=bird.recoil;
        if(!replica)advance(bird,dt);
        if(!replica && dt && (!bird.recoil || bird.recoil===priorKick)) {
          if(!priorKick) {
            bird.velocity.subVectors(bird.position,oldPosition);
            bird.velocity.y+=bird.hop+.35*bird.scale-(bird.swimming?bird.waterline:0)-height;
            bird.velocity.divideScalar(dt);
          }
          sweptBirdContact(bird,oldPosition,height);
        }
        const {x,y:level,z}=bird.position,scale=bird.scale,yaw=bird.yaw;
        const travel=Math.hypot(x-oldPosition.x,z-oldPosition.z);
        const dx=Math.sin(yaw),dz=Math.cos(yaw),airborne=bird.flying || bird.recoil?.airborne;
        const stroll=!bird.swimming && !airborne;
        const moving=dt>0 && travel>.0001 && stroll && !bird.recoil && bird.mode!=="rest";
        const speed=moving?travel/dt:0,cycleLength=Math.max(.43*scale,speed/4.3);
        if(!replica) {
          bird.gait=T.MathUtils.clamp(bird.gait+(moving?9:-9)*dt,0,1);
          if(moving)bird.stride=(bird.stride+travel/cycleLength)%1;
        }
        if(!draw)continue;
        const {flockBox,flightWings,wake}=draw;
        const step=tau*bird.stride,attacking=bird.mode==="chase";
        const bob=attacking?0:bird.flying?.045*Math.sin(time*17+bird.phase):stroll?.012*bird.gait*Math.cos(2*step):-.004+.006*Math.sin(time*1.7+bird.phase);
        pose.position.set(x,level+bird.hop+bob*scale-(bird.swimming?bird.waterline:0)+bird.flinch*.36,z);
        flockBox.expandByPoint(pose.position);
        pose.rotation.set(bird.pitch-bird.flinch*1.7+(stroll && !attacking?.024*bird.gait*Math.cos(step):0),yaw,
          bird.mode==="rest"?1.25:stroll && !attacking?.066*bird.gait*Math.sin(step):0,"YXZ");
        pose.scale.setScalar(scale);pose.updateMatrix();bird.mesh.setMatrixAt(bird.index,pose.matrix);
        poseLegs(bird,cycleLength,airborne);
        if(airborne && bird.kind!=="young") {
          const gliding=attacking && bird.attackPhase==="rush";
          const flap=gliding?.07+.12*Math.sin(time*13+bird.phase):.13+.70*Math.sin(time*17+bird.phase);
          const wingY=pose.position.y+.38*scale;
          const wingX=pose.position.x,wingZ=pose.position.z;
          for(const side of [-1,1]) {
            pose.position.set(wingX+side*.12*scale*dz,wingY,wingZ-side*.12*scale*dx);
            pose.rotation.set(bird.pitch,yaw,side*flap,"YXZ");pose.scale.set(side*scale,scale,scale);
            pose.updateMatrix();flightWings.setMatrixAt(wingIndex++,pose.matrix);
          }
          pose.scale.setScalar(scale);
        } else if(bird.swimming) {
          pose.position.set(x,level+.018,z);pose.rotation.set(0,yaw,0);pose.updateMatrix();
          wake.setMatrixAt(wakeIndex++,pose.matrix);
        }
      }
      // Cull all the batches to their current extent, even when a flock leaves
      // the pond in pursuit. Allow room beyond the centres for wings and wakes.
      if(!draw)return;
      const {flockBox,flockSphere,bodies,flightWings,wake}=draw;
      flockBox.getBoundingSphere(flockSphere);flockSphere.radius+=2;
      for(const {mesh} of bodies.values())mesh.instanceMatrix.needsUpdate=true;
      flightWings.count=wingIndex;flightWings.visible=wingIndex>0;
      if(wingIndex)flightWings.instanceMatrix.needsUpdate=true;
      wake.count=wakeIndex;wake.instanceMatrix.needsUpdate=true;
    }
    // Actor state exists everywhere. Allocate rendering batches only when a
    // camera first visits, and detach distant rigs so their bones cost no draw or matrix updates.
    for(const bird of flock)patrol(bird,0);
    K.waterbirds={flock,crossing:crossingState,shouldYield,
      roomState:()=>[pond.anger,pond.focus,crossingStart,crossed,Number(armed),Number(crossingState.active)],
      applyRoomState(state) {
        [pond.anger,pond.focus,crossingStart,crossed]=state;
        armed=!!state[4];crossingState.active=!!state[5];
      },
      flockAlerts:()=>districts.filter(d=>d!==pond && d.anger>0).map(d=>[d.id,d.anger,d.focus]),
      applyFlockAlerts(rows) {
        for(const d of districts)if(d!==pond){d.anger=0;d.focus="";}
        for(const [id,anger,focus] of rows) {
          const d=districts[id];if(d && d!==pond){d.anger=anger;d.focus=focus;}
        }
      }};
    for(const bird of flock) {
      K.combat.registerTarget(bird);
      K.combat.registerTrafficPedestrian(bird);
    }
    function frame(dt) {
      time+=dt;
      const camera=K.camera.position,replica=K.net?.online && !K.net.isHost;
      if(!replica)advanceCrossing(dt);
      for(const district of districts) {
        if(!replica && district.anger>0) {
          const peer=opponent(district),p=opponentPos(district);
          district.anger-=dt;
          if(district.anger<=0 || (peer ? !peer.hp : K.combat.down || (district.focus && district.focus!==K.net?.id)) ||
             Math.hypot(p.x-district.x,p.z-district.z)>(opponentCar(district)?255:110))disperse(district);
        }
        const radius=district===pond?205:150;
        const distance=Math.hypot(camera.x-district.x,camera.z-district.z);
        const busy=district.birds.some(b=>b.mode!=="patrol" || b.recoil) || (district===pond && crossingState.active);
        const near=distance<radius || (busy && district.birds.some(b=>b.position.distanceToSquared(camera)<radius*radius));
        const remote=K.ambient?.nearPeer(district.x,district.z,radius);
        const justVisible=near && !district.draw?.rig.parent;
        if(near) {
          district.draw??=buildRig(district);
          if(justVisible)K.scene.add(district.draw.rig);
        } else if(district.draw?.rig.parent)K.scene.remove(district.draw.rig);
        district.elapsed+=dt;
        // Distant patrollers still visit their route stations, without ground IK
        // or per-vehicle sweeps. A guest visiting keeps local physics at full rate.
        const interval=busy || remote || distance<85 ? 0 : near ? .15 : .5;
        if(!justVisible && district.elapsed<interval)continue;
        animate(district,district.elapsed,near?district.draw:null,busy || near || remote,replica);
        district.elapsed=0;
      }
    }
    frame(0);K.onFrame(frame);
  });
})();
