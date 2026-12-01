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
    loft([[billZ-.024,billY+.005,.045,.030],[billZ+.028,billY-.008,.047,.025],
      [billZ+.078,billY-.023,.044,.014],[billZ+.115,billY-.027,.027,.008],[billZ+.121,billY-.026,.007,.004]],
      false,grey ? "#524738" : young ? "#bb9260" : "#d88c37",12);
    for (const side of [-1,1]) {
      oval(side*.067,crown-.060,headZ+.064,.010,.012,.012,"#282721");
      oval(side*.037,billY+.001,billZ+.035,.004,.004,.007,"#825631");
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position",new T.Float32BufferAttribute(position,3));
    geometry.setAttribute("color",new T.Float32BufferAttribute(colors,3));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    return geometry;
  }

  // One shank and splayed web. The ankle is the rotation origin for a walking step.
  function footGeometry() {
    const p=[], indices=[];
    const toes = [[-.013,-.02],[-.041,.004],[-.076,.084],[-.038,.066],[-.011,.111],
      [.011,.070],[.053,.094],[.047,.044],[.023,.002],[.011,-.020]];
    for(const h of [-.190,-.177])for(const [x,z] of toes) p.push(x,h,z);
    for (let k=0; k<toes.length; k++) {
      const next=(k+1)%toes.length, upper=toes.length;
      indices.push(k,next,k+upper,next,next+upper,k+upper);
    }
    const webCenter=p.length/3;
    p.push(0,-.164,.017);
    for(let k=0;k<toes.length;k++) {
      indices.push(k+toes.length,(k+1)%toes.length+toes.length,webCenter);
    }
    const first=p.length/3, sides=7;
    for (const [y,z,r] of [[-.182,.004,.014],[-.122,-.015,.014],[.019,.014,.019]]) {
      for (let j=0;j<sides;j++) p.push(r*Math.cos(tau*j/sides),y,z-r*Math.sin(tau*j/sides));
    }
    for(let k=0;k<2;k++)for(let j=0;j<sides;j++){
      const a=first+k*sides+j,b=first+k*sides+(j+1)%sides;
      indices.push(a,b,a+sides,b,b+sides,a+sides);
    }
    const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(p,3));g.setIndex(indices);
    g.computeVertexNormals();return g;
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
    const flock=[];
    function add(kind,path,scale,station,offset,speed) {
      const i=flock.length, maxHp=kind==="young"?48:84;
      const bird={
        kind,path,scale,station,offset,speed,length:path.getLength(),phase:i*2.17,
        approachAngle:i*Math.PI*(3-Math.sqrt(5)),
        position:new T.Vector3(), yaw:0, swimming:path===ducks || path===geese, mode:"patrol", trail:[],
        radius:kind==="young"?.32:.45, maxHp, hp:maxHp, flinch:0, peck:0, cooldown:0, rest:0, approachTime:0,
        get hitHeight() { return scale*(this.swimming ? .18 : .42); },
        name:()=>kind==="duck"?I18N.L("오리","Duck"):kind==="young"?I18N.L("새끼 오리","Duckling"):I18N.L("거위","Goose"),
        onHit(amount) {
          bird.hp=Math.max(0,bird.hp-amount);
          bird.flinch=.28;
          bird.peck=0;
          alarm();
          if(!bird.hp) { bird.mode="rest";bird.rest=9; }
        }
      };
      flock.push(bird);
    }
    add("goose",walk,1.03,9.2,-.16,.63);add("grey",walk,.95,7.6,.14,.63);
    add("goose",walk,.91,6.2,.07,.63);
    // An adult waddles on the accessible bank beside the crossing.
    add("duck",bank,.81,0,0,.53);
    add("duck",ducks,.75,0,0,.35);add("young",ducks,.44,-1.05,-.36,.35);
    add("young",ducks,.42,-1.55,.32,.35);add("young",ducks,.40,-2.34,-.12,.35);
    add("goose",geese,.98,1.3,.08,.41);add("goose",geese,.92,-.7,-.55,.41);

    const rig=new T.Group();rig.name="pond-waterbirds";K.scene.add(rig);
    const bodyMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.89});
    function instances(name,geometry,material,count) {
      const mesh=new T.InstancedMesh(geometry,material,count);
      mesh.name=name;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      // Includes the patrol routes and the area the flock will defend.
      mesh.boundingSphere=new T.Sphere(new T.Vector3(116,K.hAt(97,206),239),100);
      rig.add(mesh);return mesh;
    }
    const bodies=new Map();
    for(const bird of flock) {
      if(!bodies.has(bird.kind)) {
        const mesh=instances("pond-"+bird.kind,plumage(bird.kind),bodyMaterial,flock.filter(b=>b.kind===bird.kind).length);
        mesh.castShadow=true;bodies.set(bird.kind,{mesh,next:0});
      }
      const batch=bodies.get(bird.kind);
      bird.mesh=batch.mesh;bird.index=batch.next++;
    }
    const feet=instances("pond-webbed-feet",footGeometry(),
      new T.MeshStandardMaterial({color:"#cc8038",roughness:.86,side:T.DoubleSide}),flock.length*2);
    const wake=instances("pond-duck-wakes",wakeGeometry(),
      new T.MeshBasicMaterial({color:"#d7e1d7",transparent:true,opacity:.34,depthWrite:false,side:T.DoubleSide}),flock.length);
    const sample=new T.Vector3(),direction=new T.Vector3(),pose=new T.Object3D();
    let time=0,elapsed=0,anger=0;

    function alarm() {
      if(!anger)K.toast?.(I18N.L("꽥! 연못의 오리 떼가 몰려옵니다!","Quack! The pond flock is coming!"));
      anger=18;
      for(const bird of flock) {
        if(bird.mode==="rest" || bird.mode==="chase")continue;
        if(!bird.trail.length)bird.trail.push(bird.position.clone());
        bird.mode="chase";
        bird.approachTime=0;
        bird.cooldown=.5+(bird.phase%1)*.6;
      }
    }

    function disperse() {
      anger=0;
      for(const bird of flock) {
        if(bird.mode==="chase") { bird.mode="return";bird.peck=0; }
      }
    }
    K.on("health",({down})=>{ if(down)disperse(); });

    function patrol(bird,dt) {
      // Freeze this station during a fight. On the way home, retrace the chase
      // and rejoin the exact water/foot route where this bird left it.
      bird.station=(bird.station+dt*bird.speed)%bird.length;
      const u=T.MathUtils.euclideanModulo(bird.station/bird.length,1);
      bird.path.getPointAt(u,sample);bird.path.getTangentAt(u,direction);
      const x=sample.x+direction.z*bird.offset,z=sample.z-direction.x*bird.offset;
      bird.swimming=bird.path===ducks || bird.path===geese;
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
    function advance(bird,dt) {
      const p=bird.position,player=K.player.pos;
      bird.flinch=Math.max(0,bird.flinch-dt);
      if(bird.mode==="patrol") { patrol(bird,dt);return; }
      if(bird.mode==="rest") {
        bird.rest-=dt;
        if(bird.rest<=0) { bird.hp=bird.maxHp;bird.mode="return"; }
        return;
      }
      if(bird.mode==="return") {
        const previous=bird.trail[bird.trail.length-1];
        if(previous && Math.hypot(p.x-previous.x,p.z-previous.z)>.12) {
          move(bird,previous.x,previous.z,4.2,dt);
        } else if(previous) {
          bird.trail.pop();
        } else {
          bird.mode="patrol";bird.hp=bird.maxHp;patrol(bird,0);
        }
        return;
      }
      if(bird.flinch>0)return;
      const dx=player.x-p.x,dz=player.z-p.z;
      const canPeck=Math.hypot(dx,dz)<1.35 && Math.abs(p.y-player.y)<1.25 &&
        !K.buildingAt(p.x+dx*.5,p.z+dz*.5,true);
      bird.cooldown=Math.max(0,bird.cooldown-dt);
      if(bird.peck>0) {
        const before=bird.peck;
        bird.peck=Math.max(0,before-dt);
        if(before>.19 && bird.peck<=.19 && canPeck)K.combat.takeDamage(bird.kind==="young"?8:15);
        return;
      }
      // Settle on separate sides before pecking. Otherwise the family stops at
      // the same first point that enters beak range on its way out of the pond.
      const radius=bird.kind==="young"?.76:.98, angle=bird.approachAngle;
      const x=player.x+radius*Math.sin(angle),z=player.z+radius*Math.cos(angle);
      const gap=Math.hypot(x-p.x,z-p.z);
      // A wall can block the preferred spot while the player is still in reach.
      bird.approachTime=canPeck && gap>=.24 ? bird.approachTime+dt : 0;
      if(canPeck && (gap<.24 || bird.approachTime>.9) && !bird.cooldown) {
        bird.yaw=Math.atan2(dx,dz);bird.peck=.43;bird.cooldown=1.35+(bird.phase%1)*.5;bird.approachTime=0;
        return;
      }
      if(gap>.14) {
        let toward=angle;
        if(canPeck) {
          // Round the player from this side, keeping the approach outside their feet.
          const here=Math.atan2(-dx,-dz),arc=Math.atan2(Math.sin(angle-here),Math.cos(angle-here));
          toward=here+Math.max(-.55,Math.min(.55,arc));
        }
        move(bird,player.x+radius*Math.sin(toward),player.z+radius*Math.cos(toward),bird.swimming?5.1:5.9,dt);
        const previous=bird.trail[bird.trail.length-1];
        if(previous.distanceToSquared(p)>1.0)bird.trail.push(p.clone());
      } else bird.yaw=Math.atan2(dx,dz);
    }

    function animate(dt) {
      if(anger>0) {
        const p=K.player.pos;
        anger-=dt;
        if(anger<=0 || K.combat.down || K.vehicles?.active || Math.hypot(p.x-116,p.z-239)>83)disperse();
      }
      let footIndex=0,wakeIndex=0;
      for(const bird of flock) {
        advance(bird,dt);
        const {x,y:level,z}=bird.position,scale=bird.scale,yaw=bird.yaw;
        const dx=Math.sin(yaw),dz=Math.cos(yaw),stroll=!bird.swimming;
        const step=time*(bird.mode==="patrol"?7.6:17)+bird.phase;
        const waterline=bird.kind==="young"?.258:.269;
        const bob=stroll?.008*Math.cos(2*step):-.004+.006*Math.sin(time*1.7+bird.phase);
        const lunge=bird.peck>0?Math.sin(Math.PI*(.43-bird.peck)/.43):0;
        const pitch=bird.peck>.24?-.28:.60*lunge;
        pose.position.set(x+dx*lunge*.23,level+(bob-(stroll?0:waterline))*scale+bird.flinch*.36,z+dz*lunge*.23);
        pose.rotation.set(pitch-bird.flinch*1.7+(stroll?.016*Math.cos(step):0),yaw,
          bird.mode==="rest"?1.25:stroll?.036*Math.sin(step):0,"YXZ");
        pose.scale.setScalar(scale);pose.updateMatrix();bird.mesh.setMatrixAt(bird.index,pose.matrix);
        if(stroll && bird.mode!=="rest") {
          for(const side of [-1,1]) {
            const stride=side*Math.sin(step),forward=.04*stride-.035;
            const footX=x+(.066*side*dz+forward*dx)*scale;
            const footZ=z+(-.066*side*dx+forward*dz)*scale;
            const pitch=stride*.35, heel=K.walkHeightAt(footX,footZ);
            const toe=K.walkHeightAt(footX+.10*scale*dx,footZ+.10*scale*dz);
            const surface=Math.max(heel,toe+Math.sin(pitch)*.10*scale);
            const lift=Math.max(0,side*Math.cos(step))*.036;
            pose.position.set(footX,surface+(.19*Math.cos(pitch)+lift+.015)*scale,footZ);
            pose.rotation.set(pitch,yaw,0,"YXZ");pose.updateMatrix();feet.setMatrixAt(footIndex++,pose.matrix);
          }
        } else if(!stroll) {
          pose.position.set(x,level+.018,z);pose.rotation.set(0,yaw,0);pose.updateMatrix();
          wake.setMatrixAt(wakeIndex++,pose.matrix);
        }
      }
      for(const {mesh} of bodies.values())mesh.instanceMatrix.needsUpdate=true;
      feet.count=footIndex;wake.count=wakeIndex;
      feet.instanceMatrix.needsUpdate=true;wake.instanceMatrix.needsUpdate=true;
    }
    animate(0);
    for(const bird of flock)K.combat.registerTarget(bird);
    K.onFrame(dt=>{
      const camera=K.camera.position,d=Math.hypot(camera.x-116,camera.z-239);
      const active=flock.some(b=>b.mode!=="patrol");
      if(!active && d>205)return;
      time+=dt;elapsed+=dt;
      if(!active && d>85 && elapsed<.15)return;
      animate(elapsed);elapsed=0;
    });
  });
})();
