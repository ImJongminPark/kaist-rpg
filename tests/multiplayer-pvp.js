// Run with node tests/run.js tests/multiplayer-pvp.js after npm ci --prefix server.
const assert = require("node:assert/strict");
const {startServer} = require("./helpers/multiplayer-server.js");

module.exports = async ({browser}) => {
  const relay = await startServer(), contexts = [], errors = [];
  try {
    async function client(name) {
      const ctx = await browser.newContext(), page = await ctx.newPage();
      contexts.push(ctx);
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(relay.base + "/?gfx=low&lang=en");
      await page.locator("#c-close").click({timeout: 90000});
      await page.evaluate(async () => {
        const K = __g;
        await K.ground.userData.ready;
        const Socket = window.WebSocket;
        window.WebSocket = class extends Socket {
          constructor(...args) { super(...args); window.roomConnection = this; }
        };
        const hooks = K.frameHooks.splice(0);
        window.stepGame = n => {
          for (let i = 0; i < n; i++) for (const fn of hooks) fn(1 / 60);
        };
        stepGame(1);
      });
      await page.locator("#b-multi").click();
      await page.locator("#mp-room").fill("duel-test");
      await page.locator("#mp-name").fill(name);
      await page.locator("#mp-join").click();
      await page.waitForFunction(() => __g.net.online);
      await page.locator("#mp-close").click();
      return page;
    }
    const host = await client("Kai"), guest = await client("Nuri");
    const pages = [host, guest];
    const step = n => Promise.all(pages.map(p => p.evaluate(n => stepGame(n), n)));
    await Promise.all(pages.map(p => p.waitForFunction(() => __g.net.peers.size === 1)));
    await step(20);
    const home = await guest.evaluate(() => [...__g.net.peers.values()][0].position.toArray());
    await host.keyboard.down("w"); await step(12); await host.keyboard.up("w"); await step(8);
    await guest.waitForFunction(([x,,z]) => {
      const {pose} = [...__g.net.peers.values()][0];
      return Math.hypot(pose.x - x, pose.z - z) > .8;
    }, home);
    await host.keyboard.down("s"); await step(12); await host.keyboard.up("s"); await step(8);
    await guest.waitForFunction(([x,,z]) => {
      const {pose} = [...__g.net.peers.values()][0];
      return Math.hypot(pose.x - x, pose.z - z) < .15;
    }, home);
    await step(20);
    await Promise.all(pages.map(p => p.evaluate(() => {
      const {player,net} = __g, other = [...net.peers.values()][0];
      player.yaw = Math.atan2(other.position.x - player.pos.x, other.position.z - player.pos.z);
      stepGame(8);
    })));
    // A connected player who stands still for several seconds is still a valid target.
    await new Promise(resolve => setTimeout(resolve, 2700));
    async function hit(attacker, target, hp) {
      await attacker.keyboard.press("f"); await step(12);
      await target.waitForFunction(h => __g.combat.hp === h, hp, {timeout: 4000});
      await attacker.waitForFunction(h => [...__g.net.peers.values()][0].hp === h, hp, {timeout: 4000});
      await step(22);
      // The relay uses elapsed wall time for cooldowns, independently of client frame time.
      await new Promise(resolve => setTimeout(resolve, 460));
    }
    await hit(host, guest, 78);
    assert.equal(await host.locator("#enemy-name").innerText(), "Nuri");
    assert.equal(await guest.locator("#hp-value").innerText(), "78/100");
    // Interrupt the transport without clicking Leave. The guest resumes the same
    // identity and HP; the host removes and recreates its remote combat target.
    const guestId = await guest.evaluate(() => __g.net.id);
    await guest.evaluate(() => roomConnection.close(4001));
    await host.waitForFunction(() => !__g.net.peers.size);
    await guest.waitForFunction(id => __g.net.online && __g.net.id === id, guestId);
    await host.waitForFunction(id => __g.net.peers.get(id)?.hp === 78, guestId);
    await step(16);
    await hit(guest, host, 78);
    for (const hp of [56, 34, 12, 0]) await hit(host, guest, hp);
    assert.ok(await guest.evaluate(() => __g.combat.down));
    assert.equal(await host.evaluate(() => __g.rpg.state.xp), 10);
    await step(165);
    await guest.waitForFunction(() => !__g.combat.down, null, {timeout: 5000});
    assert.equal(await guest.evaluate(() => __g.combat.hp), 100);

    // Exercise the page visibility event (the headless runner has no window manager).
    await host.evaluate(() => {
      Object.defineProperty(document, "hidden", {configurable: true, value: true});
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await guest.waitForFunction(() => __g.net.isHost);
    await host.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert.ok(await guest.evaluate(() => __g.net.isHost));
    await guest.locator("#b-multi").click(); await guest.locator("#mp-leave").click();
    await host.waitForFunction(() => __g.net.isHost && __g.net.peers.size === 0);
    await guest.locator("#mp-room").fill("another-room"); await guest.locator("#mp-join").click();
    await guest.waitForFunction(() => __g.net.online);
    assert.deepEqual(await Promise.all(pages.map(p => p.evaluate(() => __g.net.status().count))), [1,1]);
    assert.deepEqual(errors, []);
  } finally {
    await Promise.all(contexts.map(c => c.close()));
    await relay.stop();
  }
};
