/* lore.js: 장소에 붙은 로어. 건물 카드를 열거나 그 자리를 지나가면 발견하고, 로어 수첩(L)에 모인다.
   글은 content/lore.json 에 있다. cat "true" 는 출처가 있는 사실, "say" 는 캠퍼스에 도는 이야기, "tale" 은 지어낸 이야기로 화면에서도 구분해 보여 준다.
   저장: localStorage "kaist.lore.v1" {got:{로어id:시각}}
   API: KRPG.lore {list, state, count(), open(), find(id)} . 발견하면 KRPG.emit("lore", 항목). */
(function () {
  "use strict";
  const K = window.KRPG, L = (a, b) => I18N.L(a, b), $ = id => document.getElementById(id);
  const SAVE = "kaist.lore.v1", XP = 15, GAP = 20, NOTE_MS = 9000;
  const S = { got: {} };
  try { Object.assign(S, JSON.parse(localStorage.getItem(SAVE) || "{}")); } catch (e) {}
  const save = () => { try { localStorage.setItem(SAVE, JSON.stringify(S)); } catch (e) {} };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return ""; } };

  let LIST = [];
  const R = K.lore = {
    state: S,
    get list() { return LIST; },
    count: () => LIST.filter(x => S.got[x.id]).length,
    find(id) {
      const x = LIST.find(x => x.id === id);
      if (!x || S.got[id]) return false;
      S.got[id] = Date.now(); save();
      K.emit("lore", x);
      if (K.rpg) K.rpg.addXP(XP, L("로어 발견", "Lore found"));
      return true;
    }
  };
  fetch("content/lore.json").then(r => r.json()).then(j => { if (j && j.v === 1) LIST = I18N.data(j.lore); }).catch(e => console.warn("lore", e));

  const CAT = { true: ["실화", "True story", "#1a73e8"], say: ["캠퍼스에 도는 이야기", "Campus saying", "#2e7d5b"], tale: ["지어낸 이야기", "Tall tale", "#b4552d"] };
  const tag = x => { const c = CAT[x.cat] || CAT.tale; return L(c[0], c[1]); };
  const color = x => (CAT[x.cat] || CAT.tale)[2];
  const block = (x, fresh) => `<div class="fact" style="border-left-color:${color(x)}">` +
    `<div style="font-size:12px;font-weight:700;color:${color(x)}">📜 ${esc(tag(x))}${x.y ? "  " + esc(x.y) : ""}  ${esc(x.where)}${fresh ? "  +" + XP + " XP" : ""}</div>` +
    `${esc(x.t)}` + (x.src ? `<div style="font-size:11px;color:#6b7686;margin-top:4px">${esc(L("근거", "Source"))}: ${esc(host(x.src))}</div>` : "") + `</div>`;

  /* 건물 카드: 그 건물에 붙은 로어를 카드에 덧붙인다. visit 이벤트는 카드가 그려지기 직전에 오므로 한 박자 뒤에 넣는다. */
  const ofBuilding = B => LIST.filter(x => x.d && B.b.in && x.d === B.b.d && (!x.osm || x.osm === B.b.osm));
  K.on("visit", e => {
    const list = ofBuilding(e.B), fresh = list.filter(x => R.find(x.id));
    Promise.resolve().then(() => {
      const card = $("card"), row = card && card.querySelector(".row");
      if (!row || card.hidden) return;
      if (list.length) row.insertAdjacentHTML("beforebegin", list.map(x => block(x, fresh.includes(x))).join(""));
      if (!LIST.length) return;
      row.insertAdjacentHTML("afterbegin", `<button class="ghost" id="c-lore">${esc(L("로어 수첩", "Lore book"))} ${R.count()}/${LIST.length}</button>`);
      $("c-lore").onclick = R.open;
    });
  });

  /* 건물이 아닌 자리(연못, 정문 등): 가까이 가면 발견한다. 한꺼번에 쏟아지지 않게 GAP 초에 하나씩. */
  function note(x) {
    const box = $("toasts"); if (!box) return;
    const d = document.createElement("div"); d.className = "toast gold";
    d.textContent = `📜 ${tag(x)}, ${x.where}: ${x.t}`;
    box.appendChild(d); setTimeout(() => d.remove(), NOTE_MS);
  }
  K.onBuilt(function () {
    let acc = 0, wait = 0;
    K.onFrame(dt => {
      wait -= dt; acc += dt; if (acc < .5) return; acc = 0;
      const P = K.player; if (!P || wait > 0) return;
      for (const x of LIST) {
        if (!x.c || S.got[x.id] || Math.hypot(P.pos.x - x.c[0], P.pos.z - x.c[1]) > (x.r || 40)) continue;
        if (R.find(x.id)) { note(x); wait = GAP; }
        break;
      }
    });
  });

  /* 로어 수첩: 찾은 것은 글까지, 못 찾은 것은 어디쯤인지만 보여 준다. */
  R.open = function () {
    const card = $("card"); if (!card || !LIST.length) return;
    const got = LIST.filter(x => S.got[x.id]), rest = LIST.filter(x => !S.got[x.id]);
    card.innerHTML = `<h2>${esc(L("로어 수첩", "Lore book"))}</h2><div class="sub">${got.length}/${LIST.length}   ` +
      esc(L("건물 카드를 열거나 그 자리를 지나가면 모입니다", "Open a building card or pass by the spot to collect")) + `</div>` +
      got.map(x => block(x, false)).join("") +
      (rest.length ? `<div class="sub" style="margin-top:10px">${esc(L("아직 못 찾은 곳", "Not found yet"))}: ${rest.map(x => esc(x.where)).join(", ")}</div>` : "") +
      `<div class="row"><button class="ghost" id="c-close">${esc(L("닫기", "Close"))}</button></div>`;
    card.hidden = false; $("c-close").onclick = () => K.closeCard ? K.closeCard() : (card.hidden = true);
  };
  addEventListener("keydown", e => {
    if (e.code !== "KeyL" || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target.closest && e.target.closest("input, textarea, select"))) return;
    const card = $("card"); if (card && !card.hidden) return K.closeCard && K.closeCard();
    R.open();
  });
})();
