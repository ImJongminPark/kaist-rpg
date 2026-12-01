// A room shares player movement and combat over one WebSocket. Solo play needs no connection.
(function () {
  "use strict";
  const K = window.KRPG;
  K.onBuilt(() => {
    const T = K.T, P = K.player, peers = new Map(), pendingClaims = new Map();
    const jackets = ["#a55630", "#39785a", "#85609a", "#3769a9", "#977329", "#a84862"];
    let socket = null, room = null, id = null, token = "", host = null, claims = {};
    let state = "offline", reason = "", retry = 0, retryTimer, welcomeTimer, lastPose = "", poseClock = 0;
    let previousJacket = null;
    function status() {
      return {state, reason, room: room?.key || "", name: room?.name || "", endpoint: room?.endpoint || "",
        count: state === "online" ? peers.size + 1 : 0};
    }
    function setState(next, why = "") {
      state = next; reason = why; K.emit("netStatus", status());
    }
    function send(message) {
      if (socket?.readyState !== WebSocket.OPEN || state !== "online") return false;
      socket.send(JSON.stringify(message)); return true;
    }
    function setHost(next) {
      if (host === next) return;
      host = next;
      K.emit("netHost", {host, isHost: !!id && host === id});
    }

    function nameplate(name) {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      const font = '600 26px system-ui, sans-serif';
      ctx.font = font;
      canvas.width = Math.ceil(ctx.measureText(name).width) + 24; canvas.height = 42;
      ctx.font = font; ctx.fillStyle = "rgba(13,30,42,.88)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(name, canvas.width / 2, canvas.height / 2);
      const texture = new T.CanvasTexture(canvas); texture.colorSpace = T.SRGBColorSpace;
      const label = new T.Sprite(new T.SpriteMaterial({map: texture, depthWrite: false}));
      label.scale.set(canvas.width / canvas.height * .38, .38, 1);
      return label;
    }
    function jacket(playerId) {
      const hash = [...playerId].reduce((value, char) => (value * 31 + char.charCodeAt(0)) >>> 0, 0);
      return jackets[hash % jackets.length];
    }
    function addPeer(p) {
      const group = new T.Group();
      const name = p.name || I18N.L("학생", "Student");
      const mesh = K.makeStudent(jacket(p.id)), label = nameplate(name);
      group.name = "online-player-" + p.id; group.add(mesh, label); K.scene.add(group);
      const peer = {id: p.id, peerId: p.id, name, group, mesh, label, pose: p, hp: p.hp, maxHp: 100,
        position: new T.Vector3(p.x, p.y, p.z), radius: .30, gait: 0, swingTime: 0, left: false, yaw: p.yaw,
        proxy: null, proxyKind: "", get prone() { return this.hp <= 0 || !!this.pose.vehicle; }};
      peer.unregister = K.combat.registerTarget(peer);
      peers.set(p.id, peer);
      return peer;
    }
    function clearProxy(peer) {
      if (!peer.proxy) return;
      peer.group.remove(peer.proxy);
      // A clone owns its instance buffers, while its geometry and paint still belong to the fleet.
      peer.proxy.traverse(part => { if (part.isInstancedMesh) part.dispose(); });
      peer.proxy = null; peer.proxyKind = "";
    }
    function removePeer(peer) {
      peer.unregister(); clearProxy(peer); K.scene.remove(peer.group);
      peer.label.material.map.dispose(); peer.label.material.dispose();
      peers.delete(peer.id);
    }
    function updatePeers(rows) {
      const prior = peers.size, present = new Set();
      for (const p of rows) {
        if (p.id === id || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) continue;
        present.add(p.id);
        const peer = peers.get(p.id) || addPeer(p);
        if (peer.hp === 0 && p.hp > 0 || Math.hypot(p.x - peer.position.x, p.z - peer.position.z) > 12) {
          peer.position.set(p.x, p.y, p.z); peer.yaw = p.yaw;
        }
        peer.pose = p; peer.hp = p.hp;
      }
      for (const peer of peers.values()) if (!present.has(peer.id)) removePeer(peer);
      if (prior !== peers.size && state === "online") K.emit("netStatus", status());
    }
    function separateSpawn() {
      if (K.vehicles.active || K.vehicles.transition || K.combat.down) return;
      const people = [...peers.values()];
      const overlaps = (x, z) => people.some(p => Math.hypot(p.position.x - x, p.position.z - z) < .75);
      if (!overlaps(P.pos.x, P.pos.z)) return;
      // New games start on the same pavement in front of E14. Leave space to see each other.
      for (const radius of [1.25, 2.4, 3.5]) {
        for (let i = 0; i < 12; i++) {
          const angle = P.yaw + i * Math.PI / 6;
          const x = P.pos.x + radius * Math.sin(angle), z = P.pos.z + radius * Math.cos(angle);
          if (overlaps(x, z) || P.blocked(x, z) || K.vehicles.occupiedAt(x, z, .32)) continue;
          const y = K.walkHeightAt(x, z);
          if (Math.abs(y - P.pos.y) > .65) continue;
          P.pos.set(x, y, z); P.yaw = angle + Math.PI; return;
        }
      }
    }
    function renderPeer(peer, dt) {
      const p = peer.pose, v = peer.position, mix = 1 - Math.exp(-18 * dt);
      v.x += (p.x - v.x) * mix; v.y += (p.y - v.y) * mix; v.z += (p.z - v.z) * mix;
      const angle = p.yaw - peer.yaw;
      peer.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * mix;
      const kind = p.vehicle, mesh = peer.mesh, proxyKind = kind && p.vehicleId == null ? kind : "";
      peer.group.visible = Math.hypot(P.pos.x - v.x, P.pos.z - v.z) < 190;
      if (peer.proxyKind !== proxyKind) {
        clearProxy(peer);
        if (proxyKind) {
          const source = K.vehicles.fleet.find(car => car.model === kind && car.hp && !car.exploded);
          if (kind === "patrol" || source) {
            peer.proxy = kind === "patrol" ? K.vehicles.clonePatrol() : source.mesh.clone(); peer.proxy.name = "online-vehicle";
            peer.proxy.position.set(0, .035, 0); peer.proxy.visible = true;
            const driver = peer.proxy.getObjectByName("driver"); if (driver) driver.visible = true;
            peer.group.add(peer.proxy); peer.proxyKind = proxyKind;
          }
        }
      }
      if (peer.proxy) {
        peer.proxy.position.set(v.x, v.y + .035, v.z);
        peer.proxy.rotation.set(0, peer.yaw, 0, "YXZ");
      }
      const labelHeight = kind ? (kind === "shuttle" ? 3.75 : 2.3) : (peer.hp > 0 ? 2.12 : .90);
      peer.label.position.set(v.x, v.y + labelHeight, v.z);
      mesh.visible = !kind;
      if (!mesh.visible || !peer.group.visible) return;
      // The shared punch solver expects the student and its target in scene coordinates.
      mesh.position.copy(v);
      mesh.rotation.set(0, peer.yaw, peer.hp > 0 ? 0 : 1.45, "YXZ");
      if (peer.hp <= 0) mesh.position.y += .22;
      peer.gait += Math.abs(p.speed) * dt * 1.6;
      const stride = p.speed && peer.hp > 0 ? .6 * Math.sin(peer.gait) : 0;
      const rig = mesh.userData;
      K.combat.resetPunchPose(mesh);
      rig.legL.rotation.x = stride; rig.legR.rotation.x = -stride;
      rig.armL.rotation.x = -stride * .65; rig.armR.rotation.x = stride * .65;
      if (peer.swingTime > 0 && peer.hp > 0) {
        peer.swingTime = Math.max(0, peer.swingTime - dt);
        const k = Math.min(1, (.36 - peer.swingTime) / .14, peer.swingTime / .175);
        const ahead = new T.Vector3(v.x + Math.sin(peer.yaw) * .95, v.y, v.z + Math.cos(peer.yaw) * .95);
        K.combat.posePunch(mesh, peer.left, k, ahead);
      }
    }

    function carPose(car) {
      return {x: car.x, y: car.mesh.position.y - .035, z: car.z, yaw: car.yaw, speed: car.speed,
        vehicle: car.model, vehicleId: K.vehicles.networkId?.(car) ?? null, vehicleHp: car.hp};
    }
    function publishPose(force = false) {
      if (state !== "online") return;
      const car = K.vehicles.active;
      const pose = car ? carPose(car) : {x: P.pos.x, y: P.pos.y, z: P.pos.z, yaw: P.yaw, speed: P.speed,
        vehicle: null, vehicleId: null};
      const message = JSON.stringify({t: "pose", ...pose});
      if ((force || message !== lastPose) && socket?.readyState === WebSocket.OPEN) {
        socket.send(message); lastPose = message;
      }
    }
    function finishClaim(key, ok) {
      const claim = pendingClaims.get(key);
      if (!claim) return;
      pendingClaims.delete(key); claim(ok);
    }
    function drop() {
      clearTimeout(welcomeTimer); clearTimeout(retryTimer);
      const old = socket;
      if (old) {
        old.onclose = old.onopen = old.onmessage = old.onerror = null;
        if (old.readyState < WebSocket.CLOSING) old.close();
      }
      socket = null; id = null; lastPose = ""; claims = {};
      if (previousJacket) { K.setStudentJacket(P.mesh, previousJacket); previousJacket = null; }
      setHost(null);
      for (const key of pendingClaims.keys()) finishClaim(key, false);
      for (const peer of peers.values()) removePeer(peer);
    }
    function leave() {
      drop(); room = null; token = ""; retry = 0; setState("offline");
    }
    function lost(code) {
      drop();
      if (code === 4004 || code === 4003 || retry >= 6) {
        setState("error", code === 4004 ? "full" : "connection"); return;
      }
      setState("retrying", "connection");
      retryTimer = setTimeout(connect, Math.min(12, .7 * 2 ** retry++) * 1000);
    }
    function receive(message) {
      const {t} = message;
      if (t === "welcome") {
        const firstVisit = !token;
        id = message.id; token = message.token; retry = 0; clearTimeout(welcomeTimer);
        previousJacket = K.setStudentJacket(P.mesh, jacket(id));
        claims = message.claims || {}; updatePeers(message.players);
        K.combat.applyHealth(message.hp);
        if (firstVisit) separateSpawn();
        setState("online");
        send({t: "visible", value: !document.hidden});
        // Install the cached world before promoting a replacement host.
        if (message.world) K.emit("netWorld", message.world);
        setHost(message.host); publishPose(true);
        return;
      }
      if (state !== "online") return;
      if (t === "state") {
        claims = message.claims || {}; updatePeers(message.players); setHost(message.host);
      } else if (t === "world") K.emit("netWorld", message.world);
      else if (t === "action") K.emit("netAction", {from: message.from, action: message.action});
      else if (t === "released") K.emit("netRelease", message);
      else if (t === "carHit") K.emit("netCarHit", message);
      else if (t === "contact") K.emit("netContact", message);
      else if (t === "carImpact") K.emit("netCarImpact", message);
      else if (t === "win") K.rpg.addXP(10, I18N.L("대결 승리", "Fight won"));
      else if (t === "yield") K.rpg.addXP(5, I18N.L("오리 가족에게 양보", "Yielded to the duck family"));
      else if (t === "claims") claims = message.claims;
      else if (t === "claim") {
        if (message.owner) claims[message.vehicleId] = message.owner;
        else delete claims[message.vehicleId];
        finishClaim(message.vehicleId, message.ok);
      } else if (t === "vehicleBusy") {
        const car = K.vehicles.active || K.vehicles.transition?.vehicle;
        if (car && K.vehicles.networkId(car) === message.vehicleId) {
          K.vehicles.releasePlayer(); K.player.respawn(); publishPose(true);
        }
      } else if (t === "swing") {
        const peer = peers.get(message.id);
        if (peer) { peer.swingTime = .36; peer.left = !peer.left; }
      } else if (t === "hit" || t === "health") {
        const who = t === "hit" ? message.to : message.id;
        if (who === id) {
          const wasDown = K.combat.down;
          K.combat.applyHealth(message.hp);
          if (wasDown && message.hp > 0) publishPose(true);
        }
        const peer = peers.get(who);
        if (peer) {
          peer.hp = message.hp;
          if (t === "hit" && message.from === id) {
            K.combat.showTargetHealth(peer.name, peer.hp, 100);
            if (peer.hp === 0) K.rpg.addXP(10, I18N.L("대결 승리", "Fight won"));
          }
        }
      }
    }
    function connect() {
      clearTimeout(retryTimer);
      const url = new URL(room.endpoint);
      url.searchParams.set("room", room.key); url.searchParams.set("name", room.name);
      if (token) url.searchParams.set("resume", token);
      try { socket = new WebSocket(url); } catch (_) { setState("error", "connection"); return; }
      socket.onmessage = event => {
        let message;
        try { message = JSON.parse(event.data); } catch (_) { return; }
        receive(message);
      };
      socket.onclose = event => lost(event.code);
      welcomeTimer = setTimeout(() => lost(1006), 9000);
    }
    function join({room: key = "campus", name = "", endpoint = ""} = {}) {
      let url;
      try {
        url = new URL(endpoint.trim() || window.KAIST_SERVER || "/ws", location.href);
        if (url.protocol === "http:") url.protocol = "ws:";
        if (url.protocol === "https:") url.protocol = "wss:";
        if (!["ws:", "wss:"].includes(url.protocol) || url.username || url.password) throw Error();
        if (url.pathname === "/") url.pathname = "/ws";
        url.hash = "";
        for (const param of ["room", "resume", "name"]) url.searchParams.delete(param);
        key = key.trim().toLowerCase();
        if (!/^[a-z0-9_-]{1,40}$/.test(key)) throw Error();
      } catch (_) {
        if (state !== "online") { leave(); setState("error", "invalid"); }
        return false;
      }
      leave();
      room = {key, name: [...name.trim()].slice(0, 20).join("") || I18N.L("학생", "Student"), endpoint: url.href};
      setState("connecting"); connect(); return true;
    }
    K.net = {join, leave, status, peers, get id() { return id; }, get online() { return state === "online"; },
      get isHost() { return !!id && host === id; },
      sendWorld: world => !!id && host === id && socket.bufferedAmount < 256 * 1024 && send({t: "world", world}),
      sendAction: action => send({t: "action", action}),
      hurtPeer: (to, amount) => !!id && host === id && send({t: "hurtPeer", to, amount}),
      rewardYield: to => !!id && host === id && send({t: "yield", to}),
      rewardPeer: to => !!id && host === id && send({t: "win", to}),
      contactPeer: (to, contact) => !!id && host === id && send({t: "contact", to, ...contact}),
      pushCar: (to, vehicleId, impact) => !!id && host === id && send({t: "carImpact", to, vehicleId, impact}),
      hurtCar: (to, amount) => !!id && host === id && send({t: "hurtCar", to, amount}),
      hurt: amount => send({t: "hurt", amount}), respawn: () => send({t: "respawn"}),
      swing() { publishPose(true); send({t: "swing"}); },
      punchPeer(to) { publishPose(true); send({t: "punch", to}); },
      vehicleOwner: key => claims[key] || null,
      claimVehicle(key, callback) {
        if (!key || state !== "online" || claims[key] === id) { callback(true); return; }
        if (claims[key] || pendingClaims.has(key)) { callback(false); return; }
        pendingClaims.set(key, callback);
        if (!send({t: "claim", vehicleId: key})) finishClaim(key, false);
      },
      releaseVehicle(key, car) {
        if (!key || !id || claims[key] !== id) return;
        car ||= K.vehicles.fleet.find(v => K.vehicles.networkId(v) === key);
        send({t: "release", vehicleId: key, pose: car && carPose(car)});
        delete claims[key];
      }
    };
    document.addEventListener("visibilitychange", () => {
      send({t: "visible", value: !document.hidden});
      if (!document.hidden) publishPose(true);
    });
    addEventListener("pagehide", () => { if (room) leave(); });
    K.onFrame(dt => {
      if (state !== "online") return;
      poseClock += dt;
      if (poseClock >= .08) { poseClock %= .08; publishPose(); }
      for (const peer of peers.values()) renderPeer(peer, dt);
    });
  });
})();
