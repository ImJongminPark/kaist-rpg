/* Rooms can be joined on the game server itself or from a static copy of the game. */
window.KRPG.onBuilt(K => {
  const $ = id => document.getElementById(id), L = I18N.L;
  const dialog = $("multiplayer"), form = $("room-form"), room = $("mp-room");
  const name = $("mp-name"), server = $("mp-server"), button = $("b-multi");
  const query = new URLSearchParams(location.search);
  const strings = {
    "mp-title": ["멀티플레이", "Multiplayer"], "mp-room-label": ["방 코드", "Room code"],
    "mp-name-label": ["이름", "Player name"], "mp-server-label": ["서버 주소", "Server address"],
    "mp-join": ["입장", "Join"], "mp-leave": ["나가기", "Leave"], "mp-share": ["초대 링크 복사", "Copy invite"],
    "mp-server-help": ["게임 서버에서 열었다면 비워 두세요. 공개 사이트에서는 운영 중인 서버의 wss 주소를 입력하세요.",
      "Leave blank when playing on the game server. On a static site, enter your hosted server’s wss address."]
  };
  for (const [id, labels] of Object.entries(strings)) $(id).textContent = L(...labels);
  $("mp-close").ariaLabel = L("닫기", "Close");
  server.ariaLabel = $("mp-server-label").textContent;
  $("mp-invite").ariaLabel = L("방 초대 링크", "Room invitation link");
  room.title = L("영문, 숫자, 밑줄, 붙임표 1~40자", "1–40 letters, numbers, hyphens or underscores");
  try { name.value = localStorage.getItem("kaist.net.name") || ""; } catch {}
  name.placeholder = L("학생", "Student");
  if (query.get("room")) room.value = query.get("room");
  server.value = query.get("server") || window.KAIST_SERVER || "";
  const needsServer = location.hostname.endsWith(".github.io") && !server.value;
  if (needsServer) $("mp-network").open = true;
  function refresh(status) {
    const online = status.state === "online", busy = online || ["connecting","retrying"].includes(status.state);
    button.textContent = online ? L("접속 ", "Online ") + status.count : L("멀티", "Online");
    button.ariaLabel = $("mp-title").textContent;
    room.disabled = name.disabled = server.disabled = busy;
    $("mp-join").hidden = busy;
    $("mp-share").hidden = !online;
    $("mp-leave").hidden = !busy;
    if (!online) $("mp-invite").hidden = true;
    const errors = {full:L("방이 가득 찼습니다. 다른 방 코드를 입력하세요.","Room is full. Try another room code."),
      invalid:L("방 코드나 서버 주소를 확인하세요.","Check the room code and server address.")};
    const messages = {offline: L("같은 방 코드로 친구와 만나세요.", "Use the same room code as your friends."),
      connecting: L("방에 접속 중…", "Joining room…"), retrying: L("연결이 끊겨 다시 접속 중…", "Reconnecting…"),
      error: errors[status.reason] || L("방에 접속하지 못했습니다. 방 코드와 서버 주소를 확인하세요.", "Could not join. Check the room code and server address.")};
    $("mp-status").textContent = online ? L(`${status.room} 방에 ${status.count}명 접속 중`, `${status.count} online in ${status.room}`) : messages[status.state];
  }
  button.onclick = () => { K.closeCard?.(); refresh(K.net.status()); dialog.showModal(); };
  $("mp-close").onclick = () => dialog.close();
  dialog.addEventListener("keydown", e => e.stopPropagation());
  form.onsubmit = event => {
    event.preventDefault();
    if (location.hostname.endsWith(".github.io") && !server.value.trim()) {
      $("mp-network").open = true;
      $("mp-status").textContent = L("접속할 멀티플레이 서버 주소를 입력하세요.", "Enter the multiplayer server address.");
      server.focus(); return;
    }
    try {
      K.net.join({room: room.value.trim(), name: name.value.trim(), endpoint: server.value.trim()});
      try { localStorage.setItem("kaist.net.name", name.value.trim()); } catch {}
    } catch {
      $("mp-status").textContent = L("방 코드나 서버 주소를 확인하세요.", "Check the room code and server address.");
    }
  };
  $("mp-leave").onclick = () => K.net.leave();
  let lanHost = null;
  K.on("netStatus", s=>{
    if (s.state!=="online" || lanHost || !["localhost","127.0.0.1","[::1]"].includes(location.hostname)) return;
    fetch("/lan-address").then(r=>r.ok ? r.json() : null).then(info=>{
      if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(info?.host)) lanHost=info.host;
    }).catch(()=>{});
  });
  $("mp-share").onclick = async () => {
    const url = new URL(location.href), s = K.net.status();
    url.searchParams.set("room", s.room);
    if (server.value && server.value !== window.KAIST_SERVER) url.searchParams.set("server",server.value);
    else url.searchParams.delete("server");
    if (lanHost && !server.value) url.hostname=lanHost;
    url.hash = "";
    try { await navigator.clipboard.writeText(url.href); $("mp-status").textContent=L("초대 링크를 복사했습니다.", "Invite copied."); }
    catch { const field=$("mp-invite"); field.hidden=false; field.value=url.href; field.select(); }
  };
  K.on("netStatus", refresh); refresh(K.net.status());
  if (query.has("room")) dialog.showModal();
});
