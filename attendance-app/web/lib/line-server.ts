import { lineNotificationText } from "./line";

const LINE_API = "https://api.line.me/v2/bot";

async function lineRequest(path: string, token: string, init: RequestInit): Promise<Response> {
  return fetch(`${LINE_API}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  });
}

export async function replyLineMessage(token: string, replyToken: string, text: string): Promise<void> {
  if (!token || !replyToken) return;
  const result = await lineRequest("/message/reply", token, {
    method: "POST",
    body: JSON.stringify({ replyToken, messages: [{ type: "text", text }] }),
  });
  if (!result.ok) throw new Error(`LINE Reply API: ${result.status}`);
}

export async function pushLineMessage(token: string, targetId: string, text: string): Promise<void> {
  const result = await lineRequest("/message/push", token, {
    method: "POST",
    headers: { "x-line-retry-key": crypto.randomUUID() },
    body: JSON.stringify({ to: targetId, messages: [{ type: "text", text }] }),
  });
  if (!result.ok) throw new Error(`LINE Push API: ${result.status}`);
}

export async function getLineGroupName(token: string, groupId: string): Promise<string> {
  const result = await lineRequest(`/group/${encodeURIComponent(groupId)}/summary`, token, { method: "GET" });
  if (!result.ok) return "出退勤管理グループ";
  const data = (await result.json()) as { groupName?: string };
  return String(data.groupName || "出退勤管理グループ").slice(0, 100);
}

export async function notifyRecordCreated(
  db: D1Database,
  token: string | undefined,
  resource: string,
  data: Record<string, unknown>,
  appUrl: string,
): Promise<void> {
  if (!token) return;
  const message = lineNotificationText(resource, data, appUrl);
  if (!message) return;
  const groupRows = await db.prepare(
    "SELECT id, target_id, target_type, label FROM line_connections WHERE active = 1 AND (target_type = 'group' OR is_admin = 1)",
  ).all<{ id: string; target_id: string; target_type: string; label: string }>();

  await Promise.all(groupRows.results.map(async (connection) => {
    const logId = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    try {
      await pushLineMessage(token, connection.target_id, message);
      await db.prepare(
        "INSERT INTO notification_logs (id, event_type, connection_id, target_type, target_label, status, error, created_at) VALUES (?, ?, ?, ?, ?, 'sent', '', ?)",
      ).bind(logId, resource, connection.id, connection.target_type, connection.label, createdAt).run();
    } catch (error) {
      await db.prepare(
        "INSERT INTO notification_logs (id, event_type, connection_id, target_type, target_label, status, error, created_at) VALUES (?, ?, ?, ?, ?, 'failed', ?, ?)",
      ).bind(logId, resource, connection.id, connection.target_type, connection.label, String(error).slice(0, 300), createdAt).run();
    }
  }));
}
