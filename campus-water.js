/* OSM water outlines in world metres. Both terrain and visible water use these shores. */
(() => {
  "use strict";

  function inside(x, z, ring) {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[j],
        b = ring[i];
      if (a[1] > z !== b[1] > z && x < a[0] + ((z - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) hit = !hit;
    }
    return hit;
  }
  function bounds(ring) {
    const xs = ring.map((p) => p[0]),
      zs = ring.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
  }
  function clipRing(ring, box) {
    let points = ring;
    for (const [axis, limit, sign] of [
      [0, box[0], 1],
      [1, box[1], 1],
      [0, box[2], -1],
      [1, box[3], -1]
    ]) {
      const next = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i],
          b = points[(i + 1) % points.length];
        const from = (a[axis] - limit) * sign,
          to = (b[axis] - limit) * sign;
        if (from >= 0) next.push(a);
        if (from < 0 !== to < 0) {
          const t = from / (from - to);
          next.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
        }
      }
      points = next;
    }
    return points;
  }
  function survey(data, raw, medianTerrain) {
    const lakes = [],
      info = window.KaistRoadData;
    // The two surveyed river polygons meet along the same pair of OSM nodes.
    // Anchor both to the same DEM profile there. The higher Yuseongcheon
    // reach starts upstream of the common bank. Depths are visual estimates.
    const confluence = raw(253, 671.9);
    const downstream = (x) => confluence - 0.0013 * (x - 253);
    const yuseong = (x) => downstream(x) + Math.max(0, 20.6 - x) * 0.009;
    for (const a of data.a) {
      if (a.t !== "water") continue;
      const outer = clipRing(a.p, data.bounds);
      if (outer.length < 3) continue;
      const tags = info.forArea(a);
      // OSM relation 67488 has several outer members extending beyond the
      // extract. Its six islands within this tile are also mapped as grassland.
      const gap = tags.osmRelation === 67488;
      const river = gap || tags.water === "river";
      const level = river ? 0 : medianTerrain([outer]);
      const holes = (tags.holes || []).map((r) => clipRing(r, data.bounds)).filter((r) => r.length >= 3);
      lakes.push({
        name: gap ? "갑천" : river ? "유성천" : a.n || "연못",
        outer,
        holes,
        box: bounds(outer),
        levelAt: gap ? downstream : river ? yuseong : () => level,
        depth: river ? 1.35 : 1.05
      });
    }

    // Tandongcheon is mapped as a centreline. The dark low-water channel
    // between the grassy banks is about 6–10 m wide in the aerial imagery.
    const stream = data.r.find((a) => a.t === "waterway" && a.n === "탄동천");
    if (stream) {
      const [l, t, r, b] = data.bounds;
      const p = stream.p.filter(([x, z]) => l - 250 < x && x < r + 250 && t - 250 < z && z < b + 250);
      const left = [],
        right = [];
      for (let i = 0; i < p.length; i++) {
        const [x, z] = p[i],
          a = p[Math.max(0, i - 1)],
          c = p[Math.min(i + 1, p.length - 1)];
        const dx = c[0] - a[0],
          dz = c[1] - a[1],
          len = Math.hypot(dx, dz);
        if (!len) continue;
        const width = x < 200 ? 4.7 : x < 670 ? 3.3 : 4.1;
        left.push([x - (dz * width) / len, z + (dx * width) / len]);
        right.push([x + (dz * width) / len, z - (dx * width) / len]);
      }
      const outer = clipRing(left.concat(right.reverse()), data.bounds);
      if (outer.length >= 3) {
        const start = raw(-3.6, -807.1),
          end = raw(961.2, -792.1);
        lakes.push({
          name: stream.n,
          outer,
          holes: [],
          box: bounds(outer),
          depth: 0.45,
          levelAt: (x) => start + ((end - start) * (x + 3.6)) / 964.8
        });
      }
    }
    return lakes;
  }
  function contains(body, x, z) {
    const b = body.box;
    return (
      x >= b[0] &&
      x <= b[2] &&
      z >= b[1] &&
      z <= b[3] &&
      inside(x, z, body.outer) &&
      !body.holes.some((ring) => inside(x, z, ring))
    );
  }
  function surfaceGeometry(K, body) {
    const T = K.T,
      asVec = (ring) => ring.map((p) => new T.Vector2(...p));
    const rim = asVec(body.outer),
      islands = body.holes.map(asVec);
    const tris = T.ShapeUtils.triangulateShape(rim, islands),
      p = rim.concat(...islands),
      xyz = [],
      index = [];
    // The tributary changes slope upstream of the confluence; subdivide at
    // the DEM intervals to keep it coincident with the sampled water level.
    const append = (cell) => {
      const start = xyz.length / 3;
      for (const [x, z] of cell) xyz.push(x, body.levelAt(x, z), z);
      for (let j = 1; j < cell.length - 1; j++) index.push(start, start + j + 1, start + j);
    };
    for (const tri of tris) {
      const cell = tri.map((i) => [p[i].x, p[i].y]);
      if (body.name === "유성천") K.drapeGround(cell, append);
      else append(cell);
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    g.setIndex(index);
    g.computeBoundingSphere();
    return g;
  }

  // A reflected view of the game world is sampled only by the campus pond.
  // Keep the previous camera projection with the cached image between draws.
  function pondReflection(K, pond, stage, uniforms) {
    const T = K.T,
      mirror = new T.PerspectiveCamera(),
      size = K.tier === "low" ? 224 : 448;
    const target = new T.WebGLRenderTarget(size, Math.round(size * 0.63));
    const up = new T.Vector3(0, 1, 0),
      direction = new T.Vector3(),
      eye = new T.Vector3(),
      lastEye = new T.Vector3(Infinity, 0, 0);
    const plane = new T.Plane(),
      clip = new T.Vector4(),
      corner = new T.Vector4(),
      lastFacing = new T.Quaternion();
    let lastTime = -Infinity;
    uniforms.reflectionMap.value = target.texture;
    pond.onBeforeRender = (renderer, scene, camera) => {
      eye.setFromMatrixPosition(camera.matrixWorld);
      if (eye.y < stage || Math.hypot(eye.x - 142, eye.z - 219) > 215) {
        uniforms.hasReflection.value = 0;
        return;
      }
      uniforms.hasReflection.value = 1;
      const now = performance.now(),
        d = lastEye.distanceToSquared(eye),
        turn = camera.quaternion.angleTo(lastFacing);
      if (d < 0.0001 && turn < 0.0001 && now - lastTime < 1200) return;
      if (d < 3 && turn < 0.09 && now - lastTime < (K.tier === "low" ? 300 : 180)) return;
      lastTime = now;
      lastEye.copy(eye);
      lastFacing.copy(camera.quaternion);
      mirror.position.set(eye.x, 2 * stage - eye.y, eye.z);
      camera.getWorldDirection(direction).reflect(up);
      mirror.up.setFromMatrixColumn(camera.matrixWorld, 1).reflect(up);
      mirror.lookAt(direction.add(mirror.position));
      mirror.updateMatrixWorld(true);
      mirror.projectionMatrix.copy(camera.projectionMatrix);
      uniforms.mirrorView.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
      // Make the horizontal water plane the reflected camera's near plane.
      plane.set(up, -stage - 0.015).applyMatrix4(mirror.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      corner.set(Math.sign(clip.x), Math.sign(clip.y), 1, 1).applyMatrix4(camera.projectionMatrixInverse);
      clip.multiplyScalar(2 / clip.dot(corner));
      const e = mirror.projectionMatrix.elements;
      e[2] = clip.x;
      e[6] = clip.y;
      e[10] = clip.z + 1;
      e[14] = clip.w;
      mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
      const previous = renderer.getRenderTarget(),
        shadow = renderer.shadowMap.autoUpdate;
      pond.visible = false;
      renderer.shadowMap.autoUpdate = false;
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene, mirror);
      } finally {
        renderer.setRenderTarget(previous);
        renderer.shadowMap.autoUpdate = shadow;
        pond.visible = true;
      }
    };
  }

  function material(K, time) {
    const T = K.T;
    return new T.ShaderMaterial({
      side: T.DoubleSide,
      fog: true,
      uniforms: {
        ...T.UniformsUtils.clone(T.UniformsLib.fog),
        time,
        reflectionMap: { value: null },
        mirrorView: { value: new T.Matrix4() },
        hasReflection: { value: 0 }
      },
      vertexShader: `
        #include <fog_pars_vertex>
        varying vec3 shorePos;
        void main(){
          shorePos=position;
          vec4 mvPosition=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        #include <fog_pars_fragment>
        uniform float time,hasReflection;
        uniform mat4 mirrorView;
        uniform sampler2D reflectionMap;
        varying vec3 shorePos;
        float hash(vec2 cell){
          vec3 h=fract(vec3(cell.xyx)*vec3(.1031,.1030,.0973));
          h+=dot(h,h.yxz+33.33);
          return fract((h.x+h.y)*h.z);
        }
        float chop(vec2 uv){
          vec2 i=floor(uv),f=fract(uv);
          f=f*f*(3.-2.*f);
          return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                     mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y)-.5;
        }
        float detail(vec2 uv){
          return chop(uv)*(1.-smoothstep(.42,1.2,max(fwidth(uv.x),fwidth(uv.y))));
        }
        void main(){
          vec2 p=shorePos.xz;
          vec2 along=mat2(.84,-.54,.54,.84)*p;
          vec2 across=mat2(.46,.89,-.89,.46)*p;
          vec2 gust=vec2(chop(p*.49+time*.07),chop(p*.29-time*.05));
          float a=detail(along*vec2(2.4,8.8)+gust*1.7+vec2(.35,-1.9)*time);
          float b=detail(across*vec2(3.1,7.4)-gust*2.1+vec2(-.29,1.12)*time);
          float c=detail(along*vec2(4.7,15.7)+gust*.84-vec2(.32,2.6)*time);
          float wind=.81+.39*chop(p*.27);
          vec3 n=normalize(vec3((a*.28+b*.23)*wind,1.,(b*.21+c*.24)*wind));
          vec3 view=normalize(cameraPosition-shorePos);
          float grazing=pow(1.-clamp(dot(n,view),0.,1.),2.);
          vec3 reflection=mix(vec3(.10,.16,.12),vec3(.29,.38,.34),grazing);
          if(hasReflection>.5){
            vec4 q=mirrorView*vec4(shorePos,1.);
            vec2 uv=q.xy/q.w*.5+.5+n.xz*.068;
            float edge=smoothstep(0.,.045,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
            reflection=mix(reflection,texture2D(reflectionMap,clamp(uv,0.,1.)).rgb*vec3(.64,.73,.62),edge);
          }
          vec3 bed=vec3(.039,.067,.031)*(1.+(.30*a+.20*b)*wind);
          float sun=pow(max(0.,dot(reflect(-normalize(vec3(-.57,.75,.33)),n),view)),170.);
          vec3 color=mix(bed,reflection,.23+.39*grazing)+vec3(.78,.73,.57)*sun*.5;
          gl_FragColor=vec4(color,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`
    });
  }

  function pondEdges(K, body) {
    const T = K.T,
      level = body.levelAt(),
      rocks = [],
      blocks = [],
      poles = [];
    const temp = new T.Object3D(),
      color = new T.Color();
    let seed = 983;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    function instance(list, x, y, z, w, h, d, rotation, tint) {
      temp.position.set(x, y, z);
      temp.rotation.set(0, rotation, 0);
      temp.scale.set(w, h, d);
      temp.updateMatrix();
      list.push([temp.matrix.clone(), tint]);
    }
    // The E9 stone balustrade follows the curved promenade into the long
    // E4 frontage. The wooded western and southern shores have low boulders.
    for (const ring of [body.outer, ...body.holes]) {
      let carry = 0;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i],
          b = ring[(i + 1) % ring.length],
          dx = b[0] - a[0],
          dz = b[1] - a[1],
          len = Math.hypot(dx, dz);
        if (len < 0.12) continue;
        const angle = Math.atan2(-dz, dx),
          midX = (a[0] + b[0]) / 2,
          midZ = (a[1] + b[1]) / 2;
        const terrace = ring === body.outer && i >= 50 && i < 68;
        if (terrace) {
          const ground = Math.max(level + 0.19, K.hAt(midX, midZ) + 0.035);
          instance(
            blocks,
            midX,
            (ground + level - 0.32) / 2,
            midZ,
            len + 0.13,
            ground - level + 0.32,
            0.38,
            angle,
            "#9a9b91"
          );
          instance(blocks, midX, ground + 0.046, midZ, len + 0.09, 0.093, 0.47, angle, "#c2beb0");
          for (const y of [0.32, 0.59])
            instance(blocks, midX, ground + y, midZ, len + 0.06, 0.072, 0.11, angle, "#b9b6aa");
          const count = Math.max(1, Math.round(len / 1.9));
          for (let j = 0; j < count; j++) {
            const t = j / count;
            instance(poles, a[0] + dx * t, ground + 0.38, a[1] + dz * t, 0.19, 0.76, 0.19, angle, "#bdbab1");
          }
          carry = 0;
        } else {
          while (carry < len) {
            const t = carry / len,
              s = 0.57 + random() * 0.67,
              stagger = (random() - 0.5) * 0.32;
            instance(
              rocks,
              a[0] + dx * t - (dz / len) * stagger,
              level - 0.06 + random() * 0.13,
              a[1] + dz * t + (dx / len) * stagger,
              s,
              0.21 + random() * 0.26,
              0.41 + random() * 0.46,
              angle + random() * 0.8,
              ["#7b7a69", "#96927d", "#747168", "#909387"][Math.floor(random() * 4)]
            );
            carry += s * (0.7 + random() * 0.41);
          }
          carry -= len;
        }
      }
    }
    function draw(name, geometry, parts, flat) {
      const m = new T.InstancedMesh(
        geometry,
        new T.MeshStandardMaterial({ roughness: 0.93, flatShading: flat }),
        parts.length
      );
      parts.forEach(([matrix, tint], i) => {
        m.setMatrixAt(i, matrix);
        m.setColorAt(i, color.set(tint));
      });
      m.name = name;
      m.computeBoundingSphere();
      m.receiveShadow = true;
      K.scene.add(m);
    }
    const stone = new T.IcosahedronGeometry(0.59, 1),
      vertices = stone.attributes.position;
    for (let i = 0; i < vertices.count; i++) {
      const x = vertices.getX(i),
        y = vertices.getY(i),
        z = vertices.getZ(i);
      const variation = 1 + 0.12 * Math.sin(9 * x + 4 * y) * Math.cos(5 * z - 3 * y);
      vertices.setXYZ(i, x * variation, y * variation, z * variation);
    }
    stone.computeVertexNormals();
    draw("pond-shore-stones", stone, rocks, false);
    draw("pond-promenade", new T.BoxGeometry(1, 1, 1), blocks.concat(poles), false);
  }
  function bankGrasses(K, bodies) {
    const T = K.T,
      positions = [],
      colors = [],
      patches = new Map(),
      temp = new T.Object3D();
    let seed = 25;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    // A tuft has blades at different pitches and colours, tapering toward the
    // tips. The plants in the riparian aerials occupy broken patches of bank.
    for (let i = 0; i < (K.tier === "low" ? 9 : 15); i++) {
      const angle = random() * Math.PI * 2,
        radius = Math.sqrt(random()) * 0.34;
      const x = Math.cos(angle) * radius,
        z = Math.sin(angle) * radius,
        h = 0.33 + random() * 0.52;
      const w = 0.018 + random() * 0.021,
        bend = 0.09 + random() * 0.22;
      const vx = -Math.sin(angle) * w,
        vz = Math.cos(angle) * w,
        bx = Math.cos(angle) * bend,
        bz = Math.sin(angle) * bend;
      const base = [x - vx, 0, z - vz],
        across = [x + vx, 0, z + vz];
      const left = [x + bx * 0.45 - vx * 0.48, h * 0.65, z + bz * 0.45 - vz * 0.48],
        right = [x + bx * 0.45 + vx * 0.48, h * 0.65, z + bz * 0.45 + vz * 0.48];
      positions.push(...base, ...across, ...left, ...left, ...across, ...right, ...left, ...right, x + bx, h, z + bz);
      const green = new T.Color(i % 5 === 0 ? "#958760" : i % 3 === 0 ? "#728055" : "#617249");
      for (let k = 0; k < 9; k++) colors.push(green.r, green.g, green.b);
    }
    for (const body of bodies) {
      const pond = body.name === "오리연못";
      if (!pond && body.name !== "탄동천") continue;
      for (const ring of [body.outer, ...body.holes])
        for (let i = 0; i < ring.length; i++) {
          if (pond && ring === body.outer && ((i >= 48 && i <= 68) || i < 3 || i > 105)) continue;
          const a = ring[i],
            b = ring[(i + 1) % ring.length],
            dx = b[0] - a[0],
            dz = b[1] - a[1],
            len = Math.hypot(dx, dz);
          for (let run = random() * 4; run < len; run += 3 + random() * 6) {
            if (random() > (pond ? 0.47 : 0.69)) continue;
            const tuftX = a[0] + (dx * run) / len,
              tuftZ = a[1] + (dz * run) / len;
            // Exclude the bridge and both approach embankments.
            if (pond && Math.abs((tuftX - 110.4) * 0.894 - (tuftZ - 230.8) * 0.447) < 10.5) continue;
            for (let j = 0, n = 2 + random() * 4; j < n; j++) {
              const x = tuftX + (random() - 0.5) * 2.7,
                z = tuftZ + (random() - 0.5) * 2.7,
                y = K.hAt(x, z),
                stage = body.levelAt(x, z);
              if (y > stage + 0.72 || y < stage - 0.28) continue;
              const cx = Math.floor(x / 60) * 60 + 30,
                cz = Math.floor(z / 60) * 60 + 30,
                key = cx + "," + cz;
              if (!patches.has(key)) patches.set(key, { cx, cz, stage, plants: [] });
              const patch = patches.get(key);
              temp.position.set(x - cx, y - patch.stage - 0.025, z - cz);
              temp.rotation.y = random() * 6.28;
              const size = (pond ? 0.5 : 0.65) + random() * 0.48;
              temp.scale.setScalar(size);
              temp.updateMatrix();
              patch.plants.push(temp.matrix.clone());
            }
          }
        }
    }
    if (!patches.size) return;
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    const mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    for (const { cx, cz, stage, plants } of patches.values()) {
      const grass = new T.InstancedMesh(g, mat, plants.length);
      plants.forEach((matrix, i) => grass.setMatrixAt(i, matrix));
      grass.receiveShadow = true;
      grass.computeBoundingSphere();
      const lod = new T.LOD();
      lod.name = "riparian-grass";
      lod.position.set(cx, stage, cz);
      lod.addLevel(grass, 0);
      lod.addLevel(new T.Object3D(), K.tier === "low" ? 85 : 140);
      K.scene.add(lod);
    }
  }
  const fountains = [
    // Float centres and disturbed water patches in the aerial image.
    [174.7, 240.8, 2.9],
    [149.1, 247.0, 1.25],
    [152.2, 164.5, 1.25],
    [103.0, 279.2, 1.0],
    [85.3, 297.4, 0.9]
  ];
  function fountainSpray(K, level, time) {
    const T = K.T,
      origin = [],
      velocity = [],
      cycle = [],
      base = new T.Object3D();
    const floats = new T.InstancedMesh(
      new T.CylinderGeometry(1, 1, 0.11, 16),
      new T.MeshStandardMaterial({ color: "#454940", roughness: 0.8 }),
      fountains.length
    );
    let seed = 404;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    fountains.forEach(([x, z, h], i) => {
      base.position.set(x, level + 0.055, z);
      base.scale.set(h * 0.18, 1, h * 0.18);
      base.updateMatrix();
      floats.setMatrixAt(i, base.matrix);
      const count = Math.round((K.tier === "low" ? 190 : 310) * h);
      for (let j = 0; j < count; j++) {
        const angle = random() * Math.PI * 2,
          speed = Math.sqrt(19.62 * h) * (0.55 + random() * 0.45);
        const radial = (0.1 + 0.18 * random()) * speed;
        origin.push(x, level + 0.12, z);
        velocity.push(Math.cos(angle) * radial, speed, Math.sin(angle) * radial);
        cycle.push(random(), 0.6 + random() * 0.75);
      }
    });
    floats.name = "pond-fountain-floats";
    K.scene.add(floats);
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(origin, 3));
    g.setAttribute("jet", new T.Float32BufferAttribute(velocity, 3));
    g.setAttribute("cycle", new T.Float32BufferAttribute(cycle, 2));
    g.computeBoundingSphere();
    g.boundingSphere.radius += 6;
    const spray = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time },
      vertexShader: `
        attribute vec3 jet;attribute vec2 cycle;uniform float time;varying float opacity;
        void main(){
          float duration=jet.y/4.905,t=fract(time/duration+cycle.x);
          float seconds=t*duration;
          vec3 p=position+jet*seconds;p.y-=4.905*seconds*seconds;
          vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
          gl_PointSize=clamp(cycle.y*90./max(1.,-mv.z),1.,5.);
          opacity=(.4+.5*(1.-t))*cycle.y;
        }`,
      fragmentShader: `
        varying float opacity;
        void main(){float r=dot(gl_PointCoord-.5,gl_PointCoord-.5);
          gl_FragColor=vec4(.84,.91,.88,opacity*(1.-smoothstep(.04,.25,r)));
          #include <colorspace_fragment>
        }`
    });
    const points = new T.Points(g, spray);
    points.name = "pond-fountain-spray";
    K.scene.add(points);
  }

  function draw(K, bodies) {
    const time = { value: 0 },
      shared = material(K, time);
    K.waterBodies = bodies;
    K.waterIslandAt = (x, z) => {
      for (const b of bodies) {
        if (x < b.box[0] || x > b.box[2] || z < b.box[1] || z > b.box[3]) continue;
        const island = b.holes.find((ring) => inside(x, z, ring));
        if (island) return island;
      }
      return null;
    };
    K.accessibleWaterIslands = new Set();
    K.waterBodyAt = (x, z) => {
      for (const body of bodies) if (contains(body, x, z)) return body;
      return null;
    };
    K.waterAt = (x, z) => K.waterBodyAt(x, z)?.levelAt(x, z) ?? null;
    for (const b of bodies) {
      const main = b.name === "오리연못",
        surface = main ? material(K, time) : shared;
      if (main) {
        // Circular disturbances are in the same world coordinates as the spray.
        const patches = fountains
          .map(([x, z, h]) => `foam=max(foam,ring(shorePos.xz-vec2(${x},${z}),${(h * 0.87).toFixed(3)},time));`)
          .join("\n");
        surface.fragmentShader = surface.fragmentShader
          .replace(
            "void main(){",
            `
          float ring(vec2 offset,float radius,float t){
            float d=length(offset),angle=atan(offset.y,offset.x);
            float r=radius*(1.+.07*sin(angle*6.)+.032*sin(angle*13.+t));
            float swell=sin(d*14.-t*6.);
            return exp(-abs(d-r)*2.7)*(.20+.12*swell)*(.84+.35*chop(offset*5.+t*.24))+
              exp(-abs(d-r*1.7)*2.)*.055*(.5+.5*swell);
          }
          void main(){`
          )
          .replace(
            "gl_FragColor=vec4(color,1.);",
            `
            float foam=0.;${patches}
            gl_FragColor=vec4(mix(color,vec3(.58,.68,.63),foam),1.);`
          );
      }
      const mesh = new K.T.Mesh(surfaceGeometry(K, b), surface);
      mesh.name = "water-" + b.name;
      K.scene.add(mesh);
      if (main) {
        pondReflection(K, mesh, b.levelAt(), surface.uniforms);
        pondEdges(K, b);
        fountainSpray(K, b.levelAt(), time);
      }
    }
    bankGrasses(K, bodies);
    K.onFrame((dt) => {
      time.value = (time.value + dt) % 4096;
    });
  }
  window.KaistCampusWater = { survey, draw };
})();
