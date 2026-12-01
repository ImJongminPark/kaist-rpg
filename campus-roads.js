/* Mapped road surfaces in metres. Terrain, road paint and walking heights share the same triangles. */
(function () {
  "use strict";
  const width = {
    motorway: 14,
    trunk: 12,
    primary: 11,
    secondary: 9,
    tertiary: 7,
    unclassified: 6.4,
    residential: 5.7,
    living_street: 4.8,
    service: 4.2,
    footway: 2.1,
    pedestrian: 4,
    path: 1.4,
    cycleway: 2.8,
    track: 3,
    steps: 1.8
  };
  const motor = new Set([
    "motorway",
    "trunk",
    "primary",
    "secondary",
    "tertiary",
    "unclassified",
    "residential",
    "living_street",
    "service"
  ]);
  const kind = {
    asphalt: 0,
    block: 1,
    granite: 2,
    concrete: 3,
    cycle: 4,
    dirt: 5,
    wood: 6,
    curb: 7,
    white: 8,
    yellow: 9,
    tactile: 10,
    green: 11,
    step: 12,
    steel: 13,
    stone: 14,
    clay: 15,
    mosaic: 16,
    redAsphalt: 17,
    hedge: 18,
    flowers: 19,
    speedPaint: 20,
    approachAsphalt: 21,
    forecourtAsphalt: 22,
    cream: 23,
    drain: 24,
    joint: 25
  };
  const palette = [
    "#64666b",
    "#aaa4a1",
    "#aaa6a0",
    "#b7b4aa",
    "#955e55",
    "#a39170",
    "#857561",
    "#b5b3a8",
    "#ebe8db",
    "#e2ab40",
    "#d8ae51",
    "#85906a",
    "#a5a39a",
    "#737e7c",
    "#aaa8a1",
    "#a37873",
    "#aaa6ac",
    "#865f61",
    "#647847",
    "#627144",
    "#dbbd58",
    "#907f73",
    "#705f64",
    "#deca96",
    "#615f60",
    "#484349"
  ];
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const length = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const bounds = (p) => [
    Math.min(...p.map((q) => q[0])),
    Math.min(...p.map((q) => q[1])),
    Math.max(...p.map((q) => q[0])),
    Math.max(...p.map((q) => q[1]))
  ];
  const overlaps = (a, b) => a[2] >= b[0] && b[2] >= a[0] && a[3] >= b[1] && b[3] >= a[1];
  function spatial(cell) {
    const cells = new Map();
    function visit(box, fn) {
      for (let z = Math.floor(box[1] / cell); z <= Math.floor(box[3] / cell); z++)
        for (let x = Math.floor(box[0] / cell); x <= Math.floor(box[2] / cell); x++) fn(x + "," + z);
    }
    return {
      add(obj) {
        visit(obj.box, (k) => {
          if (!cells.has(k)) cells.set(k, []);
          cells.get(k).push(obj);
        });
      },
      near(box) {
        const found = new Set();
        visit(box, (k) => {
          for (const q of cells.get(k) || []) if (overlaps(box, q.box)) found.add(q);
        });
        return found;
      }
    };
  }
  const clip = window.KaistSurfaceMesh.clip;
  function ccw(p) {
    let area = 0;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) area += p[j][0] * p[i][1] - p[i][0] * p[j][1];
    return area < 0 ? p.reverse() : p;
  }
  function contains(p, x, z) {
    return p.every((b, i) => cross(p[(i + p.length - 1) % p.length], b, [x, z]) >= -1e-6);
  }
  // Return the convex pieces of p outside q. Both are in the x/z plane.
  function subtract(p, q) {
    let inside = p;
    const pieces = [];
    for (let i = 0; i < q.length; i++) {
      const a = q[i],
        b = q[(i + 1) % q.length],
        distance = (v) => cross(a, b, v);
      if (inside.every((v) => distance(v) <= 0.00001)) return [p];
      if (inside.some((v) => distance(v) < 0)) pieces.push(clip(inside, (v) => -distance(v)));
      inside = clip(inside, distance);
    }
    return pieces.filter((v) => v.length >= 3);
  }
  function intervals(a, b, polys, inset = 0) {
    let runs = [[0, 1]];
    for (const p of polys) {
      let low = 0,
        high = 1;
      for (let i = 0; i < p.length; i++) {
        const q = p[i],
          r = p[(i + 1) % p.length],
          margin = inset * length(q, r),
          u = cross(q, r, a) - margin,
          v = cross(q, r, b) - margin;
        if (u < 0 && v < 0) {
          high = -1;
          break;
        }
        if (u < 0) low = Math.max(low, u / (u - v));
        else if (v < 0) high = Math.min(high, u / (u - v));
      }
      if (low >= high - 0.0001) continue;
      const next = [];
      for (const [start, end] of runs) {
        if (end <= low || start >= high) next.push([start, end]);
        else {
          if (start < low) next.push([start, low]);
          if (end > high) next.push([high, end]);
        }
      }
      runs = next;
      if (!runs.length) break;
    }
    return runs;
  }

  function pavementMaterial(T, renderer) {
    // Seamless aggregate, with mipmaps for long, shallow views of the road.
    const size = 256,
      bytes = new Uint8Array(size * size * 4);
    let state = 0x31415926;
    const random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    for (let i = 0; i < bytes.length; i += 4) {
      const v = random(),
        g = 81 + 90 * (random() + random()) * 0.5 + (v > 0.94 ? 45 : v < 0.08 ? -32 : 0);
      bytes[i] = g;
      bytes[i + 1] = random() * 255;
      bytes[i + 2] = random() * 255;
      bytes[i + 3] = 255;
    }
    // A few repaired hairline cracks per tile, fading to the original aggregate at their ends.
    for (let n = 0; n < 7; n++) {
      let x = 25 + random() * 204,
        y = 25 + random() * 204,
        angle = random() * Math.PI * 2;
      for (let i = 0; i < 29; i++) {
        angle += (random() - 0.5) * 0.83;
        for (let j = 0; j < 3; j++) {
          x += Math.cos(angle) * 0.37;
          y += Math.sin(angle) * 0.37;
          const px = Math.floor(x),
            py = Math.floor(y);
          if (px > 1 && px < size - 2 && py > 1 && py < size - 2)
            bytes[(py * size + px) * 4 + 3] = 255 - Math.min(i, 29 - i, 6) * 21;
        }
      }
    }
    const grain = new T.DataTexture(bytes, size, size);
    grain.wrapS = grain.wrapT = T.RepeatWrapping;
    grain.minFilter = T.LinearMipmapLinearFilter;
    grain.magFilter = T.LinearFilter;
    grain.generateMipmaps = true;
    grain.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    grain.needsUpdate = true;
    const mat = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2
    });
    // Grayscale aggregate keeps the measured texture while retaining each road's mapped colour.
    const asphalt = { value: grain };
    mat.userData.asphaltReady = new T.TextureLoader().loadAsync("content/ground/asphalt.jpg").then((texture) => {
      texture.wrapS = texture.wrapT = T.RepeatWrapping;
      texture.anisotropy = grain.anisotropy;
      asphalt.value = texture;
    });
    mat.onBeforeCompile = (s) => {
      s.uniforms.roadGrain = { value: grain };
      s.uniforms.asphaltPhoto = asphalt;
      s.vertexShader =
        "attribute float pavement; attribute vec2 course; varying vec2 alongRoad; varying vec2 groundXZ; varying float surface;\n" +
        s.vertexShader;
      s.vertexShader = s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n alongRoad=course; groundXZ=position.xz; surface=pavement;"
      );
      s.fragmentShader =
        "uniform sampler2D roadGrain, asphaltPhoto; varying vec2 alongRoad; varying vec2 groundXZ; varying float surface;\n" +
        s.fragmentShader;
      s.fragmentShader = s.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float grit=texture2D(roadGrain,groundXZ/2.15).r-.50;
        float mottling=texture2D(roadGrain,groundXZ/59.).g-.5;
        if (surface<.5 || abs(surface-4.)<.5 || abs(surface-17.)<.5 || (surface>20.5 && surface<22.5)) {
          float seal=texture2D(roadGrain,groundXZ/9.8).a;
          vec2 rotated=mat2(.8,-.6,.6,.8)*groundXZ;
          float blend=smoothstep(-.55,.55,sin(groundXZ.x*.17+groundXZ.y*.41));
          float photo=mix(texture2D(asphaltPhoto,groundXZ/2.5).r,texture2D(asphaltPhoto,rotated/2.72).r,blend);
          diffuseColor.rgb *= (1. + (photo-.5)*1.52 + grit*.34 + mottling*.14) * (.70+.30*seal);
        } else if(abs(surface-1.)<.5 || abs(surface-2.)<.5 || abs(surface-15.)<.5 || abs(surface-16.)<.5 || abs(surface-7.)<.5 || abs(surface-3.)<.5 || abs(surface-6.)<.5 || abs(surface-12.)<.5 || abs(surface-14.)<.5) {
          bool block=abs(surface-1.)<.5 || surface>14.5;
          vec2 metres=abs(surface-16.)<.5?vec2(.22):block?vec2(.20,.105):(surface<2.5?vec2(.57,.32):(surface<3.5?vec2(1.6,2.1):(surface<6.5?vec2(.14,3.1):(surface<7.5?vec2(12.,.93):vec2(.64,.34)))));
          vec2 tile=alongRoad/metres;
          vec2 fw=max(fwidth(tile),vec2(.0001));
          if((block && surface<15.5) || abs(surface-2.)<.5 || abs(surface-14.)<.5)tile.x+=.5*mod(floor(tile.y),2.);
          vec2 c=floor(tile),seam=abs(fract(tile+.5)-.5);
          vec2 mortar=1.-smoothstep(vec2(0.),vec2(.003)/metres+fw*.55,seam);
          float fade=1.-smoothstep(.20,.98,max(fw.x,fw.y));
          float shade=texture2D(roadGrain,(mod(c,251.)+.5)/256.).b-.5;
          if (abs(surface-16.)<.5) shade=shade>.20?.64:(shade<-.17?-.34:shade*.44);
          diffuseColor.rgb*=1.+grit*.37+fade*(shade*(block?.26:.16)-max(mortar.x,mortar.y)*.35);
        } else if(abs(surface-18.)<.5 || abs(surface-19.)<.5){
          float leaf=texture2D(roadGrain,groundXZ/8.).b;
          diffuseColor.rgb*=.75+leaf*.48;
          if(surface>18.5)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.61,.40,.045),smoothstep(.33,.63,leaf));
        } else if(abs(surface-20.)<.5){
          float span=alongRoad.x+alongRoad.y*.46;
          float band=smoothstep(-.07,.07,sin(span*6.4));
          diffuseColor.rgb=mix(vec3(.68,.47,.085),vec3(.79,.77,.68),band)*(1.+grit*.7);
        } else if(abs(surface-24.)<.5) {
          float slot=alongRoad.y/.08,aa=fwidth(slot);
          float grooves=smoothstep(.11,.29,abs(fract(slot)-.5));
          diffuseColor.rgb*=1.-.59*grooves*(1.-smoothstep(.2,1.,aa));
        } else if(abs(surface-25.)<.5) {
          vec2 pin=mod(alongRoad+vec2(.04,.22),vec2(.135,.44))-vec2(.0675,.22);
          float fade=1.-smoothstep(.01,.04,fwidth(alongRoad.y));
          diffuseColor.rgb+=vec3(.23)*(1.-smoothstep(.012,.021,length(pin)))*fade;
        } else if(abs(surface-10.)<.5) {
          vec2 q=alongRoad/.059,aa=fwidth(q);float bump=1.-smoothstep(.18,.29,length(fract(q)-.5));
          diffuseColor.rgb*=1.+bump*.23*(1.-smoothstep(.15,1.,max(aa.x,aa.y)))+grit*.23;
        } else if(surface>7.5 && surface<9.5){
          diffuseColor.rgb*=1.+grit*.42+mottling*.10;
        } else diffuseColor.rgb*=1.+grit*.64+mottling*.12;
      `
      );
    };
    return mat;
  }

  window.KaistCampusRoads = function (K, D) {
    const T = K.T,
      map = window.KaistRoadData,
      material = pavementMaterial(T, K.renderer),
      colors = palette.map((c) => new T.Color(c));
    K.ground.userData.ready = Promise.all([
      K.ground.userData.ready,
      Promise.allSettled([material.userData.asphaltReady])
    ]).then((parts) => parts.flat());
    const grid = spatial(24),
      crossingGrid = spatial(20),
      pieces = [],
      chunks = new Map(),
      bridges = [];
    const flat = (p) => K.hAt(p[0], p[1]);
    const uvWorld = (p) => p;
    const pad = 0.032;
    function bucket(p) {
      const key = Math.floor(p[0] / 360) + "," + Math.floor(p[1] / 360);
      if (!chunks.has(key))
        chunks.set(key, { position: [], normal: [], color: [], pavement: [], course: [], index: [] });
      return chunks.get(key);
    }
    function write(poly, yAt, k, uv) {
      if (poly.length < 3) return;
      // Triangle fans can begin with duplicate clipped vertices on exact cell boundaries.
      const p = poly.filter((v, i) => length(v, poly[(i + poly.length - 1) % poly.length]) > 1e-5);
      if (p.length < 3) return;
      const heights = p.map(yAt),
        dest = bucket(p[0]);
      let n;
      for (let i = 1; i < p.length - 1; i++) {
        const a = p[0],
          b = p[i],
          c = p[i + 1],
          area = cross(a, b, c);
        if (Math.abs(area) < 1e-7) continue;
        const dx = b[0] - a[0],
          dz = b[1] - a[1],
          ex = c[0] - a[0],
          ez = c[1] - a[1];
        const t = heights[i] - heights[0],
          u = heights[i + 1] - heights[0],
          sign = area > 0 ? 1 : -1;
        const nn = [(dz * u - t * ez) * sign, Math.abs(area), (t * ex - dx * u) * sign],
          mag = Math.hypot(...nn);
        n = nn.map((z) => z / mag);
        break;
      }
      if (!n) return;
      const start = dest.pavement.length,
        c = colors[k];
      for (let i = 0; i < p.length; i++) {
        dest.position.push(p[i][0], heights[i], p[i][1]);
        dest.normal.push(...n);
        dest.color.push(c.r, c.g, c.b);
        dest.pavement.push(k);
        dest.course.push(...uv(p[i]));
      }
      // ccw in map coordinates faces down in three.js, hence the reversed triangle order.
      for (let j = 1; j < p.length - 1; j++)
        if (Math.abs(cross(p[0], p[j], p[j + 1])) > 1e-7) dest.index.push(start, start + j + 1, start + j);
    }
    function drape(poly, yAt, k, uv = uvWorld) {
      K.drapeGround(ccw(poly), (piece) => write(piece, yAt, k, uv));
    }
    function wall(a, b, lower, upper, k) {
      // Split along the terrain to keep the exposed edge attached on a convex grade.
      const dist = length(a, b);
      if (dist < 0.001) return;
      const parts = Math.max(1, Math.ceil(dist / 1.7));
      const dx = (b[0] - a[0]) / dist,
        dz = (b[1] - a[1]) / dist;
      for (let j = 0; j < parts; j++) {
        const q = mix(a, b, j / parts),
          r = mix(a, b, (j + 1) / parts),
          lo = lower(q),
          hi = lower(r),
          u = upper(q),
          v = upper(r);
        if (Math.max(u - lo, v - hi) < 0.012 || !overlaps(bounds([q, r]), D.bounds)) continue;
        const dest = bucket(q),
          start = dest.pavement.length,
          col = colors[k];
        for (const [pt, y] of [
          [q, lo],
          [r, hi],
          [r, v],
          [q, u]
        ]) {
          dest.position.push(pt[0], y, pt[1]);
          dest.normal.push(-dz, 0, dx);
          dest.color.push(col.r, col.g, col.b);
          dest.course.push(y, dot(pt, [dx, dz]));
          dest.pavement.push(k);
        }
        dest.index.push(start, start + 1, start + 2, start, start + 2, start + 3);
      }
    }
    function register(feat, p, axis, uv, left, right) {
      const obj = { feat, p: ccw(p), axis, uv, left, right, box: bounds(p) };
      if (!overlaps(obj.box, D.bounds)) return;
      (feat.crossing ? crossingGrid : grid).add(obj);
      pieces.push(obj);
    }
    function makeWay(r, tag, synthetic = false) {
      const type = r.t.replace(/_link$/, ""),
        drive = motor.has(type);
      if (r.tu || tag.indoor || typeof width[type] !== "number") return;
      const p = r.p.filter((q, i, a) => !i || length(q, a[i - 1]) > 0.04);
      if (p.length < 2) return;
      const crossWay = tag.footway === "crossing" || tag.cycleway === "crossing";
      const geeseCrossing = crossWay && r.n === "거위들의 횡단보도";
      let w = tag.width || width[type],
        k = drive ? kind.asphalt : kind.block;
      if (!tag.width) {
        if (drive && tag.lanes) w = tag.lanes * (tag.lanes > 2 ? 3.12 : 3.05) + 0.4;
        else if (r.t.endsWith("_link")) w = 3.7;
        else if (tag.oneway && drive) w = 4.0;
        else if (tag.service === "driveway") w = 3.35;
        else if (tag.service === "parking_aisle") w = 4.5;
        else if (tag.footway === "sidewalk") w = tag.segregated === "yes" ? 3.5 : 2.35;
      }
      if (tag.ford === "stepping_stones") w = tag.waterway === "weir" ? 1.76 : 1.18;
      if (!tag.width && geeseCrossing) w = 4.5;
      if (!tag.width && tag.appearance?.width) w = tag.appearance.width;
      if (type === "path" || type === "track") k = kind.dirt;
      if (type === "cycleway") k = kind.cycle;
      const paved = {
        asphalt: kind.asphalt,
        concrete: kind.concrete,
        "concrete:plates": kind.concrete,
        paving_stones: kind.block,
        wood: kind.wood,
        dirt: kind.dirt,
        gravel: kind.dirt,
        unpaved: kind.dirt,
        grass: kind.green,
        grass_paver: kind.green,
        cobblestone: kind.stone,
        rock: kind.stone,
        unhewn_cobblestone: kind.stone,
        stepping_stones: kind.stone,
        tartan: kind.cycle
      };
      if (tag.surface in paved) k = paved[tag.surface];
      if (tag.appearance?.surface === "red_asphalt") k = kind.redAsphalt;
      if (tag.appearance?.surface === "red_blocks") k = kind.clay;
      if (["forecourt_lane", "approach_asphalt"].includes(tag.appearance?.surface)) k = kind.approachAsphalt;
      if (type === "steps") k = kind.step;
      if (tag.bridge && type === "footway" && tag.surface == null) k = kind.concrete;
      const elevated = !drive && !crossWay && ![kind.dirt, kind.green, kind.stone].includes(k);
      const lift = elevated ? (tag.footway === "sidewalk" || synthetic ? 0.15 : 0.082) : pad;
      const f = {
        type,
        tag,
        drive,
        crossing: crossWay,
        geeseCrossing,
        bridge: !!tag.bridge,
        layer: tag.layer || 0,
        half: w / 2,
        k,
        lift,
        p,
        synthetic,
        height: null
      };
      const first = p[0],
        last = p[p.length - 1],
        l = length(first, last);
      f.deck = flat;
      if (f.bridge && l > 0.3) {
        const dir = [(last[0] - first[0]) / l, (last[1] - first[1]) / l],
          start = flat(first),
          end = flat(last);
        f.deck = (v) =>
          start +
          (end - start) * Math.max(0, Math.min(1, ((v[0] - first[0]) * dir[0] + (v[1] - first[1]) * dir[1]) / l));
        if (drive) bridges.push(f);
      }
      f.height = (v) => f.deck(v) + f.lift;
      if (tag.area && p.length >= 4 && length(first, last) < 0.25) {
        const outline = p.slice(0, -1);
        for (const tri of T.ShapeUtils.triangulateShape(
          outline.map((v) => new T.Vector2(...v)),
          []
        ))
          register(
            f,
            tri.map((i) => outline[i]),
            [1, 0],
            uvWorld
          );
        return f;
      }
      const axes = p.slice(1).map((v, i) => [(v[0] - p[i][0]) / length(v, p[i]), (v[1] - p[i][1]) / length(v, p[i])]);
      const joins = p.map((v, i) => {
        const a = axes[Math.max(0, i - 1)],
          b = axes[Math.min(axes.length - 1, i)],
          sum = [-a[1] - b[1], a[0] + b[0]],
          n = Math.hypot(...sum);
        if (n < 0.02) return [-b[1], b[0]];
        const unit = [sum[0] / n, sum[1] / n],
          scale = Math.min(1.85, 1 / Math.max(0.01, -unit[0] * b[1] + unit[1] * b[0]));
        return [unit[0] * scale, unit[1] * scale];
      });
      const edge = (i, offset) => [p[i][0] + joins[i][0] * offset, p[i][1] + joins[i][1] * offset];
      let station = 0;
      for (let i = 0; i < axes.length; i++) {
        const axis = axes[i],
          a = p[i],
          b = p[i + 1],
          len = length(a, b),
          at = station;
        const uv = (q) => [
          (q[0] - a[0]) * -axis[1] + (q[1] - a[1]) * axis[0],
          at + (q[0] - a[0]) * axis[0] + (q[1] - a[1]) * axis[1]
        ];
        const left = [edge(i, -f.half), edge(i + 1, -f.half)],
          right = [edge(i, f.half), edge(i + 1, f.half)];
        // The spatial lookup stays local even for very long diagonal OSM segments.
        const parts = Math.max(1, Math.ceil(len / 24));
        for (let j = 0; j < parts; j++) {
          const ls = [mix(...left, j / parts), mix(...left, (j + 1) / parts)],
            rs = [mix(...right, j / parts), mix(...right, (j + 1) / parts)];
          register(f, [ls[0], ls[1], rs[1], rs[0]], axis, uv, ls, rs);
        }
        station += len;
      }
      // A short fan at a vehicular terminus closes the wedge where independently mapped ways turn.
      if (drive)
        for (const v of [first, last]) {
          const cap = [];
          for (let i = 0; i < 12; i++) {
            const angle = (i * Math.PI) / 6;
            cap.push([v[0] + Math.cos(angle) * f.half, v[1] + Math.sin(angle) * f.half]);
          }
          register(f, cap, [0, 0], uvWorld);
        }
      f.edge = edge;
      f.length = station;
      return f;
    }
    const ways = [];
    for (const r of D.r) {
      const f = makeWay(r, map.forRoad(r));
      if (f) ways.push(f);
    }
    // OSM identifies each ford, independently of the river bank geometry.
    // Keep the stride across narrow joints traversable. Only mapped paths
    // that actually meet a ford receive its short bank approach.
    const abutments = new Map();
    for (const f of ways) {
      if (f.tag.pondPromenade) {
        const pond = K.waterBodies.find((b) => b.name === "오리연못");
        f.waterCrossing = !!pond;
        if (pond) f.deck = (p) => Math.max(flat(p), pond.levelAt(...p) + 0.19 - f.lift);
      }
      const stones = f.tag.ford === "stepping_stones";
      if (!stones && !f.bridge) continue;
      let body,
        lowest = Infinity;
      for (let i = 1; i < f.p.length; i++) {
        const start = f.p[i - 1],
          end = f.p[i],
          run = length(start, end);
        const count = Math.ceil(run * 2),
          nx = -(end[1] - start[1]) / run,
          nz = (end[0] - start[0]) / run;
        for (let j = i === 1 ? -2 : 0; j <= count + (i === f.p.length - 1 ? 2 : 0); j++) {
          const point = mix(start, end, j / count);
          const wet = K.waterBodyAt(...point);
          if (wet) {
            body ??= wet;
            lowest = Math.min(lowest, f.height(point) - wet.levelAt(...point));
          }
          // A bridge passing above an island only gives access at a landing.
          const landing = (i === 1 && j <= 3) || (i === f.p.length - 1 && j >= count - 3);
          if (stones || landing)
            for (const side of [-f.half, 0, f.half]) {
              const island = K.waterIslandAt(point[0] + side * nx, point[1] + side * nz);
              if (island) K.accessibleWaterIslands.add(island);
            }
        }
      }
      if (!body) continue;
      let reach;
      if (stones) {
        const clearance = f.tag.waterway === "weir" ? 0.28 : 0.22;
        f.waterCrossing = true;
        f.waterBody = body;
        f.deck = (p) => Math.max(flat(p), body.levelAt(...p) + clearance - f.lift);
        reach = 4.5;
      } else {
        // Some bridge endpoints fall on bed cells rather than the crest of
        // the banks. Keep the mapped deck slope and raise it as one piece.
        if (body.name === "오리연못" || lowest >= 0.3) continue;
        const original = f.deck,
          rise = (f.drive ? 1.45 : 1.12) - lowest;
        f.deck = (p) => original(p) + rise;
        f.riverDeck = body;
        reach = 14;
      }
      for (const end of [f.p[0], f.p[f.p.length - 1]]) abutments.set(end.join(","), { end, crossing: f, reach });
    }
    for (const f of ways) {
      if (f.waterCrossing || f.bridge || f.tag.area) continue;
      const joins = f.p.map((p) => abutments.get(p.join(","))).filter(Boolean);
      if (!joins.length) continue;
      f.waterCrossingAt = (p) => joins.some((j) => length(p, j.end) < 3);
      f.deck = (p) => {
        const terrain = flat(p);
        let deck = terrain;
        for (const j of joins) {
          const t = Math.max(0, 1 - length(p, j.end) / j.reach);
          deck = Math.max(deck, terrain + (j.crossing.height(j.end) - f.lift - terrain) * t);
        }
        return deck;
      };
    }
    for (const a of map.areas) {
      if (a.p.length < 3) continue;
      const p = a.p.slice();
      if (length(p[0], p[p.length - 1]) < 0.05) p.pop();
      const island = a.t === "traffic_island" || a.t === "grass_median",
        apron = a.t === "red_apron";
      const lo = apron ? pad : island ? 0.14 : 0.085;
      const k = apron ? kind.redAsphalt : a.t === "grass_median" ? kind.green : island ? kind.granite : kind.block;
      const f = {
        type: a.t,
        tag: { area: true },
        k,
        half: 0,
        drive: apron,
        island,
        deck: flat,
        height: (v) => flat(v) + lo,
        lift: lo,
        layer: 0,
        p
      };
      for (const tri of T.ShapeUtils.triangulateShape(
        p.map((v) => new T.Vector2(...v)),
        []
      ))
        register(
          f,
          tri.map((i) => p[i]),
          [0, 0],
          uvWorld
        );
      if (island) for (let i = 0; i < p.length; i++) wall(p[i], p[(i + 1) % p.length], flat, f.height, kind.curb);
    }
    for (const f of ways) {
      if (!f.drive || !f.edge) continue;
      for (const [side, key] of [
        [-1, "sidewalkLeft"],
        [1, "sidewalkRight"]
      ]) {
        const mode = f.tag[key] ?? f.tag.sidewalkBoth ?? f.tag.sidewalk;
        if (!(mode === "yes" || mode === "both" || mode === (side < 0 ? "left" : "right"))) continue;
        // A separate sidewalk often parallels only part of a tagged way. Clip a duplicate per segment.
        const pts = f.p.map((v, i) => f.edge(i, side * (f.half + 1.04)));
        let current = [pts[0]];
        const emit = () => {
          if (current.length > 1)
            makeWay(
              { t: "footway", p: current },
              {
                footway: "sidewalk",
                width: 2.08,
                surface: f.tag[key + "Surface"] || "paving_stones",
                layer: f.layer,
                bridge: f.bridge
              },
              true
            );
        };
        for (let j = 1; j < pts.length; j++) {
          const a = pts[j - 1],
            b = pts[j],
            len = length(a, b),
            n = Math.max(1, Math.ceil(len / 8));
          for (let i = 0; i < n; i++) {
            const m = mix(a, b, (i + 0.5) / n),
              next = mix(a, b, (i + 1) / n),
              radius = 3.0;
            const mapped = [...grid.near([m[0] - radius, m[1] - radius, m[0] + radius, m[1] + radius])].some(
              (o) =>
                !o.feat.synthetic &&
                o.feat.tag.footway === "sidewalk" &&
                o.feat.layer === f.layer &&
                Math.abs((b[0] - a[0]) * o.axis[0] + (b[1] - a[1]) * o.axis[1]) > len * 0.83
            );
            if (mapped) {
              emit();
              current = [next];
            } else current.push(next);
          }
        }
        emit();
      }
    }
    // Parallel walkways on a bridge share the deck plane, including over the duck pond.
    for (const p of pieces) {
      const f = p.feat;
      if (!f.bridge || f.drive || f.deckMatched) continue;
      f.deckMatched = true;
      const a = f.p[0],
        b = f.p[f.p.length - 1];
      const adjacent = bridges
        .filter((g) => g.layer === f.layer)
        .map((g) => {
          const c = g.p[0],
            d = g.p[g.p.length - 1];
          return { g, distance: Math.min(length(a, c) + length(b, d), length(a, d) + length(b, c)) };
        })
        .sort((a, b) => a.distance - b.distance)[0];
      if (adjacent && adjacent.distance < 25) {
        f.deck = adjacent.g.deck;
        f.adjacentBridge = adjacent.g;
      }
    }
    // Duck Pond lies under a four-lane bridge and its two separately surveyed sidewalks.
    // Their OSM endpoints sit on the shoreline. Carry the deck across the bank and tie into
    // the road beyond the water-level DEM cells on either side.
    const pondBridge = bridges.find(
      (f) => f.p.some((p) => length(p, [110.4, 230.8]) < 1) && f.p.some((p) => length(p, [136.9, 284.3]) < 1)
    );
    if (pondBridge) {
      const north = [92, 193],
        south = [155, 321],
        run = length(north, south),
        along = [(south[0] - north[0]) / run, (south[1] - north[1]) / run];
      const tAt = (p) => (p[0] - north[0]) * along[0] + (p[1] - north[1]) * along[1];
      const endN = tAt([110.4, 230.8]),
        endS = tAt([136.9, 284.3]),
        water = K.waterAt(117, 249) ?? flat([117, 249]);
      const shoreN = Math.max(flat(north), water + 1.85),
        shoreS = Math.max(flat(south), water + 1.56);
      const approach = 12;
      const profile = (t) => {
        if (t < endN) {
          const u = Math.min(1, (endN - t) / approach);
          const foot = endN - approach;
          return shoreN * (1 - u) + flat([north[0] + along[0] * foot, north[1] + along[1] * foot]) * u;
        }
        if (t > endS) {
          const u = Math.min(1, (t - endS) / approach);
          const foot = endS + approach;
          return shoreS * (1 - u) + flat([north[0] + along[0] * foot, north[1] + along[1] * foot]) * u;
        }
        return shoreN + ((shoreS - shoreN) * (t - endN)) / (endS - endN);
      };
      const apron = [80, 181, 169, 334],
        seen = new Set();
      for (const o of grid.near(apron)) {
        const f = o.feat;
        if (seen.has(f) || !f.edge) continue;
        seen.add(f);
        const inBridge = f === pondBridge || f.adjacentBridge === pondBridge;
        if (
          !inBridge &&
          !f.p.some((p) => tAt(p) >= -8 && tAt(p) <= run + 8 && Math.abs(cross(north, south, p)) / run < 11)
        )
          continue;
        const previous = f.deck;
        f.deck = (p) => {
          const t = tAt(p),
            lateral = Math.abs(cross(north, south, p)) / run,
            ground = previous(p);
          if (inBridge) return profile(t);
          const fade = Math.max(0, Math.min(1, (11.7 - lateral) / 1.5, (t - endN + approach) / 6, (endS + approach - t) / 6));
          return ground + Math.max(0, profile(t) - ground) * fade;
        };
      }
    }
    // OSM tags distinguish a flush crossing from the adjacent raised kerb. Only
    // three nodes in this extract explicitly identify a tactile warning surface.
    const ramps = spatial(16),
      tactiles = [];
    for (const node of map.kerbNodes) {
      const { x, z } = node;
      if (node.kerb === "raised") continue;
      const ramp = { x, z, y: node.kerb === "flush" ? pad : pad + 0.022, box: [x - 2.1, z - 2.1, x + 2.1, z + 2.1] };
      ramps.add(ramp);
      if (node.tactile === "yes") tactiles.push(ramp);
    }
    for (const obj of pieces) {
      const f = obj.feat;
      if (f.drive || f.bridge || f.crossing || !f.edge || f.type === "steps" || f.lift < 0.07) continue;
      const close = ramps.near(obj.box);
      if (!close.size) continue;
      if (!f.ramps) {
        f.ramps = new Set();
        f.height = (p) => {
          let lift = f.lift;
          for (const r of f.ramps) {
            const dist = Math.hypot(p[0] - r.x, p[1] - r.z);
            if (dist < 2.1) lift = Math.min(lift, r.y + (f.lift - r.y) * Math.max(0, (dist - 0.75) / 1.35));
          }
          return f.deck(p) + lift;
        };
      }
      obj.ramps = [...close];
      for (const r of close) f.ramps.add(r);
    }
    // Subdivide only the short pavement patch where the kerb descends. This keeps
    // the bottom of a ramp in the rendered mesh as well as in the walk-height query.
    function rampPatches(poly, ramps) {
      let patches = [poly];
      for (const r of ramps || [])
        for (const [axis, value] of [
          [0, r.x],
          [1, r.z]
        ]) {
          for (const offset of [-1.65, -0.64, 0.64, 1.65]) {
            const dist = (p) => p[axis] - value - offset;
            patches = patches.flatMap((q) =>
              q.some((p) => dist(p) < -0.001) && q.some((p) => dist(p) > 0.001)
                ? [clip(q, dist), clip(q, (p) => -dist(p))]
                : [q]
            );
          }
        }
      return patches;
    }
    const marked = (tag) =>
      tag.markings ? tag.markings !== "no" : tag.crossing === "marked" || tag.crossing === "zebra";
    for (const crossing of map.extraCrossings || [])
      makeWay(
        { t: "footway", p: crossing.p },
        { footway: "crossing", markings: crossing.markings, width: crossing.width, paintOnly: true }
      );
    const nodeGrid = spatial(20);
    for (const node of map.crossings) {
      const { x, z } = node;
      node.box = [x - 0.7, z - 0.7, x + 0.7, z + 0.7];
      nodeGrid.add(node);
      if (!marked(node) || crossingGrid.near(node.box).size) continue;
      const nearby = [...grid.near(node.box)].filter((o) => o.feat.drive && o.left && contains(o.p, x, z));
      if (!nearby.length) continue;
      const host = nearby.sort((a, b) => b.feat.half - a.feat.half)[0],
        n = [-host.axis[1], host.axis[0]],
        w = host.feat.half + 0.6;
      makeWay(
        {
          t: "footway",
          p: [
            [x - n[0] * w, z - n[1] * w],
            [x + n[0] * w, z + n[1] * w]
          ]
        },
        { footway: "crossing", markings: node.markings || "zebra", layer: host.feat.layer, width: 3.05 }
      );
    }
    function band(a, b, left, right) {
      const len = length(a, b),
        x = -(b[1] - a[1]) / len,
        z = (b[0] - a[0]) / len;
      return [
        [a[0] + x * left, a[1] + z * left],
        [b[0] + x * left, b[1] + z * left],
        [b[0] + x * right, b[1] + z * right],
        [a[0] + x * right, a[1] + z * right]
      ];
    }
    function intersection(poly, boundary) {
      let q = poly;
      for (let i = 0; i < boundary.length && q.length; i++)
        q = clip(q, (v) => cross(boundary[i], boundary[(i + 1) % boundary.length], v));
      return q;
    }
    function cut(p, obstacles) {
      let remaining = [p];
      for (const q of obstacles) {
        remaining = remaining.flatMap((v) => subtract(v, q.p));
        if (!remaining.length) break;
      }
      return remaining;
    }
    function paint(a, b, width, shade, height, uv = uvWorld) {
      if (length(a, b) > 0.025) drape(band(a, b, -width / 2, width / 2), (v) => height(v) + 0.015, shade, uv);
    }
    function stairs(piece, blockers) {
      const f = piece.feat,
        uv = piece.uv,
        axis = piece.axis;
      const a = mix(piece.left[0], piece.right[0], 0.5),
        b = mix(piece.left[1], piece.right[1], 0.5);
      const start = uv(a)[1],
        end = uv(b)[1],
        span = end - start;
      if (span < 0.025) return;
      const pitch = f.tag.stepCount ? Math.max(0.22, Math.min(0.58, f.length / f.tag.stepCount)) : 0.34;
      const stepTop = (p, t) => {
        const y = uv(p)[1],
          l = t - y,
          r = t + pitch - y;
        return Math.max(
          f.height([p[0] + axis[0] * l, p[1] + axis[1] * l]),
          f.height([p[0] + axis[0] * r, p[1] + axis[1] * r])
        );
      };
      piece.stepHeight = (p) => stepTop(p, Math.floor(uv(p)[1] / pitch) * pitch);
      for (let t = Math.floor(start / pitch) * pitch; t < end - 0.0001; t += pitch) {
        const lo = (Math.max(start, t) - start) / span,
          hi = (Math.min(end, t + pitch) - start) / span;
        const l = mix(...piece.left, lo),
          r = mix(...piece.right, lo),
          tread = [l, mix(...piece.left, hi), mix(...piece.right, hi), r],
          top = (p) => stepTop(p, t);
        for (const q of cut(tread, blockers)) drape(q, top, f.k, uv);
        if (t < start - 0.001) continue;
        const last = (p) => stepTop(p, t - pitch);
        for (const [a, b] of intervals(
          l,
          r,
          blockers.map((o) => o.p)
        )) {
          const x = mix(l, r, a),
            z = mix(l, r, b);
          wall(
            x,
            z,
            (p) => Math.min(last(p), top(p)),
            (p) => Math.max(last(p), top(p)),
            kind.curb
          );
          paint(x, z, 0.035, kind.concrete, top);
        }
      }
    }
    const humps = spatial(18),
      humpList = [];
    for (const node of map.humps) {
      const { x, z } = node,
        pt = [x, z],
        near = grid.near([x - 0.25, z - 0.25, x + 0.25, z + 0.25]);
      const o = [...near]
        .filter((o) => o.left && o.feat.drive && contains(o.p, x, z))
        .sort((a, b) => Math.abs(a.uv(pt)[0]) - Math.abs(b.uv(pt)[0]))[0];
      if (!o) continue;
      const axis = o.axis,
        across = [-axis[1], axis[0]],
        side = o.uv(pt)[0],
        c = [x - across[0] * side, z - across[1] * side];
      if ([...humps.near([x - 1, z - 1, x + 1, z + 1])].some((h) => length(h.c, c) < 1.3)) continue;
      const half = node.kind === "hump" ? 1.65 : 0.68,
        height = node.kind === "hump" ? 0.095 : 0.066;
      const corner = (t, w) => [c[0] + axis[0] * t + across[0] * w, c[1] + axis[1] * t + across[1] * w];
      const w = o.feat.half - 0.16,
        p = [corner(-half, -w), corner(half, -w), corner(half, w), corner(-half, w)];
      const uv = (q) => [
        (q[0] - c[0]) * across[0] + (q[1] - c[1]) * across[1],
        (q[0] - c[0]) * axis[0] + (q[1] - c[1]) * axis[1]
      ];
      const lift = (q) => height * (0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, Math.abs(uv(q)[1]) / half)));
      const painted = [
        [246.5, 447.2],
        [-321.3, 398.2],
        [151.5, 317.7],
        [156.1, 315.2]
      ].some((q) => length(q, pt) < 1.5);
      const h = { p: ccw(p), box: bounds(p), c, corner, w, half, uv, lift, painted, feat: o.feat };
      humps.add(h);
      humpList.push(h);
    }
    K.roadAt = (x, z) => {
      let owner = null,
        high = -Infinity,
        priority = -Infinity;
      for (const o of grid.near([x, z, x, z])) {
        const f = o.feat,
          order = f.layer * 5 + (f.island ? 3 : f.drive ? 2 : f.tag.area ? 1 : 0);
        if (order < priority || !contains(o.p, x, z)) continue;
        const y = o.stepHeight ? o.stepHeight([x, z]) : f.height([x, z]);
        if (order > priority || y > high) {
          priority = order;
          high = y;
          owner = f;
        }
      }
      if (owner?.drive)
        for (const h of humps.near([x, z, x, z])) {
          if (h.feat.layer === owner.layer && contains(h.p, x, z)) high += h.lift([x, z]);
        }
      return owner ? {
        type: owner.type, surfaceY: high, bridge: !!owner.bridge,
        waterCrossing: !!(owner.waterCrossing || owner.waterCrossingAt?.([x, z]))
      } : null;
    };
    function border(piece, edge, blockers, rail) {
      const f = piece.feat,
        inset = 0.145,
        uv = piece.uv;
      for (const [s, e] of intervals(
        ...edge,
        blockers.map((q) => q.p),
        0.035
      )) {
        const a = mix(...edge, s),
          b = mix(...edge, e);
        if (length(a, b) < 0.04) continue;
        const inside = edge === piece.left ? 1 : -1;
        drape(band(a, b, 0, inset * inside), (v) => f.height(v) + 0.006, kind.curb, uv);
        const bottom = f.bridge ? (v) => f.deck(v) - 0.26 : flat;
        wall(a, b, bottom, f.height, kind.curb);
        if (rail && pondBridge && f.adjacentBridge === pondBridge) {
          const planterHeight = (v) => f.height(v) + 0.98;
          drape(band(a, b, -0.15, 0.15), planterHeight, kind.curb);
          wall(a, b, (v) => planterHeight(v) - 0.19, planterHeight, kind.curb);
          const foliage = (v) => planterHeight(v) + 0.11;
          drape(band(a, b, -0.127, 0.127), foliage, kind.flowers);
        }
        if (rail) {
          // The outside of the bridge carries two continuous rails; stations run through way vertices.
          const lo = (v) => f.height(v) + 0.48,
            hi = (v) => f.height(v) + 1.08;
          wall(a, b, lo, (v) => lo(v) + 0.055, kind.steel);
          wall(a, b, hi, (v) => hi(v) + 0.085, kind.steel);
          drape(band(a, b, -0.043, 0.043), (v) => hi(v) + 0.085, kind.steel);
          const start = uv(a)[1],
            end = uv(b)[1];
          for (let j = Math.ceil(start / 2.35) * 2.35; j < end; j += 2.35) {
            const u = (j - start) / (end - start),
              p = mix(a, b, u),
              q = [p[0] + piece.axis[0] * 0.07, p[1] + piece.axis[1] * 0.07];
            wall(p, q, f.height, (v) => hi(v) + 0.03, kind.steel);
          }
        }
      }
    }
    const pondStripes = spatial(1), stripeLift = 0.021;
    K.pondMarkingLiftAt = (x, z) => {
      for (const stripe of pondStripes.near([x, z, x, z])) if (contains(stripe.p, x, z)) return stripeLift;
      return 0;
    };
    function crossing(piece, near) {
      const f = piece.feat;
      if (!piece.left) return;
      const nodes = [...nodeGrid.near(piece.box)].filter((n) => contains(piece.p, n.x, n.z));
      const visible = marked(f.tag) || (!f.tag.markings && f.tag.crossing !== "unmarked" && nodes.some(marked));
      if (!visible) return;
      const a = mix(piece.left[0], piece.right[0], 0.5),
        b = mix(piece.left[1], piece.right[1], 0.5);
      const start = piece.uv(a)[1],
        end = piece.uv(b)[1],
        half = f.tag.width ? f.half : Math.max(1.25, Math.min(2.4, f.half * 1.32));
      const roadSurfaces = near.filter(
        (o) => o.feat.drive && (o.feat.k === kind.redAsphalt || o.feat.k === kind.asphalt || o.feat.type === "service")
      );
      const marking = (p) => {
        for (const o of roadSurfaces) {
          const q = intersection(p, o.p);
          if (q.length < 3) continue;
          drape(q, (v) => o.feat.height(v) + stripeLift, kind.white);
          if (f.geeseCrossing) pondStripes.add({ p: ccw(q), box: bounds(q) });
        }
      };
      // Across the north approach the two pedestrian directions are marked
      // by staggered bars. Keep their phase across the OSM node at the median.
      if (f.geeseCrossing) {
        const period = 0.94;
        for (const side of [-1, 1]) {
          const phase = side < 0 ? 0 : period / 2;
          for (let j = Math.floor((start - phase) / period); j * period + phase < end; j++) {
            const l = Math.max(start, j * period + phase), r = Math.min(end, j * period + phase + period / 2);
            if (r <= l) continue;
            const from = mix(a, b, (l - start) / (end - start)), to = mix(a, b, (r - start) / (end - start));
            marking(band(from, to, side * 0.18, side * (half - 0.05)));
          }
        }
        return;
      }
      if (f.tag.markings === "lines" || f.tag.markings === "ladder") {
        for (const side of [-1, 1]) marking(band(a, b, side * half - 0.065, side * half + 0.065));
        if (f.tag.markings === "lines") return;
      }
      // Surveyed endpoints include the unpainted half-gaps at the two kerbs.
      const period = f.tag.paintOnly ? (end - start) / Math.max(1, Math.round((end - start) / 0.89)) : 0.89;
      const first = f.tag.paintOnly ? start + period * 0.25 : Math.floor(start / period) * period;
      for (let station = first; station < end; station += period) {
        const l = Math.max(station, start),
          r = Math.min(station + period * 0.5, end);
        if (r - l < 0.02) continue;
        const q = mix(a, b, (l - start) / (end - start)),
          v = mix(a, b, (r - start) / (end - start));
        if (f.tag.markings === "zebra:double") {
          marking(band(q, v, -half, -0.18));
          marking(band(q, v, 0.18, half));
        } else marking(band(q, v, -half, half));
      }
    }
    // The mapped junction at the west end of E14's set-down area is also a change of pavement.
    function insideForecourt(piece) {
      const f = piece.feat;
      const end = f.tag.appearance?.forecourtEnd;
      if (!end) return false;
      const mid = mix(piece.p[0], piece.p[Math.floor(piece.p.length / 2)], 0.5);
      return (mid[0] - end[0]) * (f.p[0][0] - end[0]) + (mid[1] - end[1]) * (f.p[0][1] - end[1]) > 0;
    }
    function pavementPriority(f) {
      if (f.k === kind.approachAsphalt) return 2;
      return f.k === kind.redAsphalt ? 1 : 0;
    }
    function laneLines(piece, near) {
      const f = piece.feat;
      if (
        !piece.left ||
        (!f.tag.appearance?.edge && (f.tag.laneMarkings === "no" || f.type === "service" || f.type === "living_street"))
      )
        return;
      const major = ["primary", "secondary", "tertiary", "trunk", "motorway"].includes(f.type);
      const appearance = f.tag.appearance || {};
      const count = f.tag.lanes || (appearance.center || (major && !f.tag.oneway) ? 2 : 0);
      if (count < 2 && !appearance.edge) return;
      const sameLayer = [...crossingGrid.near(piece.box)].filter((o) => o.feat.layer === f.layer);
      const conflict = near.filter(
        (o) =>
          o.feat !== f &&
          (o.feat.island ||
            (o.feat.drive &&
              (o.left
                ? Math.abs(dot(o.axis, piece.axis)) < 0.9
                : (!o.feat.tag.oneway || !f.tag.oneway) && o.feat.type === "service")))
      );
      const blockers = [...conflict, ...sameLayer, ...humps.near(piece.box)].map((o) => o.p);
      const line = (fraction, tint, dash, w, gaps = blockers) => {
        const a = mix(piece.left[0], piece.right[0], fraction),
          b = mix(piece.left[1], piece.right[1], fraction),
          len = length(a, b);
        if (len < 0.02) return;
        for (const [lo, hi] of intervals(a, b, gaps)) {
          if (!dash) {
            paint(mix(a, b, lo), mix(a, b, hi), w, tint, f.height, piece.uv);
            continue;
          }
          const start = piece.uv(a)[1],
            end = piece.uv(b)[1],
            span = end - start;
          if (span < 0.02) continue;
          const [period, length] = dash === "short" ? [2.25, 1.16] : [7.5, 3.3];
          for (let y = Math.floor((start + lo * span) / period) * period; y < start + hi * span; y += period) {
            const s = Math.max(lo, (y - start) / span),
              e = Math.min(hi, (y + length - start) / span);
            if (s < e) paint(mix(a, b, s), mix(a, b, e), w, tint, f.height);
          }
        }
      };
      if (appearance.edge === "cream") {
        const apron = insideForecourt(piece);
        const inset = 0.17 / (f.half * 2);
        // The broken edge markings continue either side of the twin zebra bars.
        const gaps = apron ? [] : blockers;
        line(inset, kind.cream, apron ? "short" : false, 0.105, gaps);
        line(1 - inset, kind.cream, apron ? "short" : false, 0.105, gaps);
        if (apron) {
          const [a, b] = piece.right;
          paint(a, b, 0.19, kind.drain, f.height, piece.uv);
        } else if (appearance.forecourtEnd) {
          line(0.565, kind.joint, false, 0.23);
        }
        return;
      }
      for (let l = 1; l < count; l++) {
        const centre = !f.tag.oneway && l === Math.floor(count / 2);
        if (centre && appearance.center === "double") {
          line(l / count - 0.14 / (f.half * 2), kind.yellow, false, 0.13);
          line(l / count + 0.14 / (f.half * 2), kind.yellow, false, 0.13);
        } else if (!centre || appearance.center !== "none")
          line(
            l / count,
            centre ? kind.yellow : kind.white,
            !centre,
            centre && f.tag.appearance?.center === "single" ? 0.105 : 0.13
          );
      }
      if (appearance.edge || count >= 4 || ["primary", "secondary"].includes(f.type)) {
        const margin = 0.23 / (f.half * 2);
        const shade = appearance.edge === "yellow" ? kind.yellow : kind.white;
        line(margin, shade, false, 0.125);
        line(1 - margin, shade, false, 0.125);
      }
    }
    function fordStones(piece) {
      const f = piece.feat,
        weir = f.tag.waterway === "weir";
      const mid = mix(piece.left[0], piece.right[0], 0.5),
        end = mix(piece.left[1], piece.right[1], 0.5);
      const start = piece.uv(mid)[1],
        finish = piece.uv(end)[1],
        span = finish - start;
      if (span <= 0.01) return;
      const at = (station, offset) => {
        const t = (station - start) / span,
          fraction = (offset / f.half + 1) * 0.5;
        return mix(mix(...piece.left, t), mix(...piece.right, t), fraction);
      };
      if (weir) {
        // Low broad crest on the downstream side of the Gapcheon crossing.
        const lower = (p) => f.waterBody.levelAt(...p) - 0.15;
        const top = (p) => f.waterBody.levelAt(...p) + 0.042;
        const sill = [at(start, -0.68), at(finish, -0.68), at(finish, 1.22), at(start, 1.22)];
        write(ccw(sill), top, kind.granite, uvWorld);
        wall(at(start, 1.22), at(finish, 1.22), lower, top, kind.granite);
      }
      const pitch = f.length / Math.max(1, Math.round(f.length / (weir ? 1.1 : 0.9)));
      for (let n = Math.floor(start / pitch); n * pitch < finish - 0.0001; n++) {
        const lo = Math.max(start, n * pitch + 0.065),
          hi = Math.min(finish, (n + 1) * pitch - 0.065);
        if (hi <= lo + 0.004) continue;
        const bevel = Math.min(0.075, (hi - lo) * 0.25),
          half = f.half;
        const ring = ccw([
          at(lo, -half + bevel),
          at(lo + bevel, -half),
          at(hi - bevel, -half),
          at(hi, -half + bevel),
          at(hi, half - bevel),
          at(hi - bevel, half),
          at(lo + bevel, half),
          at(lo, half - bevel)
        ]);
        const top = f.height;
        const low = (p) => Math.min(top(p) - 0.05, Math.max(flat(p) - 0.04, f.waterBody.levelAt(...p) - 0.29));
        write(ring, top, n % 5 === 0 ? kind.granite : kind.concrete, uvWorld);
        for (let i = 0; i < ring.length; i++) wall(ring[(i + 1) % ring.length], ring[i], low, top, kind.granite);
      }
    }
    for (const piece of pieces) {
      const f = piece.feat,
        near = [...grid.near(piece.box)].filter((o) => o.feat !== f && o.feat.layer === f.layer);
      if (f.crossing) {
        crossing(piece, near);
        if (f.tag.paintOnly) continue;
      }
      const blockers = near.filter(
        (o) =>
          (o.feat.drive && !f.drive && !f.island) ||
          (f.drive && o.feat.drive && pavementPriority(o.feat) > pavementPriority(f)) ||
          (f.synthetic && !o.feat.synthetic && !o.feat.drive) ||
          (!f.drive && !f.island && o.feat.tag.area && !f.tag.area)
      );
      if (f.waterBody && piece.left) {
        fordStones(piece);
        continue;
      }
      if (f.type === "steps" && piece.left) {
        stairs(piece, blockers);
        continue;
      }
      const surface = f.crossing
        ? kind.block
        : f.tag.appearance?.band === "red" || (pondBridge && f.adjacentBridge === pondBridge)
          ? kind.mosaic
          : insideForecourt(piece)
            ? kind.forecourtAsphalt
            : f.k;
      for (const poly of cut(piece.p, blockers))
        for (const patch of rampPatches(poly, piece.ramps)) drape(patch, f.height, surface, piece.uv);
      if (f.drive) {
        if (f.riverDeck && piece.left) for (const edge of [piece.left,piece.right]) border(piece,edge,[],true);
        laneLines(piece, near);
        continue;
      }
      if (!piece.left || f.crossing) continue;
      if (f.tag.footway === "sidewalk" || f.bridge || f.type === "pedestrian") {
        const hidden = near.filter((o) => o.feat.drive || (!o.feat.drive && !o.feat.synthetic && !o.feat.crossing));
        for (const edge of [piece.left, piece.right]) {
          let rail = f.bridge && f.length > 7;
          if (rail && f.adjacentBridge) {
            const g = f.adjacentBridge,
              a = g.p[0],
              b = g.p[g.p.length - 1],
              q = mix(...edge, 0.5);
            const side = Math.abs(cross(a, b, q)) / length(a, b);
            rail = side > g.half + f.half * 0.85;
          }
          border(piece, edge, hidden, rail);
        }
      }
      if (f.tag.appearance?.band === "red" || (f.adjacentBridge === pondBridge && pondBridge)) {
        const innerSide = f.tag.cyclewayLeft === "lane" ? piece.left : piece.right;
        const other = innerSide === piece.left ? piece.right : piece.left;
        const edge = [mix(innerSide[0], other[0], 0.43), mix(innerSide[1], other[1], 0.43)];
        const strip = [innerSide[0], innerSide[1], edge[1], edge[0]];
        for (const q of cut(strip, blockers)) drape(q, (v) => f.height(v) + 0.008, kind.clay, piece.uv);
      }
      if (f.tag.segregated === "yes" && f.tag.cycleway) {
        const s = f.tag.cyclewayLeft === "lane" ? 0.44 : 0.56;
        const a = mix(piece.left[0], piece.right[0], s),
          b = mix(piece.left[1], piece.right[1], s);
        for (const [l, r] of intervals(
          a,
          b,
          blockers.map((q) => q.p)
        ))
          paint(mix(a, b, l), mix(a, b, r), 0.09, kind.white, f.height);
      }
    }
    if (pondBridge) {
      // Two pairs of advance crossing diamonds are offset on the opposing carriageways.
      const south = [136.9, 284.3],
        north = [110.4, 230.8],
        l = length(south, north);
      const d = [(north[0] - south[0]) / l, (north[1] - south[1]) / l],
        side = [-d[1], d[0]];
      for (const lane of [-1.5, -0.5, 0.5, 1.5]) {
        const station = lane < 0 ? 15.3 : 23.8,
          offset = lane * pondBridge.half * 0.5;
        const at = (t, u) => [
          south[0] + d[0] * (station + t) + side[0] * (offset + u),
          south[1] + d[1] * (station + t) + side[1] * (offset + u)
        ];
        const lozenge = [at(-1.55, 0), at(0, 0.45), at(1.55, 0), at(0, -0.45)];
        for (let j = 0; j < 4; j++) paint(lozenge[j], lozenge[(j + 1) % 4], 0.13, kind.white, pondBridge.height);
      }
    }
    for (const h of humpList) {
      const { half, w, corner } = h;
      for (let i = 0; i < 8; i++) {
        const l = half * (i / 4 - 1),
          r = half * ((i + 1) / 4 - 1);
        drape(
          [corner(l, -w), corner(r, -w), corner(r, w), corner(l, w)],
          (p) => h.feat.height(p) + h.lift(p) + 0.018,
          h.painted ? kind.speedPaint : h.feat.k,
          h.uv
        );
      }
    }
    for (const node of tactiles) {
      const pt = [node.x, node.z],
        near = [...grid.near(node.box)];
      const o = near
        .filter((o) => o.left && !o.feat.drive && o.feat.lift > 0.07)
        .sort((a, b) => Math.abs(a.uv(pt)[0]) - Math.abs(b.uv(pt)[0]))[0];
      if (!o) continue;
      const a = [pt[0] - o.axis[0] * 0.85, pt[1] - o.axis[1] * 0.85],
        b = [pt[0] + o.axis[0] * 0.85, pt[1] + o.axis[1] * 0.85];
      for (const q of cut(
        band(a, b, -0.26, 0.26),
        near.filter((q) => q.feat.drive)
      ))
        drape(q, (p) => o.feat.height(p) + 0.014, kind.tactile, o.uv);
    }
    // The west access road continues around the woods. Only the surveyed straight has this cross section.
    for (const road of ways) {
      const path = road.tag.yellowKerbedSection;
      if (!path) continue;
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1],
          b = path[i];
        paint(a, b, 0.105, kind.yellow, road.height);
        for (const side of [-1, 1]) {
          const edge = side * (road.half - 0.22);
          drape(band(a, b, edge - 0.06, edge + 0.06), (p) => road.height(p) + 0.014, kind.yellow);
          const kerb = band(a, b, side * road.half, side * (road.half + 0.18));
          const top = (p) => flat(p) + 0.15;
          drape(kerb, top, kind.curb);
          wall(kerb[0], kerb[1], flat, top, kind.curb);
        }
      }
    }
    for (const k of map.kerbs) {
      const elevated = k.kerb === "raised",
        lift = elevated ? 0.145 : pad + 0.005;
      for (let i = 1; i < k.p.length; i++) {
        const a = k.p[i - 1],
          b = k.p[i];
        if (length(a, b) < 0.05) continue;
        const y = (p) => flat(p) + lift,
          outline = band(a, b, -0.075, 0.075);
        drape(outline, y, kind.curb);
        if (elevated) wall(outline[0], outline[1], flat, y, kind.curb);
      }
    }
    // The main gate has two separate, rounded hedges along the planted end of the island.
    function gardenHedge({ p: [a, b], width, height }) {
      const len = length(a, b),
        dx = (b[0] - a[0]) / len,
        dz = (b[1] - a[1]) / len;
      const radius = width / 2;
      function ring(scale) {
        const points = [];
        for (const end of [0, 1])
          for (let j = 0; j <= 7; j++) {
            const angle = (end - 0.5) * Math.PI + (j * Math.PI) / 7,
              along = Math.cos(angle) * radius * scale;
            const across = Math.sin(angle) * radius * scale,
              origin = end === 0 ? b : a;
            points.push([origin[0] + dx * along - dz * across, origin[1] + dz * along + dx * across]);
          }
        return points;
      }
      let lower = ring(0.77),
        base = 0.17;
      for (const [size, rise] of [
        [0.99, 0.36],
        [1, 0.61],
        [0.89, 0.84],
        [0.65, 0.96]
      ]) {
        const upper = ring(size),
          top = 0.17 + height * rise;
        for (let i = 0; i < upper.length; i++) {
          const j = (i + 1) % upper.length,
            face = [lower[i], lower[j], upper[j], upper[i]];
          write(ccw(face), (p) => flat(p) + (p === upper[i] || p === upper[j] ? top : base), kind.hedge, uvWorld);
        }
        lower = upper;
        base = top;
      }
      drape(lower, (p) => flat(p) + base, kind.hedge);
    }
    // At the gate the kerb of the mapped island curves into the carriageway.
    // Follow that kerb on the two yellow-edged approaches wherever it covers the nominal road edge.
    for (const a of map.areas.filter((a) => a.t === "traffic_island")) {
      const outline = ccw(a.p.slice());
      if (a.garden) {
        const lawn = ccw(a.garden.p.slice());
        drape(lawn, (p) => flat(p) + 0.165, kind.green);
        for (let i = 0; i < lawn.length; i++) {
          drape(band(lawn[i], lawn[(i + 1) % lawn.length], -0.095, 0.045), (p) => flat(p) + 0.18, kind.curb);
        }
        for (const hedge of a.garden.hedges) gardenHedge(hedge);
      }
      for (let i = 0; i < outline.length; i++) {
        const u = outline[i],
          v = outline[(i + 1) % outline.length];
        if (length(u, v) < 0.08) continue;
        const stripe = band(u, v, -0.31, -0.17);
        for (const o of grid.near(bounds(stripe))) {
          if (!o.left || o.feat.tag.appearance?.edge !== "yellow") continue;
          const q = intersection(stripe, o.p);
          if (q.length > 2) drape(q, (p) => o.feat.height(p) + 0.018, kind.yellow);
        }
      }
    }
    for (const a of map.areas.filter((a) => a.t === "grass_median")) {
      const outline = ccw(a.p.slice()),
        inset = (amount) => {
          let q = outline;
          for (let i = 0; i < outline.length; i++) {
            const u = outline[i],
              v = outline[(i + 1) % outline.length];
            q = clip(q, (p) => cross(u, v, p) - amount * length(u, v));
          }
          return q;
        };
      for (let i = 0; i < outline.length; i++) {
        const u = outline[i],
          v = outline[(i + 1) % outline.length];
        drape(band(u, v, -0.04, 0.12), (p) => flat(p) + 0.155, kind.curb);
        drape(band(u, v, -0.28, -0.16), (p) => flat(p) + 0.057, kind.yellow);
      }
      const top = inset(0.175);
      if (top.length > 2) {
        const y = (p) => flat(p) + 0.36;
        drape(top, y, kind.hedge);
        for (let i = 0; i < top.length; i++)
          wall(top[i], top[(i + 1) % top.length], (p) => flat(p) + 0.14, y, kind.hedge);
      }
    }
    for (const [sector, b] of chunks) {
      if (!b.index.length) continue;
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(b.position, 3));
      g.setAttribute("course", new T.Float32BufferAttribute(b.course, 2));
      g.setAttribute("pavement", new T.Uint8BufferAttribute(b.pavement, 1));
      g.setAttribute(
        "normal",
        new T.Int8BufferAttribute(
          Int8Array.from(b.normal, (n) => Math.round(n * 127)),
          3,
          true
        )
      );
      g.setAttribute(
        "color",
        new T.Uint8BufferAttribute(
          Uint8Array.from(b.color, (v) => Math.round(v * 255)),
          3,
          true
        )
      );
      g.setIndex(b.index);
      g.computeBoundingSphere();
      const mesh = new T.Mesh(g, material);
      mesh.name = "road-surface-" + sector;
      mesh.receiveShadow = true;
      K.scene.add(mesh);
    }
  };
})();
