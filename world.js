/* world.js: campus.json 으로 3D 세계를 세운다(지형, 바닥 그림, 건물, 나무, 빛, 품질 단계).
   그래픽 작업자는 이 파일보다 KRPG 고리(아래 API)를 쓰면 편하다. docs/GRAPHICS.md 참고.
   좌표: x 동쪽, z 남쪽(미터), y 위. 지형 높이는 해발 - BASE. */
(function () {
  "use strict";
  const T = window.THREE;
  const QS = new URLSearchParams(location.search);
  const MOBILE = innerWidth < 760 || /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || "");
  const TIER = (QS.get("gfx") || (MOBILE ? "low" : "mid")).toLowerCase(); // low | mid | high
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  const K = window.KRPG = window.KRPG || {};
  K.tier = TIER; K.mobile = MOBILE; K.T = T;
  K.frameHooks = []; K.onFrame = fn => K.frameHooks.push(fn);
  K.buildHooks = []; K.onBuilt = fn => K.buildHooks.push(fn);

  K.buildWorld = function (D, canvas) {
    const [X0, Z0, X1, Z1] = D.bounds, GN = D.hm.n, HV = D.hm.v;
    let BASE = Infinity; for (const v of HV) if (v < BASE) BASE = v;
    BASE = Math.floor(BASE);
    function hAt(x, z) {
      const u = clamp((x - X0) / (X1 - X0), 0, 1) * (GN - 1), v = clamp((z - Z0) / (Z1 - Z0), 0, 1) * (GN - 1);
      const c = Math.min(GN - 2, Math.floor(u)), r = Math.min(GN - 2, Math.floor(v)), fu = u - c, fv = v - r, k = r * GN + c;
      return HV[k] * (1 - fu) * (1 - fv) + HV[k + 1] * fu * (1 - fv) + HV[k + GN] * (1 - fu) * fv + HV[k + GN + 1] * fu * fv - BASE;
    }
    K.D = D; K.hAt = hAt; K.bounds = D.bounds; K.BASE = BASE;

    /* 렌더러, 장면, 카메라 */
    const renderer = new T.WebGLRenderer({ canvas, antialias: TIER !== "low", powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, TIER === "high" ? 2 : TIER === "mid" ? 1.5 : 1));
    renderer.setSize(innerWidth, innerHeight, false);
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = TIER !== "low"; renderer.shadowMap.type = T.PCFSoftShadowMap;
    const scene = new T.Scene();
    const SKY = new T.Color("#bcd7ee");
    scene.background = SKY; scene.fog = new T.Fog(SKY, 250, MOBILE ? 900 : 1500);
    const camera = new T.PerspectiveCamera(55, innerWidth / innerHeight, 0.5, 4000);
    K.renderer = renderer; K.scene = scene; K.camera = camera;
    addEventListener("resize", () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

    /* 빛: 해(그림자는 플레이어 둘레만 따라다닌다), 하늘광 */
    const hemi = new T.HemisphereLight("#dbeaff", "#6b7a55", 1.1); scene.add(hemi, new T.AmbientLight("#ffffff", .45));
    const sun = new T.DirectionalLight("#fff2dc", 2.2); sun.position.set(-180, 260, 120);
    if (renderer.shadowMap.enabled) {
      sun.castShadow = true; const S = TIER === "high" ? 2048 : 1024; sun.shadow.mapSize.set(S, S);
      const c = sun.shadow.camera; c.left = c.bottom = -90; c.right = c.top = 90; c.near = 10; c.far = 700; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.6;
    }
    scene.add(sun, sun.target); K.sun = sun; K.hemi = hemi;
    K.followShadow = (x, z) => { sun.position.set(x - 180, 260, z + 120); sun.target.position.set(x, 0, z); };

    /* 바닥: 고도 음영 + OSM 면(숲, 잔디, 물, 주차장) + 길. 캔버스 한 장을 지형에 입힌다 */
    const TEXM = MOBILE ? 2048 : 4096, ASP = (Z1 - Z0) / (X1 - X0);
    const gc = document.createElement("canvas"); gc.width = ASP > 1 ? Math.round(TEXM / ASP) : TEXM; gc.height = Math.round(gc.width * ASP);
    const g = gc.getContext("2d"), sx = gc.width / (X1 - X0), sz = gc.height / (Z1 - Z0);
    const TX = x => (x - X0) * sx, TZ = z => (z - Z0) * sz;
    { // 고도 음영
      const R = 256, RZ = Math.round(R * ASP), sm = document.createElement("canvas"); sm.width = R; sm.height = RZ;
      const c = sm.getContext("2d"), img = c.createImageData(R, RZ), d = img.data;
      for (let j = 0; j < RZ; j++) for (let i = 0; i < R; i++) {
        const x = X0 + (i + .5) / R * (X1 - X0), z = Z0 + (j + .5) / RZ * (Z1 - Z0), e = hAt(x, z);
        const sh = clamp((-(hAt(x + 6, z) - e) * .8 + (hAt(x, z + 6) - e) * .7) * .18, -1, 1), t = clamp(e / 80, 0, 1), k = (j * R + i) * 4;
        d[k] = 160 - 40 * t + sh * 26; d[k + 1] = 174 - 28 * t + sh * 24; d[k + 2] = 128 - 40 * t + sh * 18; d[k + 3] = 255;
      }
      c.putImageData(img, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(sm, 0, 0, gc.width, gc.height);
    }
    const poly = pts => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(TX(p[0]), TZ(p[1])) : g.moveTo(TX(p[0]), TZ(p[1]))); g.closePath(); };
    const ACOL = { wood: "#5f7f4e", forest: "#5f7f4e", scrub: "#7d9762", grass: "#93b276", park: "#8fae73", garden: "#93b277", meadow: "#9cb67c", pitch: "#7fae6a", track: "#c07a5a", stadium: "#c9b48a", water: "#6aa6c8", basin: "#6aa6c8", reservoir: "#6aa6c8", swimming_pool: "#77c0dc", parking: "#c2beb5", farmland: "#a9b57d", cemetery: "#8ea275", construction: "#c8b89a" };
    const ORDER = ["farmland", "meadow", "grass", "park", "garden", "scrub", "wood", "forest", "cemetery", "construction", "parking", "stadium", "track", "pitch", "water", "basin", "reservoir", "swimming_pool"];
    const areas = D.a.filter(a => ACOL[a.t]).sort((a, b) => ORDER.indexOf(a.t) - ORDER.indexOf(b.t));
    for (const a of areas) { g.fillStyle = ACOL[a.t]; poly(a.p); g.fill(); if (a.t === "pitch") { g.strokeStyle = "#f2eee0aa"; g.lineWidth = 1.2; g.stroke(); } }
    if (D.campus) { g.save(); g.globalAlpha = .10; g.fillStyle = "#e8f0ff"; for (const r of D.campus) { poly(r); g.fill(); } g.restore(); }
    const RW = { motorway: 14, trunk: 12, primary: 11, secondary: 9, tertiary: 8, residential: 6, unclassified: 6, service: 4.5, living_street: 5, pedestrian: 5, footway: 2.4, path: 1.8, cycleway: 2.2, steps: 2.2, track: 3, waterway: 3 };
    const RC = t => t === "waterway" ? "#6aa6c8" : /footway|path|steps|pedestrian|cycleway|track/.test(t) ? "#e9e0c8" : "#d7d2c6";
    g.lineCap = "round"; g.lineJoin = "round";
    for (const pass of [0, 1]) for (const r of D.r) {
      const w = RW[r.t]; if (!w || r.tu) continue;
      g.strokeStyle = pass ? RC(r.t) : "#00000022"; g.lineWidth = (w + (pass ? 0 : 1.2)) * sx;
      g.beginPath(); r.p.forEach((p, i) => i ? g.lineTo(TX(p[0]), TZ(p[1])) : g.moveTo(TX(p[0]), TZ(p[1]))); g.stroke();
    }
    // 차도 가운데 점선
    g.setLineDash([3 * sx, 4 * sx]); g.strokeStyle = "#f4f1e6aa"; g.lineWidth = .25 * sx;
    for (const r of D.r) if (/primary|secondary|tertiary/.test(r.t) && !r.tu) { g.beginPath(); r.p.forEach((p, i) => i ? g.lineTo(TX(p[0]), TZ(p[1])) : g.moveTo(TX(p[0]), TZ(p[1]))); g.stroke(); }
    g.setLineDash([]);
    const groundTex = new T.CanvasTexture(gc); groundTex.colorSpace = T.SRGBColorSpace; groundTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    K.groundCanvas = gc; K.groundTexture = groundTex; K.toTex = (x, z) => [TX(x), TZ(z)];

    /* 지형 메시 */
    const SEG = GN - 1, tg = new T.PlaneGeometry(X1 - X0, Z1 - Z0, SEG, SEG); tg.rotateX(-Math.PI / 2);
    const pa = tg.attributes.position;
    for (let i = 0; i < pa.count; i++) { const x = pa.getX(i) + (X0 + X1) / 2, z = pa.getZ(i) + (Z0 + Z1) / 2; pa.setXYZ(i, x, hAt(x, z), z); }
    tg.computeVertexNormals();
    const ground = new T.Mesh(tg, new T.MeshStandardMaterial({ map: groundTex, roughness: .95 }));
    ground.receiveShadow = true; ground.name = "ground"; scene.add(ground); K.ground = ground;
    // 지도 밖은 먼 들판 한 장
    const far = new T.Mesh(new T.PlaneGeometry(9000, 9000), new T.MeshBasicMaterial({ color: "#a4b98c" }));
    far.rotation.x = -Math.PI / 2; far.position.set((X0 + X1) / 2, -2, (Z0 + Z1) / 2); scene.add(far);

    /* 건물: 벽 한 메시 + 지붕 한 메시(그리기 호출 2번). 정점 색으로 건물마다 색을 다르게 */
    const facade = (() => { // 창문 띠 무늬(가로 3m, 세로 한 층 3.8m 가 한 칸)
      const c = document.createElement("canvas"); c.width = 128; c.height = 128; const x = c.getContext("2d");
      x.fillStyle = "#f4f1ea"; x.fillRect(0, 0, 128, 128);
      x.fillStyle = "#5d7690"; x.fillRect(14, 30, 100, 62);
      x.fillStyle = "#8fb0cf"; x.fillRect(18, 34, 44, 54); x.fillStyle = "#7fa1c2"; x.fillRect(66, 34, 44, 54);
      x.fillStyle = "#00000018"; x.fillRect(0, 118, 128, 10);
      const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
    })();
    const PAL = { lecture: ["#d9d2c5", "#cfc6b6", "#e2dccf"], lab: ["#cfd3d6", "#c3c8cc", "#d8dadb"], dorm: ["#e6d9c4", "#d8c3a6", "#eadfcd"], food: ["#e9d4b8", "#dcc7a9"], library: ["#c9b9a0", "#bba98f"], club: ["#d6d9df", "#e0e3e8"], admin: ["#e8e4da", "#dcd6c8"], other: ["#d0ccc4", "#c6c1b8"] };
    const ROOFC = ["#8a8f93", "#7d8a7b", "#9a9488", "#6f7c86"];
    const wp = [], wn = [], wu = [], wc = [], rp = [], rn = [], rc = [];
    const blds = []; K.buildings = blds;
    const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296; };
    const col = new T.Color();
    const campusFacades = window.KaistCampusFacades(K);
    D.b.forEach((b, idx) => {
      const surveyed = campusFacades.footprint(b), holes = (surveyed?.holes || []).map(ring => ring.slice());
      let p = (surveyed?.outer || b.p).slice(); if (p.length < 3) return;
      let area = 0; for (let i = 0; i < p.length; i++) { const a = p[i], c = p[(i + 1) % p.length]; area += a[0] * c[1] - c[0] * a[1]; }
      if (area < 0) p.reverse(); // 바깥을 보는 벽이 되게 한 방향으로
      for (const ring of holes) {
        if (T.ShapeUtils.area(ring.map(q => new T.Vector2(...q))) > 0) ring.reverse();
      }
      let gmin = Infinity, gmax = -Infinity; for (const q of p) { const h = hAt(q[0], q[1]); gmin = Math.min(gmin, h); gmax = Math.max(gmax, h); }
      const y0 = gmin - 0.5;
      let top = gmax + (b.h || 8);
      if (campusFacades.applies(b)) {
        top = campusFacades.add(b, p, y0, holes);
      } else {
        const r = hash(String(b.osm || idx));
        const pal = PAL[b.k] || PAL.other; col.set(b.col && /^#|^[a-z]+$/.test(b.col) ? b.col : pal[Math.floor(r * pal.length)]);
        if (!b.in) col.lerp(new T.Color("#c9c4bb"), .5);
        const cr = col.r, cg = col.g, cb = col.b, ws = b.in ? 1 : 0.35; // 캠퍼스 밖 건물은 창문을 흐리게(u 좌표를 줄여 같은 재질 공유)
        let run = 0;
        for (let i = 0; i < p.length; i++) {
          const a = p[i], c = p[(i + 1) % p.length], dx = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dx, dz); if (L < .05) continue;
          const nx = dz / L, nz = -dx / L; // CCW(위에서 볼 때 x 동, z 남) 기준 바깥 법선
          const u0 = run / 3, u1 = (run + L) / 3, v0 = 0, v1 = (top - y0) / 3.8 * ws; run += L;
          const quad = [[a[0], y0, a[1], u0, v0], [c[0], top, c[1], u1, v1], [c[0], y0, c[1], u1, v0], [a[0], y0, a[1], u0, v0], [a[0], top, a[1], u0, v1], [c[0], top, c[1], u1, v1]];
          for (const q of quad) { wp.push(q[0], q[1], q[2]); wn.push(nx, 0, nz); wu.push(q[3], q[4]); wc.push(cr, cg, cb); }
        }
        const tri = T.ShapeUtils.triangulateShape(p.map(q => new T.Vector2(q[0], q[1])), []);
        col.set(b.rcol && /^#|^[a-z]+$/.test(b.rcol) ? b.rcol : ROOFC[Math.floor(r * 97) % ROOFC.length]);
        for (const t of tri) for (const k of [t[0], t[2], t[1]]) { rp.push(p[k][0], top, p[k][1]); rn.push(0, 1, 0); rc.push(col.r, col.g, col.b); }
      }
      let cx = 0, cz = 0; for (const q of p) { cx += q[0]; cz += q[1]; } cx /= p.length; cz /= p.length;
      let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity; for (const q of p) { minx = Math.min(minx, q[0]); maxx = Math.max(maxx, q[0]); minz = Math.min(minz, q[1]); maxz = Math.max(maxz, q[1]); }
      blds.push({ i: idx, b, p, holes, floors: campusFacades.floors(b), c: [cx, cz], y0, top, box: [minx, minz, maxx, maxz] });
    });
    const campusMeshes = campusFacades.finish();
    function bufGeo(pos, nor, colr, uv) {
      const ge = new T.BufferGeometry(); ge.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); ge.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
      ge.setAttribute("color", new T.Float32BufferAttribute(colr, 3)); if (uv) ge.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); ge.computeBoundingSphere(); return ge;
    }
    const walls = new T.Mesh(bufGeo(wp, wn, wc, wu), new T.MeshStandardMaterial({ map: facade, vertexColors: true, roughness: .82, metalness: .02 }));
    const roofs = new T.Mesh(bufGeo(rp, rn, rc), new T.MeshStandardMaterial({ vertexColors: true, roughness: .9, side: T.DoubleSide }));
    walls.castShadow = roofs.castShadow = renderer.shadowMap.enabled; walls.receiveShadow = roofs.receiveShadow = renderer.shadowMap.enabled;
    walls.name = "buildings-walls"; roofs.name = "buildings-roofs"; scene.add(walls, roofs);
    K.buildingMeshes = { walls, roofs, facade, campus: campusMeshes };

    /* 건물 찾기: 20m 격자 */
    const CELL = 20, grid = new Map(), key = (i, j) => i * 100000 + j;
    for (const B of blds) for (let i = Math.floor(B.box[0] / CELL); i <= Math.floor(B.box[2] / CELL); i++) for (let j = Math.floor(B.box[1] / CELL); j <= Math.floor(B.box[3] / CELL); j++) {
      const k = key(i, j); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(B);
    }
    function pip(x, z, p) { let ins = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, zi] = p[i], [xj, zj] = p[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins; } return ins; }
    const contains = (B, x, z) => pip(x, z, B.p) && !B.holes.some(ring => pip(x, z, ring));
    K.buildingAt = (x, z) => { for (const B of grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []) if (contains(B, x, z)) return B; return null; };
    K.buildingsNear = (x, z, r) => { const out = new Set(); for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (const B of grid.get(key(i, j)) || []) out.add(B); return [...out]; };
    // 다각형 가장자리까지 거리
    K.distToBuilding = (B, x, z) => {
      if (contains(B, x, z)) return 0;
      let m = Infinity;
      function edgeDistance(p) {
        for (let i = 0; i < p.length; i++) {
          const a = p[i], c = p[(i+1)%p.length], dx = c[0]-a[0], dz = c[1]-a[1];
          const t = clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz || 1), 0, 1);
          m = Math.min(m, Math.hypot(a[0]+t*dx-x, a[1]+t*dz-z));
        }
      }
      edgeDistance(B.p); B.holes.forEach(edgeDistance); return m;
    };

    /* 나무: 숲, 공원 면 안에 InstancedMesh 두 개(줄기, 잎) */
    {
      const N = TIER === "low" ? 1200 : TIER === "mid" ? 3000 : 6000, pts = [];
      const zones = D.a.filter(a => /wood|forest|park|garden|scrub/.test(a.t) && a.p.length > 2);
      const zA = zones.map(a => { let s = 0; for (let i = 0; i < a.p.length; i++) { const q = a.p[i], w = a.p[(i + 1) % a.p.length]; s += q[0] * w[1] - w[0] * q[1]; } return Math.abs(s) / 2 * (/wood|forest/.test(a.t) ? 1 : .25); });
      const tot = zA.reduce((s, v) => s + v, 0); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      zones.forEach((a, zi) => {
        let n = Math.round(N * zA[zi] / tot); let bx = [Infinity, Infinity, -Infinity, -Infinity];
        for (const q of a.p) { bx[0] = Math.min(bx[0], q[0]); bx[1] = Math.min(bx[1], q[1]); bx[2] = Math.max(bx[2], q[0]); bx[3] = Math.max(bx[3], q[1]); }
        for (let t = 0; t < n * 4 && n > 0; t++) { const x = bx[0] + rnd() * (bx[2] - bx[0]), z = bx[1] + rnd() * (bx[3] - bx[1]); if (x < X0 || x > X1 || z < Z0 || z > Z1) continue; if (pip(x, z, a.p) && !K.buildingAt(x, z)) { pts.push([x, z, .7 + rnd() * .6, rnd()]); n--; } }
      });
      const trunk = new T.InstancedMesh(new T.CylinderGeometry(.18, .28, 3, 5), new T.MeshStandardMaterial({ color: "#5b4636", roughness: 1 }), pts.length);
      const leaf = new T.InstancedMesh(new T.IcosahedronGeometry(2.4, 0), new T.MeshStandardMaterial({ color: "#ffffff", roughness: .95, flatShading: true }), pts.length);
      const m = new T.Matrix4(), q = new T.Quaternion(), s = new T.Vector3(), v = new T.Vector3(), cc = new T.Color();
      pts.forEach((t, i) => {
        const y = hAt(t[0], t[1]);
        m.compose(v.set(t[0], y + 1.5 * t[2], t[1]), q, s.set(t[2], t[2], t[2])); trunk.setMatrixAt(i, m);
        m.compose(v.set(t[0], y + 4 * t[2], t[1]), q.setFromAxisAngle(new T.Vector3(0, 1, 0), t[3] * 6), s.set(t[2] * 1.1, t[2] * 1.3, t[2] * 1.1)); leaf.setMatrixAt(i, m); q.identity();
        leaf.setColorAt(i, cc.setHSL(.24 + t[3] * .08, .38, .30 + t[3] * .1));
      });
      trunk.castShadow = leaf.castShadow = TIER === "high"; leaf.receiveShadow = renderer.shadowMap.enabled;
      scene.add(trunk, leaf); K.trees = { trunk, leaf, points: pts };
    }

    /* 그리기 */
    const clock = new T.Clock();
    K.fps = 60;
    function frame() {
      const dt = Math.min(.05, clock.getDelta());
      K.fps = K.fps * .95 + (1 / Math.max(dt, 1e-3)) * .05;
      for (const fn of K.frameHooks) { try { fn(dt); } catch (e) { console.error(e); } }
      renderer.render(scene, camera);
      requestAnimationFrame(frame);
    }
    K.start = () => { clock.start(); requestAnimationFrame(frame); };
    for (const fn of K.buildHooks) { try { fn(K); } catch (e) { console.error(e); } }
    return K;
  };
})();
