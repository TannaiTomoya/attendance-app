import { describe, expect, it } from "vitest";
import {
  buildCompatibilityCsv,
  buildReviewRows,
  calculateOvertime,
  calculateWorkMinutes,
  formatWorkItems,
  minutesToText,
  parseWorkItems,
  pearsonCorrelation,
  serializeWorkItems,
  totalWorkHours,
  type AppData,
  type AttendanceLog,
} from "../lib/attendance";
import { createPairingCode, hashPairingCode, lineNotificationText, parsePairingCommand, verifyLineSignature } from "../lib/line";
import { hasAdminAccess, hasFamilyAccess, hasRecordsReadAccess } from "../lib/server-auth";

function log(overrides: Partial<AttendanceLog> = {}): AttendanceLog {
  return {
    id: "test-id",
    date: "2026-08-29",
    name: "佐藤 花子",
    status: "出勤",
    start_time: "09:00",
    end_time: "18:00",
    break_minutes: 60,
    work_minutes: 480,
    overtime_minutes: 0,
    note: "通常勤務",
    enjoyment: 4,
    importance: 5,
    stress: 2,
    cognitive_load: 3,
    created_at: "2026-08-29T09:00:00.000Z",
    ...overrides,
  };
}

describe("勤務時間計算", () => {
  it("実退勤−実出勤−休憩で勤務分を算出する", () => {
    expect(calculateWorkMinutes("09:00", "18:00", 60)).toBe(480);
  });

  it("日跨ぎ勤務に対応する", () => {
    expect(calculateWorkMinutes("22:00", "06:00", 60)).toBe(420);
  });

  it("休憩が勤務時間を超えても負数にしない", () => {
    expect(calculateWorkMinutes("09:00", "10:00", 120)).toBe(0);
  });

  it("実働8時間超過分だけを時間外にする", () => {
    expect(calculateOvertime(540)).toBe(60);
    expect(calculateOvertime(420)).toBe(0);
  });

  it("分を既存表示形式に整える", () => {
    expect(minutesToText(485)).toBe("8時間5分");
  });
});

describe("作業項目", () => {
  it("項目と時間だけを残し、空行と不正値を捨てる", () => {
    expect(parseWorkItems([
      { item: "現場修理", hours: 3 },
      { item: "  ", hours: 2 },
      { item: "移動", hours: 0 },
      { item: "点検", hours: 1.25 },
    ])).toEqual([
      { item: "現場修理", hours: 3 },
      { item: "点検", hours: 1.5 },
    ]);
  });

  it("合計時間とCSV向け表示を作る", () => {
    const items = parseWorkItems([{ item: "修理", hours: 3 }, { item: "移動", hours: 1 }]);
    expect(totalWorkHours(items)).toBe(4);
    expect(formatWorkItems(items)).toBe("修理 3時間 / 移動 1時間");
    expect(serializeWorkItems(items)).toBe('[{"item":"修理","hours":3},{"item":"移動","hours":1}]');
  });

  it("日報と退勤を氏名・日付で一覧行にまとめる", () => {
    const data = {
      attendance_logs: [],
      daily_reports: [{
        id: "r1", employee_name: "佐藤 花子", employee_email: "hana@example.com", date: "2026-09-01",
        work_type: "通常勤務", planned_start: "09:00", planned_end: "18:00", planned_break_minutes: 60,
        work_content: "修理 3時間", planned_work_items: '[{"item":"修理","hours":3}]', work_place: "A現場",
        memo: "", status: "登録済", created_at: "2026-09-01T00:00:00.000Z",
      }],
      attendance_records: [{
        id: "a1", employee_name: "佐藤 花子", employee_email: "hana@example.com", date: "2026-09-01",
        actual_start: "09:00", actual_end: "18:00", actual_break_minutes: 60, work_minutes: 480, overtime_minutes: 0,
        actual_work_content: "修理 3.5時間", actual_work_items: '[{"item":"修理","hours":3.5}]', memo: "", status: "確定",
        created_at: "2026-09-01T09:00:00.000Z",
      }],
      leave_requests: [],
    } as AppData;
    const rows = buildReviewRows(data);
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe("佐藤 花子");
    expect(rows[0].plannedHours).toBe(3);
    expect(rows[0].actualHours).toBe(3.5);
    expect(rows[0].checkoutStatus).toBe("確定");
  });
});

describe("既存CSV互換", () => {
  it("UTF-8 BOMと既存6列だけを維持する", () => {
    const csv = buildCompatibilityCsv([log({ note: "会議, 見積\n確認" })]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.split("\r\n")[0]).toBe("\uFEFFdate,name,status,start_time,end_time,note");
    expect(csv).toContain('"会議, 見積\n確認"');
    expect(csv).not.toContain("enjoyment");
  });
});

describe("振り返り分析", () => {
  it("3件未満では相関を断定しない", () => {
    expect(pearsonCorrelation([[1, 2], [2, 3]])).toBeNull();
  });

  it("完全な正相関を1として返す", () => {
    expect(pearsonCorrelation([[1, 1], [2, 2], [3, 3]])).toBeCloseTo(1);
  });
});

describe("共有コード保護", () => {
  it("一致するコードだけを許可する", async () => {
    const accepted = new Request("https://example.com/api/records", {
      headers: { "x-hibi-access-code": "family-code" },
    });
    const rejected = new Request("https://example.com/api/records", {
      headers: { "x-hibi-access-code": "wrong-code" },
    });
    expect(await hasFamilyAccess(accepted, "family-code")).toBe(true);
    expect(await hasFamilyAccess(rejected, "family-code")).toBe(false);
    expect(await hasFamilyAccess(accepted, undefined)).toBe(false);
  });

  it("管理者コードを社員コードと別に確認する", async () => {
    const accepted = new Request("https://example.com/api/line/status", {
      headers: { "x-hibi-admin-code": "admin-code" },
    });
    expect(await hasAdminAccess(accepted, "admin-code")).toBe(true);
    expect(await hasAdminAccess(accepted, "different-code")).toBe(false);
  });

  it("管理者コードでも記録の読み取りを許可する", async () => {
    const admin = new Request("https://example.com/api/records", {
      headers: { "x-hibi-admin-code": "admin-code" },
    });
    const member = new Request("https://example.com/api/records", {
      headers: { "x-hibi-access-code": "family-code" },
    });
    expect(await hasRecordsReadAccess(admin, "family-code", "admin-code")).toBe(true);
    expect(await hasRecordsReadAccess(member, "family-code", "admin-code")).toBe(true);
    expect(await hasRecordsReadAccess(admin, "family-code", "other-admin")).toBe(false);
  });
});

describe("LINE連携", () => {
  it("個人・グループの連携コマンドを区別する", () => {
    expect(parsePairingCommand("連携 ABCD2345")).toEqual({ kind: "user", code: "ABCD2345" });
    expect(parsePairingCommand("グループ登録 WXYZ6789")).toEqual({ kind: "group", code: "WXYZ6789" });
    expect(parsePairingCommand("ただのメッセージ")).toBeNull();
  });

  it("推測されにくい連携コードを発行し、ハッシュ化する", async () => {
    const code = createPairingCode();
    expect(code).toMatch(/^[23456789A-HJ-NP-Z]{10}$/);
    expect(await hashPairingCode(code)).toMatch(/^[a-f0-9]{64}$/);
  });

  it("Webhook署名を改ざん検知する", async () => {
    const body = '{"events":[]}';
    const secret = "test-channel-secret";
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const signed = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
    const signature = btoa(String.fromCharCode(...signed));
    expect(await verifyLineSignature(body, signature, secret)).toBe(true);
    expect(await verifyLineSignature(`${body} `, signature, secret)).toBe(false);
  });

  it.each(["daily_reports", "attendance_records", "leave_requests"])(
    "%s のLINE通知はVercel版の社員画面だけにリンクする",
    (resource) => {
      const message = lineNotificationText(resource, {
        employee_name: "テスト",
        date: "2026-12-21",
        target_date: "2026-12-22",
      });
      const url = "https://tannai-kenki-attendance.vercel.app/#workspace";
      expect(message?.split("\n").at(-1)).toBe(url);
      expect(message?.match(/https?:\/\/\S+/g)).toEqual([url]);
    },
  );

  it("かんたん記録の出勤ではLINE通知を作らない", () => {
    expect(lineNotificationText("attendance_logs", { status: "出勤" })).toBeNull();
  });

  it("LINE通知に日報本文・ストレス値・休暇理由を含めない", () => {
    const message = lineNotificationText("leave_requests", {
      employee_name: "佐藤 花子",
      target_date: "2026-09-01",
      reason: "私用",
      reason_detail: "機微な詳細",
      stress: 5,
    });
    expect(message).toContain("佐藤 花子");
    expect(message).not.toContain("私用");
    expect(message).not.toContain("機微な詳細");
    expect(message).not.toContain("5");
  });

  it("LINE通知に作業項目と時間を含めない", () => {
    const message = lineNotificationText("daily_reports", {
      employee_name: "佐藤 花子",
      date: "2026-08-21",
      work_items: [{ item: "現場修理", hours: 4 }],
    });
    expect(message).toContain("日報提出");
    expect(message).not.toContain("現場修理");
    expect(message).not.toContain("4時間");
  });
});
