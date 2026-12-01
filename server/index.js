import http from "node:http";
import { networkInterfaces } from "node:os";
import { createReadStream, promises as fs } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { WebSocket, WebSocketServer } from "ws";
import { Room } from "./room.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const types = { ".html":"text/html; charset=utf-8", ".css":"text/css", ".js":"text/javascript",
  ".json":"application/json", ".png":"image/png", ".jpg":"image/jpeg" };
const staticPath = /^(?:\/(?:index\.html|ui\.css|campus\.json|three\.min\.js|[a-z][a-z0-9-]*\.js)|\/content\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:json|js|png|jpg))$/i;
const server = http.createServer(async (req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname); }
  catch { res.writeHead(400).end(); return; }
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405, {Allow:"GET, HEAD"}).end(); return; }
  if (pathname === "/lan-address") {
    const local = /^(?:localhost|127(?:\.\d+){3}|\[::1\])(?::\d+)?$/i.test(req.headers.host || "");
    const loopback = /^(?:::1|(?:::ffff:)?127(?:\.\d+){3})$/.test(req.socket.remoteAddress);
    if (!local || !loopback) { res.writeHead(404).end(); return; }
    const lan = Object.values(networkInterfaces()).flat().find(i => !i.internal && i.family === "IPv4");
    res.writeHead(200, {"Content-Type":"application/json", "Cache-Control":"no-store"}).end(JSON.stringify({host:lan?.address ?? null}));
    return;
  }
  if (pathname === "/health") { res.writeHead(200, {"Content-Type":"application/json"}).end('{"ok":true}'); return; }
  if (pathname === "/") pathname = "/index.html";
  if (!staticPath.test(pathname)) { res.writeHead(404).end(); return; }
  const file = path.join(root, pathname);
  try {
    const stat = await fs.stat(file);
    if (!stat.isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, {"Content-Type":types[path.extname(file)], "Content-Length":stat.size, "Cache-Control":"no-cache", "X-Content-Type-Options":"nosniff"});
    if (req.method === "HEAD") res.end();
    else createReadStream(file).on("error", () => res.destroy()).pipe(res);
  } catch { res.writeHead(404).end(); }
});

const rooms = new Map();
const wss = new WebSocketServer({ server, path:"/ws", maxPayload:80 * 1024, perMessageDeflate:false });
wss.on("connection", (socket, req) => {
  socket.on("error", () => socket.terminate());
  const params = new URL(req.url, "http://localhost").searchParams;
  const key = (params.get("room") || "campus").toLowerCase();
  if (!/^[a-z0-9_-]{1,40}$/.test(key)) { socket.close(4002, "Invalid room"); return; }
  if (!rooms.has(key)) {
    if (rooms.size >= 128) { socket.close(4004, "Server full"); return; }
    rooms.set(key, new Room());
  }
  const room = rooms.get(key);
  const send = message => {
    if (socket.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > 512 * 1024) { socket.close(1013, "Slow connection"); return; }
    socket.send(JSON.stringify(message));
  };
  const player = room.join(send, params.get("name"), params.get("resume"), Date.now(), () => socket.close(4003, "Session resumed"));
  if (!player) { socket.close(4004, "Room full"); return; }
  socket.alive = true;
  socket.on("pong", () => { socket.alive = true; });
  let windowStart = Date.now(), count = 0;
  socket.on("message", (data, binary) => {
    if (player.send !== send) return;
    const now = Date.now();
    if (now - windowStart >= 1000) { count = 0; windowStart = now; }
    if (++count > 120) { socket.close(1008, "Message rate"); return; }
    if (binary) return;
    let packet;
    try { packet = JSON.parse(data.toString()); } catch { return; }
    room.message(player, packet, now);
  });
  socket.on("close", () => { if (player.send === send) room.leave(player, Date.now()); });
});
setInterval(() => {
  const now = Date.now();
  for (const [key, room] of rooms) {
    room.tick(now);
    if (!room.tokens.size) rooms.delete(key);
  }
}, 100).unref();
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false; ws.ping();
  }
}, 15000).unref();
server.listen(Number(process.env.PORT ?? 8787), process.env.HOST || "0.0.0.0", () => {
  console.log(`KAIST RPG listening on port ${server.address().port} (WebSocket /ws)`);
});
