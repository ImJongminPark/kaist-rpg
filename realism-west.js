// West campus. Local coordinates are metres in the selected facade's frame.
(() => {
  'use strict';
  const allSides = ['N', 'E', 'S', 'W'];
  const limestone = '#e5e2d7';
  const charcoal = '#444b51';
  const glazing = '#526975';

  function bounds(polygon) {
    const xs = polygon.map(p => p[0]), zs = polygon.map(p => p[1]);
    const left = Math.min(...xs), right = Math.max(...xs);
    const near = Math.min(...zs), far = Math.max(...zs);
    return { left, right, near, far, x: (left + right) / 2, z: (near + far) / 2 };
  }

  // Draw along the original outline, including indentations in the housing wings.
  function edges(c, draw) {
    const p = c.polygon;
    const area = p.reduce((sum, a, i) => {
      const b = p[(i + 1) % p.length];
      return sum + a[0] * b[1] - a[1] * b[0];
    }, 0);
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length];
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 0.2) return;
      const u = dx / len, v = dz / len, sign = Math.sign(area);
      const point = (s, y, outward = 0) => [a[0] + u * s + sign * v * outward, y, a[1] + v * s - sign * u * outward];
      const quad = (s, t, low, high, out, material) => {
        c.face([point(s, low, out), point(t, low, out), point(t, high, out), point(s, high, out)], material);
      };
      draw({ len, point, quad, u, v });
    });
  }

  // All four exposed faces and top of a projecting bay. The back lies inside the shell.
  function bay(c, e, a, b, low, high, projection, faceColor, revealColor) {
    const p = e.point;
    e.quad(a, b, low, high, projection, faceColor);
    for (const s of [a,b]) c.face([p(s,low,.02),p(s,high,.02),p(s,high,projection),p(s,low,projection)],revealColor);
    for (const y of [low,high]) c.face([p(a,y,.02),p(b,y,.02),p(b,y,projection),p(a,y,projection)],revealColor);
  }

  function horizontalCap(c, ring, y, tint) {
    const triangles = THREE.ShapeUtils.triangulateShape(ring.map(([x,z]) => new THREE.Vector2(x,z)), []);
    for (const tri of triangles) c.face(tri.map(i => [ring[i][0],y,ring[i][1]]),tint);
  }

  // A constant-width inset keeps the corners of the open ground floor behind the columns.
  function insetRing(p, offset) {
    const area = p.reduce((sum,a,i) => {
      const b = p[(i+1)%p.length]; return sum+a[0]*b[1]-b[0]*a[1];
    },0);
    const inward = (a,b) => {
      const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
      return [-dz/length*Math.sign(area),dx/length*Math.sign(area)];
    };
    return p.map((v,i) => {
      const prev=inward(p[(i+p.length-1)%p.length],v), next=inward(v,p[(i+1)%p.length]);
      const k=offset/Math.max(.70,1+prev[0]*next[0]+prev[1]*next[1]);
      return [v[0]+(prev[0]+next[0])*k,v[1]+(prev[1]+next[1])*k];
    });
  }

  function strut(c, a, b, width, tint) {
    const direction = new THREE.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
    const across = new THREE.Vector3(0,1,0);
    if(Math.abs(direction.y)>.93) across.set(0,0,1);
    across.cross(direction).normalize().multiplyScalar(width/2);
    const side = new THREE.Vector3().crossVectors(direction,across);
    function corners(p) {
      return [[1,1],[1,-1],[-1,-1],[-1,1]].map(([x,z])=>[
        p[0]+x*across.x+z*side.x,p[1]+x*across.y+z*side.y,p[2]+x*across.z+z*side.z]);
    }
    const start=corners(a),end=corners(b);
    for(let i=0;i<4;i++){const j=(i+1)%4;c.face([start[i],start[j],end[j],end[i]],tint);}
  }

  // Widths are metres. A wide glazed vestibule has fixed sidelights and a transom above the two door leaves.
  function glazedEntry(edge, centre, sill, out, width=2.05, height=2.43) {
    const half=width/2, leaf=.93, head=2.12, metal='#aab8b8';
    const panel=(l,r,b,t,depth,tint)=>edge.quad(centre+l,centre+r,sill+b,sill+t,out+depth,tint);
    panel(-half,half,0,height,0,'#4b6570');
    for(const x of [...new Set([-half+.035,-leaf,0,leaf,half-.035])])
      panel(x-.032,x+.032,.025,Math.abs(x)<.01?head:height,.026,metal);
    for(const h of [.025,head,height-.045]) panel(-half,half,h,h+.045,.03,metal);
    for(const x of [-.12,.12]) panel(x-.027,x+.027,.88,1.17,.062,'#d2d9d5');
  }

  function frontGlazing(c,x,z,y,width,height){
    const edge={quad:(a,b,low,high,out,tint)=>c.face([[a,low,z-out],[b,low,z-out],[b,high,z-out],[a,high,z-out]],tint)};
    glazedEntry(edge,x,y,0,width,height);
  }

  // Project surveyed entrances to compacted facade edges, including recessed ground-floor walls.
  function entryStations(c, polygon, points) {
    const walls=[];
    edges({...c,polygon},e=>walls.push(e));
    const entries=walls.map(()=>[]);
    for(const world of points) {
      const [x,z]=c.localPoint(...world);
      let best=-1,along=0,nearest=Infinity;
      walls.forEach((e,i)=>{
        if(e.len<2.12) return;
        const [a,,b]=e.point(0,0);
        const s=Math.max(1.04,Math.min(e.len-1.04,(x-a)*e.u+(z-b)*e.v));
        const dx=a+s*e.u-x,dz=b+s*e.v-z,dist=dx*dx+dz*dz;
        if(dist<nearest){best=i;along=s;nearest=dist;}
      });
      if(best>=0) entries[best].push(along);
    }
    return walls.map((e,i)=>[e,entries[i]]);
  }

  function mappedEntries(c,points,polygon=c.polygon,out=.31) {
    for(const [e,stations] of entryStations(c,polygon,points)) for(const s of stations) {
      const [x,,z]=e.point(s,0,out+.1);
      glazedEntry(e,s,c.groundAt(x,z)+.03,out);
    }
  }

  function frontPortal(c, name, location) {
    const [x,z]=location?c.localPoint(...location):[0,0];
    const w=Math.min(c.width*.82,7), y=c.groundAt(x,z-.61)+.025;
    c.box(x,y,z-.25,w,3.35,.52,glazing);
    c.box(x,y+3.35,z-.67,w+.38,.22,1.42,'#848d90');
    for(const side of [-1,1]) c.box(x+side*(w/2-.08),y,z-.25,.16,3.35,.58,'#848d90');
    frontGlazing(c,x,z-.56,y,w-.26,3.24);
    c.sign(name,x,y+4.0,z-.55,Math.min(c.width*.82,8),.68);
  }

  // The remodel keeps punched openings in terra-cotta wings between pale end cores.
  function appliedEngineering(name, front, floors, rhythm, screened, roofHousings, entrance) {
    return { style: 'brick', wall: '#b46c4e', roof: '#aeb2b1', glass: '#414e57', trim: '#c2b4a8',
      front, anchor:entrance, floors, height: floors * 3.75 + .65, bay: rhythm,
      openings: {width: screened?.86:floors===6?.70:.93, sill:.25, head:.79, sash:'pair'},
      detail(c) {
        edges(c, e => {
          if (e.len > 11) {
            const end = Math.min(2.5, e.len * .09);
            e.quad(0, end, .15, c.height + .12, .28, '#a8a7a1');
            e.quad(e.len-end, e.len, .15, c.height + .12, .28, '#a8a7a1');
          }
          if(e.len>17){
            const storey=c.height/c.floors;
            for(let k=1;k<=c.floors;k++) {
              const bottom=k*storey-.32;
              bay(c,e,.18,e.len-.18,bottom,bottom+.12,.18,'#b9aa9e','#8d7b71');
            }
          }
          if (screened && e.len >= 24) {
            // The long elevation has staggered paired fins, in two-storey units.
            for(let level=0;level<c.floors-1;level+=2) {
              const story=c.height/c.floors,phase=(level%4===0?3.6:7.7);
              for(let x=phase;x<e.len-3;x+=9.5) {
                const top=(level+2)*story-.22;
                bay(c,e,x,x+1.1,level*story+.25,top,.43,'#b2b1ad','#888b89');
                e.quad(x+.51,x+.58,level*story+.25,top,.45,'#8f928f');
              }
            }
          }
        });
        for(const [wx,wz,w,d] of roofHousings) {
          const [x,z]=c.localPoint(wx,wz);
          c.box(x,c.height,z,w,1.13,d,'#a9aaa3','panel');
          c.box(x,c.height+1.13,z,w+.15,.13,d+.15,'#c5c5bf');
        }
        frontPortal(c,name,entrance);
      } };
  }

  function galleryFins(accent,entrances) {
    const faceTint='#e4e3db', glass='#596e75', baseHeight=3.25;
    return c => {
      const groundFloor=insetRing(c.polygon,2.1);
      horizontalCap(c,c.polygon,c.height,'#b5b9ae');
      horizontalCap(c,c.polygon,baseHeight,'#c6c7bb');
      edges({...c,polygon:groundFloor},e=>{
        e.quad(0,e.len,-.15,baseHeight,0,'#556365');
        const bays=Math.max(1,Math.round(e.len/1.66));
        for(let j=0;j<bays;j++) {
          const a=j*e.len/bays,b=(j+1)*e.len/bays;
          e.quad(a+.045,b-.045,.20,baseHeight-.18,.02,j%5===0?accent:'#53676b');
          e.quad(a,b,1.89,1.96,.035,'#92978f');
        }
      });
      mappedEntries(c,entrances,groundFloor,.09);
      edges(c,e => {
        const p=e.point;
        if(e.len<2.4) {e.quad(0,e.len,baseHeight,c.height,0,faceTint);return;}
        const slots=Math.max(1,Math.round(e.len/1.98)), pitch=e.len/slots;
        const firstWindow=baseHeight+.78;
        e.quad(0,e.len,baseHeight,firstWindow,.01,'#e9e8e0');
        const floorHeight=(c.height-firstWindow-1)/(c.floors-1);
        for(let k=0;k<c.floors-1;k++) {
          const y=firstWindow+k*floorHeight, direction=(k%2===0?1:-1),shift=direction*.085;
          let left=0;
          for(let j=0;j<slots;j++){
            const mid=(j+.5)*pitch;
            const a=mid-pitch*.13, b=mid+pitch*.13;
            const s0=j===0?0:shift;
            c.face([p(left,y),p(a,y),p(a+shift,y+floorHeight),p(left+s0,y+floorHeight)],faceTint);
            c.face([p(a,y),p(a+shift,y+floorHeight),p(a+shift,y+floorHeight,-.24),p(a,y,-.24)],'#959b91');
            c.face([p(b,y),p(b+shift,y+floorHeight),p(b+shift,y+floorHeight,-.24),p(b,y,-.24)],accent);
            c.face([p(a,y,-.24),p(b,y,-.24),p(b+shift,y+floorHeight,-.24),p(a+shift,y+floorHeight,-.24)],glass);
            const lip=Math.min(.095,pitch*.052);
            c.face([p(b-lip,y,.018),p(b,y,.018),p(b+shift,y+floorHeight,.018),p(b-lip+shift,y+floorHeight,.018)],accent);
            e.quad(a+.035,b-.025,y+.025,y+floorHeight*.25,-.19,'#a9b4b2');
            for(const f of [.25,.72])e.quad(a+.03,b-.035,y+floorHeight*f,y+floorHeight*f+.085,-.18,'#394a50');
            left=b;
          }
          c.face([p(left,y),p(e.len,y),p(e.len,y+floorHeight),p(left+shift,y+floorHeight)],faceTint);
          e.quad(0,e.len,y-.016,y+.014,.032,'#b8b9af');
        }
        e.quad(0,e.len,c.height-1,c.height+.06,.02,'#e9e7de');
        const piers=Math.max(1,Math.round(e.len/6.6));
        for(let i=0;i<piers;i++){
          const [x,,z]=p((i+.5)*e.len/piers,0,-.72),y=c.groundAt(x,z)-.14;
          c.cylinder(x,y,z,.31,baseHeight-y,'#ded9c5',10);
        }
      });
    };
  }

  function balconyTowers(panel, canopyColor) {
    return c => edges(c, e => {
      if (e.len < 12) return;
      const w = Math.min(e.len * .23, 7.5), floor = c.height / c.floors;
      e.quad(.3,w,.1,c.height-.3,.17,panel);
      for (let k=1;k<c.floors;k++) {
        const y = k*floor;
        bay(c, e, .55, w-.2, y, y+.20, .58, limestone, '#aaa99f');
        e.quad(.8,w-.45,y+.68,y+floor*.78,.2,glazing);
        e.quad(.7,w-.3,y+.35,y+.79,.59,panel);
        for(let j=0;j<3;j++) {
          const x=.78+(w-1.3)*j/2; e.quad(x,x+.07,y+.65,y+floor*.80,.23,'#cdd0c9');
        }
      }
      if (e.len < 23) return;
      for (let k=c.floors-3;k<c.floors;k++) {
        const y = k*floor + floor*.33;
        const a=e.len-5.2,b=e.len-3;
        bay(c,e,a,b,y,y+floor*.54,.50,'#566675',canopyColor);
        e.quad(a,a+.14,y,y+floor*.54,.53,canopyColor);
        e.quad(b-.14,b,y,y+floor*.54,.53,canopyColor);
        e.quad(a,b,y+floor*.54-.15,y+floor*.54,.53,canopyColor);
      }
    });
  }

  function gable(c, rise, roofColor, endColor) {
    const b = bounds(c.polygon), alongX=b.right-b.left>b.far-b.near;
    const ridge = v=>alongX?[v[0],c.height+rise,b.z]:[b.x,c.height+rise,v[2]];
    edges(c, e => {
      const a=e.point(0,c.height), z=e.point(e.len,c.height);
      if (Math.abs(alongX?e.u:e.v) > .65) {
        c.face([a,z,ridge(z),ridge(a)],roofColor);
      } else {
        c.face([a,z,ridge(e.point(e.len*.5,c.height))],endColor);
      }
    });
  }

  function village(code,label,wall,roof,stairColor,glazedSouth,entrances) {
    return {style:'dorm',anchor:entrances[0],wall,roof,glass:'#72858b',trim:'#e0dfd6',floors:4,height:12.36,front:'W',bay:3.35,blank:['E','W'],
      detail(c) {
        gable(c,1.8,roof,wall);
        for(const [e,doors] of entryStations(c,c.polygon,entrances)){
          if (Math.abs(e.v)<.9 || e.len<7) continue;
          const a=e.point(0,0), outward=e.point(0,0,1), north=c.localPoint(0,-1),origin=c.localPoint(0,0);
          const enclosed = (north[0]-origin[0])*(outward[0]-a[0])+(north[1]-origin[1])*(outward[2]-a[2])>0 || glazedSouth;
          const count=Math.max(1,Math.round(e.len/6.3));
          for(const x of doors) {
            const a=Math.max(.04,x-1.40),b=Math.min(e.len-.04,x+1.40);
            bay(c,e,a,b,.02,c.height,.34,stairColor,'#b3a38d');
            for(let k=1;k<c.floors;k++) {
              e.quad(x-.54,x+.54,.67+k*3.09,2.38+k*3.09,.38,glazing);
              e.quad(x-.54,x+.54,1.55+k*3.09,1.61+k*3.09,.40,'#b9c4c2');
            }
            const [sx,,sz]=e.point(x,0,.55),sill=c.groundAt(sx,sz)+.03;
            glazedEntry(e,x,sill,.40);
            bay(c,e,a,b,sill+2.49,sill+2.62,.82,'#a99a85','#988b77');
          }
          for (let i=0;i<count;i++) {
            const mid=(i+.5)*e.len/count;
            const gap=doors.reduce((v,x)=>Math.min(v,Math.abs(mid-x)-1.48),Infinity);
            const w=Math.min(4.2,e.len/count-.3,2*gap);
            if(w<1.1) continue;
            if(i%2===0 && !enclosed) {
              const q=e.point;
              c.face([q(mid-.9,c.height+.15,-.35),q(mid+.9,c.height+.15,-.35),q(mid+.9,c.height+1.13,-.35),q(mid-.9,c.height+1.13,-.35)],'#c3bdb0');
              e.quad(mid-.68,mid+.68,c.height+.28,c.height+.92,-.32,glazing);
              c.face([q(mid-.99,c.height+1.18,-.28),q(mid+.99,c.height+1.18,-.28),q(mid+.99,c.height+1.28,-2.05),q(mid-.99,c.height+1.28,-2.05)],roof);
            }
            for (let f=0;f<c.floors;f++) {
              const y=f*c.height/c.floors;
              const a=mid-w/2,b=mid+w/2;
              bay(c,e,a,b,y,y+.22,.93,wall,'#c7c6b7');
              if(enclosed) {
                bay(c,e,a,b,y+.22,y+.79,.79,'#d5d2c5','#bcbcb2');
                bay(c,e,a,b,y+.79,y+2.53,.77,'#869fa5','#929f9e');
                for (const j of [-1,0,1]) e.quad(mid+j*w*.27-.036,mid+j*w*.27+.036,y+.79,y+2.53,.79,'#dfe1d7');
                e.quad(a,b,y+2.42,y+2.52,.80,'#c5cbc3');
              } else {
                for(const h of [.46,.70,.95]) e.quad(a,b,y+h,y+h+.05,.92,'#8a9693');
                for(let j=0;j<=5;j++) {
                  const x=a+j*w/5; e.quad(x-.028,x+.028,y+.20,y+1.0,.91,'#89928c');
                }
                bay(c,e,a,a+.16,y+.21,y+1.03,.94,wall,'#bcbeb3');
              }
            }
          }
        }
        // Narrow stone bands run around the predominantly blind gable end.
        for(let f=1;f<4;f++) c.box(0,f*c.height/4,-.06,c.width,.17,.095,'#c4bcae');
        c.sign(code,0,c.height-.95,-.1,2.8,.74);
        c.sign(label,0,c.height-2.22,-.1,c.width*.84,.50);
      }};
  }

  function galileiRoof(c) {
    edges(c,e=>{
      if(e.len<10) return;
      const middle=e.point(e.len/2,0);
      const endGables=[[-264.3,337.4],[-286.2,305.7],[-316.1,285.1]];
      if(endGables.some(q=>{const a=c.localPoint(...q);return Math.hypot(a[0]-middle[0],a[1]-middle[2])<3;})) {
        const point=e.point,mid=e.len/2, run=3.15, step=c.height/c.floors;
        e.quad(0,e.len,0,c.height,.055,'#dfdbc6');
        c.face([point(0,c.height,.07),point(e.len,c.height,.07),point(mid,c.height+2.05,.07)],'#e5dfc9');
        for(let f=0;f<c.floors;f++){
          const y=f*step;
          e.quad(mid-.65,mid+.65,y+.30,y+2.45,.09,'#667677');
          bay(c,e,mid-1.13,mid+1.13,y+.02,y+.19,1.2,'#d2d4c7','#b6baad');
          const sign=f%2===0?1:-1;
          for(let j=0;j<12;j++){
            const a=mid+sign*(j/12-.5)*run,b=mid+sign*((j+1)/12-.5)*run;
            const low=y+j*step/12-.12;
            bay(c,e,Math.min(a,b),Math.max(a,b),low,low+step/12+.13,2.17,'#b5bea9','#b6beaa');
          }
          const l=mid-sign*run/2,r=mid+sign*run/2;
          c.face([point(l,y+.13,2.18),point(r,y+step+.13,2.18),point(r,y+step+.88,2.18),point(l,y+.88,2.18)],'#c5cdb7');
          bay(c,e,Math.min(r,r+sign*.87),Math.max(r,r+sign*.87),y+step-.17,y+step+.04,2.18,'#c6cdb9','#b4bda8');
        }
        return;
      }
      // The dark mansards and dormers follow each bent residential finger.
      const p=e.point, y=c.height, inset=2.05;
      c.face([p(0,y-.1,.15),p(e.len,y-.1,.15),p(e.len,y+2.1,-inset),p(0,y+2.1,-inset)],'#53504a');
      c.face([p(0,y+2.1,-inset),p(e.len,y+2.1,-inset),p(e.len,y,-inset-2),p(0,y,-inset-2)],'#6e6a61');
      for(let x=2.1;x<e.len-1.2;x+=3.2){
        e.quad(x-.67,x+.67,y+.05,y+1.18,-.1,'#d2cbb4');
        e.quad(x-.46,x+.46,y+.1,y+1.04,-.07,'#46555b');
        c.face([p(x-.8,y+1.15,.05),p(x+.8,y+1.15,.05),p(x,y+1.9,.05)],'#c2bba7');
        for(const s of [-1,1]) c.face([p(x+s*.82,y+1.1,.12),p(x,y+1.92,.12),p(x,y+2.02,-1.45),p(x+s*.82,y+1.12,-1.45)],'#474842');
      }
    });
  }

  function glassBay(c,x,width,bottom,top,levels,depth=1.15) {
    c.box(x,bottom,-depth*.47,width,top-bottom,depth,'#47788b');
    const n=Math.max(2,Math.round(width/1.7));
    for(let i=0;i<=n;i++) c.box(x-width*.5+i*width/n,bottom,-depth,.095,top-bottom,.14,'#aebac0');
    for(let i=0;i<=levels;i++) c.box(x,bottom+(top-bottom)*i/levels,-depth,width,.14,.17,'#c0c7c5');
  }

  function homeTower(mir) {
    return {style:'dorm',wall:'#e5e4dc',roof:'#aaaca3',glass:'#566977',trim:'#d9ddd5',bay:3.4,front:mir?'W':'E',floors:15,height:46.8,
      openings:{width:.44,sill:.25,head:.81,sash:'pair'},
      detail(c) {
        const court=c.localPoint(-472,-45), floor=c.height/c.floors;
        edges(c,e=>{
          if(e.len<8) return;
          const mid=e.point(e.len/2,0), normal=e.point(e.len/2,0,1);
          const facing=(normal[0]-mid[0])*(court[0]-mid[0])+(normal[2]-mid[2])*(court[1]-mid[2]);
          if(facing<=0) return;
          const start=Math.min(1.1,e.len*.08),w=Math.min(e.len*.60,12.8);
          const rows=mir?12:11, bottom=mir?floor*2:floor*1.1;
          e.quad(start,start+w,bottom,bottom+floor*rows,.13,mir?'#bd764f':'#c38459');
          const cols=Math.max(2,Math.round(w/2.8));
          for(let f=0;f<rows;f++) for(let j=0;j<cols;j++) {
            const x=start+w*(j+.5)/cols, y=bottom+f*floor;
            e.quad(x-.59,x+.59,y+.75,y+2.43,.15,'#627884');
            e.quad(x-.025,x+.025,y+.75,y+2.43,.18,'#afb9b6');
          }
        });
        const w=Math.min(c.width*.48,5.8);
        c.box(0,.12,-.47,w,c.height+1.5,1.0,'#e4e4e0');
        for(let f=1;f<c.floors;f++){
          const y=f*floor+.35;
          c.box(-w*.23,y,-1,w*.30,1.7,.11,'#71868d');
          c.box(-w*.23,y+.22,-1.08,w*.32,.12,.19,'#adb4af');
        }
        const b=bounds(c.polygon);
        c.box(b.x,c.height,b.z,(b.right-b.left)*.34,1.35,(b.far-b.near)*.26,'#c7c7bd');

      }};
  }

  // Open stage with barrel vault, visible triangulated steel and a stepped fan of seating.
  function coveredStage(c) {
    const b=bounds(c.polygon), span=b.right-b.left, depth=b.far-b.near;
    const cx=b.x, radius=span*.47, stageZ=b.z;
    const canopyDepth=depth*.98, leftZ=stageZ-canopyDepth*.50, rightZ=leftZ+canopyDepth;
    const source=c;
    const base=Math.max(...[leftZ,stageZ,rightZ].flatMap(z=>[-radius,0,radius].map(dx=>source.groundAt(cx+dx,z))))+.1;
    c={...source,
      box(x,y,z,...rest){source.box(x,y+base,z,...rest);},
      cylinder(x,y,z,...rest){source.cylinder(x,y+base,z,...rest);},
      face(points,tint){source.face(points.map(([x,y,z])=>[x,y+base,z]),tint);},
      groundAt(x,z){return source.groundAt(x,z)-base;}
    };
    const spring=4.5,rise=7.9,segments=16;
    const arch=(j,yOffset=0)=>[cx-radius*Math.cos(j*Math.PI/segments),spring+rise*Math.sin(j*Math.PI/segments)+yOffset];
    const backZ=stageZ+canopyDepth*.5,frontZ=stageZ-canopyDepth*.5;
    const ground=(x,z)=>c.groundAt(x,z)-.15;
    for(const side of [-1,1]){
      const x=cx+side*radius*.98;
      c.face([[x,ground(x,frontZ),frontZ],[x,ground(x,backZ),backZ],[x,.86,backZ],[x,.86,frontZ]],'#bdbeae');
    }
    c.box(cx,.03,stageZ,radius*1.96,.86,canopyDepth,'#cccbc2');
    for(const z of [frontZ,backZ]){
      const x1=cx-radius*.98,x2=cx+radius*.98;
      c.face([[x1,ground(x1,z),z],[x2,ground(x2,z),z],[x2,.86,z],[x1,.86,z]],'#bebfaf');
    }
    for(let step=0;step<4;step++) {
      const z=frontZ-1.3+step*.34, t=.20+step*.18;
      c.box(cx,Math.min(-.2,ground(cx,z)),z,radius*.60,t-Math.min(-.2,ground(cx,z)),.36,'#c2c2b5');
    }
    c.box(cx,.90,rightZ-.9,radius*1.65,2.35,.5,'#ebebda');
    for(let i=0;i<12;i++){
      const x=cx+(i-5.5)*radius*.117;
      c.box(x,1.43,rightZ-1.17,.53,.86,.15,'#8f9b92');
    }
    const point=(i,z,offset=0)=>[...arch(i,offset),z];
    const ribs=5,spacing=canopyDepth/(ribs-1);
    for(let i=0;i<segments;i++) {
      // The two faces are independent surfaces. The deepest green is visible from the seats.
      c.face([point(i,leftZ),point(i+1,leftZ),point(i+1,rightZ),point(i,rightZ)],'#426650');
      c.face([point(i,leftZ,-.14),point(i+1,leftZ,-.14),point(i+1,rightZ,-.14),point(i,rightZ,-.14)],'#215d40');
      for(let j=0;j<ribs;j++) {
        const z=leftZ+j*spacing;
        strut(c,point(i,z,-.20),point(i+1,z,-.20),.14,'#87ad87');
        strut(c,point(i,z,-1.14),point(i+1,z,-1.14),.12,'#87a785');
        strut(c,point(i,z,i%2?-1.14:-.20),point(i+1,z,i%2?-.20:-1.14),.09,'#a4c09a');
        if(j===ribs-1) continue;
        if(i%2===0) strut(c,point(i,z,-1.14),point(i+1,z+spacing,-.20),.09,'#81a78b');
        if(i%2===1) strut(c,point(i,z,-.20),point(i+1,z+spacing,-1.14),.09,'#81a78b');
      }
      if(i%2===0) strut(c,point(i,leftZ,-1.14),point(i,rightZ,-1.14),.115,'#8bae91');
    }
    for(const x of [cx-radius,cx+radius]) for(const z of [leftZ+.25,rightZ-.25]){
      c.cylinder(x,.12,z,.26,spring-.12,'#70917a',8);
    }
    for(let j=3;j<segments-2;j+=3){
      const [x,y]=arch(j,-.2);
      c.cylinder(x,spring+1.25,leftZ+1.2,.052,Math.max(.12,y-spring-1.25),'#677b6b',5);
    }
    // Front and rear pipes of each lighting bridge carry a zigzag web between their chords.
    for(const [rigY,rigZ,w] of [[spring+.35,leftZ+1.3,radius*1.40],[spring+1.90,leftZ+3.3,radius*1.17],[spring+3.01,leftZ+4.45,radius*.91]]) {
      const left=cx-w/2;
      for(const h of [rigY,rigY+.42]) for(const z of [rigZ,rigZ+.55])
        c.box(cx,h,z,w,.10,.11,'#454b46');
      for(let j=0;j<12;j++) {
        const x=left+w*j/12;
        strut(c,[x,rigY,rigZ],[x+w/12,rigY+.42,rigZ],.068,'#626b61');
        if(j%2===0){
          c.box(x,rigY-.60,rigZ+.15,.34,.54,.42,'#383b37');
          c.box(x,rigY-.49,rigZ-.068,.23,.25,.042,'#b5b59e');
        }
      }
    }


  }

  function terracedSeats(c) {
    // The stage and audience have overlapping map polygons but separate ground anchors.
    const [cx,stageZ] = c.localPoint(-265.7,-94.1);
    const canopyDepth=13;
    const rearRadius=32;

    const seatPoint=(r,t,y)=>[cx+Math.sin(t)*r,y,stageZ-.22*canopyDepth-Math.cos(t)*r];
    const start=7.5,rows=12,pitch=(rearRadius-start)/rows;
    const halfAngle=Math.PI*.38, segments=20;
    const angle=j=>halfAngle*(2*j/segments-1);
    const heightAt=(heights,t)=>{
      const q=Math.max(0,Math.min(segments,(t/halfAngle+1)*segments/2));
      const j=Math.min(segments-1,Math.floor(q));
      return heights[j]+(heights[j+1]-heights[j])*(q-j);
    };
    let previous=null;
    for(let row=0;row<rows;row++) {
      const r=start+row*pitch;
      // Use the hillside under each radial section. A single maximum for an entire arc
      // leaves retaining walls several metres high at its downhill end.
      const heights=Array.from({length:segments+1},(_,j)=>{
        const [x,,z]=seatPoint(r+pitch,angle(j),0);
        const ground=c.groundAt(x,z)+.14;
        return previous?Math.max(previous[j]+.26,ground):ground;
      });
      const point=(radius,t,dy=0)=>seatPoint(radius,t,heightAt(heights,t)+dy);
      const foot=q=>[q[0],c.groundAt(q[0],q[2])-.10,q[2]];
      for(let k=0;k<segments;k++) {
        const t=angle(k)+(k%5===0?.025:0),u=angle(k+1)-(k%5===4?.025:0);
        const a=point(r,t),b=point(r,u),d=point(r+pitch,u),e=point(r+pitch,t);
        c.face([a,b,d,e],'#b4b09f');
        const near=r+pitch*.16,far=r+pitch*.94;
        c.face([point(near,t,.018),point(near,u,.018),point(far,u,.018),point(far,t,.018)],'#839364');
        const bottom=(q,t)=>previous?[q[0],heightAt(previous,t),q[2]]:foot(q);
        c.face([bottom(a,t),bottom(b,u),b,a],'#a5a59b');
        if(k%5===0) c.face([foot(a),foot(e),e,a],'#b3b3a6');
        if(k%5===4) c.face([foot(b),foot(d),d,b],'#b3b3a6');
        if(row===rows-1)c.face([foot(d),foot(e),e,d],'#b8b8a9');
      }
      for(const fraction of [-.5,0,.5]){
        const t=fraction*halfAngle, half=.027;
        const tread=(rr,ang,fraction)=>{
          const high=heightAt(heights,ang),low=previous?heightAt(previous,ang):high-.31;
          return seatPoint(rr,ang,low+fraction*(high-low)+.014);
        };
        for(let j=0;j<2;j++) {
          const rr=r+j*pitch*.5, next=rr+pitch*.5, top=(j+1)/2;
          const a=tread(rr,t-half,top),b=tread(rr,t+half,top);
          c.face([a,b,tread(next,t+half,top),tread(next,t-half,top)],'#bdbdae');
          c.face([tread(rr,t-half,j/2),tread(rr,t+half,j/2),b,a],'#a4a598');
        }
      }
      previous=heights;
    }
  }

  function metaConvergence(c) {
    // Cut the corners back along the surveyed footprint, then arc the glass around them.
    const outline = [];
    c.polygon.forEach((v,i,p) => {
      const prev=p[(i+p.length-1)%p.length], next=p[(i+1)%p.length];
      const pointToward=end=>{
        const d=Math.hypot(end[0]-v[0],end[1]-v[1]);
        const t=Math.min(3.6/d,.22);
        return [v[0]+(end[0]-v[0])*t,v[1]+(end[1]-v[1])*t];
      };
      const a=pointToward(prev), b=pointToward(next);
      for(let j=0;j<=4;j++) {
        const t=j/4,u=1-t;
        outline.push([u*u*a[0]+2*t*u*v[0]+t*t*b[0],u*u*a[1]+2*t*u*v[1]+t*t*b[1]]);
      }
    });
    const f=c.height/c.floors;
    edges({...c,polygon:outline},e=>{
      const bays=Math.max(1,Math.round(e.len/1.8)), pitch=e.len/bays;
      const o=e.point(0,0),n=e.point(0,0,1);
      const outward=n[2]-o[2], side=n[0]-o[0], wavy=outward<-.32 || side>.62;
      for(let k=0;k<c.floors;k++) {
        const y=k*f;
        e.quad(0,e.len,y,y+f,0,k===0?'#455457':'#497387');
        for(let j=0;j<bays;j++) {
          const start=j*pitch,end=(j+1)*pitch;
          const cladding=k===0 && outward<.3 && j%6<4;
          const silverPier=k>1 && k<6 && j%4<2;
          const tint=cladding?'#837b66':silverPier?'#b3c1c5':['#467b9a','#728f9e','#326887','#5d8aa3'][(j+Math.floor(k/2))%4];
          e.quad(start+.035,end-.035,y+.18,y+f-.22,.025,tint);
          if(k<3 && !cladding) e.quad(start+.035,end-.035,y+f*.49,y+f*.49+.065,.04,'#99aeb2');
          if(e.len>3) e.quad(start,start+.055,y+.12,y+f-.22,.055,'#a2afb1');
        }
        const edge=k===c.floors-1?1.63:k===0?.63:k<3?.76:1.05;
        if ((k===2 || (k===3 && outward<-.32)) && wavy && e.len>15) {
          for(let j=0;j<bays;j++){
            const a=j*pitch,b=(j+1)*pitch;
            const bottom=x=>y+f-edge-.71*f*Math.exp(-(((x/e.len-(outward<-.32?.65:.35))/.18)**2));
            const p=e.point, ya=bottom(a),yb=bottom(b);
            c.face([p(a,ya,.44),p(b,yb,.44),p(b,yb+edge,.44),p(a,ya+edge,.44)],'#d5d9d7');
            c.face([p(a,ya,0),p(b,yb,0),p(b,yb,.44),p(a,ya,.44)],'#a1adb0');
          }
        } else bay(c,e,0,e.len,y+f-edge,y+f,.44,'#d5d9d7','#9ca7ab');
      }
    });
    mappedEntries(c,[[-74.3,399.2]],outline,.11);
    const b=bounds(outline);
    const width=b.right-b.left, depth=b.far-b.near;
    for(const [z,w,run] of [[.09,.77,.135],[.25,.77,.12],[.73,.58,.13]]) {
      slopedArray(c,b.x,b.near+depth*z,width*w,depth*run,.48,c.height+.19);
    }
    c.box(b.x,c.height+.02,b.near+depth*.54,width*.44,.83,depth*.17,'#c4c8c1');
    c.box(b.x,c.height+.86,b.near+depth*.54,width*.41,.14,depth*.15,'#637b7e');
    c.box(b.x+width*.30,c.height+.04,b.near+depth*.60,width*.095,.83,depth*.13,'#b9bcb5');
    for(let i=0;i<outline.length;i++){
      const a=outline[i],d=outline[(i+1)%outline.length];
      c.face([[b.x,c.height,b.z],[a[0],c.height,a[1]],[d[0],c.height,d[1]]],'#b6bab8');
    }
  }

  function slopedArray(c,x,z,w,run,rise,y,panelWidth=1.4) {
    const p=(dx,dz,lift=0)=>[x+dx,y+rise*dz/run+lift,z+dz];
    c.face([p(-w/2,0),p(w/2,0),p(w/2,run),p(-w/2,run)],'#e0e3dd');
    const strips=Math.max(2,Math.round(w/panelWidth)), step=w/strips;
    for(let i=0;i<strips;i++){
      const a=-w/2+i*step+.10,b=a+step-.20;
      c.face([p(a,.15,.035),p(b,.15,.035),p(b,run-.15,.035),p(a,run-.15,.035)],'#475867');
    }
    for(let i=1;i<Math.ceil(run/2.5);i++) {
      const zLine=run*i/Math.ceil(run/2.5);
      c.face([p(-w/2,zLine-.025,.055),p(w/2,zLine-.025,.055),p(w/2,zLine+.025,.055),p(-w/2,zLine+.025,.055)],'#aab5b9');
    }
    for(const side of [-1,1]) {
      const edge=side*w/2;
      c.face([p(edge,0,.09),p(edge,run,.09),p(edge,run,-.20),p(edge,0,-.20)],'#c6ccca');
      c.box(x+side*w*.4,y,z+run-.16,.17,rise,.2,'#819093');
    }
  }

  function woojeong(c) {
    const frontZ=c.localPoint(-462.5,-141)[1];
    const wing=c.polygon.filter(q=>q[1]>=frontZ-.25);
    horizontalCap(c,wing,c.height,'#8b8982');
    edges({...c,polygon:wing},e=>{
      e.quad(0,e.len,-.15,c.height,0,'#dedad1');
      if(e.len<3) return;
      const bays=Math.max(1,Math.round(e.len/3.6)), pitch=e.len/bays, h=c.height/c.floors;
      for(let k=0;k<c.floors;k++) for(let j=0;j<bays;j++){
        const mid=(j+.5)*pitch,w=pitch*.56,y=k*h;
        e.quad(mid-w/2,mid+w/2,y+h*.25,y+h*.80,.035,'#68818c');
        e.quad(mid-.043,mid+.043,y+h*.25,y+h*.80,.05,'#c7c8be');
        bay(c,e,mid-w*.52,mid+w*.52,y+h*.24-.08,y+h*.24,.13,'#a9aca3','#b4b3a9');
      }
      if(e.len<7 || e.len>12) return;
      const normal=e.point(0,0,1),o=e.point(0,0),east=c.localPoint(1,0),origin=c.localPoint(0,0);
      if((east[0]-origin[0])*(normal[0]-o[0])+(east[1]-origin[1])*(normal[2]-o[2])<.91) return;
      const mid=e.len/2;
      for(let k=1;k<c.floors;k++) {
        const y=k*h;
        for(let j=0;j<8;j++) {
          const edge=(n,yy)=>e.point(mid+2.22*Math.cos(n*Math.PI/8),yy,1.25*Math.sin(n*Math.PI/8)+.02);
          c.face([e.point(mid,y),edge(j,y),edge(j+1,y)],'#cdc3b5');
          c.face([edge(j,y-.18),edge(j+1,y-.18),edge(j+1,y+.54),edge(j,y+.54)],'#a79e92');
        }
      }
    });
    // The northern nose on the map is a one-storey stone porch, not a full-height residence wing.
    const [x,z]=c.localPoint(-462.5,-153.7),w=5.5,d=frontZ-z;
    const stone='#9c8d84', timber='#694741';
    for(const side of [-1,1]) c.box(x+side*(w/2-.42),0,z+d/2,.84,3.15,d,stone);
    c.box(x,3.12,z+d/2,w,.64,d,stone);
    c.face([[x-w/2,3.73,z],[x+w/2,3.73,z],[x,5.85,z]],stone);
    for(const side of [-1,1])c.face([[x+side*(w/2+.12),3.78,z-.15],[x,5.99,z-.15],[x,5.99,z+d],[x+side*(w/2+.12),3.78,z+d]],timber);
    // Staggered ashlar courses continue from the two piers up into the gable.
    for(let y=.06,row=0;y<5.8;y+=.22,row++){
      const half=w/2*Math.min(1,(5.85-y-.19)/2.12);
      if(half<=0)break;
      for(let left=-w/2-(row%2)*.28;left<half;left+=.56){
        const a=Math.max(left,-half),b=Math.min(left+.53,half);
        if(b-a<.08 || (y<3.12 && a<w/2-.84 && b>-w/2+.84))continue;
        c.box(x+(a+b)/2,y,z-.041,b-a,.18,.09,['#af9e92','#a6978a','#b3a299'][(row+Math.floor((left+w)/.56))%3]);
      }
    }
    c.box(x,4.03,z-.12,.72,.67,.09,'#875465');
    c.box(x,3.23,z-.11,w-1.60,.14,.22,'#8e8076');
    frontGlazing(c,x,z+2.33,.04,w-1.65,2.95);
    c.box(x,c.height-.30,frontZ+.55,2.95,1.84,2.65,'#a99b8c');
    c.box(x,c.height+.20,frontZ-.79,1.63,.93,.10,'#67747b');
    for(const side of [-1,1])c.face([[x+side*1.64,c.height+1.46,frontZ-.96],[x,c.height+2.44,frontZ-.96],[x,c.height+2.44,frontZ+2.0],[x+side*1.64,c.height+1.46,frontZ+2.0]],timber);
  }

  const west = {
    'W1': appliedEngineering('응용공학동',260,3,3.7,false,[[26,462,4.8,5.1]]),
    'W1-1': appliedEngineering('신소재공학과',192,5,3.55,true,[[22,535,7.4,5.4],[-4,530,4.8,4.8]],[15.8,546.8]),
    'W1-2': appliedEngineering('건설및환경공학과',190,5,3.25,false,[[57,467,7.8,5.2]]),
    'W1-3': appliedEngineering('생명화학공학과',326,6,3.75,false,[[40,410,5.2,4.1]],[8.2,417.1]),
    'W2': {style:'ribbon',openings:{width:.96,sill:.17,head:.72,sash:'single'},wall:'#d9ddd7',roof:'#7f9b8e',glass:'#628888',trim:'#c4c9c3',front:147,bay:3.4,floors:3,anchor:[-12.5,325.4],
      detail(c) {
        mappedEntries(c,[[-12.5,325.4],[-25.4,333.6],[-75.4,347.6],[-39.2,315],[-15.6,302.8],[21.1,280.4]]);
        // The PV canopy occupies the rounded eastern wing on the lawn side.
        const [x,z]=c.localPoint(7.6,296);
        slopedArray(c,x,z-5.8,30,10.9,6.05,c.height+.24,2.1);
        // On the lawn elevation the white stair drum interrupts all three ribbon windows.
        const [sx,sz]=c.localPoint(-29.1,336.2);
        c.cylinder(sx,0,sz,2.85,c.height+1.72,'#e0e2dc',24);
        for(let i=1;i<=3;i++) {
          const y=i*c.height/3-1.73;
          c.cylinder(sx,y,sz,2.89,.96,'#698083',24);
          c.cylinder(sx,y-.10,sz,2.99,.12,'#c3c8c4',24);
        }
        c.cylinder(sx,c.height+1.68,sz,3.0,.18,'#c1c6c4',24);
      }},
    'W2-1': {custom:true,skirt:false,style:'panel',wall:'#e0dfd7',front:'S',floors:2,height:8.8,anchor:[-44.1,276.6],
      detail(c) {
        const plan=points=>points.map(([x,z])=>c.localPoint(x,z));
        const seam='#684d42',metal='#7e5c50',stone='#dcded8';
        const hall=plan([[-57,275.9],[-53.5,281.1],[-44.1,276.6],[-34.1,273.6],[-23.7,272.3],
          [-14.6,271.4],[-5.3,272],[2.8,273.5],[9.1,275.1],[12,267.6],[13.1,259.3],[-2.4,257.6],
          [-17.3,256.9],[-31,257.9],[-46.8,261.4],[-60.7,269.5]]);
        const west=plan([[-70.1,263.5],[-78.9,250.6],[-91,259],[-87.8,263.6],[-97.2,269.9],
          [-96.2,271.4],[-101,274.8],[-100,276.1],[-104.4,279.3],[-99.5,285.8],[-103.1,288.4],
          [-109.8,300.3],[-104.8,307.3],[-100.9,304.6],[-57,275.9],[-60.7,269.5],[-66.4,261]]);
        function windows(e,left,right,sill,head,pitch,glass,frame,transom){
          const count=Math.max(1,Math.round((right-left)/pitch)),depth=-.17;
          e.quad(left,right,sill,head,depth,glass);
          for(let i=0;i<=count;i++){
            const x=left+(right-left)*i/count;
            e.quad(Math.max(left,x-.055),Math.min(right,x+.055),sill,head,-.06,frame);
          }
          if(transom)e.quad(left,right,head-.57,head-.51,-.055,frame);
          for(const h of [sill,head])
            c.face([e.point(left,h),e.point(right,h),e.point(right,h,depth),e.point(left,h,depth)],frame);
          for(const x of [left,right])
            c.face([e.point(x,sill),e.point(x,head),e.point(x,head,depth),e.point(x,sill,depth)],frame);
        }
        function footing(e){
          const a=e.point(0,0),b=e.point(e.len,0);
          const y=Math.min(-.08,c.groundAt(a[0],a[2])-.1,c.groundAt(b[0],b[2])-.1);
          e.quad(0,e.len,y,.16,0,'#a6a7a0');
        }
        // The southeast hall has its own ochre curved roof, a grey spandrel and a copper end panel.
        horizontalCap(c,hall,c.height,'#bc906b');
        let n=0;
        edges({...c,polygon:hall},e=>{
          const i=n++;footing(e);
          if(i===0){
            bay(c,e,0,e.len,.04,c.height+.20,.14,metal,seam);
            for(let x=.20;x<e.len;x+=.51)e.quad(x,x+.045,.08,c.height+.18,.18,seam);
            const at=e.point(e.len*.56,c.height-1.26,.24),mid=e.point(e.len/2,0),normal=e.point(e.len/2,0,1);
            c.sign('W2-1',at[0],at[1],at[2],4.1,1.35,{ink:'#a1ad88',paper:null},[normal[0]-mid[0],normal[2]-mid[2]]);
            bay(c,e,-1.45,e.len*.46,.07,3.70,.50,'#9a9fa0','#7a8281');
            e.quad(-.97,1.30,1.65,2.60,.52,'#d6d2bf');
            for(const y of [2.17,2.32])e.quad(-.68,.98,y,y+.045,.53,'#78817b');
          }else{
            e.quad(0,e.len,.16,.48,0,'#929b98');
            windows(e,0,e.len,.48,3.18,2.10,'#4b6a6f','#9ba5a0',false);
            e.quad(0,e.len,3.18,4.65,0,'#a2a5a0');
            windows(e,0,e.len,4.65,7.48,2.15,'#45636c','#a4aca5',true);
            bay(c,e,0,e.len,7.48,c.height,.13,metal,'#655044');
            const count=Math.max(1,Math.round(e.len/5.5));
            for(let k=0;k<count;k++){
              const x=(k+.5)*e.len/count;
              bay(c,e,x-.085,x+.085,.16,7.48,.10,'#967a64','#7a6a5a');
            }
          }
        });
        // The west end has a flat terrace, pale facades and a separate, set-back rectangular upper storey.
        horizontalCap(c,west,3.65,'#b6b9ae');
        edges({...c,polygon:west},e=>{
          footing(e);
          const count=Math.max(1,Math.round(e.len/5)),w=e.len/count;
          e.quad(0,e.len,.16,.67,0,stone);e.quad(0,e.len,2.83,3.67,0,stone);
          for(let k=0;k<count;k++){
            const l=w*k,r=l+w,a=l+w*.25,b=r-w*.19;
            e.quad(l,a,.67,2.83,0,stone);e.quad(b,r,.67,2.83,0,stone);
            windows(e,a,b,.67,2.83,1.45,'#63777b','#a6aca5',true);
          }
        });
        const upper=plan([[-92.6,279.3],[-66.4,261],[-60.7,269.5],[-58.8,272.5],[-86.9,290.7]]);
        horizontalCap(c,upper,7.42,'#c39871');
        edges({...c,polygon:upper},e=>{
          e.quad(0,e.len,3.65,4.35,0,stone);e.quad(0,e.len,6.45,7.42,0,stone);
          const count=Math.max(1,Math.round(e.len/4.6)),w=e.len/count;
          for(let k=0;k<count;k++){
            const l=w*k,r=l+w,a=l+w*.13,b=r-w*.27;
            e.quad(l,a,4.35,6.45,0,stone);e.quad(b,r,4.35,6.45,0,stone);
            windows(e,a,b,4.35,6.45,1.5,'#60767b','#a1aaa5',false);
          }
          bay(c,e,0,e.len,7.32,7.44,.12,'#9d7963','#927a68');
        });
        const northRooms=plan([[-70.1,263.5],[-78.9,250.6],[-91,259],[-87.8,263.6],[-96.7,269.9],
          [-92.6,279.3],[-66.4,261]]);
        horizontalCap(c,northRooms,6.20,'#bfc3bc');
        edges({...c,polygon:northRooms},e=>{
          e.quad(0,e.len,3.65,6.20,0,'#e5e3db');
        });
        const terrace=plan([[-103.1,288.4],[-109.8,300.3],[-104.8,307.3],[-91.4,298.5],[-98.9,285.7]]);
        horizontalCap(c,terrace,3.71,'#82a49a');
        edges({...c,polygon:terrace},e=>bay(c,e,0,e.len,3.67,3.87,.05,'#c9cfc4','#a9b4a8'));
        const [x,z]=c.localPoint(-57.5,274);
        c.box(x,.04,z,4.08,c.height+1.36,3.96,'#927863','brick');
        c.box(x,c.height+1.4,z,4.18,1.65,4.13,'#507d89','glass');
        c.box(x,c.height+3.05,z,4.52,.28,4.51,'#d5d5c9');
        for(const side of [-1,1]) for(const step of [-1,0,1]){
          c.box(x+step*1.62,c.height+1.4,z+side*2.08,.10,1.65,.10,'#adb7b0');
          c.box(x+side*2.10,c.height+1.4,z+step*1.62,.10,1.65,.10,'#adb7b0');
        }
        mappedEntries(c,[[-44.1,276.6],[12,267.6]]);
      }},
    'W3': {style:'dorm',openings:{width:.64,sill:.19,head:.77,sash:'pair'},wall:'#ded9c4',roof:'#57564e',glass:'#576566',trim:'#bab9a9',front:145,bay:3.25,floors:3,height:9.75,anchor:[-222.9,323],detail(c){galileiRoof(c);mappedEntries(c,[[-222.9,323],[-286.7,232.5]],c.polygon,.37);}},
    'W4-1': {custom:true,skirt:false,style:'panel',wall:'#ebe9df',roof:'#b5b8aa',trim:'#e6e6dd',front:'W',floors:8,height:25.7,blank:allSides,anchor:[-287.5,378],detail:galleryFins('#bd9a34',[[-287.5,378],[-324.8,334.7],[-309.6,331.7]])},
    'W4-2': {custom:true,skirt:false,style:'panel',wall:'#e7e9e3',roof:'#b0b5af',trim:'#e0e4df',front:'W',floors:8,height:25.7,blank:allSides,anchor:[-335.7,331.6],detail:galleryFins('#5b95aa',[[-335.7,331.6],[-319,327]])},
    'W4-3': {style:'panel',openings:{width:.51,sill:.21,head:.81,sash:'triple'},wall:'#e2dfd5',roof:'#b4b7ac',glass:'#606f74',trim:'#d8d7cb',front:'S',bay:3.05,
      floors:8,height:25.4,anchor:[-370.4,198.5],detail(c){balconyTowers('#a1b284','#c0a080')(c);mappedEntries(c,[[-370.4,198.5],[-355.3,186.8]],c.polygon,.66);}},
    'W4-4': {style:'panel',openings:{width:.52,sill:.23,head:.81,sash:'triple'},wall:'#deded2',roof:'#b7bab0',glass:'#63717a',trim:'#d3d5ca',front:'W',bay:3.15,
      floors:15,height:46.9,anchor:[-387,159.5],detail(c){balconyTowers('#a1b486','#c2a68b')(c);mappedEntries(c,[[-387,159.5]],c.polygon,.66);}},
    'W5-1': village('W5-1','1','#e7e2d1','#785149','#cbb8a3',false,[[-401.6,92.6],[-390.5,92.5],[-377.5,94.3],[-390,100.7]]),
    'W5-2': village('W5-2','Startup Village','#dfdacc','#694b45','#bea99b',true,[[-462.8,84.1],[-450.5,84.1],[-438.4,85.5],[-450.8,92.3]]),
    'W5-3': village('W5-3','International Village C','#dfdbd0','#625149','#c5b9a6',true,[[-421.5,48.6],[-410.9,48.7],[-399.4,50.5],[-411.4,56.9]]),
    'W5-4': village('W5-4','International Village A','#e6ddce','#744d47','#c9a24b',false,[[-494.7,24.2],[-480.8,24.4],[-467.8,26.3],[-481.2,33.8]]),
    'W5-5': village('W5-5','International Village B','#e8e1d2','#854e46','#d0aa4f',false,[[-459.7,-4.7],[-446.3,-4.6],[-434.2,-3.4],[-446.3,2.6]]),
    '미르관': homeTower(true),
    '나래관': homeTower(false),
    'osm:504247912': {style:'glass',wall:'#60483f',roof:'#644d43',glass:'#648087',trim:'#6d5447',front:'N',bay:2.25,floors:2,height:7.4,anchor:[-479.7,-57.2],
      detail(c) {
        mappedEntries(c,[[-479.7,-57.2],[-474.6,-59.1]]);
        // The southeast entrance is a faceted glass vestibule with an ochre portal.
        for(const [e,stations] of entryStations(c,c.polygon,[[-465.5,-34.8]])){
          for(const centre of stations){
            const radius=e.len/2, bottom=.04, top=8.47, depth=.54;
            bay(c,e,0,e.len,bottom,top,depth,'#436979','#627d83');
            for(let j=0;j<=5;j++){
              const x=.055+(e.len-.11)*j/5;
              e.quad(x-.029,x+.029,bottom,top,depth+.025,'#a5b3b2');
            }
            for(const y of [2.77,4.89,6.78,8.36])e.quad(0,e.len,y,y+.055,depth+.035,'#a3b3b1');
            const jamb=Math.min(radius-.10,1.34);
            glazedEntry(e,centre,bottom,depth+.055,jamb*1.8,2.60);
            for(const side of [-1,1]){
              const x=centre+side*(jamb+.08);
              bay(c,e,x-.10,x+.10,bottom,2.94,.83,'#b18462','#946d50');
            }
            bay(c,e,centre-jamb-.18,centre+jamb+.18,2.66,2.95,.83,'#b18462','#946d50');
            const q=e.point(0,top,depth),r=e.point(e.len,top,depth);
            c.face([q,r,e.point(e.len,top,-2.17),e.point(0,top,-2.17)],'#93a3a1');
          }
        }
        const w=Math.min(c.width*.90,16);
        c.box(0,3.5,-1.08,w,.54,2.25,'#4c413a');
        c.box(0,6.93,-.19,w,.44,.48,'#755b4d');
        for(let j=-2;j<=2;j++)c.box(j*w*.18,3.99,-.22,.12,2.93,.45,'#836d5e');
        for(const sign of [-1,1]) c.cylinder(sign*w*.41,.03,-1.65,.23,3.5,'#a5a7a2',10);
      }},
    'W7': {anchor:[-462.7,-153.7],custom:true,style:'stone',wall:'#dedad1',front:'N',floors:4,height:13.6,detail:woojeong},
    'W8': {style:'ribbon',openings:{width:.976,sill:.22,head:.69,sash:'single'},wall:'#dfdfd7',roof:'#a1a69d',glass:'#557d8f',trim:'#cfd2c9',front:56,anchor:[-93.8,-9.5],floors:3,bay:2.8,
      detail(c) {
        const [cx,cz]=c.localPoint(-93.8,-9.5);
        const w=Math.min(c.width*.82,13.0), h=c.height*.57;
        const lobby={...c,box(x,y,z,...rest){c.box(cx+x,y,cz+z,...rest);}};
        glassBay(lobby,0,w-.7,0,h-.22,2,.28);
        frontGlazing(c,cx,cz-.45,.035,4.2,2.74);
        for(const side of [-1,1]) {
          lobby.box(side*w*.5,.05,-1.6,.42,h,.65,'#ad473f');
          lobby.box(side*w*.26,.05,-.97,.46,h-.26,.55,'#e5e4da');
        }
        lobby.box(0,h-.32,-.91,w+.42,.4,2.05,'#b44a40');
        for(const [x,wid,ht] of [[-.23,.145,1.45],[.12,.175,2.5]]) {
          c.box(c.width*x,c.height,Math.min(6,c.depth*.35),c.width*wid,ht,4.3,'#e1e1d7');
          c.box(c.width*x,c.height+ht*.45,Math.min(6,c.depth*.35)-2.16,c.width*wid*.67,ht*.27,.05,'#888d89');
        }
      }},
    'W8-1': {style:'panel',wall:'#e0e1db',glass:'#435864',trim:'#c8ceca',roof:'#a4ada7',front:'E',anchor:[-125,-58.9],bay:3.9,floors:4,elevations:{front:{blank:true}},
      detail(c) {
        mappedEntries(c,[[-125,-58.9]],c.polygon,.40);
        const w=c.width*.43, x=-c.width*.275, z=-1.90;
        glassBay(c,x,w,2.92,c.height+.22,3,1.90);
        c.box(x,2.77,-.97,w+.23,.18,2.04,'#385b70');
        for(const side of [-1,1]) {
          c.box(x+side*w*.36,0,z*.60,.37,2.79,.47,'#d7dcd4');
          for(let k=0;k<3;k++)c.box(x+side*w*.495,2.94+k*(c.height-2.94)/3,z*.5,.16,(c.height-2.94)/3-.08,1.90,'#507a8d','glass');
        }
        c.box(x,c.height,3.65,w*.97,2.38,5.3,'#e4e4dc');
        for(let j=0;j<3;j++)c.box(x+(j-1)*w*.23,c.height+.39,.98,w*.115,1.13,.07,'#708086');
        for(let i=0;i<5;i++){
          const sx=c.width*(-.006+i*.115),bayWidth=c.width*.078;
          glassBay(c,sx,bayWidth,.22,c.height-1.67,3,.21);
          c.box(sx-bayWidth*.55,.21,-.39,.43,c.height-1.88,.79,'#e1e2db');
          c.box(sx,c.height-2.03,-.28,bayWidth, .12,.44,'#e6e8de');
        }
        c.sign('W8-1',c.width*.39,c.height-.74,-.17,2.9,.72,{ink:'#5c8541',paper:null});
        slopedArray(c,c.width*.17,1.0,Math.min(c.width*.49,11.6),4.65,1.9,c.height+.08);
      }},
    'W9': {custom:true,skirt:false,front:224,floors:1,height:3.5,detail:terracedSeats},
    'osm:1527786067': {custom:true,skirt:false,front:225,floors:1,height:12.6,detail:coveredStage},
    'osm:78058776': {style:'hall',elevations:{front:{blank:true}},front:236,wall:'#cecfca',roof:'#b0bab7',glass:'#729391',trim:'#b4bcb4',floors:1,height:7.3,bay:5,
      detail(c) {
        const b=bounds(c.polygon),radius=(b.right-b.left)*.5;
        const panelWidth=c.width/7;
        for(let j=0;j<7;j++) {
          const sx=(j-3)*panelWidth;
          c.box(sx,.68,-.14,panelWidth*.86,4.52,.31,'#94999a');
          c.box(sx,.73,-.32,panelWidth*.86-.18,4.32,.07,'#e8e8e4');
        }
        for(const side of [-1,1]){
          const x=side*c.width*.436;
          c.box(x,0,.075,c.width*.123,c.height+1.50,1.74,'#cdceca','panel');
        }
        c.box(0,.07,-.76,1.36,6.52,1.59,'#adb0ae','panel');
        for(let i=0;i<14;i++) {
          const t0=Math.PI*i/14,t1=Math.PI*(i+1)/14;
          const a=b.x-radius*Math.cos(t0),d=b.x-radius*Math.cos(t1);
          const y=c.height+2.8*Math.sin(t0),h=c.height+2.8*Math.sin(t1);
          c.face([[a,y,b.near-.42],[d,h,b.near-.42],[d,h,b.far+.33],[a,y,b.far+.33]],'#95a777','corrugated');
          for(const z of [b.near-.42,b.far+.33]){
            c.face([[a,c.height,z],[d,c.height,z],[d,h,z],[a,y,z]],'#e1e0d6');
            c.face([[a,y-.38,z],[d,h-.38,z],[d,h,z],[a,y,z]],'#92a270');
          }
        }
      }},
    'W10': {style:'utility',openings:{sill:.59,head:.85,width:.46,sash:'single'},wall:'#dbdcd6',roof:'#acb3af',glass:'#586b71',trim:'#e2e4dc',front:300,elevations:{front:{blank:true}},floors:2,height:7.8,bay:5.0,
      detail(c) {
        for(const [u,width,top] of [[-.015,.145,4.32],[.223,.095,2.90]]) {
          const x=c.width*u,w=c.width*width;
          c.box(x,.04,-.08,w+.29,top+.18,.16,'#727c7c');
          c.box(x,.06,-.18,w,top,.08,'#adb4b3','corrugated');
          for(let k=.32;k<top;k+=.32)c.box(x,k,-.24,w,.027,.048,'#929c9b');
        }
        const bays=Math.max(3,Math.round(c.width/3.15));
        for(let i=0;i<bays;i++){
          const x=((i+.5)/bays-.5)*c.width;
          c.box(x,5.85,-.09,1.07,1.09,.18,'#546b72','glass');
        }
        for(const sx of [-.38,.12,.35]) {
          c.box(c.width*sx,2.91,-.08,1.85,.69,.18,'#57696c','glass');
          c.box(c.width*sx,2.91,-.19,.08,.69,.05,'#b6bcb9');
        }
        const sill=c.groundAt(c.width*.35,-.42)+.025;
        c.box(c.width*.35,sill,-.13,.89,2.13,.28,'#7d8887');
        c.box(c.width*.35+.31,sill+.96,-.295,.12,.035,.07,'#d0d3ca');
        c.sign('Aerospace Eng Lab',-c.width*.013,4.89,-.16,8.6,.68,{ink:'#293858',paper:null});
        c.sign('W10',c.width*.43,7.40,-.14,2.95,1.02,{ink:'#638743',paper:null});
      }},
    'W11': {style:'dorm',openings:{sash:'pair',sill:.24,head:.80,width:.54},wall:'#daddd6',roof:'#969e9b',glass:'#647786',trim:'#d6dbd2',front:145,floors:13,height:40.8,bay:3.25,anchor:[-441.3,-226.2],
      detail(c) {
        edges(c,e=>{
          if(e.len<6.5) return;
          if(e.len<12) {
            e.quad(.1,e.len-.1,.15,c.height+1,.19,'#d3d5ce');
            e.quad(.1,e.len-.1,.15,c.height*.28,.21,'#938a63');
            return;
          }
          const bays=Math.max(1,Math.round(e.len/11));
          for(let i=0;i<bays;i++){
            const x=(i+.5)*e.len/bays,w=Math.min(3.6,e.len/bays*.75);
            bay(c,e,x-w/2,x+w/2,.16,c.height+.9,.38,'#737d85','#8a969b');
            for(let f=1;f<c.floors;f++) {
              const bottom=f*c.height/c.floors+.44;
              e.quad(x-w*.36,x+w*.36,bottom,(f+1)*c.height/c.floors-.48,.41,'#97aab4');
              e.quad(x-w*.36,x+w*.36,bottom+.67,bottom+.76,.44,'#c0c9c7');
            }
          }
        });
        mappedEntries(c,[[-441.3,-226.2],[-466.5,-210.4],[-461.3,-203.9],[-436.6,-218.9]],c.polygon,.46);
      }},
    'W12': {custom:true,skirt:false,front:'W',floors:1,height:4.6,
      detail(c) {
        // The OSM perimeter includes the low walled service yard on both sides of the shed.
        const b=bounds(c.polygon);
        const w=Math.min(8.8,(b.right-b.left)*.38),d=Math.min(10.1,(b.far-b.near)*.85);
        const [cornerX,cornerZ]=c.localPoint(-345.76,146.48),x=cornerX-w/2,z=cornerZ+d/2;
        const z0=z-d*.5,z1=z+d*.5,y=c.groundAt(x,z),wall='#e1e1d7';
        edges(c,e=>{
          const a=e.point(0,0),v=e.point(e.len,0);
          const ay=c.groundAt(a[0],a[2]),by=c.groundAt(v[0],v[2]);
          c.face([[a[0],ay-.2,a[2]],[v[0],by-.2,v[2]],[v[0],by+.8,v[2]],[a[0],ay+.8,a[2]]],'#c5c4b5');
        });
        c.box(x+w*.17,y,z,w*.66,3.05,d,wall);
        for(const end of [z0,z1]) {
          c.box(x-w*.46,y,end,w*.08,3.05,.24,wall);
          c.face([[x-w*.5,y+2.93,end],[x+w*.5,y+2.93,end],[x,y+4.42,end]],wall);
        }
        for(const sign of [-1,1])
          c.face([[x+sign*w*.52,y+2.99,z0-.1],[x+sign*w*.52,y+2.99,z1+.1],[x,y+4.49,z1+.1],[x,y+4.49,z0-.1]],'#715551');
        c.box(x+w*.16,y+.78,z0-.06,1.1,1.57,.13,'#697c7e');
        c.box(x+w*.16,y+.78,z0-.15,.065,1.57,.08,'#c8cec4');
        // A short blue polycarbonate hood covers the south door. The adjoining windows are separate.
        const doorZ=z0+d*.235, sx=x+w*.5;
        c.box(sx+.04,y,doorZ,.14,2.11,1.0,'#93a5a0');
        for(const fraction of [.57,.84]){
          const wz=z0+d*fraction;
          c.box(sx+.04,y+.89,wz,.12,1.22,1.3,'#819f9b','glass');
          c.box(sx+.12,y+.89,wz,.07,1.22,.058,'#d1d7cd');
        }
        const canopyDepth=1.58, halfWidth=1.02;
        for(let k=0;k<6;k++){
          const arch=j=>[doorZ+halfWidth*Math.cos(Math.PI*j/6),y+2.44+.43*Math.sin(Math.PI*j/6)];
          const [az,ay]=arch(k),[bz,by]=arch(k+1);
          c.face([[sx,ay,az],[sx+canopyDepth,ay,az],[sx+canopyDepth,by,bz],[sx,by,bz]],'#7089b8','glass');
          strut(c,[sx+canopyDepth,ay,az],[sx+canopyDepth,by,bz],.034,'#a5acad');
        }
        for(const side of [-1,1]){
          const poleZ=doorZ+side*halfWidth;
          const gy=c.groundAt(sx+canopyDepth,poleZ);
          c.cylinder(sx+canopyDepth,gy,poleZ,.034,Math.max(.2,y+2.44-gy),'#929b9b',8);
        }
        c.cylinder(x,y+4.4,z,.065,2.05,charcoal,6);
        for(let k=0;k<3;k++) c.box(x,y+4.96+k*.53,z,1.05-.18*k,.04,.055,charcoal);
      }},
    'osm:1257679880': {custom:true,front:210,anchor:[-74.3,399.2],floors:7,height:28.4,detail:metaConvergence},
    'osm:49931909': {style:'glass',openings:{sash:'transom',width:.92},wall:'#dcded6',glass:'#7398a1',trim:'#dcded6',roof:'#a7aaa2',front:'S',floors:5,height:18.6,bay:2.8,
      detail(c) {
        const w=c.width;
        // The red rails belong to the glazed south wing. The grey service wing is a separate footprint.
        for(let i=0;i<5;i++) c.box((i-2)*w*.206,.1,-.22,.31,c.height-.30,.49,'#ac604d');
        for(let f=1;f<=5;f++) c.box(0,f*c.height/5-.31,-.14,w,.27,.32,'#e0dfd8');
        c.box(0,3.45,-.71,w*.46,.37,1.48,'#bb624f');
        frontGlazing(c,0,-.51,c.groundAt(0,-.61)+.03,3.2,2.65);
        for(let k of [-1,1])c.box(k*w*.20,.04,-1.17,.25,3.41,.25,'#a3aeaa');
      }},
    'W16': {style:'stone',wall:'#deddd4',roof:'#a5aaa7',glass:'#64828a',trim:'#cccfca',front:'S',bay:3.6,floors:5,height:19.5,elevations:{front:{blank:true},W:{width:.91,sash:'single',sill:.13,head:.9}},
      detail(c) {
        const w=c.width,story=c.height/5;
        for(const [x,width,cap,depth] of [[-.405,.17,1.50,1.30],[-.245,.17,.91,1.05],[-.12,.09,.35,.82]]) {
          const top=c.height-cap;
          glassBay(c,w*x,w*width,.16,top,5,depth);
          for(let j=1;j<10;j++)c.box(w*x,.2+j*(top-.2)/10,-depth-.12,w*width+.08,.12,.39,'#99aaa8');
          c.box(w*x,top,-depth*.49,w*width+.12,.15,depth+.23,'#bbcac8');
        }
        for(let f=0;f<5;f++) {
          const y=f*story+1.02;
          for(const sx of [-.005,.092,.242,.306,.369]){
            const slim=sx>.20,ww=w*(slim?.020:.054);
            c.box(w*sx,y,-.062,ww+.12,1.58,.14,'#889492');
            c.box(w*sx,y+.075,-.145,ww,1.39,.05,'#536b75','glass');
            c.box(w*sx,y+.37,-.193,ww,.06,.055,'#adbbb7');
          }
        }
        glassBay(c,w*.035,w*.188,.08,2.94,1,.30);
        frontGlazing(c,w*.035,-.43,c.groundAt(w*.035,-.52)+.025,Math.max(2.1,w*.181),2.62);
        mappedEntries(c,[[144.4,493]]);
        c.box(w*.035,3.0,-.62,w*.24,.17,1.35,'#87685c');
        c.box(w*.317,c.height-.12,.80,w*.28,.90,1.73,'#deded5');
        c.sign('W16',w*.31,c.height-.9,-.15,w*.22,1.27,{ink:'#688641',paper:null});
      }},
    '서측 생활관지원실': {style:'panel',wall:'#d8d7d1',roof:'#a3a6a3',glass:'#345261',trim:'#b0b5b4',front:240,floors:1,height:3.68,plain:true,
      detail(c) {
        const w=c.width,bay=w/3;
        // The parking-lot elevation steps up over the centre pane. The signed entrance is around the NW corner.
        for(let k=-1;k<=1;k++){
          const centre=k*bay, h=k===0?5.90:3.78;
          c.box(centre,0,.57,bay,h,1.54,'#d8d8d1','panel');
          c.box(centre,.08,-.24,bay-.23,h-.39,.10,'#284a60','glass');
          c.box(centre,.82,-.31,bay-.28,.07,.07,'#617586');
          c.box(centre,h*.63,-.31,bay-.28,.046,.07,'#536b7b');
          c.box(centre,.11,-.31,.058,h-.48,.07,'#526b77');
        }
        for(const [e,stations] of entryStations(c,c.polygon,[[-350.8,279.3],[-346.8,277.1]])){
          if(stations.length!==2)continue;
          const [door,window]=stations;
          glazedEntry(e,door,.04,.12,1.98,2.36);
          e.quad(window-.72,window+.72,1.03,2.32,.06,'#527081');
          const pos=e.point(door,3.08,.09);
          c.sign('W4',...pos,1.58,.59,{ink:'#59824b',paper:null},[e.v,-e.u]);
        }
      }},
    '물탱크': {custom:true,skirt:false,front:'S',anchor:'center',floors:1,height:25.5,detail(c){
      const b=bounds(c.polygon), radius=Math.min(b.right-b.left,b.far-b.near)*.49, h=c.height;
      const floor=c.groundAt(b.x,b.z)-.28, stem=radius*.37, sides=40;
      c.cylinder(b.x,floor,b.z,stem,h*.64-floor,'#dfdfd5',sides);
      // The white shaft flares into the tank. The aerial shows a darker circular crown inside a pale rim.
      const profile=[[stem,h*.64],[radius*.39,h*.68],[radius*.58,h*.77],[radius*.84,h*.89],[radius,h*.965],[radius,h]];
      const pos=(j,r,y)=>[b.x+r*Math.cos(j*2*Math.PI/sides),y,b.z+r*Math.sin(j*2*Math.PI/sides)];
      for(let j=0;j<sides;j++){
        for(let k=1;k<profile.length;k++){
          const [ra,ya]=profile[k-1],[rb,yb]=profile[k];
          c.face([pos(j,ra,ya),pos(j+1,ra,ya),pos(j+1,rb,yb),pos(j,rb,yb)],'#e2e2da');
        }
        const inner=radius*.85;
        c.face([pos(j,radius,h),pos(j+1,radius,h),pos(j+1,inner,h),pos(j,inner,h)],'#e7e6dc');
        c.face([pos(j,inner,h),pos(j+1,inner,h),pos(j+1,inner,h-.44),pos(j,inner,h-.44)],'#8f938b');
        c.face([pos(j,inner,h-.44),pos(j+1,inner,h-.44),[b.x,h-.39,b.z]],'#777d76');
      }
    }},
    '롯데-카이스트 R&D 센터': {style:'glass',wall:'#d9ddd6',roof:'#b5bcb7',glass:'#4f777b',trim:'#d5dcd6',front:193,bay:3.15,floors:6,height:24.6,elevations:{front:{blank:true}},
      detail(c) {
        const w=c.width,step=c.height/6;
        edges(c,e=>{
          if(e.len<3.1)return;
          bay(c,e,0,e.len,.1,step,.08,'#ae654e','#925a4a');
          for(let i=1;i<Math.floor(e.len/2.7);i++)e.quad(i*2.7-.30,i*2.7+.30,1.1,1.78,.10,'#526467');
          bay(c,e,0,e.len,step,step+.34,.25,'#6e7775','#626c69');
          for(const k of [2,3,4,5,6])bay(c,e,0,e.len,step*k-.40,step*k,.36,k<3?'#737b79':'#e1e3dc','#939e9a');
          const a=e.point(0,0),n=e.point(0,0,1),o=c.localPoint(0,0),west=c.localPoint(-1,0);
          if((west[0]-o[0])*(n[0]-a[0])+(west[1]-o[1])*(n[2]-a[2])>.65){
            const bays=Math.max(2,Math.round(e.len/2.15));
            const outer=e.len*.64;
            bay(c,e,.01,outer,step*3,c.height-.42,.40,'#497582','#a7b6b1');
            bay(c,e,outer,e.len,step*3,c.height-1.05,.09,'#425759','#596665');
            for(let k=0;k<bays;k++){
              const s=(k+.5)*e.len/bays;
              if(s<outer)bay(c,e,s-.20,s+.20,step*3,c.height-.36,.63,'#d8ded8','#a8b6b3');
              else bay(c,e,s-.07,s+.07,step*3,c.height-.87,.22,'#758480','#65716c');
            }
            for(const k of [4,5])bay(c,e,0,outer,step*k-.29,step*k,.66,'#dce1da','#aab5af');
            bay(c,e,0,e.len,c.height-.82,c.height+.03,.69,'#dce1d9','#9ba7a1');
          }
        });
        // The second storey projects beyond the red brick plinth. Above it the white grid encloses three upper storeys.
        const tint='#dfe2db',panel='#4e777e',lower=step+.1;
        c.box(0,lower,-.52,w,step-.16,1.10,'#78817d');
        for(let i=0;i<9;i++) {
          const x=w*((i+.5)/9-.5);
          c.box(x,lower+.37,-1.09,w/9*.66,step-.87,.09,'#516a6c','glass');
        }
        c.box(0,step*2,-.19,w,step, .44,'#3e666a','glass');
        for(let i=0;i<=11;i++)c.box(w*(i/11-.5)*.99,step*2,-.48,.14,step,.17,'#808d86');
        c.box(0,step*3,-.22,w,3*step,.46,panel,'glass');
        const gridCols=17;
        for(let k=0;k<=gridCols;k++) {
          const x=w*(k/gridCols-.5);
          const h=k>0 && k<6 ? 2*step:3*step;
          c.box(x,step*3,-.45,w/gridCols*.32,h,.58,tint);
        }
        for(let k=3;k<=6;k++)c.box(0,k*step-(k===6?.80:.26),-.43,w+.14,k===6?.93:.39,.62,tint);
        c.box(-w*.325,step*5+.85,-.56,w*.315,.10,.30,'#9faeaa');
        c.box(w*.058,c.height,.98,w*.20,.55,2.2,tint);
        c.sign('롯데·KAIST',-w*.36,c.height-.68,-.79,w*.24,.68,{ink:'#588636',paper:null});
      }}
  };
  (window.KAIST_REALISM ||= {}).west = west;
})();
