import { env } from "cloudflare:workers";
import { ensureSchema } from "../../../../db/bootstrap";
import { createPairingCode, hashPairingCode } from "../../../../lib/line";
import { pushLineMessage } from "../../../../lib/line-server";
import { hasAdminAccess, hasFamilyAccess } from "../../../../lib/server-auth";

export const dynamic = "force-dynamic";

const jsonHeaders = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

function response(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: jsonHeaders });
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("送信内容が正しくありません。");
  return value as Record<string, unknown>;
}

function textValue(value: unknown, max = 160): string {
  return String(value ?? "").trim().slice(0, max);
}

async function createCode(kind: "user" | "group", employeeName = "", employeeEmail = "") {
  const code = createPairingCode();
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + 10 * 60_000);
  await env.DB.prepare(
    "INSERT INTO line_pairing_codes (id, code_hash, kind, employee_name, employee_email, expires_at, used_at, created_at) VALUES (?, ?, ?, ?, ?, ?, '', ?)",
  ).bind(
    crypto.randomUUID(),
    await hashPairingCode(code),
    kind,
    employeeName,
    employeeEmail,
    expiresAt.toISOString(),
    createdAt.toISOString(),
  ).run();
  return { code, expiresAt: expiresAt.toISOString() };
}

export async function GET(request: Request): Promise<Response> {
  try {
    await ensureSchema(env.DB);
    const [admin, member] = await Promise.all([
      hasAdminAccess(request, env.HIBI_ADMIN_CODE),
      hasFamilyAccess(request, env.HIBI_ACCESS_CODE),
    ]);
    if (!admin && !member) return response({ error: "アクセスコードが必要です。" }, 401);

    const base = {
      configured: Boolean(env.LINE_CHANNEL_SECRET && env.LINE_CHANNEL_ACCESS_TOKEN),
      friendUrl: env.LINE_FRIEND_URL || "",
      webhookUrl: `${new URL(request.url).origin}/api/line/webhook`,
    };
    if (!admin) {
      const email = textValue(new URL(request.url).searchParams.get("email")).toLowerCase();
      const rows = email
        ? await env.DB.prepare(
          "SELECT id, label, employee_email, active, updated_at FROM line_connections WHERE target_type = 'user' AND employee_email = ? ORDER BY updated_at DESC LIMIT 1",
        ).bind(email).all()
        : { results: [] };
      return response({ ...base, personalConnections: rows.results });
    }

    const [connections, logs] = await Promise.all([
      env.DB.prepare(
        "SELECT id, target_type, label, employee_name, employee_email, is_admin, active, updated_at FROM line_connections ORDER BY target_type, label",
      ).all(),
      env.DB.prepare(
        "SELECT id, event_type, target_type, target_label, status, error, created_at FROM notification_logs ORDER BY created_at DESC LIMIT 30",
      ).all(),
    ]);
    return response({ ...base, connections: connections.results, logs: logs.results });
  } catch (error) {
    console.error("LINE status GET failed", error);
    return response({ error: "LINE連携状況を読み込めませんでした。" }, 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    await ensureSchema(env.DB);
    const body = record(await request.json());
    const action = textValue(body.action, 40);
    const [admin, member] = await Promise.all([
      hasAdminAccess(request, env.HIBI_ADMIN_CODE),
      hasFamilyAccess(request, env.HIBI_ACCESS_CODE),
    ]);

    if (action === "create_personal_code") {
      if (!member && !admin) return response({ error: "社員アクセスコードが必要です。" }, 401);
      const employeeName = textValue(body.employeeName, 80);
      const employeeEmail = textValue(body.employeeEmail).toLowerCase();
      if (!employeeName || !employeeEmail.includes("@")) return response({ error: "氏名とメールアドレスを入力してください。" }, 400);
      const pairing = await createCode("user", employeeName, employeeEmail);
      return response({
        ...pairing,
        command: `連携 ${pairing.code}`,
        friendUrl: env.LINE_FRIEND_URL || "",
      }, 201);
    }

    if (!admin) return response({ error: "管理者コードが必要です。" }, 401);

    if (action === "create_group_code") {
      const pairing = await createCode("group");
      return response({ ...pairing, command: `グループ登録 ${pairing.code}` }, 201);
    }

    const connectionId = textValue(body.connectionId, 80);
    if (!connectionId) return response({ error: "通知先を指定してください。" }, 400);
    const connection = await env.DB.prepare(
      "SELECT id, target_id, target_type, label FROM line_connections WHERE id = ? LIMIT 1",
    ).bind(connectionId).first<{ id: string; target_id: string; target_type: string; label: string }>();
    if (!connection) return response({ error: "通知先が見つかりません。" }, 404);

    if (action === "send_test") {
      if (!env.LINE_CHANNEL_ACCESS_TOKEN) return response({ error: "LINEの認証情報がまだ登録されていません。" }, 409);
      await pushLineMessage(env.LINE_CHANNEL_ACCESS_TOKEN, connection.target_id, "【接続テスト】\n有限会社丹内建機サービスの勤怠・日報アプリとLINEが接続されました。");
      await env.DB.prepare(
        "INSERT INTO notification_logs (id, event_type, connection_id, target_type, target_label, status, error, created_at) VALUES (?, 'connection_test', ?, ?, ?, 'sent', '', ?)",
      ).bind(crypto.randomUUID(), connection.id, connection.target_type, connection.label, new Date().toISOString()).run();
      return response({ ok: true });
    }

    if (action === "set_admin") {
      if (connection.target_type !== "user") return response({ error: "管理者通知先には個人LINEを選んでください。" }, 400);
      await env.DB.prepare("UPDATE line_connections SET is_admin = ?, updated_at = ? WHERE id = ?")
        .bind(body.enabled ? 1 : 0, new Date().toISOString(), connection.id).run();
      return response({ ok: true });
    }

    if (action === "disconnect") {
      await env.DB.prepare("UPDATE line_connections SET active = 0, is_admin = 0, updated_at = ? WHERE id = ?")
        .bind(new Date().toISOString(), connection.id).run();
      return response({ ok: true });
    }

    return response({ error: "対応していない操作です。" }, 400);
  } catch (error) {
    console.error("LINE status POST failed", error);
    return response({ error: error instanceof Error ? error.message : "LINE連携を更新できませんでした。" }, 500);
  }
}
