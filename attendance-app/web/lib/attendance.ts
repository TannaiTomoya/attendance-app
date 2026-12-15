export const STANDARD_WORK_MINUTES = 480;

export const STATUS_OPTIONS = ["出勤", "休み", "遅刻", "早退", "有給", "欠勤"] as const;
export const WORK_TYPES = [
  "通常勤務",
  "有給休暇",
  "欠勤",
  "遅刻",
  "早退",
  "外出",
  "特別休暇",
  "その他",
] as const;
export const LEAVE_TYPES = [
  "有給休暇",
  "欠勤",
  "遅刻",
  "早退",
  "外出",
  "リフレッシュ休暇",
  "特別休暇",
  "その他",
] as const;
export const ACQUISITION_TYPES = ["終日", "半日休・前半", "半日休・後半", "時間単位", "連休"] as const;
export const REASONS = ["体調不良", "通院", "家族都合", "私用", "農作業", "旅行", "感染症", "慶弔", "その他"] as const;

export const CSV_COLUMNS = ["date", "name", "status", "start_time", "end_time", "note"] as const;

export interface AttendanceLog {
  id: string;
  date: string;
  name: string;
  status: string;
  start_time: string;
  end_time: string;
  break_minutes: number;
  work_minutes: number;
  overtime_minutes: number;
  note: string;
  enjoyment: number;
  importance: number;
  stress: number;
  cognitive_load: number;
  created_at: string;
}

export interface WorkItem {
  item: string;
  hours: number;
}

export interface DailyReport {
  id: string;
  employee_name: string;
  employee_email: string;
  date: string;
  work_type: string;
  planned_start: string;
  planned_end: string;
  planned_break_minutes: number;
  work_content: string;
  planned_work_items?: string | WorkItem[];
  work_place: string;
  memo: string;
  status: string;
  created_at: string;
}

export interface AttendanceRecord {
  id: string;
  employee_name: string;
  employee_email: string;
  date: string;
  actual_start: string;
  actual_end: string;
  actual_break_minutes: number;
  work_minutes: number;
  overtime_minutes: number;
  actual_work_content: string;
  actual_work_items?: string | WorkItem[];
  memo: string;
  status: string;
  created_at: string;
}

export interface LeaveRequest {
  id: string;
  employee_name: string;
  employee_email: string;
  request_date: string;
  target_date: string;
  leave_type: string;
  acquisition_type: string;
  reason: string;
  reason_detail: string;
  days_count: number;
  status: string;
  created_at: string;
}

export interface AppData {
  attendance_logs: AttendanceLog[];
  daily_reports: DailyReport[];
  attendance_records: AttendanceRecord[];
  leave_requests: LeaveRequest[];
}

export interface ReviewRow {
  date: string;
  name: string;
  email: string;
  workType: string;
  plannedItems: WorkItem[];
  plannedHours: number;
  actualItems: WorkItem[];
  actualHours: number;
  workMinutes: number;
  overtimeMinutes: number;
  reportStatus: string;
  checkoutStatus: string;
}

function personKey(date: string, email: string): string {
  return `${date}|${email.trim().toLowerCase()}`;
}

export function buildReviewRows(data: AppData): ReviewRow[] {
  const rows = new Map<string, ReviewRow>();
  for (const report of data.daily_reports) {
    const plannedItems = parseWorkItems(report.planned_work_items);
    rows.set(personKey(report.date, report.employee_email), {
      date: report.date,
      name: report.employee_name,
      email: report.employee_email,
      workType: report.work_type,
      plannedItems,
      plannedHours: totalWorkHours(plannedItems),
      actualItems: [],
      actualHours: 0,
      workMinutes: 0,
      overtimeMinutes: 0,
      reportStatus: report.status,
      checkoutStatus: "",
    });
  }
  for (const record of data.attendance_records) {
    const actualItems = parseWorkItems(record.actual_work_items);
    const key = personKey(record.date, record.employee_email);
    const current = rows.get(key);
    const next: ReviewRow = current ?? {
      date: record.date,
      name: record.employee_name,
      email: record.employee_email,
      workType: "",
      plannedItems: [],
      plannedHours: 0,
      actualItems: [],
      actualHours: 0,
      workMinutes: 0,
      overtimeMinutes: 0,
      reportStatus: "",
      checkoutStatus: "",
    };
    next.name = next.name || record.employee_name;
    next.actualItems = actualItems;
    next.actualHours = totalWorkHours(actualItems);
    next.workMinutes = Number(record.work_minutes || 0);
    next.overtimeMinutes = Number(record.overtime_minutes || 0);
    next.checkoutStatus = record.status;
    rows.set(key, next);
  }
  return [...rows.values()].sort((left, right) => right.date.localeCompare(left.date) || left.name.localeCompare(right.name, "ja"));
}

function parseClock(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function calculateWorkMinutes(start: string, end: string, breakMinutes: number): number {
  const startMinutes = parseClock(start);
  const endMinutes = parseClock(end);
  if (startMinutes === null || endMinutes === null) return 0;
  const elapsed = endMinutes <= startMinutes ? endMinutes + 24 * 60 - startMinutes : endMinutes - startMinutes;
  return Math.max(elapsed - Math.max(0, breakMinutes), 0);
}

export function calculateOvertime(workMinutes: number): number {
  return Math.max(workMinutes - STANDARD_WORK_MINUTES, 0);
}

function roundHours(value: number): number {
  return Math.min(24, Math.max(0.5, Math.round(value * 2) / 2));
}

export function parseWorkItems(value: unknown): WorkItem[] {
  let rows: unknown = value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];
    try {
      rows = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(rows)) return [];
  const items: WorkItem[] = [];
  for (const row of rows.slice(0, 20)) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const record = row as Record<string, unknown>;
    const item = String(record.item ?? "").trim().slice(0, 80);
    const hours = Number(record.hours);
    if (!item || !Number.isFinite(hours) || hours <= 0) continue;
    items.push({ item, hours: roundHours(hours) });
  }
  return items;
}

export function serializeWorkItems(items: WorkItem[]): string {
  return JSON.stringify(parseWorkItems(items));
}

export function formatWorkItems(items: WorkItem[]): string {
  return items.map((entry) => `${entry.item} ${entry.hours}時間`).join(" / ");
}

export function totalWorkHours(items: WorkItem[]): number {
  return items.reduce((sum, entry) => sum + entry.hours, 0);
}

export function minutesToText(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes || 0));
  return `${Math.floor(safe / 60)}時間${safe % 60}分`;
}

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function buildCsv<T extends object>(rows: T[], columns: readonly string[]): string {
  const lines = [columns.join(",")];
  for (const row of rows) {
    const record = row as Record<string, unknown>;
    lines.push(columns.map((column) => csvCell(record[column])).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}`;
}

export function buildCompatibilityCsv(rows: AttendanceLog[]): string {
  return buildCsv(rows, CSV_COLUMNS);
}

export function average(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function pearsonCorrelation(pairs: Array<[number, number]>): number | null {
  if (pairs.length < 3) return null;
  const xMean = average(pairs.map(([x]) => x));
  const yMean = average(pairs.map(([, y]) => y));
  let numerator = 0;
  let xSum = 0;
  let ySum = 0;
  for (const [x, y] of pairs) {
    const dx = x - xMean;
    const dy = y - yMean;
    numerator += dx * dy;
    xSum += dx * dx;
    ySum += dy * dy;
  }
  const denominator = Math.sqrt(xSum * ySum);
  return denominator === 0 ? null : numerator / denominator;
}

export function todayLocal(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

export function currentTime(): string {
  return new Intl.DateTimeFormat("ja-JP", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());
}
