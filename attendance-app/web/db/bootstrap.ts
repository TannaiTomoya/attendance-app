const schemaStatements = [
  `CREATE TABLE IF NOT EXISTS attendance_logs (
    id TEXT PRIMARY KEY NOT NULL,
    date TEXT NOT NULL,
    name TEXT NOT NULL,
    status TEXT NOT NULL,
    start_time TEXT NOT NULL DEFAULT '',
    end_time TEXT NOT NULL DEFAULT '',
    break_minutes INTEGER NOT NULL DEFAULT 0,
    work_minutes INTEGER NOT NULL DEFAULT 0,
    overtime_minutes INTEGER NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    enjoyment INTEGER NOT NULL DEFAULT 3 CHECK(enjoyment BETWEEN 1 AND 5),
    importance INTEGER NOT NULL DEFAULT 3 CHECK(importance BETWEEN 1 AND 5),
    stress INTEGER NOT NULL DEFAULT 3 CHECK(stress BETWEEN 1 AND 5),
    cognitive_load INTEGER NOT NULL DEFAULT 3 CHECK(cognitive_load BETWEEN 1 AND 5),
    created_at TEXT NOT NULL
  )`,
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_logs_date_name ON attendance_logs(date, name)",
  "CREATE INDEX IF NOT EXISTS idx_attendance_logs_date ON attendance_logs(date)",
  `CREATE TABLE IF NOT EXISTS daily_reports (
    id TEXT PRIMARY KEY NOT NULL,
    employee_name TEXT NOT NULL,
    employee_email TEXT NOT NULL,
    date TEXT NOT NULL,
    work_type TEXT NOT NULL,
    planned_start TEXT NOT NULL,
    planned_end TEXT NOT NULL,
    planned_break_minutes INTEGER NOT NULL DEFAULT 60,
    work_content TEXT NOT NULL DEFAULT '',
    planned_work_items TEXT NOT NULL DEFAULT '[]',
    work_place TEXT NOT NULL DEFAULT '',
    memo TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '登録済',
    created_at TEXT NOT NULL
  )`,
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_reports_date_email ON daily_reports(date, employee_email)",
  "CREATE INDEX IF NOT EXISTS idx_daily_reports_date ON daily_reports(date)",
  `CREATE TABLE IF NOT EXISTS attendance_records (
    id TEXT PRIMARY KEY NOT NULL,
    employee_name TEXT NOT NULL,
    employee_email TEXT NOT NULL,
    date TEXT NOT NULL,
    actual_start TEXT NOT NULL,
    actual_end TEXT NOT NULL,
    actual_break_minutes INTEGER NOT NULL DEFAULT 60,
    work_minutes INTEGER NOT NULL,
    overtime_minutes INTEGER NOT NULL,
    actual_work_content TEXT NOT NULL DEFAULT '',
    actual_work_items TEXT NOT NULL DEFAULT '[]',
    memo TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '確定',
    created_at TEXT NOT NULL
  )`,
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_records_date_email ON attendance_records(date, employee_email)",
  "CREATE INDEX IF NOT EXISTS idx_attendance_records_date ON attendance_records(date)",
  `CREATE TABLE IF NOT EXISTS leave_requests (
    id TEXT PRIMARY KEY NOT NULL,
    employee_name TEXT NOT NULL,
    employee_email TEXT NOT NULL,
    request_date TEXT NOT NULL,
    target_date TEXT NOT NULL,
    leave_type TEXT NOT NULL,
    acquisition_type TEXT NOT NULL,
    reason TEXT NOT NULL,
    reason_detail TEXT NOT NULL DEFAULT '',
    days_count REAL NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT '申請中',
    created_at TEXT NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS idx_leave_requests_target_date ON leave_requests(target_date)",
  `CREATE TABLE IF NOT EXISTS settings (
    id TEXT PRIMARY KEY NOT NULL,
    key TEXT NOT NULL UNIQUE,
    value TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS line_pairing_codes (
    id TEXT PRIMARY KEY NOT NULL,
    code_hash TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL CHECK(kind IN ('user', 'group')),
    employee_name TEXT NOT NULL DEFAULT '',
    employee_email TEXT NOT NULL DEFAULT '',
    expires_at TEXT NOT NULL,
    used_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS idx_line_pairing_codes_kind_expires ON line_pairing_codes(kind, expires_at)",
  `CREATE TABLE IF NOT EXISTS line_connections (
    id TEXT PRIMARY KEY NOT NULL,
    target_type TEXT NOT NULL CHECK(target_type IN ('user', 'group')),
    target_id TEXT NOT NULL UNIQUE,
    label TEXT NOT NULL,
    employee_name TEXT NOT NULL DEFAULT '',
    employee_email TEXT NOT NULL DEFAULT '',
    is_admin INTEGER NOT NULL DEFAULT 0 CHECK(is_admin IN (0, 1)),
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS idx_line_connections_email ON line_connections(employee_email)",
  "CREATE INDEX IF NOT EXISTS idx_line_connections_type_active ON line_connections(target_type, active)",
  `CREATE TABLE IF NOT EXISTS notification_logs (
    id TEXT PRIMARY KEY NOT NULL,
    event_type TEXT NOT NULL,
    connection_id TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_label TEXT NOT NULL,
    status TEXT NOT NULL,
    error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS idx_notification_logs_created_at ON notification_logs(created_at)",
] as const;

const columnMigrations = [
  ["daily_reports", "planned_work_items", "TEXT NOT NULL DEFAULT '[]'"],
  ["attendance_records", "actual_work_items", "TEXT NOT NULL DEFAULT '[]'"],
] as const;

let initialized = false;

async function ensureColumns(db: D1Database): Promise<void> {
  for (const [table, column, definition] of columnMigrations) {
    const info = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
    if (info.results.some((row) => row.name === column)) continue;
    await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`).run();
  }
}

export async function ensureSchema(db: D1Database): Promise<void> {
  if (initialized) return;
  await db.batch(schemaStatements.map((statement) => db.prepare(statement)));
  await ensureColumns(db);
  await db.prepare("PRAGMA optimize").run();
  initialized = true;
}
