/* 볼록 다각형을 지면 격자의 실제 삼각형에서 자른다. 길과 토지 피복이 같은 경사를 따른다. */
(() => {
  "use strict";
  function clip(p, distance) {
    if (!p.length) return p;
    const out = [];
    let a = p[p.length - 1],
      d = distance(a);
    for (const b of p) {
      const e = distance(b);
      if (d < 0 !== e < 0) {
        const t = d / (d - e);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      if (e >= 0) out.push(b);
      a = b;
      d = e;
    }
    return out;
  }
  function terrain(bounds, geometry) {
    const [x0, z0, x1, z1] = bounds,
      { widthSegments: nx, heightSegments: nz } = geometry.parameters;
    const gx = (x1 - x0) / nx,
      gz = (z1 - z0) / nz;
    return function (p, emit) {
      const xs = p.map((q) => q[0]),
        zs = p.map((q) => q[1]);
      const xmin = Math.min(...xs),
        xmax = Math.max(...xs),
        zmin = Math.min(...zs),
        zmax = Math.max(...zs);
      const startX = Math.max(0, Math.floor((xmin - x0) / gx)),
        endX = Math.min(nx - 1, Math.floor((xmax - x0) / gx));
      const startZ = Math.max(0, Math.floor((zmin - z0) / gz)),
        endZ = Math.min(nz - 1, Math.floor((zmax - z0) / gz));
      for (let z = startZ; z <= endZ; z++) {
        const top = z0 + z * gz;
        let row = zmin < top ? clip(p, (v) => v[1] - top) : p;
        if (zmax > top + gz) row = clip(row, (v) => top + gz - v[1]);
        if (row.length < 3) continue;
        for (let x = startX; x <= endX; x++) {
          const left = x0 + x * gx;
          let cell = xmin < left ? clip(row, (v) => v[0] - left) : row;
          if (xmax > left + gx) cell = clip(cell, (v) => left + gx - v[0]);
          if (cell.length < 3) continue;
          const diagonal = (v) => 1 - (v[0] - left) / gx - (v[1] - top) / gz;
          if (cell.some((v) => diagonal(v) < -1e-7) && cell.some((v) => diagonal(v) > 1e-7)) {
            emit(clip(cell, diagonal));
            emit(clip(cell, (v) => -diagonal(v)));
          } else emit(cell);
        }
      }
    };
  }
  window.KaistSurfaceMesh = { clip, terrain };
})();
