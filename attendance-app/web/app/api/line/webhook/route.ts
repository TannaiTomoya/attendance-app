import { env } from "cloudflare:workers";
import { ensureSchema } from "../../../../db/bootstrap";
import { hashPairingCode, parsePairingCommand, verifyLineSignature } from "../../../../lib/line";
import { getLineGroupName, replyLineMessage } from "../../../../lib/line-server";

export const dynamic = "force-dynamic";

type LineSource = { type?: "user" | "group" | "room"; userId?: string; groupId?: string; roomId?: string };
type LineEvent = {
  type?: string;
  replyToken?: string;
  source?: LineSource;
  message?: { type?: string; text?: string };
};

function targetFrom(source: LineSource | undefined): { type: "user" | "group"; id: string } | null {
  if (source?.type === "user" && source.userId) return { type: "user", id: source.userId };
  if (source?.type === "group" && source.groupId) return { type: "group", id: source.groupId };
  return null;
}

async function safeReply(replyToken: string | undefined, message: string): Promise<void> {
  if (!replyToken || !env.LINE_CHANNEL_ACCESS_TOKEN) return;
  try {
    await replyLineMessage(env.LINE_CHANNEL_ACCESS_TOKEN, replyToken, message);
  } catch (error) {
    console.error("LINE reply failed", error);
  }
}

async function connect(event: LineEvent, command: { kind: "user" | "group"; code: string }): Promise<void> {
  const target = targetFrom(event.source);
  if (!target || target.type !== command.kind) {
    await safeReply(event.replyToken, command.kind === "group" ? "このコードは出退勤管理グループ内で送信してください。" : "個人連携コードは公式アカウントとの1対1トークで送信してください。");
    return;
  }
  const now = new Date().toISOString();
  const pairing = await env.DB.prepare(
    "SELECT id, kind, employee_name, employee_email FROM line_pairing_codes WHERE code_hash = ? AND kind = ? AND used_at = '' AND expires_at > ? LIMIT 1",
  ).bind(await hashPairingCode(command.code), command.kind, now).first<{
    id: string;
    kind: string;
    employee_name: string;
    employee_email: string;
  }>();
  if (!pairing) {
    await safeReply(event.replyToken, "連携コードが正しくないか、有効期限が切れています。アプリから新しいコードを発行してください。");
    return;
  }

  const label = target.type === "group"
    ? await getLineGroupName(env.LINE_CHANNEL_ACCESS_TOKEN || "", target.id)
    : pairing.employee_name;
  const connectionId = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO line_connections (
        id, target_type, target_id, label, employee_name, employee_email, is_admin, active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?, ?)
      ON CONFLICT(target_id) DO UPDATE SET
        label = excluded.label,
        employee_name = excluded.employee_name,
        employee_email = excluded.employee_email,
        active = 1,
        updated_at = excluded.updated_at`,
    ).bind(connectionId, target.type, target.id, label, pairing.employee_name, pairing.employee_email, now, now),
    env.DB.prepare("UPDATE line_pairing_codes SET used_at = ? WHERE id = ?").bind(now, pairing.id),
  ]);
  await safeReply(
    event.replyToken,
    target.type === "group"
      ? `「${label}」を出退勤管理の通知先として登録しました。`
      : `${pairing.employee_name}さんの個人LINE連携が完了しました。`,
  );
}

async function processEvent(event: LineEvent): Promise<void> {
  const target = targetFrom(event.source);
  if (event.type === "unfollow" && target?.type === "user") {
    await env.DB.prepare("UPDATE line_connections SET active = 0, updated_at = ? WHERE target_id = ?")
      .bind(new Date().toISOString(), target.id).run();
    return;
  }
  if (event.type === "leave" && target?.type === "group") {
    await env.DB.prepare("UPDATE line_connections SET active = 0, updated_at = ? WHERE target_id = ?")
      .bind(new Date().toISOString(), target.id).run();
    return;
  }
  if (event.type === "follow") {
    await safeReply(event.replyToken, "友だち追加ありがとうございます。アプリの「LINE連携」で発行した「連携コード」を、このトークに送信してください。");
    return;
  }
  if (event.type === "join") {
    await safeReply(event.replyToken, "出退勤管理グループへの追加ありがとうございます。管理者画面で発行した「グループ登録コード」を、このグループに送信してください。");
    return;
  }
  if (event.type !== "message" || event.message?.type !== "text") return;
  const command = parsePairingCommand(event.message.text || "");
  if (command) {
    await connect(event, command);
  } else if (/^(?:LINE)?連携$/i.test((event.message.text || "").trim())) {
    await safeReply(event.replyToken, "アプリを開き、「LINE連携」画面で発行されたコードを続けて入力してください。例：連携 ABCD2345");
  }
}

export async function GET(): Promise<Response> {
  const configured = Boolean(env.LINE_CHANNEL_SECRET && env.LINE_CHANNEL_ACCESS_TOKEN);
  return new Response(
    configured ? "LINE webhook is ready. Use Verify in LINE Developers (POST)." : "LINE webhook is waiting for credentials.",
    { status: 200, headers: { "content-type": "text/plain; charset=utf-8" } },
  );
}

export async function POST(request: Request): Promise<Response> {
  if (!env.LINE_CHANNEL_SECRET) return new Response("LINE is not configured", { status: 503 });
  const rawBody = await request.text();
  const valid = await verifyLineSignature(rawBody, request.headers.get("x-line-signature"), env.LINE_CHANNEL_SECRET);
  if (!valid) return new Response("Invalid signature", { status: 401 });

  try {
    await ensureSchema(env.DB);
    const payload = JSON.parse(rawBody) as { events?: LineEvent[] };
    for (const event of payload.events ?? []) await processEvent(event);
    return new Response("OK", { status: 200 });
  } catch (error) {
    console.error("LINE webhook failed", error);
    return new Response("Webhook processing failed", { status: 500 });
  }
}
