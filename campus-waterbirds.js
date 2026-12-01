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
    const geese=track([[104.1,261.7],[104.7,256.8],[108.2,254.3],[110.8,257.6],[111.2,263.8],
      [106.7,269.6],[100.6,272.2],[99.0,269.5]]);
    const flock=[];
    function add(kind,path,scale,station,offset,speed) {
      flock.push({kind,path,scale,station,offset,speed,length:path.getLength(),phase:flock.length*2.17});
    }
    add("goose",walk,1.03,9.2,-.16,.63);add("grey",walk,.95,7.6,.14,.63);
    add("goose",walk,.91,6.2,.07,.63);
    add("duck",ducks,.75,0,0,.35);add("young",ducks,.44,-1.05,-.36,.35);
    add("young",ducks,.42,-1.55,.32,.35);add("young",ducks,.40,-2.34,-.12,.35);
    add("goose",geese,.98,1.3,.08,.41);add("goose",geese,.92,-.7,-.55,.41);

    const rig=new T.Group();rig.name="pond-waterbirds";K.scene.add(rig);
    const bodyMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.89});
    function instances(name,geometry,material,count) {
      const mesh=new T.InstancedMesh(geometry,material,count);
      mesh.name=name;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      // The whole route stays inside this bound as the instance matrices advance.
      mesh.boundingSphere=new T.Sphere(new T.Vector3(116,K.hAt(97,206),239),60);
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
    const walkers=flock.filter(b=>b.path===walk);
    const feet=instances("pond-webbed-feet",footGeometry(),
      new T.MeshStandardMaterial({color:"#cc8038",roughness:.86,side:T.DoubleSide}),walkers.length*2);
    const wake=instances("pond-duck-wakes",wakeGeometry(),
      new T.MeshBasicMaterial({color:"#d7e1d7",transparent:true,opacity:.34,depthWrite:false,side:T.DoubleSide}),flock.length-walkers.length);
    const pos=new T.Vector3(),direction=new T.Vector3(),pose=new T.Object3D();
    let time=0,elapsed=0;
    function animate() {
      let footIndex=0,wakeIndex=0;
      for(const bird of flock) {
        const stroll=bird.path===walk;
        const arc=time*bird.speed + .44*Math.sin(time*.12);
        const u=T.MathUtils.euclideanModulo((bird.station+arc)/bird.length,1);
        bird.path.getPointAt(u,pos);bird.path.getTangentAt(u,direction);
        const x=pos.x+direction.z*bird.offset,z=pos.z-direction.x*bird.offset;
        const yaw=Math.atan2(direction.x,direction.z);
        const level=stroll?K.walkHeightAt(x,z):K.waterAt(x,z);
        const scale=level===null?0:bird.scale;
        const step=time*7.6+bird.phase;
        const waterline=bird.kind==="young"?.258:.269;
        const bob=stroll?.008*Math.cos(2*step):-.004+.006*Math.sin(time*1.7+bird.phase);
        pose.position.set(x,(level??0)+(bob-(stroll?0:waterline))*scale,z);
        pose.rotation.set(stroll?.016*Math.cos(step):0,yaw,stroll?.036*Math.sin(step):0,"YXZ");
        pose.scale.setScalar(scale);pose.updateMatrix();bird.mesh.setMatrixAt(bird.index,pose.matrix);
        if(stroll) {
          for(const side of [-1,1]) {
            const stride=side*Math.sin(step),forward=.04*stride-.035;
            const footX=x+(.066*side*direction.z+forward*direction.x)*scale;
            const footZ=z+(-.066*side*direction.x+forward*direction.z)*scale;
            const pitch=stride*.35, heel=K.walkHeightAt(footX,footZ);
            const toe=K.walkHeightAt(footX+.10*scale*direction.x,footZ+.10*scale*direction.z);
            const surface=Math.max(heel,toe+Math.sin(pitch)*.10*scale);
            const lift=Math.max(0,side*Math.cos(step))*.036;
            pose.position.set(footX,surface+(.19*Math.cos(pitch)+lift+.015)*scale,footZ);
            pose.rotation.set(pitch,yaw,0,"YXZ");pose.updateMatrix();feet.setMatrixAt(footIndex++,pose.matrix);
          }
        } else {
          pose.position.set(x,(level??0)+.018,z);pose.rotation.set(0,yaw,0);pose.updateMatrix();
          wake.setMatrixAt(wakeIndex++,pose.matrix);
        }
      }
      for(const {mesh} of bodies.values())mesh.instanceMatrix.needsUpdate=true;
      feet.instanceMatrix.needsUpdate=true;wake.instanceMatrix.needsUpdate=true;
    }
    animate();
    K.onFrame(dt=>{
      const camera=K.camera.position;
      const d=Math.hypot(camera.x-116,camera.z-239);
      if(d>205)return;
      time+=dt;elapsed+=dt;
      if(d>85 && elapsed<.15)return;
      elapsed=0;animate();
    });
  });
})();
