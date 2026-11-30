/* ui.js: 화면 글자들(레벨 칸, 퀘스트, 미니맵, 알림, 건물 카드, 도움말). 그래픽과 무관한 DOM만 다룬다. */
(function () {
  "use strict";
  const K = window.KRPG, L = (a, b) => I18N.L(a, b), $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const KIND = { lecture: ["강의동", "Lecture hall"], lab: ["연구 시설", "Research facility"], dorm: ["기숙사", "Dormitory"], food: ["식당, 카페", "Food and cafe"], library: ["도서관", "Library"], club: ["학생 공간", "Student space"], admin: ["행정", "Administration"], other: ["기타", "Other"] };

  function toast(msg, gold) {
    const d = document.createElement("div"); d.className = "toast" + (gold ? " gold" : ""); d.textContent = msg;
    $("toasts").appendChild(d); setTimeout(() => d.remove(), gold ? 4200 : 2600);
    while ($("toasts").children.length > 4) $("toasts").firstChild.remove();
  }
  K.toast = toast;

  function stat() {
    const R = K.rpg, S = R.state, lv = R.level(), a = R.need(lv), b = R.need(lv + 1);
    $("lvl").textContent = L(`Lv.${lv}  ${S.xp} XP`, `Lv.${lv}  ${S.xp} XP`);
    $("xpbar").style.width = Math.round((S.xp - a) / (b - a) * 100) + "%";
    $("title").textContent = R.titleOf(lv) + "  " + L(`발견 ${Object.keys(S.seen).length}`, `Found ${Object.keys(S.seen).length}`);
    const q = R.current && R.current();
    $("quest").innerHTML = q ? `<b>${esc(L("퀘스트", "Quest"))}</b> ${esc(q.t)} <span style="color:#5b6475">(${R.progress(q)}/${q.goal})</span>`
      : `<b>${esc(L("퀘스트", "Quest"))}</b> ${esc(L("모든 탐험 퀘스트 완료! 다음 이야기를 기다리는 중", "All exploration quests done! More stories coming"))}`;
  }

  /* 건물 카드 */
  let cardB = null;
  function openCard(B, res) {
    cardB = B; const b = I18N.lang === "en" && B.b.en ? Object.assign({}, B.b, { n: B.b.en }) : B.b;
    const name = b.n || (b.d ? b.d : L("이름 없는 건물", "Unnamed building"));
    const sub = [b.d, L(KIND[b.k]?.[0] || "기타", KIND[b.k]?.[1] || "Other"), L(`${B.floors}층`, `${B.floors} floors`), b.in ? "" : L("캠퍼스 밖", "Off campus")].filter(Boolean).join("   ");
    const f = res && res.fact;
    $("card").innerHTML = `<h2>${esc(name)}</h2><div class="sub">${esc(sub)}</div>` +
      (f ? `<div class="fact">${f.gold ? "💡 " : ""}${esc(f.t)}</div>` : "") +
      (res && res.first ? `<div style="color:#1a73e8;font-weight:700">+${b.in ? 20 : 5} XP  ${esc(L("처음 와 봤다", "First visit"))}</div>` : "") +
      `<div class="row"><button class="ghost" id="c-close">${esc(L("닫기", "Close"))}</button></div>`;
    $("card").hidden = false; $("c-close").onclick = closeCard;
  }
  function closeCard() { $("card").hidden = true; cardB = null; }
  K.openCard = openCard; K.closeCard = closeCard;

  function help() {
    $("card").innerHTML = `<h2>${esc(L("조작법", "Controls"))}</h2><div class="sub">KAIST RPG</div>` +
      `<div>${esc(L("WASD 또는 화살표: 걷기, Shift: 달리기", "WASD or arrows: walk, Shift: run"))}<br>${esc(L("마우스 끌기: 시점, 휠: 확대", "Drag: look around, Wheel: zoom"))}<br>${esc(L("건물 가까이에서 E: 건물 카드", "E near a building: building card"))}<br>${esc(L("휴대폰: 왼쪽 막대로 걷기, 화면 끌기로 시점", "Phone: left stick to walk, drag to look"))}</div>` +
      `<div class="fact">${esc(L("건물을 처음 찾을 때마다 XP를 받고, 퀘스트를 깨면 칭호가 오른다.", "Each new building gives XP. Clear quests to raise your title."))}</div>` +
      `<div class="row"><button id="c-close">${esc(L("시작하기", "Let's go"))}</button></div>`;
    $("card").hidden = false; $("c-close").onclick = closeCard;
  }

  /* 미니맵: 건물 윤곽은 한 번만 그려 두고, 매 프레임 내 위치만 */
  let mini = null;
  function drawMiniBase() {
    const D = K.D, [X0, Z0, X1, Z1] = D.bounds, c = document.createElement("canvas"); c.width = c.height = 1024;
    const g = c.getContext("2d"), s = 1024 / Math.max(X1 - X0, Z1 - Z0), tx = x => (x - X0) * s, tz = z => (z - Z0) * s;
    g.fillStyle = "#e8efe0"; g.fillRect(0, 0, 1024, 1024);
    g.fillStyle = "#84b5c0";
    for (const water of K.waterBodies) {
      g.beginPath();
      for (const ring of [water.outer,...water.holes]) {
        ring.forEach(([x,z],i) => i ? g.lineTo(tx(x),tz(z)) : g.moveTo(tx(x),tz(z)));
        g.closePath();
      }
      g.fill("evenodd");
    }
    g.strokeStyle = "#ffffff"; g.lineWidth = 2;
    for (const r of D.r) { if (!/primary|secondary|tertiary|residential|service|unclassified/.test(r.t)) continue; g.beginPath(); r.p.forEach((p, i) => i ? g.lineTo(tx(p[0]), tz(p[1])) : g.moveTo(tx(p[0]), tz(p[1]))); g.stroke(); }
    for (const B of K.buildings) {
      g.fillStyle = B.b.in ? "#9aa7b8" : "#c8c6c0"; g.beginPath();
      for (const ring of [B.p,...B.holes]) {
        ring.forEach((p,i) => i ? g.lineTo(tx(p[0]),tz(p[1])) : g.moveTo(tx(p[0]),tz(p[1])));
        g.closePath();
      }
      g.fill("evenodd");
    }
    mini = { c, s, X0, Z0 };
  }
  function drawMini() {
    const cv = $("mini"), g = cv.getContext("2d"), W = cv.width, P = K.player, S = K.rpg.state;
    const R = 240; // 보이는 반경(m)
    g.save(); g.clearRect(0, 0, W, W); g.beginPath(); g.arc(W / 2, W / 2, W / 2, 0, Math.PI * 2); g.clip();
    g.translate(W / 2, W / 2); g.rotate(P.cam.yaw); // 카메라가 보는 쪽이 위
    const k = W / 2 / R, ms = mini.s;
    g.drawImage(mini.c, (mini.X0 - P.pos.x) * k, (mini.Z0 - P.pos.z) * k, 1024 / ms * k, 1024 / ms * k);
    for (const B of K.buildingsNear(P.pos.x, P.pos.z, R)) if (S.seen[K.rpg.key(B)]) { g.fillStyle = "#1a73e8"; g.fillRect((B.c[0] - P.pos.x) * k - 2, (B.c[1] - P.pos.z) * k - 2, 4, 4); }
    g.rotate(Math.PI - P.yaw);
    g.fillStyle = "#e5383b"; g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(-5, 5); g.closePath(); g.fill();
    g.restore();
  }

  K.onBuilt(function () {
    $("b-help").onclick = help;
    $("b-lang").textContent = I18N.lang === "en" ? "한" : "EN";
    $("b-lang").onclick = () => I18N.set(I18N.lang === "en" ? "ko" : "en");
    drawMiniBase(); stat();
    if (!K.rpg.state.xp) setTimeout(help, 400);

    K.on("xp", stat);
    K.on("levelup", e => toast(L(`레벨 업! Lv.${e.level}  ${e.title}`, `Level up! Lv.${e.level}  ${e.title}`), true));
    K.on("quest", q => toast(L(`퀘스트 완료: ${q.t}  +${q.xp} XP`, `Quest complete: ${q.t}  +${q.xp} XP`), true));
    K.on("act", () => {
      if (!$("card").hidden) return closeCard();
      if (near) openCard(near, K.rpg.visit(near));
    });
    K.on("close", closeCard);

    // 가까운 건물 찾기(4프레임에 한 번)
    let near = null, f = 0;
    K.onFrame(() => {
      if ((f++ & 3) === 0) {
        const P = K.player; let best = null, bd = 6;
        for (const B of K.buildingsNear(P.pos.x, P.pos.z, 8)) { const d = K.distToBuilding(B, P.pos.x, P.pos.z); if (d < bd) { bd = d; best = B; } }
        if (best !== near) {
          near = best;
          const h = $("hint");
          if (near) { const b = near.b, nm = (I18N.lang === "en" && b.en) || b.n || b.d || L("건물", "Building"); h.textContent = (K.mobile ? "" : "E  ") + nm + (K.rpg.state.seen[K.rpg.key(near)] ? "" : L("  (처음)", "  (new)")); h.hidden = false; }
          else h.hidden = true;
          if (cardB && cardB !== near) closeCard();
        }
      }
      drawMini();
    });
  });
})();
