// The real Worker handlers, schema and authorization helpers run against local fixtures only.
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as records from "../app/api/records/route";
import * as line from "../app/api/line/status/route";
import { ensureSchema } from "../db/bootstrap";
import { buildCompatibilityCsv, type AppData } from "../lib/attendance";
import { notifyRecordCreated, pushLineMessage } from "../lib/line-server";

vi.mock("cloudflare:workers", () => ({
  env: {
    get DB() { return db; },
    HIBI_ACCESS_CODE: "member-fixture",
    HIBI_ADMIN_CODE: "admin-fixture",
    LINE_CHANNEL_ACCESS_TOKEN: "line-fixture",
  },
}));
vi.mock("../lib/line-server", () => ({
  notifyRecordCreated: vi.fn(async () => {}),
  pushLineMessage: vi.fn(async () => {}),
}));

// Delay SQLite preparation until execution so CREATE TABLE and its indexes can share a D1 batch.
const sqlite = new DatabaseSync(":memory:");
const db = {
  prepare(sql: string) {
    let values: SQLInputValue[] = [];
    return {
      bind(...params: SQLInputValue[]) { values = params; return this; },
      run: () => sqlite.prepare(sql).run(...values),
      first: () => sqlite.prepare(sql).get(...values) ?? null,
      all: () => ({ results: sqlite.prepare(sql).all(...values) }),
    };
  },
  batch: (statements: { run(): unknown }[]) => statements.map((s) => s.run()),
};
beforeAll(() => ensureSchema(db as unknown as D1Database));
beforeEach(() => {
  sqlite.exec("BEGIN");
  vi.clearAllMocks();
});
afterEach(() => sqlite.exec("ROLLBACK"));
afterAll(() => sqlite.close());

const member = { "x-hibi-access-code": "member-fixture" };
const admin = { "x-hibi-admin-code": "admin-fixture" };
const unauthenticated = [
  { who: "未認証", headers: {} },
  { who: "無効なコード", headers: { "x-hibi-admin-code": "wrong", "x-hibi-access-code": "wrong" } },
] as const;
const authenticated = [
  { who: "社員", role: "member", headers: member },
  { who: "管理者", role: "admin", headers: admin },
] as const;

function request(path: string, headers: Record<string, string>, body?: unknown) {
  return new Request("https://example.test/api/" + path, {
    headers: { "content-type": "application/json", ...headers },
    method: body ? "POST" : "GET",
    body: JSON.stringify(body),
  });
}

// total_changes counts writes even if a handler writes back the same value.
async function expectRefusal(call: () => Promise<Response>, status = 401) {
  const changes = () => sqlite.prepare("SELECT total_changes() AS n").get()?.n;
  const before = changes();
  const result = await call();
  expect(result.status).toBe(status);
  expect(result.headers.get("cache-control")).toBe("no-store");
  expect(await result.json()).toEqual({ error: expect.any(String) });
  expect(changes()).toBe(before);
  expect(notifyRecordCreated).not.toHaveBeenCalled();
  expect(pushLineMessage).not.toHaveBeenCalled();
}

const date = "2026-12-21";
const person = { date, employee_name: "例A", employee_email: "a@example.test", work_items: [{ item: "点検", hours: 3 }] };
const forms = {
  attendance_logs: { date, name: "例A", status: "休み" },
  daily_reports: { ...person, work_type: "通常勤務", planned_start: "08:00", planned_end: "17:00" },
  attendance_records: { ...person, actual_start: "08:00", actual_end: "17:00" },
  leave_requests: { ...person, request_date: date, target_date: date, leave_type: "有給休暇", acquisition_type: "終日" },
};

describe("勤怠 /api/records", () => {
  it.each(unauthenticated)("$who は台帳とCSVの元データを取得できない", async ({ headers }) => {
    await expectRefusal(() => records.GET(request("records", headers)));
  });

  it.each(authenticated)("$who は各台帳を全員分取得しCSVを作成できる", async ({ headers, role }) => {
    for (const [resource, data] of Object.entries(forms)) {
      for (const suffix of ["A", "B"]) {
        const entry = { ...data, name: "例" + suffix, employee_name: "例" + suffix, employee_email: suffix + "@example.test" };
        const result = await records.POST(request("records", member, { resource, data: entry }));
        expect(result.status).toBe(201);
      }
    }
    const result = await records.GET(request("records", headers));
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("no-store");
    const payload = await result.json() as AppData & { role: string };
    expect(payload.role).toBe(role);
    for (const key of Object.keys(forms) as (keyof typeof forms)[]) {
      const names = payload[key].map((row) => "name" in row ? row.name : row.employee_name);
      expect(names.sort()).toEqual(["例A", "例B"]);
    }
    const csv = buildCompatibilityCsv(payload.attendance_logs);
    expect(csv).toContain("例A");
    expect(csv).toContain("例B");
  });

  it.each([
    ...unauthenticated,
    { who: "管理者コードのみ", headers: admin },
    { who: "管理者コードと無効な社員コード", headers: { ...admin, "x-hibi-access-code": "wrong" } },
  ])("$who は4種の登録も退勤再登録もできず、日報の状態も変わらない", async ({ headers }) => {
    for (const [resource, data] of Object.entries(forms)) {
      await expectRefusal(() => records.POST(request("records", headers, { resource, data })));
    }
    const resource = "attendance_records";
    for (const key of ["daily_reports", resource] as const) {
      const result = await records.POST(request("records", member, { resource: key, data: forms[key] }));
      expect(result.status).toBe(201);
    }
    vi.clearAllMocks();
    const data = { ...forms.attendance_records, actual_end: "18:00" };
    await expectRefusal(() => records.POST(request("records", headers, { resource, data })));
    expect(sqlite.prepare("SELECT actual_end FROM attendance_records").get()?.actual_end).toBe("17:00");
  });

  it("社員は同日の退勤を再登録でき、日報は退勤済になる", async () => {
    for (const resource of ["daily_reports", "attendance_records"] as const) {
      const result = await records.POST(request("records", member, { resource, data: forms[resource] }));
      expect(result.status).toBe(201);
    }
    const data = { ...forms.attendance_records, actual_end: "18:00" };
    const result = await records.POST(request("records", member, { resource: "attendance_records", data }));
    expect(result.status).toBe(201);
    expect(sqlite.prepare("SELECT actual_end FROM attendance_records").all()).toEqual([{ actual_end: "18:00" }]);
    expect(sqlite.prepare("SELECT status FROM daily_reports").get()?.status).toBe("退勤済");
  });
});

const personal = { action: "create_personal_code", employeeName: "例A", employeeEmail: person.employee_email };
const group = { action: "create_group_code" };
const connection = { connectionId: "user-a" };

describe("LINE /api/line/status", () => {
  beforeEach(() => {
    sqlite.exec(`
      INSERT INTO line_connections (id, target_type, target_id, label, employee_email, created_at, updated_at) VALUES
        ('user-a', 'user', 'target-a', '例A', 'a@example.test', '1', '1'),
        ('user-b', 'user', 'target-b', '例B', 'b@example.test', '2', '2'),
        ('group', 'group', 'target-group', 'グループ', '', '3', '3');
      INSERT INTO notification_logs (id, event_type, connection_id, target_type, target_label, status, created_at)
        VALUES ('event', 'connection_test', 'user-a', 'user', '例A', 'sent', '1');
    `);
  });

  it.each(unauthenticated)("$who は連携状況の取得も個人コード発行もできない", async ({ headers }) => {
    await expectRefusal(() => line.GET(request("line/status?email=a@example.test", headers)));
    await expectRefusal(() => line.POST(request("line/status", headers, personal)));
  });

  it("社員には指定メールの個人連携だけを返し、他の通知先や送信履歴を返さない", async () => {
    const response = await line.GET(request("line/status?email=a@example.test", member));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const payload = await response.json();
    expect(payload).toMatchObject({ personalConnections: [{ id: "user-a" }] });
    expect(payload).not.toHaveProperty("connections");
    expect(payload).not.toHaveProperty("logs");
    expect(JSON.stringify(payload)).not.toMatch(/user-b|target_id|target-group/);
  });

  it("社員がメールを指定しなければ個人連携は空になる", async () => {
    const response = await line.GET(request("line/status", member));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ personalConnections: [] });
  });

  it("管理者は全通知先と送信履歴を確認できる", async () => {
    const response = await line.GET(request("line/status", admin));
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload).toHaveProperty("connections", expect.arrayContaining([
      expect.objectContaining({ id: "user-a" }),
      expect.objectContaining({ id: "user-b" }),
      expect.objectContaining({ id: "group" }),
    ]));
    expect(payload).toMatchObject({ logs: [{ id: "event" }] });
  });

  it.each(authenticated)("$who は個人コードを発行できる", async ({ headers }) => {
    const response = await line.POST(request("line/status", headers, personal));
    expect(response.status).toBe(201);
    expect(sqlite.prepare("SELECT kind, employee_email FROM line_pairing_codes").all())
      .toEqual([{ kind: "user", employee_email: person.employee_email }]);
  });

  it.each([...unauthenticated, { who: "社員", headers: member }])(
    "$who はグループコードの発行も通知先のテスト送信・管理者指定・連携解除もできない",
    async ({ headers }) => {
      for (const action of ["create_group_code", "send_test", "set_admin", "disconnect"]) {
        const body = { action, ...connection, enabled: true };
        await expectRefusal(() => line.POST(request("line/status", headers, body)));
      }
    },
  );

  it("管理者でも存在しない通知先は404になる", async () => {
    for (const action of ["send_test", "set_admin", "disconnect"]) {
      const body = { action, connectionId: "unknown", enabled: true };
      await expectRefusal(() => line.POST(request("line/status", admin, body)), 404);
    }
  });

  it("管理者でもグループを管理者通知先にはできない", async () => {
    const body = { action: "set_admin", connectionId: "group", enabled: true };
    await expectRefusal(() => line.POST(request("line/status", admin, body)), 400);
  });

  it("管理者はグループコードを発行し、指定した通知先を操作できる", async () => {
    expect((await line.POST(request("line/status", admin, group))).status).toBe(201);
    expect(sqlite.prepare("SELECT kind FROM line_pairing_codes").get()?.kind).toBe("group");
    const status = () => sqlite.prepare("SELECT is_admin, active FROM line_connections WHERE id = 'user-a'").get();
    for (const action of ["send_test", "set_admin", "disconnect"]) {
      const response = await line.POST(request("line/status", admin, { action, ...connection, enabled: true }));
      expect(response.status).toBe(200);
      if (action === "send_test") expect(pushLineMessage).toHaveBeenCalledWith("line-fixture", "target-a", expect.any(String));
      if (action === "set_admin") expect(status()).toEqual({ is_admin: 1, active: 1 });
      if (action === "disconnect") expect(status()).toEqual({ is_admin: 0, active: 0 });
    }
    expect(sqlite.prepare("SELECT active FROM line_connections WHERE id = 'user-b'").get()?.active).toBe(1);
  });
});
