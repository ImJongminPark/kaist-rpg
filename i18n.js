/* i18n.js: 한국어가 기본, 주소에 ?lang=en 이거나 설정에서 English를 고르면 영어.
   I18N.L("한국어","English") 는 화면에 보일 글자를 돌려준다(한국어판에서는 한국어 그대로).
   데이터 객체는 {"n":"...","en":{"n":"..."}} 처럼 en 을 같이 두고 I18N.data(obj) 로 바꿔 읽는다. */
(function () {
  "use strict";
  var q = new URLSearchParams(location.search).get("lang");
  var saved = null; try { saved = localStorage.getItem("kaist.lang"); } catch (e) {}
  var lang = q || saved || "ko";
  function L(ko, en) { return lang === "en" && en ? en : ko; }
  function data(o) {
    if (!o || lang !== "en") return o;
    if (Array.isArray(o)) return o.map(data);
    if (typeof o !== "object") return o;
    var e = o.en, r = {};
    for (var k in o) if (k !== "en") r[k] = data(o[k]);
    if (typeof e === "string") { if ("n" in r) r.n = e; else if ("t" in r) r.t = e; }
    else if (e && typeof e === "object") for (var k2 in e) r[k2] = e[k2];
    return r;
  }
  function set(l) { try { localStorage.setItem("kaist.lang", l); } catch (e) {} location.reload(); }
  window.I18N = { lang: lang, L: L, data: data, set: set };
  document.documentElement.lang = lang;
})();
