export const PAGE = /* html */ `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<title>共有ボード</title>
<script charset="utf-8" src="https://static.line-scdn.net/liff/edge/2/sdk.js"></script>
<style>
  * { box-sizing: border-box; -webkit-user-select: none; user-select: none; -webkit-tap-highlight-color: transparent; }
  html, body { margin: 0; height: 100%; font-family: -apple-system, "Hiragino Sans", sans-serif; background: #F4F1EA; overflow: hidden; }
  body { display: flex; flex-direction: column; }
  header { padding: 10px 14px 6px; display: flex; align-items: center; gap: 8px; }
  header h1 { font-size: 16px; margin: 0; flex: 1; }
  .pill { font-size: 11px; background: #fff; border-radius: 99px; padding: 3px 9px; color: #555; }
  #board { position: relative; flex: 1; margin: 0 10px; border-radius: 14px; overflow: hidden; touch-action: none; background: #fff; }
  .zone { position: absolute; left: 0; right: 0; height: 50%; display: flex; align-items: flex-start; padding: 8px 12px; font-size: 12px; font-weight: 700; color: #9a9a9a; }
  .zone.top { top: 0; background: #F2FBF4; }
  .zone.bottom { bottom: 0; background: #FDF3F2; border-top: 2px dashed #e5e5e5; }
  .note { position: absolute; width: 26%; min-height: 56px; padding: 10px 8px; border-radius: 10px; font-size: 15px; font-weight: 700; text-align: center;
          display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 6px rgba(0,0,0,.12); touch-action: none; cursor: grab;
          transition: left .12s linear, top .12s linear, transform .12s; }
  .note.dragging { transition: none; transform: scale(1.08) rotate(-2deg); box-shadow: 0 10px 22px rgba(0,0,0,.22); z-index: 10; cursor: grabbing; }
  .note.remote { outline: 3px solid #2680FF; }
  .note .by { position: absolute; top: -18px; left: 0; font-size: 10px; color: #fff; background: #2680FF; padding: 1px 6px; border-radius: 6px; white-space: nowrap; }
  footer { display: flex; gap: 8px; padding: 10px 10px calc(10px + env(safe-area-inset-bottom)); }
  footer button { flex: 1; border: 0; border-radius: 12px; padding: 13px 0; font-size: 14px; font-weight: 700; }
  #send { background: #06C755; color: #fff; flex: 2; }
  #add { background: #fff; color: #333; }
  #toast { position: fixed; left: 50%; bottom: 84px; transform: translateX(-50%); background: rgba(0,0,0,.78); color: #fff; padding: 8px 14px; border-radius: 99px; font-size: 13px; opacity: 0; transition: opacity .2s; pointer-events: none; white-space: nowrap; }
</style>
</head>
<body>
<header><h1>🗳 共有ボード</h1><span class="pill" id="online">接続中…</span><span class="pill" id="me"></span></header>
<div id="board">
  <div class="zone top">👍 いいね</div>
  <div class="zone bottom">🤔 うーん</div>
</div>
<footer><button id="add">＋ 付箋</button><button id="send">結果をトークに送る</button></footer>
<div id="toast"></div>
<script>
const LIFF_ID = "__LIFF_ID__";
const board = document.getElementById("board");
const els = {};
let notes = [], ws, me = "ゲスト";
const toast = (t) => { const e = document.getElementById("toast"); e.textContent = t; e.style.opacity = 1; clearTimeout(e._t); e._t = setTimeout(() => e.style.opacity = 0, 1800); };

function place(n) {
  const el = els[n.id];
  el.style.left = (n.x * 100) + "%";
  el.style.top = (n.y * 100) + "%";
}
function render(n) {
  let el = els[n.id];
  if (!el) {
    el = els[n.id] = document.createElement("div");
    el.className = "note"; el.textContent = n.text; el.style.background = n.color;
    board.appendChild(el); drag(el, n);
  }
  place(n);
}
function remoteMark(id, by) {
  const el = els[id]; if (!el) return;
  el.classList.add("remote");
  let tag = el.querySelector(".by"); if (!tag) { tag = document.createElement("span"); tag.className = "by"; el.appendChild(tag); }
  tag.textContent = by || "誰か";
  clearTimeout(el._rt); el._rt = setTimeout(() => { el.classList.remove("remote"); tag.remove(); }, 700);
}

function drag(el, n) {
  let ox = 0, oy = 0, last = 0;
  el.addEventListener("pointerdown", (e) => {
    el.setPointerCapture(e.pointerId); el.classList.add("dragging");
    const r = el.getBoundingClientRect(); ox = e.clientX - r.left; oy = e.clientY - r.top;
    if (navigator.vibrate) navigator.vibrate(8);
  });
  el.addEventListener("pointermove", (e) => {
    if (!el.classList.contains("dragging")) return;
    const b = board.getBoundingClientRect();
    n.x = Math.min(1 - el.offsetWidth / b.width, Math.max(0, (e.clientX - b.left - ox) / b.width));
    n.y = Math.min(1 - el.offsetHeight / b.height, Math.max(0, (e.clientY - b.top - oy) / b.height));
    place(n);
    const now = performance.now();
    if (now - last > 33) { last = now; send({ t: "move", id: n.id, x: n.x, y: n.y, by: me }); }
  });
  const end = () => { if (!el.classList.contains("dragging")) return; el.classList.remove("dragging"); send({ t: "drop", id: n.id, x: n.x, y: n.y, by: me }); };
  el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
}

function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }

function connect(room) {
  ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws?room=" + encodeURIComponent(room));
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.t === "init") { board.querySelectorAll(".note").forEach((e) => e.remove()); for (const k in els) delete els[k]; notes = m.state.notes; notes.forEach(render); setOnline(m.online); }
    else if (m.t === "online") setOnline(m.n);
    else if (m.t === "move" || m.t === "drop") { const n = notes.find((x) => x.id === m.id); if (!n || els[n.id].classList.contains("dragging")) return; n.x = m.x; n.y = m.y; place(n); remoteMark(n.id, m.by); }
    else if (m.t === "add") { notes.push(m.note); render(m.note); toast((m.by || "誰か") + " が「" + m.note.text + "」を追加"); }
  };
  ws.onclose = () => { setOnline(0); setTimeout(() => connect(room), 1500); };
}
const setOnline = (n) => document.getElementById("online").textContent = n ? "👥 " + n + "人" : "再接続中…";

document.getElementById("add").onclick = () => {
  const t = prompt("付箋に書く言葉（20字まで）"); if (t) send({ t: "add", text: t, by: me });
};
document.getElementById("send").onclick = async () => {
  const top = [], bottom = [], b = board.getBoundingClientRect();
  for (const n of notes) { const cy = n.y + (els[n.id].offsetHeight / b.height) / 2; (cy < 0.5 ? top : bottom).push(n.text); }
  const text = "🗳 共有ボードの結果\\n👍 いいね: " + (top.join("、") || "なし") + "\\n🤔 うーん: " + (bottom.join("、") || "なし");
  try {
    if (!window.liff || !liff.isInClient()) throw new Error("not in LINE");
    await liff.sendMessages([{ type: "text", text }]);
    toast("トークに送りました");
  } catch (e) { toast("LINEのトークから開いた時だけ送れます"); console.log(text, e); }
};

(async () => {
  try {
    if (LIFF_ID) {
      await liff.init({ liffId: LIFF_ID });
      if (liff.isLoggedIn()) { try { me = (await liff.getProfile()).displayName; } catch {} }
    }
  } catch (e) { console.log("liff init failed", e); }
  document.getElementById("me").textContent = me;
  const room = new URLSearchParams(location.search).get("room") || "default";
  connect(room);
})();
</script>
</body>
</html>`;
