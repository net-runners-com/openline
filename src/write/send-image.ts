// 個人LINE(linejs)で画像ファイルを OBS に直接アップロードして送る CLI。既定は dry-run。
// 公式アプリ経由だと JPEG 化されて PNG の透過が消えるが、ここでは元ファイルのバイトをそのまま
// cat=original で上げる(=サーバー側で reqseq モードのメッセージが作られる)。スタンプ風 PNG 送信用。
//
//   bun run src/write/send-image.ts <相手|グループ名|mid> <画像.png> [--yes]
//
// <相手> は友だち表示名の部分一致 / グループ名の部分一致 / mid(u...|c...)。
// 注意: reqseq モードは非 E2EE で送られる。
import { loginWithAuthToken } from "@evex/linejs";
import { FileStorage } from "@evex/linejs/storage";
import { parseArgs } from "node:util";
import { basename } from "node:path";

const { values: opt, positionals } = parseArgs({
	allowPositionals: true,
	options: { yes: { type: "boolean", short: "y", default: false } },
});
function die(m: string): never { console.error(m); process.exit(1); }
if (positionals.length !== 2) die("usage: bun run src/write/send-image.ts <相手|グループ名|mid> <画像ファイル> [--yes]");
const WHO = positionals[0]!, PATH = positionals[1]!;

const file = Bun.file(PATH);
if (!(await file.exists())) die(`ファイルがありません: ${PATH}`);
const type = file.type.split(";")[0] ?? "";
if (!type.startsWith("image/")) die(`画像ではありません (${type}): ${PATH}`);

const STORAGE = `./storage/${process.env.ACCOUNT ?? "main"}.json`;
const storage = new FileStorage(STORAGE);
const cached = await storage.get(".auth");
if (typeof cached !== "string") die(`未ログイン(${STORAGE})。login-linejs.ts でログインしてください。`);
const DEVICE = ((process.env.DEVICE ?? (await storage.get(".device"))) ?? "DESKTOPWIN") as any;
const client = await loginWithAuthToken(cached, { device: DEVICE, storage }).catch((e) =>
	die(`ログイン失敗(トークン失効?)。bun run src/openline.ts login で再ログインしてください。\n${String(e).slice(0, 200)}`));
await storage.set(".auth", client.authToken);
const me = await client.getMyProfile();
const talk = client.base.talk;

async function resolveTo(): Promise<{ to: string; name: string }> {
	if (/^[uc][0-9a-f]{32}$/.test(WHO)) return { to: WHO, name: WHO.slice(0, 12) };
	const q = WHO.toLowerCase();
	const hits: { to: string; name: string }[] = [];
	// グループ名
	const ids: any = await talk.getAllChatMids({ request: { withMemberChats: true, withInvitedChats: false } });
	const groupIds: string[] = ids.memberChatMids ?? ids.memberChatIds ?? [];
	for (let i = 0; i < groupIds.length; i += 30) {
		const res: any = await talk.getChats({ chatMids: groupIds.slice(i, i + 30) });
		for (const g of res.chats ?? []) {
			const name = g.chatName ?? g.name ?? "";
			if (name.toLowerCase().includes(q)) hits.push({ to: g.chatMid ?? g.mid, name: `[group] ${name}` });
		}
	}
	// 友だち名
	const { userFriendMids } = await client.base.relation.getUserFriendIds({ request: { blockStatus: "ALL" } });
	const mids: string[] = userFriendMids ?? [];
	for (let i = 0; i < mids.length; i += 20) {
		const res = await talk.getContactsV2({ mids: mids.slice(i, i + 20) });
		for (const [mid, entry] of Object.entries(res.contacts ?? {})) {
			const c = (entry as any)?.contact ?? {};
			const name = [c.displayNameOverridden, c.displayName].filter(Boolean).join(" / ");
			if (name.toLowerCase().includes(q)) hits.push({ to: mid, name });
		}
	}
	if (hits.length === 0) die(`「${WHO}」に一致する友だち/グループがありません。`);
	if (hits.length > 1) die(`「${WHO}」が ${hits.length} 件ヒット。mid で指定してください:\n${hits.map((h) => `  ${h.to}  ${h.name}`).join("\n")}`);
	return hits[0]!;
}

const { to, name } = await resolveTo();
console.log(`アカウント: ${me.displayName}\n宛先: ${name} (${to})\n画像: ${PATH} (${type}, ${file.size} bytes)`);
if (!opt.yes) { console.log("[dry-run] 送信するには --yes を付けてください。"); process.exit(0); }

const blob = new Blob([await file.arrayBuffer()], { type });
const { objId } = await client.base.obs.uploadObjTalk(to, type === "image/gif" ? "gif" : "image", blob, undefined, basename(PATH));
if (!objId) die("アップロード失敗(objId が空)。");
console.log(`送信しました → ${name} (objId=${objId})`);
process.exit(0);
