/* 캠퍼스 외곽선에서 벽을 세우고, 반복 창호는 구역별로 같은 메시를 공유한다. 좌표 단위는 m. */
(function () {
  "use strict";
  const T = window.THREE;
  const compass = { N: 0, E: 90, S: 180, W: 270 };
  const paint = new Map();
  function color(value) {
    if (!paint.has(value)) paint.set(value, new T.Color(value));
    return paint.get(value);
  }
  function buffer() { return { pos: [], col: [], norm: [], uv: [], kind: [], idx: [] }; }
  function face(buf, points, tint, kind = 0) {
    const [a, b, c] = points;
    const bx = b[0]-a[0], by = b[1]-a[1], bz = b[2]-a[2];
    const cx = c[0]-a[0], cy = c[1]-a[1], cz = c[2]-a[2];
    const nx = by*cz-bz*cy, ny = bz*cx-bx*cz, nz = bx*cy-by*cx;
    const length = Math.hypot(nx, ny, nz);
    if (length < 1e-7) return;
    const start = buf.pos.length / 3, rgb = color(tint);
    const horizontal = Math.abs(ny) > length * .8;
    const wallLength = Math.hypot(nx,nz) || 1;
    for (const [x,y,z] of points) {
      buf.pos.push(x,y,z); buf.norm.push(nx/length,ny/length,nz/length); buf.col.push(rgb.r,rgb.g,rgb.b);
      buf.uv.push(horizontal ? x : (x*nz-z*nx)/wallLength, horizontal ? z : y); buf.kind.push(kind);
    }
    for (let i = 1; i < points.length-1; i++) buf.idx.push(start,start+i,start+i+1);
  }
  function geometry(buf) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(buf.pos,3));
    g.setAttribute("normal", new T.Float32BufferAttribute(buf.norm,3));
    g.setAttribute("color", new T.Float32BufferAttribute(buf.col,3));
    g.setAttribute("uv", new T.Float32BufferAttribute(buf.uv,2));
    g.setAttribute("surfaceKind", new T.Float32BufferAttribute(buf.kind,1));
    g.setIndex(buf.idx); g.computeBoundingSphere(); return g;
  }
  function glazing(shader, condition) {
    shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>", `if (${condition}) {
      vec3 reflected = inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      float sky = smoothstep(-.14,.44,reflected.y);
      vec3 env = mix(vec3(.09,.13,.12),vec3(.39,.57,.72),sky);
      float grazing = pow(1.-max(dot(normalize(vViewPosition),normal),0.),3.);
      outgoingLight = mix(outgoingLight,env,.23+.24*grazing);
    }
    #include <opaque_fragment>`);
  }
  function wallMaterial() {
    const mat = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: .86 });
    mat.onBeforeCompile = s => {
      s.vertexShader = "attribute float surfaceKind; varying float finish; varying vec2 metres;\n" + s.vertexShader;
      s.vertexShader = s.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\nfinish=surfaceKind; metres=uv;");
      s.fragmentShader = "varying float finish; varying vec2 metres;\n" + s.fragmentShader;
      s.fragmentShader = s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
        if (finish > 0.5 && finish < 3.5) {
          bool brick = finish < 1.5;
          vec2 tile = metres / (brick ? vec2(.255,.09) : (finish < 2.5 ? vec2(1.15,.66) : vec2(2.4,1.2)));
          vec2 aa = max(fwidth(tile), vec2(.001));
          if (brick) tile.x += .5 * mod(floor(tile.y),2.);
          vec2 cell=floor(tile);
          float variation=fract(sin(dot(mod(cell,235.), vec2(12.99,78.23)))*4375.9)-.5;
          diffuseColor.rgb *= 1. + variation*(brick ? .13 : .033)*(1.-smoothstep(.18,.9,max(aa.x,aa.y)));
          vec2 seam = abs(fract(tile+.5)-.5);
          vec2 coverage = 1.-smoothstep(vec2(0.), (brick ? vec2(.037,.075) : vec2(.008,.014)) + aa*.5, seam);
          float amount = max(coverage.x,coverage.y) * (1.-smoothstep(.18,.9,max(aa.x,aa.y)));
          diffuseColor.rgb *= 1. + amount * (brick ? .40 : -.22);
        } else if (finish > 4.5) {
          float angle=metres.x*81.;
          diffuseColor.rgb *= 1.+.085*cos(angle)*(1.-smoothstep(.3,2.8,fwidth(angle)));
        }`);
      glazing(s,"finish > 3.5 && finish < 4.5");
    };
    return mat;
  }
  // 창 한 칸의 단면. z=0인 벽에서 유리는 17cm 들어가고 창턱은 앞으로 돌출된다.
  const sashIndex = { pair: 0, transom: 1, single: 2, triple: 3 };
  function windowGeometry() {
    const b = buffer();
    const quad = (x0,y0,x1,y1,z,tint,glass=0) => face(b,[[x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z]],tint,glass);
    const ring = (x0,y0,x1,y1,z0,z1,tint) => {
      const outer=[[-.5,-.5], [.5,-.5], [.5,.5], [-.5,.5]];
      const inner=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
      for(let i=0;i<4;i++) {const j=(i+1)%4;face(b,[[...outer[i],z0],[...outer[j],z0],[...inner[j],z1],[...inner[i],z1]],tint);}
    };
    ring(-.485,-.475,.485,.475,.004,-.135,"#8d9291");
    // 유리 가장자리는 안쪽 창틀 뒤로 물려서 사선 시점에서도 틈이 보이지 않게 한다.
    quad(-.5,-.5,.5,.5,-.146,"#eff6fc",1);
    quad(-.008,-.48,.008,.48,-.12,"#879394",2);
    quad(-.008,-.48,.008,.48,-.12,"#879394",3);
    quad(-.485,.205,.485,.223,-.105,"#94a0a0",4);
    face(b,[[-.5,-.50,.10],[.5,-.50,.10],[.5,-.47,-.13],[-.5,-.47,-.13]],"#b0b3ae");
    return geometry(b);
  }
  function frame(a,b) {
    const dx=b[0]-a[0], dz=b[1]-a[1], len=Math.hypot(dx,dz);
    const nx=dz/len, nz=-dx/len, midX=(a[0]+b[0])/2, midZ=(a[1]+b[1])/2;
    return { len,nx,nz,midX,midZ,
      world(x,y,z) { return [midX + nz*x - nx*z, y, midZ - nx*x - nz*z]; },
      local(x,z) {return [(x-midX)*nz-(z-midZ)*nx,-(x-midX)*nx-(z-midZ)*nz];} };
  }
  function compactOutline(points) {
    const p = points.filter((a,i) => Math.hypot(a[0]-points[(i+1)%points.length][0],a[1]-points[(i+1)%points.length][1])>.02);
    for (let i=p.length-1;i>=0 && p.length>3;i--) {
      const a=p[(i+p.length-1)%p.length], b=p[i], c=p[(i+1)%p.length], dx=c[0]-a[0], dz=c[1]-a[1];
      if ((b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1])>=0 &&
          Math.abs((b[0]-a[0])*dz-(b[1]-a[1])*dx)<.09*Math.hypot(dx,dz)) p.splice(i,1);
    }
    return p;
  }
  function chooseFront(edges, direction) {
    const heading = compass[direction] ?? direction;
    if (!Number.isFinite(heading)) return edges.reduce((a,b) => b.len>a.len ? b:a);
    const angle=heading*Math.PI/180, sx=Math.sin(angle), sz=-Math.cos(angle);
    const facing=e=>e.nx*sx+e.nz*sz;
    const aligned=edges.filter(e=>facing(e)>.76);
    const candidates=aligned.length?aligned:edges;
    const outward=Math.max(...candidates.map(e=>e.midX*sx+e.midZ*sz));
    const score=e=>e.len*(.1+Math.max(0,facing(e))**3)/(1+Math.max(0,outward-e.midX*sx-e.midZ*sz)*.035);
    return candidates.reduce((a,b)=>score(b)>score(a)?b:a);
  }
  const formats = { // 유리 폭/베이, 창 하단/층고, 창 상단/층고, 마감
    brick:[.57,.24,.82,1], stone:[.62,.22,.82,2], panel:[.66,.21,.82,3],
    ribbon:[.94,.24,.79,3], glass:[.965,.075,.96,0], dorm:[.54,.25,.79,1],
    hall:[.50,.39,.84,2], utility:[.42,.50,.78,3] };
  const finishes = { paint:0, brick:1, stone:2, panel:3, glass:4, corrugated:5 };
  const survey = window.KAIST_REALISM || {};
  const profiles = Object.assign({},survey.annex,survey.east,survey.north,survey.west);
  function profile(b) { return profiles["osm:"+b.osm] || (b.in && (profiles[b.n] || profiles[b.d])); }
  function anonymous(b, area) {
    // 무명 부속동에는 지도의 층수 근거가 있을 때만 반복 창을 낸다.
    return { style:"utility", wall:"#bbb9ad", roof:"#93978f", trim:"#abada4", glass:"#748387",
      bay:4.4, plain:b.hs!=="levels" || area<95 };
  }
  window.KaistCampusFacades = function (K) {
    const groups=new Map(), signs=[], treads=[];
    const pavingAt=(x,z)=>K.roadAt?.(x,z)?.surfaceY ?? K.hAt(x,z);
    function walkHeightAt(x,z) {
      let y=pavingAt(x,z);
      for (const step of treads) {
        const dx=x-step.x, dz=z-step.z;
        if (Math.abs(dx*step.nz-dz*step.nx)<=step.halfWidth+1e-6 &&
            Math.abs(dx*step.nx+dz*step.nz)<=step.halfDepth+1e-6) y=Math.max(y,step.top);
      }
      return y;
    }
    // Open porticos occupy a map footprint, but only the piers block pedestrians.
    const passages=new WeakMap();
    function blocksWalk(b,x,z) {
      const passage=passages.get(b);
      if(!passage)return true;
      if(passage.sections?.some(ring=>{
        let inside=false;
        for(let i=0,j=ring.length-1;i<ring.length;j=i++){
          const a=ring[i],b=ring[j];
          if((a[1]>z)!==(b[1]>z) && x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
        }
        return inside;
      }))return true;
      const [u,v]=passage.local(x,z);
      return passage.piers.some(p=>Math.abs(u-p.x)<=p.w/2 && Math.abs(v-p.z)<=p.d/2);
    }
    function add(b,p,base,holes) {
      const shape=compactOutline(p);
      const area=Math.abs(shape.reduce((s,q,i)=>{const r=shape[(i+1)%shape.length];return s+q[0]*r[1]-r[0]*q[1];},0))/2;
      const spec=profile(b) || anonymous(b,area);
      const height=spec.height || (spec.floors && spec.floors!==b.fl ? spec.floors*(spec.style==="dorm"?3.1:3.7)+.7 : b.h) || 8;
      const floors=spec.floors || b.fl || Math.max(1,Math.round(height/3.8));
      const key=Math.floor(b.c[0]/165)+","+Math.floor(b.c[1]/165);
      if(!groups.has(key)) groups.set(key,{shell:buffer(),windows:[]});
      const {shell,windows}=groups.get(key), edges=shape.map((a,i)=>frame(a,shape[(i+1)%shape.length]));
      const front=chooseFront(edges,spec.front), polygon=shape.map(q=>front.local(...q));
      const inner=holes.map(compactOutline);
      // Some mapped buildings join two solid wings with a single-storey open colonnade.
      const sections=spec.wallSections?.(shape);
      if(spec.openPassage || sections)passages.set(b,{local:front.local,piers:[],sections});
      // DEM에는 지붕과 수목 높이가 일부 섞인다. 입면 둘레와 보행로 쪽 지표에 1층을 맞춘다.
      const grades=[];
      for(const e of edges) {
        const samples=Math.max(1,Math.ceil(e.len/6));
        for(let i=0;i<samples;i++){
          const [x,,z]=e.world(e.len*((i+.5)/samples-.5),0,-1);
          grades.push(K.hAt(x,z));
        }
      }
      grades.sort((a,b)=>a-b);
      const frontGrade=K.hAt(front.midX+front.nx,front.midZ+front.nz);
      const ground=Array.isArray(spec.anchor) ? pavingAt(...spec.anchor) :
        spec.anchor==="center" ? K.hAt(...b.c) : spec.anchor==="front" ? frontGrade :
        Math.max(grades[0],Math.min(frontGrade,grades[Math.floor(grades.length*.32)]));
      const world=(x,y,z)=>front.world(x,y+ground,z);
      const draw=(pts,c,finish)=>{
        const rgb=color(c);
        const glazed=c===spec.glass || (rgb.g>rgb.r*1.23 && rgb.b>rgb.r*1.22 && rgb.r<.39);
        const kind=finishes[finish] ?? (c===spec.glass ? 4 :
          c===spec.wall ? (finishes[spec.finish] ?? formats[spec.style]?.[3] ?? 0) :
          c===spec.roof || c===spec.trim ? 0 : glazed ? 4 : 0);
        face(shell,pts.map(v=>world(...v)),c,kind);
      };
      const ctx={ width:front.len, depth:Math.max(...polygon.map(q=>q[1])), height,floors,polygon,holes:inner.map(h=>h.map(q=>front.local(...q))),localPoint:front.local,
        groundAt(x,z) { const [wx,,wz]=world(x,0,z); return K.hAt(wx,wz)-ground; },
        groundOffset(x,z) { return K.hAt(x,z)-ground; },
        walkAt(x,z) { const [wx,,wz]=world(x,0,z); return pavingAt(wx,wz)-ground; },
        tread(x,z,width,depth,top,c,finish="stone") {
          const halfWidth=width/2, halfDepth=depth/2;
          // Use the lowest corner so the end of a broad landing still meets a sloping site.
          let bottom=Math.min(top,this.groundAt(x,z));
          for (const dx of [-halfWidth,halfWidth]) for (const dz of [-halfDepth,halfDepth])
            bottom=Math.min(bottom,this.groundAt(x+dx,z+dz));
          bottom-=.12;
          this.box(x,bottom,z,width,top-bottom,depth,c,finish);
          const [wx,y,wz]=world(x,top,z);
          treads.push({x:wx,z:wz,top:y,halfWidth,halfDepth,nx:front.nx,nz:front.nz});
        },
        face:draw,
        pier(x,y,z,w,h,d,c,finish) {
          passages.get(b).piers.push({x,z,w,d});
          this.box(x,y,z,w,h,d,c,finish);
        },
        box(x,y,z,w,h,d,c,finish) {
          if (w<=0||h<=0||d<=0) return;
          const a=x-w/2,b=x+w/2,l=z-d/2,r=z+d/2,t=y+h;
          draw([[a,y,l],[b,y,l],[b,t,l],[a,t,l]],c,finish); draw([[b,y,r],[a,y,r],[a,t,r],[b,t,r]],c,finish);
          draw([[b,y,l],[b,y,r],[b,t,r],[b,t,l]],c,finish); draw([[a,y,r],[a,y,l],[a,t,l],[a,t,r]],c,finish);
          draw([[a,t,l],[b,t,l],[b,t,r],[a,t,r]],c,finish); draw([[a,y,r],[b,y,r],[b,y,l],[a,y,l]],c,finish);
        },
        cylinder(x,y,z,r,h,c,sides=16) {
          let a=[x+r,z];
          for(let i=1;i<=sides;i++) { const ang=i*2*Math.PI/sides,b=[x+Math.cos(ang)*r,z+Math.sin(ang)*r];
            draw([[a[0],y,a[1]],[b[0],y,b[1]],[b[0],y+h,b[1]],[a[0],y+h,a[1]]],c);
            draw([[x,y+h,z],[a[0],y+h,a[1]],[b[0],y+h,b[1]]],c); a=b; }
        },
        sign(text,x,y,z,maxWidth,h,colors={},normal=[0,-1]) {if(text && h>0 && maxWidth>0) signs.push({text,world,x,y,z,maxWidth,h,colors,normal});} };
      if (!spec.custom) {
        const format=formats[spec.style] || formats.stone;
        const kind=finishes[spec.finish] ?? format[3];
        const wall=spec.wall||"#c7c4b8",trim=spec.trim||wall,roof=spec.roof||"#838b87", glass=spec.glass||"#60838b";
        const cap=Math.min(.35,height*.035), story=(height-cap)/floors;
        const courtyardEdges=inner.flatMap(h=>h.map((a,i)=>frame(a,h[(i+1)%h.length])));
        const outerEdges=sections?sections.flatMap(ring=>ring.map((a,i)=>frame(a,ring[(i+1)%ring.length]))):edges;
        for(const e of outerEdges.concat(courtyardEdges)) {
          const {len}=e, left=-len/2,right=len/2;
          const rect=(a,b,y,t,c,k=0,z=0)=>{ if(b>a+.002 && t>y+.002) face(shell,[e.world(a,y,z),e.world(b,y,z),e.world(b,t,z),e.world(a,t,z)],c,k); };
          rect(left,right,base,ground,trim);
          const dir=Math.abs(e.nx)>Math.abs(e.nz)?(e.nx>0?"E":"W"):(e.nz>0?"S":"N");
          const opening=Object.assign({},spec.openings,spec.elevations?.[dir],e===front && spec.elevations?.front);
          if (spec.plain || opening.blank || len<1.55 || (spec.blank||[]).includes(dir)) rect(left,right,ground,ground+height-cap,wall,kind);
          else {
            const bays=Math.max(1,Math.round(len/(opening.bay || spec.bay || 3.4))), bay=len/bays;
            const widthRatio=opening.width ?? format[0], lin=opening.sill ?? format[1], head=opening.head ?? format[2];
            const sash=sashIndex[opening.sash] ?? sashIndex.pair;
            for(let f=0;f<floors;f++) {
              const y=ground+f*story, sill=y+lin*story, lintel=y+head*story;
              rect(left,right,y,sill,wall,kind); rect(left,right,lintel,y+story,wall,kind);
              let last=left;
              for(let j=0;j<bays;j++) {
                const x=left+bay*(j+.5),w=bay*widthRatio;
                rect(last,x-w/2,sill,lintel,wall,kind); last=x+w/2;
                const [wx,wy,wz]=e.world(x,(sill+lintel)/2,0);
                windows.push([wx,wy,wz,e.nx,e.nz,w,lintel-sill,glass,1-.10*((j+f*7)%5)/4,sash]);
              }
              rect(last,right,sill,lintel,wall,kind);
            }
          }
          rect(left,right,ground+height-cap,ground+height,trim);
        }
        const ringVectors=ring=>ring.map(q=>new T.Vector2(...q));
        for(const ring of sections || [shape]){
          const voids=sections?[]:inner,points=ring.concat(...voids);
          for(const tri of T.ShapeUtils.triangulateShape(ringVectors(ring),voids.map(ringVectors)))
            face(shell,tri.slice().reverse().map(i=>[points[i][0],ground+height,points[i][1]]),roof);
        }
      }
      if(spec.custom && spec.skirt!==false && ground-base>.55) {
        for(const e of edges) face(shell,[e.world(-e.len/2,base,0),e.world(e.len/2,base,0),e.world(e.len/2,ground,0),e.world(-e.len/2,ground,0)],spec.wall||"#999991");
      }
      if(spec.detail) spec.detail(ctx);
      return ground+height;
    }
    function finish() {
      const meshes=[], solid=wallMaterial(), sharedWindow=windowGeometry();
      const glassMat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.48,metalness:.1});
      glassMat.onBeforeCompile=s=>{
        s.vertexShader="attribute float surfaceKind; attribute float sash; varying float pane;\n"+s.vertexShader;
        s.fragmentShader="varying float pane;\n"+s.fragmentShader;
        glazing(s,"pane > .5");
        // 인스턴스별 창짝 분할. 쓰지 않는 창살은 한 점으로 축소한다.
        s.vertexShader=s.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
          if (surfaceKind == 2.) {
            if (sash == 2.) transformed=vec3(0.);
            if (sash == 3.) transformed.x-=1./6.;
          } else if (surfaceKind == 3.) {
            if (sash == 3.) transformed.x+=1./6.; else transformed=vec3(0.);
          } else if (surfaceKind == 4. && sash != 1.) transformed=vec3(0.);
        `);
        s.vertexShader=s.vertexShader.replace("#include <color_vertex>",`#include <color_vertex>
          pane=float(surfaceKind == 1.);
          #ifdef USE_INSTANCING_COLOR
            vColor.xyz = color.xyz * mix(vec3(1.), instanceColor.xyz, pane);
          #endif`);
      };
      for(const [key,chunk] of groups) {
        const mesh=new T.Mesh(geometry(chunk.shell),solid);
        mesh.name="campus-walls-"+key;mesh.receiveShadow=true;mesh.castShadow=K.renderer.shadowMap.enabled;meshes.push(mesh);
        if(!chunk.windows.length) continue;
        const windowFrame=sharedWindow.clone(), sashes=new Uint8Array(chunk.windows.length);
        windowFrame.setAttribute("sash",new T.InstancedBufferAttribute(sashes,1));
        const panes=new T.InstancedMesh(windowFrame,glassMat,chunk.windows.length), m=new T.Matrix4(), c=new T.Color();
        chunk.windows.forEach(([x,y,z,nx,nz,w,h,glass,shade,sash],i)=>{
          sashes[i]=sash;
          m.set(nz*w,0,nx,x, 0,h,0,y, -nx*w,0,nz,z, 0,0,0,1); panes.setMatrixAt(i,m);
          panes.setColorAt(i,c.copy(color(glass)).multiplyScalar(shade));
        });
        panes.name="campus-windows-"+key;panes.receiveShadow=true;panes.computeBoundingSphere();meshes.push(panes);
      }
      drawSigns(meshes,signs);K.scene.add(...meshes);groups.clear();signs.length=0;
      return meshes;
    }
    return { floors:b=>profile(b)?.floors || b.fl, footprint:b=>profile(b)?.footprint, applies:b=>b.in || Boolean(profiles["osm:"+b.osm]), add,finish,walkHeightAt,blocksWalk };
  };
  // 글자는 실제 글꼴 너비로 패킹하고 같은 비율로 월드에 배치한다.
  function drawSigns(meshes,signs) {
    const size=1024, font='600 42px "Apple SD Gothic Neo","Malgun Gothic",sans-serif';
    let atlas,pen,buf,x,y;
    function reset() {
      atlas=document.createElement("canvas");atlas.width=atlas.height=size;pen=atlas.getContext("2d");
      pen.font=font;pen.textBaseline="middle";buf=buffer();x=2;y=2;
    }
    function flush() {
      if(!buf.idx.length) return;
      const map=new T.CanvasTexture(atlas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
      const mesh=new T.Mesh(geometry(buf),new T.MeshBasicMaterial({map, side:T.DoubleSide,alphaTest:.3}));
      mesh.name="campus-signs";meshes.push(mesh);
    }
    reset();
    for(const s of signs) {
      const w=Math.ceil(pen.measureText(s.text).width)+12,h=56;
      if(w>size-4) continue;
      if(x+w>size-2){x=2;y+=h+4;}
      if(y+h>size-2){flush();reset();}
      if(s.colors.paper!==null){pen.fillStyle=s.colors.paper || "#253538";pen.fillRect(x,y,w,h);}
      pen.fillStyle=s.colors.ink || "#f9f8ed";pen.fillText(s.text,x+6,y+h/2);
      const scale=Math.min(s.maxWidth/w,s.h/h), half=w*scale/2, b=s.y-h*scale/2,t=s.y+h*scale/2;
      const [nx,nz]=s.normal;
      face(buf,[[-half,b],[half,b],[half,t],[-half,t]].map(([u,v])=>
        s.world(s.x-u*nz+.008*nx,v,s.z+u*nx+.008*nz)),"#fff");
      buf.uv.splice(-8,8,x/size,1-(y+h)/size,(x+w)/size,1-(y+h)/size,(x+w)/size,1-y/size,x/size,1-y/size);
      x+=w+4;
    }
    flush();
  }
})();
