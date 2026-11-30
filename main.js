/* main.js: 부팅 순서. campus.json 받기 → 세계 세우기(world.js) → 고리(onBuilt) 실행 → 그리기 시작. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id), L = (a, b) => I18N.L(a, b);
  const prog = (v, m) => { $("loadbar").style.width = v + "%"; if (m) $("loadmsg").textContent = m; };
  prog(10, L("지도 펴는 중", "Unfolding the map"));
  fetch("campus.json").then(r => { if (!r.ok) throw Error(r.status); return r.json(); }).then(D => {
    prog(55, L("건물 세우는 중", "Raising buildings"));
    return new Promise(r => requestAnimationFrame(() => setTimeout(() => r(D), 0)));
  }).then(D => {
    const K = KRPG.buildWorld(D, $("view"));
    prog(100);
    $("loading").remove(); $("hud").hidden = false;
    K.start(); window.__g = K; // 테스트와 콘솔 디버그용
  }).catch(e => { console.error(e); $("loadmsg").textContent = L("지도를 불러오지 못했어요: ", "Could not load the map: ") + e.message; });
})();
