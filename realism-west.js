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

  function frontPortal(c, width, frame, height = 3.5) {
    const w = Math.min(c.width * .85, width);
    c.box(0, .15, -.22, w, height, .46, glazing);
    c.box(0, height, -.76, w + .5, .26, 1.56, frame);
    for (const s of [-1,1]) c.box(s * w * .49, .05, -.22, .18, height, .5, frame);
    c.box(0, .15, -.47, .075, height - .1, .08, '#a7b3b5');
  }

  // The remodel keeps punched openings in terra-cotta wings between pale end cores.
  function appliedEngineering(name, front, floors, rhythm, screened) {
    return { style: 'brick', wall: '#b46c4e', roof: '#aeb2b1', glass: '#414e57', trim: '#c2b4a8',
      front, floors, height: floors * 3.75 + .65, bay: rhythm,
      detail(c) {
        edges(c, e => {
          if (e.len > 11) {
            const end = Math.min(2.5, e.len * .09);
            e.quad(0, end, .15, c.height + .12, .28, '#a8a7a1');
            e.quad(e.len-end, e.len, .15, c.height + .12, .28, '#a8a7a1');
          }
          if (screened && e.len >= 24) {
            for (let x = 6; x < e.len - 3; x += 11) {
              for (let level = 1; level < c.floors - 1; level += 2) {
                bay(c, e, x, x+1, level*c.height/c.floors, (level+2)*c.height/c.floors, .4, '#858b8b', '#a6a5a2');
              }
            }
          }
        });
        frontPortal(c, 7, '#848d90');
        c.sign(name, 0, 4.05, -.55, Math.min(c.width * .82, 8), .68);
      } };
  }

  function galleryFins(accent) {
    return c => {
      edges(c, e => {
        if (e.len < 2.4) return;
        e.quad(0, e.len, .1, 3.1, .15, '#414d51');
        const slots = Math.max(1, Math.round(e.len / 2.25)), pitch = e.len / slots;
        for (let i = 0; i < slots; i++) {
          const x = (i + .5) * pitch;
          for (let floor = 1; floor < c.floors; floor++) {
            const y = 3.25 + (floor - 1) * (c.height - 3.9) / (c.floors - 1);
            const h = (c.height - 3.9) / (c.floors - 1);
            const skew = ((floor+i) % 3 - 1) * .11;
            const p = e.point, a = x - .39 + skew, b = x + .38 + skew;
            c.face([p(a, y, .07), p(b, y, .07), p(b + .1, y + h, .07), p(a + .1, y + h, .07)], '#425663');
            c.face([p(b, y, .08), p(b + .22, y, .22), p(b + .32, y+h, .22), p(b + .1, y+h, .08)], accent);
            e.quad(a, b, y+.12, y+.24, .09, '#a5b1af');
          }
          if (i % 3 === 0) bay(c, e, x-.22, x+.22, .1, 3.26, .24, limestone, '#98998f');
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
      }
      if (e.len < 23) return;
      for (let k=c.floors-3;k<c.floors;k++) {
        const y = k*floor + floor*.33;
        bay(c, e, e.len-5.2, e.len-3, y, y+floor*.54, .50, '#536773',canopyColor);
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

  function village(code,label,wall,roof,stairColor,glazedSouth) {
    return {style:'dorm',anchor:'center',wall,roof,glass:'#72858b',trim:'#e0dfd6',floors:4,height:12.36,front:'W',bay:3.35,blank:['E','W'],
      detail(c) {
        gable(c,1.8,roof,wall);
        edges(c,e=>{
          if (Math.abs(e.v)<.9 || e.len<7) return;
          const a=e.point(0,0), outward=e.point(0,0,1), north=c.localPoint(0,-1),origin=c.localPoint(0,0);
          const enclosed = (north[0]-origin[0])*(outward[0]-a[0])+(north[1]-origin[1])*(outward[2]-a[2])>0 || glazedSouth;
          const count=Math.max(1,Math.round(e.len/6.3));
          if (e.len > 13) {
            const span = Math.min(2.25,e.len*.13), x=e.len*.53;
            e.quad(x-span/2,x+span/2,.12,c.height,.18,stairColor);
            for(let k=0;k<c.floors;k++) e.quad(x-.45,x+.45,1+k*3,2.22+k*3,.21,glazing);
          }
          for (let i=0;i<count;i++) {
            const mid=(i+.5)*e.len/count, w=Math.min(3.8,e.len/count-.3);
            if(i%2===0 && !enclosed) {
              const q=e.point;
              c.face([q(mid-.9,c.height+.15,-.35),q(mid+.9,c.height+.15,-.35),q(mid+.9,c.height+1.13,-.35),q(mid-.9,c.height+1.13,-.35)],'#c3bdb0');
              e.quad(mid-.68,mid+.68,c.height+.28,c.height+.92,-.32,glazing);
              c.face([q(mid-.99,c.height+1.18,-.28),q(mid+.99,c.height+1.18,-.28),q(mid+.99,c.height+1.28,-2.05),q(mid-.99,c.height+1.28,-2.05)],roof);
            }
            for (let f=0;f<c.floors;f++) {
              const y=f*c.height/c.floors;
              bay(c,e,mid-w/2,mid+w/2,y,y+(enclosed?2.24:.81),.62,enclosed?'#80969b':wall,'#ccccbf');
              if(enclosed) {
                for (const j of [-1,0,1]) e.quad(mid+j*w*.26-.045,mid+j*w*.26+.045,y+.08,y+2.24,.64,'#d7dad3');
              } else {
                e.quad(mid-w/2,mid+w/2,y+.83,y+1.0,.65,charcoal);
              }
            }
          }
        });
        c.sign(code,0,c.height-.95,-.1,2.8,.74);
        c.sign(label,0,c.height-2.22,-.1,c.width*.84,.50);
      }};
  }

  function galileiRoof(c) {
    edges(c,e=>{
      if(e.len<10) return;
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
      detail(c) {
        edges(c,e=>{
          if(e.len<8) return;
          const w=Math.min(7,e.len*.36);
          e.quad(.2,w,.12,c.height*.83,.22,'#c78559');
          for(let f=0;f<12;f++) e.quad(w*.3,w*.72,f*c.height/15+.85,(f+1)*c.height/15-.58,.25,'#536d80');
        });
        const w=Math.min(c.width*.45,4.8);
        c.box(0,.12,-.47,w,c.height+1.5,1.0,'#e4e4e0');
        const cw=w*.53;
        for(let f=1;f<c.floors;f++) c.box(0,f*c.height/15+.35,-1,cw,1.65,.12,'#79929b');
      }};
  }

  // Open stage with barrel vault, visible triangulated steel and a stepped fan of seating.
  function coveredStage(c) {
    const b=bounds(c.polygon), span=b.right-b.left, depth=b.far-b.near;
    const cx=b.x, radius=span*.47, stageZ=b.z;
    const canopyDepth=depth*.82, leftZ=stageZ-canopyDepth*.50, rightZ=leftZ+canopyDepth;
    const source=c;
    const base=Math.max(...[leftZ,stageZ,rightZ].flatMap(z=>[-radius,0,radius].map(dx=>source.groundAt(cx+dx,z))))+.1;
    c={...source,
      box(x,y,z,...rest){source.box(x,y+base,z,...rest);},
      cylinder(x,y,z,...rest){source.cylinder(x,y+base,z,...rest);},
      face(points,tint){source.face(points.map(([x,y,z])=>[x,y+base,z]),tint);},
      groundAt(x,z){return source.groundAt(x,z)-base;}
    };
    const spring=5.2,rise=7.4,segments=18;
    const arch=(j,yOffset=0)=>[cx-radius*Math.cos(j*Math.PI/segments),spring+rise*Math.sin(j*Math.PI/segments)+yOffset];
    const beam=(a,b,z,color,thick)=>{
      const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy);
      const nx=dy/l*thick*.5,ny=-dx/l*thick*.5;
      c.face([[a[0]-nx,a[1]-ny,z],[a[0]+nx,a[1]+ny,z],[b[0]+nx,b[1]+ny,z],[b[0]-nx,b[1]-ny,z]],color);
    };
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
    for(let i=0;i<segments;i++) {
      const a=arch(i),d=arch(i+1);
      c.face([[...a,leftZ],[...d,leftZ],[...d,rightZ],[...a,rightZ]],'#5a796f');
      c.face([[...arch(i,-.14),leftZ],[...arch(i+1,-.14),leftZ],[...arch(i+1,-.14),rightZ],[...arch(i,-.14),rightZ]],'#32634d');
      for(const z of [leftZ,leftZ+canopyDepth*.48,rightZ]) {
        beam(a,d,z,'#90ac90',.17);
        beam(arch(i,-.85),arch(i+1,-.85),z,'#749478',.13);
        beam(arch(i,i%2?-.85:0),arch(i+1,i%2?0:-.85),z,'#91ad93',.11);
      }
      if(i%3===0) c.box(a[0],a[1]-.9,(leftZ+rightZ)/2,.14,.14,canopyDepth,'#72947e');
    }
    for(const x of [cx-radius,cx+radius]) for(const z of [leftZ+.25,rightZ-.25]){
      c.cylinder(x,.12,z,.26,spring-.12,'#70917a',8);
    }
    for(let j=3;j<segments-2;j+=3){
      const [x,y]=arch(j,-.2);
      c.cylinder(x,spring+1.25,leftZ+1.2,.052,Math.max(.12,y-spring-1.25),'#677b6b',5);
    }
    for(const z of [leftZ+1.2,leftZ+3.0]) c.box(cx,spring+1,z,radius*1.26,.27,.28,charcoal);
    for(const side of [-1,1]) c.box(cx+side*radius*.625,spring+1,leftZ+2.1,.16,.26,1.8,charcoal);
    for(let j=-4;j<=4;j++) c.box(cx+j*radius*.125,spring+.65,leftZ+1.15,.44,.34,.39,'#282e33');

  }

  function terracedSeats(c) {
    // The stage and audience have overlapping map polygons but separate ground anchors.
    const [cx,stageZ] = c.localPoint(-265.7,-94.1);
    const canopyDepth=13;
    const rearRadius=32;

    const seatPoint=(r,t,y)=>[cx+Math.sin(t)*r,y,stageZ-.22*canopyDepth-Math.cos(t)*r];
    const start=7.5,rows=12,pitch=(rearRadius-start)/rows;
    let previousHeight=-Infinity;
    for(let row=0;row<rows;row++) {
      const r=start+row*pitch;
      // Choose a level tread above the high point of this arc in the game's elevation grid.
      let y=previousHeight+.31;
      for(let j=0;j<=20;j++){
        const [x,,z]=seatPoint(r+pitch,-Math.PI*.38+j*Math.PI*.76/20,0);
        y=Math.max(y,c.groundAt(x,z)+.14);
      }
      for(let k=0;k<20;k++) {
        const step=Math.PI*.76/20, t=-Math.PI*.38+k*step+(k%5===0?.025:0);
        const u=-Math.PI*.38+(k+1)*step-(k%5===4?.025:0);
        const a=seatPoint(r,t,y),b=seatPoint(r,u,y),d=seatPoint(r+pitch,u,y),e=seatPoint(r+pitch,t,y);
        c.face([a,b,d,e],'#c9c7b7');
        const foot=q=>[q[0],c.groundAt(q[0],q[2])-.10,q[2]];
        const bottom=q=>[q[0],row?previousHeight:foot(q)[1],q[2]];
        c.face([bottom(a),bottom(b),b,a],'#a5a59b');
        if(k%5===0) c.face([foot(a),foot(e),e,a],'#b3b3a6');
        if(k%5===4) c.face([foot(b),foot(d),d,b],'#b3b3a6');
        if(row===rows-1)c.face([foot(d),foot(e),e,d],'#b8b8a9');
      }
      previousHeight=y;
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
      const outward=e.point(0,0,1)[2]-e.point(0,0)[2],wavy=outward<-.32;
      for(let k=0;k<c.floors;k++) {
        const y=k*f;
        e.quad(0,e.len,y,y+f,0,k===0?'#455457':'#497387');
        for(let j=0;j<bays;j++) {
          const start=j*pitch,end=(j+1)*pitch;
          const cladding=k===0 && outward<.3 && j%6<4;
          const silverPier=k>1 && k<6 && !wavy && j%3===0;
          const tint=cladding?'#827b67':silverPier?'#afc0c3':['#548098','#80a5b5','#517a92','#668b9d'][(j+k)%4];
          e.quad(start+.035,end-.035,y+.18,y+f-.22,.025,tint);
          if(k<3 && !cladding) e.quad(start+.035,end-.035,y+f*.49,y+f*.49+.065,.04,'#99aeb2');
          if(e.len>3) e.quad(start,start+.055,y+.12,y+f-.22,.055,'#a2afb1');
        }
        const edge=k<2?.38:1.05;
        if ((k===2 || k===3) && wavy && e.len>15) {
          for(let j=0;j<bays;j++){
            const a=j*pitch,b=(j+1)*pitch;
            const bottom=x=>y+f-edge-.68*f*Math.exp(-(((x/e.len-.65)/.18)**2));
            const p=e.point, ya=bottom(a),yb=bottom(b);
            c.face([p(a,ya,.44),p(b,yb,.44),p(b,yb+edge,.44),p(a,ya+edge,.44)],'#d5d9d7');
            c.face([p(a,ya,0),p(b,yb,0),p(b,yb,.44),p(a,ya,.44)],'#a1adb0');
          }
        } else bay(c,e,0,e.len,y+f-edge,y+f,.44,'#d5d9d7','#9ca7ab');
      }
    });
    const b=bounds(outline);
    const arrayWidth=(b.right-b.left)*.63, run=(b.far-b.near)*.13;
    for(const z of [.22,.43,.64]) slopedArray(c,b.x,b.near+(b.far-b.near)*z,arrayWidth,run,.55,c.height+.05);
    for(let i=0;i<outline.length;i++){
      const a=outline[i],d=outline[(i+1)%outline.length];
      c.face([[b.x,c.height,b.z],[a[0],c.height,a[1]],[d[0],c.height,d[1]]],'#b6bab8');
    }
  }

  function slopedArray(c,x,z,w,run,rise,y) {
    const p=(dx,dz,lift=0)=>[x+dx,y+rise*dz/run+lift,z+dz];
    c.face([p(-w/2,0),p(w/2,0),p(w/2,run),p(-w/2,run)],'#e0e3dd');
    const strips=Math.max(2,Math.round(w/1.4)), step=w/strips;
    for(let i=0;i<strips;i++){
      const a=-w/2+i*step+.10,b=a+step-.20;
      c.face([p(a,.15,.035),p(b,.15,.035),p(b,run-.15,.035),p(a,run-.15,.035)],'#475867');
    }
    for(const s of [-1,1]) c.box(x+s*w*.4,y,z+run-.16,.17,rise,.2,'#819093');
  }

  const west = {
    'W1': appliedEngineering('응용공학동',260,3,3.7,false),
    'W1-1': appliedEngineering('신소재공학과',212,5,3.55,true),
    'W1-2': appliedEngineering('건설및환경공학과',190,5,3.25,false),
    'W1-3': appliedEngineering('생명화학공학과',145,6,3.75,false),
    'W2': {style:'ribbon',wall:'#d9ddd7',roof:'#7f9b8e',glass:'#628888',trim:'#c4c9c3',front:147,bay:3.4,floors:3,
      detail(c) {
        // The PV canopy occupies the rounded eastern wing on the lawn side.
        const [x,z]=c.localPoint(7.6,296);
        slopedArray(c,x,z-5,24,9,4.9,c.height+.24);
        const [sx,sz]=c.localPoint(-34,326.7);
        c.cylinder(sx,0,sz,2.8,c.height+2.0,'#d1d2cb',20);
        for(let i=1;i<=3;i++) c.cylinder(sx,i*c.height/3-1.65,sz,2.84,.70,'#657578',20);
      }},
    'W2-1': {style:'ribbon',wall:'#914f42',roof:'#a86b51',glass:'#536e76',trim:'#765448',front:'S',bay:3.7,floors:2,
      detail(c) {
        const [x,z]=c.localPoint(-57.5,274);
        c.box(x,.15,z,3.9,c.height+2.55,3.8,'#a18a75');
        c.box(x,c.height+2.7,z,4.15,1.7,4.1,'#628a96');
        c.box(x,c.height+4.4,z,4.5,.24,4.46,'#ced3cd');
      }},
    'W3': {style:'dorm',wall:'#ded9c4',roof:'#57564e',glass:'#576566',trim:'#bab9a9',front:145,bay:3.25,floors:3,height:9.75,detail:galileiRoof},
    'W4-1': {style:'panel',wall:'#ebe9df',roof:'#b5b8aa',trim:'#e6e6dd',front:'W',floors:8,height:25.7,blank:allSides,detail:galleryFins('#bd9a34')},
    'W4-2': {style:'panel',wall:'#e7e9e3',roof:'#b0b5af',trim:'#e0e4df',front:'W',floors:8,height:25.7,blank:allSides,detail:galleryFins('#5b95aa')},
    'W4-3': {style:'dorm',wall:'#e2dfd5',roof:'#b4b7ac',glass:'#606f74',trim:'#d8d7cb',front:'S',bay:3.05,
      floors:8,height:25.4,detail:balconyTowers('#a1b284','#c0a080')},
    'W4-4': {style:'dorm',wall:'#deded2',roof:'#b7bab0',glass:'#63717a',trim:'#d3d5ca',front:'W',bay:3.15,
      floors:15,height:46.9,detail:balconyTowers('#a1b486','#c2a68b')},
    'W5-1': village('W5-1','1','#e7e2d1','#785149','#cbb8a3',false),
    'W5-2': village('W5-2','Startup Village','#dfdacc','#694b45','#bea99b',true),
    'W5-3': village('W5-3','International Village C','#dfdbd0','#625149','#c5b9a6',true),
    'W5-4': village('W5-4','International Village A','#e6ddce','#744d47','#c9a24b',false),
    'W5-5': village('W5-5','International Village B','#e8e1d2','#854e46','#d0aa4f',false),
    '미르관': homeTower(true),
    '나래관': homeTower(false),
    'osm:504247912': {style:'glass',wall:'#60483f',roof:'#644d43',glass:'#648087',trim:'#6d5447',front:'N',bay:2.25,floors:2,height:7.4,
      detail(c) {
        const w=Math.min(c.width,12);
        c.box(0,3.5,-.55,w,.55,1.1,'#4c413a');
        for(const sign of [-1,1]) c.cylinder(sign*w*.41,.03,-.44,.23,3.5,'#a5a7a2',10);
      }},
    'W7': {style:'dorm',wall:'#dcded1',roof:'#898e83',glass:'#526263',trim:'#d7d8c9',front:'W',floors:4,height:13.6,bay:3.9,
      detail(c) {
        frontPortal(c,4.2,'#cdcec0');
        c.face([[-2.4,3.4,-.98],[2.4,3.4,-.98],[0,5.5,-.98]],'#dfdfd3');
        c.box(0,c.height-.08,.85,2.9,1.65,2.25,'#e0e0d5');
        c.face([[-1.45,c.height+1.54,-.28],[1.45,c.height+1.54,-.28],[0,c.height+2.55,-.28]],'#e0e0d5');
      }},
    'W8': {style:'ribbon',wall:'#dfdfd7',roof:'#a1a69d',glass:'#557d8f',trim:'#cfd2c9',front:'S',floors:3,bay:3,
      detail(c) {
        const w=Math.min(c.width*.82,11.2); glassBay(c,0,w,0,6.0,2,.7);
        for(const s of [-1,1]) c.box(s*w*.5,.05,-.91,.38,6.4,.4,'#aa443b');
        c.box(0,6.22,-.91,w+.38,.36,.4,'#b44a40');
      }},
    'W8-1': {style:'panel',wall:'#e0e1db',glass:'#435864',trim:'#c8ceca',roof:'#a4ada7',front:'E',bay:3.9,floors:4,blank:['E'],
      detail(c) {
        const w=c.width*.43; glassBay(c,-c.width*.275,w,2.45,c.height+.22,4,1.34);
        for(let i=0;i<4;i++){
          const x=c.width*(.025+i*.135),bayWidth=c.width*.094;
          glassBay(c,x,bayWidth,1.13,c.height-1.67,3,.21);
          c.box(x-bayWidth*.55,.21,-.39,.47,c.height-1.88,.8,'#e1e2db');
        }
        c.sign('W8-1',c.width*.39,c.height-.74,-.17,2.9,.72);
        slopedArray(c,c.width*.17,1.0,Math.min(c.width*.49,11.6),4.65,1.9,c.height+.08);
      }},
    'W9': {custom:true,skirt:false,front:224,floors:1,height:3.5,detail:terracedSeats},
    'osm:1527786067': {custom:true,skirt:false,front:225,floors:1,height:12.6,detail:coveredStage},
    'osm:78058776': {style:'hall',front:146,wall:'#d1d3c9',roof:'#b0bab7',glass:'#729391',trim:'#b4bcb4',floors:1,height:7.3,bay:5,
      detail(c) {
        const b=bounds(c.polygon),radius=(b.right-b.left)*.5;
        for(let i=0;i<14;i++) {
          const t0=Math.PI*i/14,t1=Math.PI*(i+1)/14;
          const a=b.x-radius*Math.cos(t0),d=b.x-radius*Math.cos(t1);
          const y=c.height+2.8*Math.sin(t0),h=c.height+2.8*Math.sin(t1);
          c.face([[a,y,b.near],[d,h,b.near],[d,h,b.far],[a,y,b.far]],i%2?'#b0bdbc':'#b4c0be');
          for(const z of [b.near,b.far]) c.face([[a,c.height,z],[d,c.height,z],[d,h,z],[a,y,z]],'#c0c8c3');
        }
      }},
    'W10': {style:'utility',wall:'#dbdcd6',roof:'#acb3af',glass:'#586b71',trim:'#e2e4dc',front:'N',floors:2,height:7.8,bay:5.0,
      detail(c) {
        const w=Math.min(c.width*.82,10.5);
        c.box(0,.1,-.32,w,3.26,.7,'#d3d4cd');
        c.box(0,.88,-.70,w*.34,1.2,.09,'#586e73');
        const shutter=Math.min(c.width*.34,5.3), sx=c.width*.28;
        c.box(sx,.08,-.16,shutter,3.55,.34,'#90989a');
        for(let j=1;j<13;j++) c.box(sx,j*.27,-.36,shutter,.032,.06,'#788285');
        c.sign('항공우주공학 실험동 W10',0,c.height-.6,-.2,Math.min(c.width*.9,12),.62);
      }},
    'W11': {style:'dorm',wall:'#daddd6',roof:'#969e9b',glass:'#647786',trim:'#d6dbd2',front:145,floors:13,height:40.8,bay:3.25,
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
            for(let f=1;f<c.floors;f++) e.quad(x-w*.36,x+w*.36,f*c.height/c.floors+.58,(f+1)*c.height/c.floors-.6,.41,'#a4b9c1');
          }
        });
      }},
    'W12': {custom:true,skirt:false,front:'W',floors:1,height:4.6,
      detail(c) {
        // The OSM perimeter includes the low walled service yard on both sides of the shed.
        const b=bounds(c.polygon),x=b.x,z=b.z;
        const w=Math.min(8.8,(b.right-b.left)*.38),d=Math.min(10.1,(b.far-b.near)*.85);
        const z0=z-d*.5,z1=z+d*.5,y=c.groundAt(x,z),wall='#dcd9cc';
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
          c.face([[x+sign*w*.52,y+2.99,z0-.1],[x+sign*w*.52,y+2.99,z1+.1],[x,y+4.49,z1+.1],[x,y+4.49,z0-.1]],'#807b70');
        c.box(x+w*.16,y+.78,z0-.06,1.1,1.57,.13,'#697c7e');
        c.box(x+w*.16,y+.78,z0-.15,.065,1.57,.08,'#c8cec4');
        c.box(x+w*.5,y,z-.3,.14,2.17,1.12,'#8b897b');
        c.cylinder(x,y+4.4,z,.065,2.05,charcoal,6);
        for(let k=0;k<3;k++) c.box(x,y+4.96+k*.53,z,1.05-.18*k,.04,.055,charcoal);
      }},
    'osm:1257679880': {custom:true,front:210,floors:7,height:28.4,detail:metaConvergence},
    'osm:49931909': {style:'glass',wall:'#dcded6',glass:'#7398a1',trim:'#dcded6',roof:'#a7aaa2',front:'S',floors:5,height:18.6,bay:2.7,blank:['E'],
      detail(c) {
        const w=c.width;
        for(let i=0;i<4;i++) c.box((i-1.5)*w*.21,.1,-.21,.43,c.height-.36,.47,'#bf735d');
        c.box(0,3.45,-.58,w*.46,.35,1.22,'#c16c55');
        edges(c,e=>{
          const east=c.localPoint(1,0), origin=c.localPoint(0,0), outward=e.point(0,0,1), a=e.point(0,0);
          if((east[0]-origin[0])*(outward[0]-a[0])+(east[1]-origin[1])*(outward[2]-a[2])>.78){
            e.quad(0,e.len,0,c.height,.04,'#87898b');
            for(const h of [.36,.70]) e.quad(.1,e.len-.1,c.height*h,c.height*(h+.063),.07,'#555b62');
          }
        });
      }},
    'W16': {style:'stone',wall:'#deddd4',roof:'#a5aaa7',glass:'#64828a',trim:'#cccfca',front:'S',bay:3.6,floors:5,height:19.5,
      detail(c) {
        const w=c.width*.42; glassBay(c,-c.width*.27,w,.15,c.height-.48,5,.86);
        for(let i=1;i<10;i++) c.box(-c.width*.27,i*c.height/10,-.99,w+.25,.14,.36,'#9da8a4');
        c.box(c.width*.38,c.height-.12,.74,c.width*.18,.94,1.65,'#d9d9cf');
        c.sign('W16',c.width*.38,c.height-.6,-.2,2.6,.76);
      }},
    '서측 생활관지원실': {style:'panel',wall:'#d8d7ca',roof:'#9ca4a0',glass:'#729097',trim:'#b5bbb4',front:312,bay:3.65,floors:1,plain:true,
      detail(c) {
        const w=c.width;
        c.box(w*.27,.07,-.11,Math.min(w*.18,2),2.52,.23,'#516879');
        c.box(-w*.27,.85,-.11,Math.min(w*.18,2),1.25,.23,'#657e8b');
        c.sign('W4',w*.30,c.height-.56,-.18,2.26,.80);
      }},
    '물탱크': {custom:true,skirt:false,front:'S',floors:1,height:5.25,detail(c){
      const b=bounds(c.polygon), r=Math.min(b.right-b.left,b.far-b.near)*.49;
      const base=Math.min(...c.polygon.map(q=>c.groundAt(...q)))-.25;
      c.cylinder(b.x,base,b.z,r,4.65-base,'#c2c5b8',28);
      for(const y of [.32,2.65,4.60]) c.cylinder(b.x,y,b.z,r+.085,.115,'#a2a89c',28);
      c.cylinder(b.x,4.72,b.z,r*.96,.22,'#d8dbcd',28);
      c.cylinder(b.x,4.94,b.z,r*.26,.29,'#adb3a8',12);
    }},
    '롯데-카이스트 R&D 센터': {style:'glass',wall:'#d6ddd6',roof:'#bec4bd',glass:'#4a7378',trim:'#d5dcd6',front:212,bay:2.9,floors:6,height:24.6,
      detail(c) {
        edges(c,e=>{
          if(e.len<4) return;
          for(const f of [1,4,5,6]) bay(c,e,0,e.len,f*c.height/6-.35,f*c.height/6,.3,limestone,'#b8c3c0');
        });
        frontPortal(c,6.45,'#adb6af');
        c.sign('LOTTE × KAIST R&D CENTER',0,4.32,-.46,Math.min(12,c.width*.9),.67);
      }}
  };
  (window.KAIST_REALISM ||= {}).west = west;
})();
