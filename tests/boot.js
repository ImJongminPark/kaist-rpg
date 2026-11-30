// 부팅 스모크: 지도가 뜨고, 걸을 수 있고, 건물 카드가 열리는지
module.exports = async ({ browser, base, out }) => {
  for (const [name, opts, q] of [["desktop", { viewport: { width: 1280, height: 800 } }, "?gfx=mid"], ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, "?gfx=low&lang=en"]]) {
    const page = await browser.newPage(opts), errs = [];
    page.on("pageerror", e => errs.push(e.message)); page.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
    await page.goto(base + "index.html" + q, { waitUntil: "commit" });
    await page.waitForFunction(() => window.__g && window.__g.player, null, { timeout: 90000 });
    await page.waitForTimeout(2500);
    const info = await page.evaluate(() => { const K = window.__g; return { b: K.buildings.length, pos: K.player.pos.toArray().map(v => +v.toFixed(1)), calls: K.renderer.info.render.calls, tris: K.renderer.info.render.triangles }; });
    console.log(name, JSON.stringify(info));
    await page.screenshot({ path: `${out}/${name}-start.png` });
    // 가장 가까운 캠퍼스 건물 옆으로 옮겨 카드 열기
    const r = await page.evaluate(() => { const K = window.__g, B = K.buildings.find(B => B.b.d === "E14") || K.buildings.find(B => B.b.in && B.b.n); K.closeCard();
      let best = null; for (let a = 0; a < 64; a++) { const x = B.c[0] + Math.cos(a / 10) * 60, z = B.c[1] + Math.sin(a / 10) * 60; let lo = 0, hi = 1; for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2, px = B.c[0] + (x - B.c[0]) * m, pz = B.c[1] + (z - B.c[1]) * m; if (K.buildingAt(px, pz)) lo = m; else hi = m; } best = [B.c[0] + (x - B.c[0]) * (hi + .03), B.c[1] + (z - B.c[1]) * (hi + .03)]; if (!K.buildingAt(...best)) break; }
      K.player.pos.x = best[0]; K.player.pos.z = best[1]; return B.b.n; });
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__g.emit("act"));
    await page.waitForTimeout(800);
    const card = await page.evaluate(() => !document.getElementById("card").hidden && document.getElementById("card").innerText);
    console.log(name, "card:", JSON.stringify(card).slice(0, 160));
    await page.screenshot({ path: `${out}/${name}-card.png` });
    if (!card) throw Error("card did not open near " + r);
    if (errs.length) throw Error("errors: " + errs.join(" | "));
    await page.close();
  }
};
