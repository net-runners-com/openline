// LIFF 共有ボード: トークのカード → LINE 内でページが開く → 付箋をドラッグ → 全員の画面にリアルタイム同期
//   GET  /?room=<id>      ボード画面 (LIFF のエンドポイント URL はここを指す)
//   GET  /ws?room=<id>    WebSocket (部屋ごとに Durable Object 1 個)
import { DurableObject } from "cloudflare:workers";
import { PAGE } from "./page";

interface Env { ROOM: DurableObjectNamespace<Room>; LIFF_ID: string }

type Note = { id: string; text: string; color: string; x: number; y: number };
type State = { notes: Note[] };

const COLORS = ["#FFE066", "#FFADAD", "#9BF6FF", "#CAFFBF", "#BDB2FF", "#FFC6FF"];
const initial = (): State => ({
	notes: ["A", "B", "C", "D", "E", "F"].map((t, i) => ({
		id: `n${i}`, text: `案${t}`, color: COLORS[i], x: 0.08 + (i % 3) * 0.3, y: 0.08 + Math.floor(i / 3) * 0.12,
	})),
});

export class Room extends DurableObject<Env> {
	state: State | null = null;

	async load(): Promise<State> {
		if (!this.state) this.state = (await this.ctx.storage.get<State>("state")) ?? initial();
		return this.state;
	}

	async fetch(req: Request): Promise<Response> {
		const pair = new WebSocketPair();
		this.ctx.acceptWebSocket(pair[1]);
		pair[1].send(JSON.stringify({ t: "init", state: await this.load(), online: this.ctx.getWebSockets().length }));
		this.broadcast({ t: "online", n: this.ctx.getWebSockets().length });
		return new Response(null, { status: 101, webSocket: pair[0] });
	}

	broadcast(msg: unknown, except?: WebSocket) {
		const s = JSON.stringify(msg);
		for (const ws of this.ctx.getWebSockets()) if (ws !== except) { try { ws.send(s); } catch {} }
	}

	async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
		const m = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
		const st = await this.load();
		const clamp = (v: number) => Math.min(0.95, Math.max(0, Number(v) || 0));
		if (m.t === "move" || m.t === "drop") {
			const n = st.notes.find((n) => n.id === m.id);
			if (!n) return;
			n.x = clamp(m.x); n.y = clamp(m.y);
			this.broadcast({ t: m.t, id: n.id, x: n.x, y: n.y, by: String(m.by ?? "").slice(0, 20) }, ws);
			if (m.t === "drop") await this.ctx.storage.put("state", st);
		} else if (m.t === "add") {
			if (st.notes.length >= 30) return;
			const n: Note = { id: `n${Date.now().toString(36)}`, text: String(m.text ?? "").slice(0, 20) || "新しい案", color: COLORS[st.notes.length % COLORS.length], x: 0.4, y: 0.4 };
			st.notes.push(n);
			await this.ctx.storage.put("state", st);
			this.broadcast({ t: "add", note: n, by: String(m.by ?? "").slice(0, 20) });
		} else if (m.t === "reset") {
			this.state = initial();
			await this.ctx.storage.put("state", this.state);
			this.broadcast({ t: "init", state: this.state, online: this.ctx.getWebSockets().length });
		}
	}

	async webSocketClose() { this.broadcast({ t: "online", n: this.ctx.getWebSockets().length }); }
}

export default {
	async fetch(req: Request, env: Env): Promise<Response> {
		const url = new URL(req.url);
		const room = (url.searchParams.get("room") ?? "default").replace(/[^\w-]/g, "").slice(0, 40) || "default";
		if (url.pathname === "/ws") {
			if (req.headers.get("Upgrade") !== "websocket") return new Response("expected websocket", { status: 426 });
			return env.ROOM.get(env.ROOM.idFromName(room)).fetch(req);
		}
		if (url.pathname === "/") {
			return new Response(PAGE.replace("__LIFF_ID__", env.LIFF_ID ?? ""), { headers: { "content-type": "text/html; charset=utf-8" } });
		}
		return new Response("not found", { status: 404 });
	},
};
