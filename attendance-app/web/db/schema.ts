import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const attendanceLogs = sqliteTable(
  "attendance_logs",
  {
    id: text("id").primaryKey(),
    date: text("date").notNull(),
    name: text("name").notNull(),
    status: text("status").notNull(),
    startTime: text("start_time").notNull().default(""),
    endTime: text("end_time").notNull().default(""),
    breakMinutes: integer("break_minutes").notNull().default(0),
    workMinutes: integer("work_minutes").notNull().default(0),
    overtimeMinutes: integer("overtime_minutes").notNull().default(0),
    note: text("note").notNull().default(""),
    enjoyment: integer("enjoyment").notNull().default(3),
    importance: integer("importance").notNull().default(3),
    stress: integer("stress").notNull().default(3),
    cognitiveLoad: integer("cognitive_load").notNull().default(3),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("idx_attendance_logs_date_name").on(table.date, table.name),
    index("idx_attendance_logs_date").on(table.date),
  ],
);

export const dailyReports = sqliteTable(
  "daily_reports",
  {
    id: text("id").primaryKey(),
    employeeName: text("employee_name").notNull(),
    employeeEmail: text("employee_email").notNull(),
    date: text("date").notNull(),
    workType: text("work_type").notNull(),
    plannedStart: text("planned_start").notNull(),
    plannedEnd: text("planned_end").notNull(),
    plannedBreakMinutes: integer("planned_break_minutes").notNull().default(60),
    workContent: text("work_content").notNull().default(""),
    plannedWorkItems: text("planned_work_items").notNull().default("[]"),
    workPlace: text("work_place").notNull().default(""),
    memo: text("memo").notNull().default(""),
    status: text("status").notNull().default("登録済"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("idx_daily_reports_date_email").on(table.date, table.employeeEmail),
    index("idx_daily_reports_date").on(table.date),
  ],
);

export const attendanceRecords = sqliteTable(
  "attendance_records",
  {
    id: text("id").primaryKey(),
    employeeName: text("employee_name").notNull(),
    employeeEmail: text("employee_email").notNull(),
    date: text("date").notNull(),
    actualStart: text("actual_start").notNull(),
    actualEnd: text("actual_end").notNull(),
    actualBreakMinutes: integer("actual_break_minutes").notNull().default(60),
    workMinutes: integer("work_minutes").notNull(),
    overtimeMinutes: integer("overtime_minutes").notNull(),
    actualWorkContent: text("actual_work_content").notNull().default(""),
    actualWorkItems: text("actual_work_items").notNull().default("[]"),
    memo: text("memo").notNull().default(""),
    status: text("status").notNull().default("確定"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("idx_attendance_records_date_email").on(table.date, table.employeeEmail),
    index("idx_attendance_records_date").on(table.date),
  ],
);

export const leaveRequests = sqliteTable(
  "leave_requests",
  {
    id: text("id").primaryKey(),
    employeeName: text("employee_name").notNull(),
    employeeEmail: text("employee_email").notNull(),
    requestDate: text("request_date").notNull(),
    targetDate: text("target_date").notNull(),
    leaveType: text("leave_type").notNull(),
    acquisitionType: text("acquisition_type").notNull(),
    reason: text("reason").notNull(),
    reasonDetail: text("reason_detail").notNull().default(""),
    daysCount: real("days_count").notNull().default(1),
    status: text("status").notNull().default("申請中"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("idx_leave_requests_target_date").on(table.targetDate)],
);

export const settings = sqliteTable("settings", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  value: text("value").notNull(),
  description: text("description").notNull().default(""),
});

export const linePairingCodes = sqliteTable(
  "line_pairing_codes",
  {
    id: text("id").primaryKey(),
    codeHash: text("code_hash").notNull().unique(),
    kind: text("kind").notNull(),
    employeeName: text("employee_name").notNull().default(""),
    employeeEmail: text("employee_email").notNull().default(""),
    expiresAt: text("expires_at").notNull(),
    usedAt: text("used_at").notNull().default(""),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("idx_line_pairing_codes_kind_expires").on(table.kind, table.expiresAt)],
);

export const lineConnections = sqliteTable(
  "line_connections",
  {
    id: text("id").primaryKey(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull().unique(),
    label: text("label").notNull(),
    employeeName: text("employee_name").notNull().default(""),
    employeeEmail: text("employee_email").notNull().default(""),
    isAdmin: integer("is_admin").notNull().default(0),
    active: integer("active").notNull().default(1),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [
    index("idx_line_connections_email").on(table.employeeEmail),
    index("idx_line_connections_type_active").on(table.targetType, table.active),
  ],
);

export const notificationLogs = sqliteTable(
  "notification_logs",
  {
    id: text("id").primaryKey(),
    eventType: text("event_type").notNull(),
    connectionId: text("connection_id").notNull(),
    targetType: text("target_type").notNull(),
    targetLabel: text("target_label").notNull(),
    status: text("status").notNull(),
    error: text("error").notNull().default(""),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("idx_notification_logs_created_at").on(table.createdAt)],
);
