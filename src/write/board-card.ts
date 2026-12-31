// 共有ボード (liff-board) を開く「▶ 遊ぶ」カードを送る。
//   bun run src/write/board-card.ts <相手|グループのmid>
//   ROOM=<部屋名> bun run src/write/board-card.ts <mid>        # 部屋を指定 (省略で毎回新規)
//   LIFF_ID=<id> bun run src/write/board-card.ts <mid>         # LIFF 登録後: LINE 内で下からシートで開く
import { loginWithAuthToken } from "@evex/linejs";
import { FileStorage } from "@evex/linejs/storage";
const storage = new FileStorage("./storage/main.json");
const client = await loginWithAuthToken(await storage.get(".auth"), { device: (await storage.get(".device")) ?? "DESKTOPWIN", storage });
const TO = process.argv[2] ?? process.env.TO;
if (!TO) { console.error("usage: bun run src/write/board-card.ts <mid>"); process.exit(1); }
const ROOM = process.env.ROOM ?? `r${Date.now().toString(36)}`;
const url = process.env.LIFF_ID
	? `https://liff.line.me/${process.env.LIFF_ID}?room=${ROOM}`
	: `${process.env.BOARD_URL ?? "https://liff-board.hirotodev-line-crm.workers.dev"}/?room=${ROOM}`;

const flex = {
	type: "flex", altText: "🗳 共有ボードを開く",
	contents: { type: "bubble", size: "kilo",
		header: { type: "box", layout: "vertical", backgroundColor: "#0B3D5C", paddingAll: "16px", contents: [
			{ type: "text", text: "LIVE BOARD", size: "xxs", color: "#FFFFFFAA", weight: "bold" },
			{ type: "text", text: "🗳 みんなで仕分けよう", size: "lg", color: "#FFFFFF", weight: "bold", wrap: true },
		] },
		body: { type: "box", layout: "vertical", spacing: "sm", contents: [
			{ type: "text", text: "付箋をドラッグして「いいね / うーん」に分ける。動かすと全員の画面に即反映。", size: "xs", color: "#555555", wrap: true },
		] },
		footer: { type: "box", layout: "vertical", contents: [
			{ type: "button", style: "primary", color: "#06C755", action: { type: "uri", label: "▶ 遊ぶ", uri: url } },
		] },
	},
};
console.log("url:", url);
console.log("response:", JSON.stringify(await (client as any).liff.shareMessages(TO, [flex], { forceIssue: false })));
process.exit(0);
