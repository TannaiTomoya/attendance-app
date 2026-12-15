import { env } from "cloudflare:workers";
import { ensureSchema } from "../../../db/bootstrap";
import { hasFamilyAccess, hasRecordsReadAccess } from "../../../lib/server-auth";
import { notifyRecordCreated } from "../../../lib/line-server";
import {
  calculateOvertime,
  calculateWorkMinutes,
  formatWorkItems,
  parseWorkItems,
  serializeWorkItems,
  STATUS_OPTIONS,
  WORK_TYPES,
  LEAVE_TYPES,
  ACQUISITION_TYPES,
  REASONS,
} from "../../../lib/attendance";

export const dynamic = "force-dynamic";

const headers = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

function response(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers });
}

function textValue(value: unknown, max = 500): string {
  return String(value ?? "").trim().slice(0, max);
}

function required(value: unknown, label: string, max = 200): string {
  const result = textValue(value, max);
  if (!result) throw new Error(`${label}は必須です。`);
  return result;
}

function dateValue(value: unknown, label = "日付"): string {
  const result = required(value, label, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) throw new Error(`${label}の形式が正しくありません。`);
  return result;
}

function clockValue(value: unknown, label: string): string {
  const result = required(value, label, 5);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(result)) throw new Error(`${label}の形式が正しくありません。`);
  return result;
}

function integerValue(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.round(parsed))) : fallback;
}

function numberValue(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function allowed(value: unknown, choices: readonly string[], label: string): string {
  const result = required(value, label, 50);
  if (!choices.includes(result)) throw new Error(`${label}の選択値が正しくありません。`);
  return result;
}

function optionalAllowed(value: unknown, choices: readonly string[], label: string): string {
  const result = textValue(value, 50);
  if (result && !choices.includes(result)) throw new Error(`${label}の選択値が正しくありません。`);
  return result;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("送信内容が正しくありません。");
  }
  return value as Record<string, unknown>;
}

async function fetchAll(db: D1Database) {
  const [logs, reports, attendance, leaves] = await Promise.all([
    db.prepare("SELECT * FROM attendance_logs ORDER BY date DESC, created_at DESC LIMIT 500").all(),
    db.prepare("SELECT * FROM daily_reports ORDER BY date DESC, created_at DESC LIMIT 500").all(),
    db.prepare("SELECT * FROM attendance_records ORDER BY date DESC, created_at DESC LIMIT 500").all(),
    db.prepare("SELECT * FROM leave_requests ORDER BY target_date DESC, created_at DESC LIMIT 500").all(),
  ]);
  return {
    attendance_logs: logs.results,
    daily_reports: reports.results,
    attendance_records: attendance.results,
    leave_requests: leaves.results,
  };
}

export async function GET(request: Request): Promise<Response> {
  try {
    const member = await hasFamilyAccess(request, env.HIBI_ACCESS_CODE);
    const canRead = await hasRecordsReadAccess(request, env.HIBI_ACCESS_CODE, env.HIBI_ADMIN_CODE);
    if (!canRead) {
      const triedAdmin = Boolean(request.headers.get("x-hibi-admin-code")?.trim());
      return response({ error: triedAdmin ? "管理者コードが正しくありません。" : "社員アクセスコードが必要です。" }, 401);
    }
    await ensureSchema(env.DB);
    return response({ ...(await fetchAll(env.DB)), role: member ? "member" : "admin" });
  } catch (error) {
    console.error("records GET failed", error);
    return response({ error: "記録を読み込めませんでした。少し待ってから再試行してください。" }, 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    if (!(await hasFamilyAccess(request, env.HIBI_ACCESS_CODE))) {
      return response({ error: "社員アクセスコードが必要です。" }, 401);
    }
    await ensureSchema(env.DB);
    const body = asRecord(await request.json());
    const resource = required(body.resource, "記録種別", 40);
    const data = asRecord(body.data);
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    if (resource === "attendance_logs") {
      const date = dateValue(data.date);
      const name = required(data.name, "氏名", 80);
      const status = allowed(data.status, STATUS_OPTIONS, "勤務区分");
      const needsTimes = ["出勤", "遅刻", "早退"].includes(status);
      const startTime = needsTimes ? clockValue(data.start_time, "出勤時間") : "";
      const endTime = needsTimes ? clockValue(data.end_time, "退勤時間") : "";
      const breakMinutes = needsTimes ? integerValue(data.break_minutes, 0, 480, 60) : 0;
      const workMinutes = needsTimes ? calculateWorkMinutes(startTime, endTime, breakMinutes) : 0;
      const overtimeMinutes = calculateOvertime(workMinutes);
      await env.DB.prepare(
        `INSERT INTO attendance_logs (
          id, date, name, status, start_time, end_time, break_minutes, work_minutes,
          overtime_minutes, note, enjoyment, importance, stress, cognitive_load, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          id,
          date,
          name,
          status,
          startTime,
          endTime,
          breakMinutes,
          workMinutes,
          overtimeMinutes,
          textValue(data.note, 1000),
          integerValue(data.enjoyment, 1, 5, 3),
          integerValue(data.importance, 1, 5, 3),
          integerValue(data.stress, 1, 5, 3),
          integerValue(data.cognitive_load, 1, 5, 3),
          createdAt,
        )
        .run();
    } else if (resource === "daily_reports") {
      const email = required(data.employee_email, "メールアドレス", 160);
      if (!email.includes("@")) throw new Error("メールアドレスの形式が正しくありません。");
      const workItems = parseWorkItems(data.work_items ?? data.planned_work_items);
      if (!workItems.length) throw new Error("作業項目と予定時間を1つ以上入力してください。");
      const workContent = formatWorkItems(workItems);
      await env.DB.prepare(
        `INSERT INTO daily_reports (
          id, employee_name, employee_email, date, work_type, planned_start, planned_end,
          planned_break_minutes, work_content, planned_work_items, work_place, memo, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '登録済', ?)`,
      )
        .bind(
          id,
          required(data.employee_name, "氏名", 80),
          email,
          dateValue(data.date),
          allowed(data.work_type, WORK_TYPES, "勤務区分"),
          clockValue(data.planned_start, "出勤予定時刻"),
          clockValue(data.planned_end, "退勤予定時刻"),
          integerValue(data.planned_break_minutes, 0, 480, 60),
          workContent,
          serializeWorkItems(workItems),
          textValue(data.work_place, 200),
          textValue(data.memo, 1000),
          createdAt,
        )
        .run();
    } else if (resource === "attendance_records") {
      const employeeName = required(data.employee_name, "氏名", 80);
      const employeeEmail = required(data.employee_email, "メールアドレス", 160);
      if (!employeeEmail.includes("@")) throw new Error("メールアドレスの形式が正しくありません。");
      const date = dateValue(data.date);
      const start = clockValue(data.actual_start, "実出勤時刻");
      const end = clockValue(data.actual_end, "実退勤時刻");
      const breakMinutes = integerValue(data.actual_break_minutes, 0, 480, 60);
      const workMinutes = calculateWorkMinutes(start, end, breakMinutes);
      const overtimeMinutes = calculateOvertime(workMinutes);
      const workItems = parseWorkItems(data.work_items ?? data.actual_work_items);
      if (!workItems.length) throw new Error("作業項目と実際の時間を1つ以上入力してください。");
      const workContent = formatWorkItems(workItems);
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO attendance_records (
            id, employee_name, employee_email, date, actual_start, actual_end,
            actual_break_minutes, work_minutes, overtime_minutes, actual_work_content, actual_work_items, memo, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '確定', ?)
          ON CONFLICT(date, employee_email) DO UPDATE SET
            employee_name = excluded.employee_name,
            actual_start = excluded.actual_start,
            actual_end = excluded.actual_end,
            actual_break_minutes = excluded.actual_break_minutes,
            work_minutes = excluded.work_minutes,
            overtime_minutes = excluded.overtime_minutes,
            actual_work_content = excluded.actual_work_content,
            actual_work_items = excluded.actual_work_items,
            memo = excluded.memo,
            status = '確定'`,
        ).bind(
          id,
          employeeName,
          employeeEmail,
          date,
          start,
          end,
          breakMinutes,
          workMinutes,
          overtimeMinutes,
          workContent,
          serializeWorkItems(workItems),
          textValue(data.memo, 1000),
          createdAt,
        ),
        env.DB.prepare(
          "UPDATE daily_reports SET status = '退勤済' WHERE date = ? AND employee_email = ?",
        ).bind(date, employeeEmail),
      ]);
    } else if (resource === "leave_requests") {
      const email = required(data.employee_email, "メールアドレス", 160);
      if (!email.includes("@")) throw new Error("メールアドレスの形式が正しくありません。");
      await env.DB.prepare(
        `INSERT INTO leave_requests (
          id, employee_name, employee_email, request_date, target_date, leave_type,
          acquisition_type, reason, reason_detail, days_count, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '申請中', ?)`,
      )
        .bind(
          id,
          required(data.employee_name, "氏名", 80),
          email,
          dateValue(data.request_date, "届出日"),
          dateValue(data.target_date, "対象日"),
          allowed(data.leave_type, LEAVE_TYPES, "休暇種類"),
          allowed(data.acquisition_type, ACQUISITION_TYPES, "取得形態"),
          optionalAllowed(data.reason, REASONS, "理由"),
          textValue(data.reason_detail, 1000),
          numberValue(data.days_count, 0, 30, 1),
          createdAt,
        )
        .run();
    } else {
      return response({ error: "対応していない記録種別です。" }, 400);
    }

    await notifyRecordCreated(
      env.DB,
      env.LINE_CHANNEL_ACCESS_TOKEN,
      resource,
      data,
      new URL(request.url).origin,
    ).catch((error) => console.error("LINE notification failed", error));

    return response({ ok: true, id, data: await fetchAll(env.DB) }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "保存できませんでした。";
    if (/UNIQUE|unique constraint/i.test(message)) {
      return response({ error: "同じ日付・利用者の記録がすでにあります。" }, 409);
    }
    const userMessage = message.endsWith("。") ? message : "保存できませんでした。入力内容をご確認ください。";
    console.error("records POST failed", error);
    return response({ error: userMessage }, 400);
  }
}
