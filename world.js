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
    const [X0, Z0, X1, Z1] = D.bounds;
    const terrain = window.KaistTerrainGrades(D), hAt = terrain.hAt;
    K.D = D; K.hAt = hAt; K.bounds = D.bounds; K.BASE = terrain.base;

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
      const c = sun.shadow.camera; c.left = c.bottom = -90; c.right = c.top = 90; c.near = 10; c.far = 700;
      // Keep feet and tires grounded while avoiding self-shadow bands on the pale facades.
      sun.shadow.bias = TIER === "high" ? -.00016 : -.00023;
      sun.shadow.normalBias = TIER === "high" ? .16 : .25;
    }
    scene.add(sun, sun.target); K.sun = sun; K.hemi = hemi;
    K.followShadow = (x, z) => { sun.position.set(x - 180, 260, z + 120); sun.target.position.set(x, 0, z); };

    /* 지형 메시 */
    const surface = terrain.geometry(T);
    K.drapeGround = window.KaistSurfaceMesh.terrain(D.bounds,surface);
    window.KaistCampusGround(K,D,surface,terrain.waterBodies);
    window.KaistCampusRoads(K,D);
    const campusFacades = window.KaistCampusFacades(K);
    K.walkHeightAt = campusFacades.walkHeightAt;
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
    K.buildingAt = (x, z, pedestrian = false) => {
      const cell = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || [];
      return cell.find(B => contains(B,x,z) && (!pedestrian || campusFacades.blocksWalk(B.b,x,z))) || null;
    };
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

    window.KaistCampusCanopy(K);

    /* 그리기 */
    K.fps = 60;
    let lastFrame;
    function frame(now) {
      requestAnimationFrame(frame);
      if (document.hidden) return;
      const elapsed = lastFrame == null ? 0 : (now - lastFrame) / 1000;
      lastFrame = now;
      // Keep up through 10 FPS, with the same maximum time per physics update.
      if (elapsed > 0) {
        K.fps = K.fps * .95 + (1 / elapsed) * .05;
        const duration = Math.min(.1, elapsed);
        const steps = Math.ceil(duration / .05), dt = duration / steps, wallDt = elapsed / steps;
        for (let i = 1; i <= steps; i++) {
          const end = now - (steps - i) * wallDt * 1000;
          for (const fn of K.frameHooks) { try { fn(dt, end, wallDt); } catch (e) { console.error(e); } }
        }
      }
      renderer.render(scene, camera);
    }
    document.addEventListener("visibilitychange", () => { lastFrame = null; });
    K.start = () => { lastFrame = performance.now(); requestAnimationFrame(frame); };
    for (const fn of K.buildHooks) { try { fn(K); } catch (e) { console.error(e); } }
    return K;
  };
})();
