"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  ACQUISITION_TYPES,
  AppData,
  AttendanceLog,
  buildCompatibilityCsv,
  buildCsv,
  calculateOvertime,
  calculateWorkMinutes,
  currentTime,
  formatWorkItems,
  LEAVE_TYPES,
  minutesToText,
  pearsonCorrelation,
  parseWorkItems,
  REASONS,
  STATUS_OPTIONS,
  todayLocal,
  WORK_TYPES,
} from "../lib/attendance";
import LineSetupPanel from "./LineSetupPanel";
import AdminReview from "./AdminReview";
import WorkItemsEditor, { draftsFromItems, emptyWorkItem, type WorkItemDraft } from "./WorkItemsEditor";

type Role = "member" | "admin";
type View = "quick" | "morning" | "checkout" | "leave" | "line" | "insights" | "export" | "review";

const EMPTY_DATA: AppData = {
  attendance_logs: [],
  daily_reports: [],
  attendance_records: [],
  leave_requests: [],
};

const VIEW_ITEMS: Array<{ id: View; label: string; short: string }> = [
  { id: "quick", label: "かんたん記録", short: "記録" },
  { id: "morning", label: "朝の日報", short: "日報" },
  { id: "checkout", label: "退勤実績", short: "退勤" },
  { id: "leave", label: "届出", short: "届出" },
  { id: "line", label: "LINE連携", short: "LINE" },
  { id: "insights", label: "分析・履歴", short: "分析" },
  { id: "export", label: "管理・出力", short: "出力" },
];

const ADMIN_VIEW_ITEMS: Array<{ id: View; label: string; short: string }> = [
  { id: "review", label: "入力一覧", short: "一覧" },
  { id: "line", label: "LINE連携", short: "LINE" },
  { id: "export", label: "管理・出力", short: "出力" },
];

function ProfileFields({
  name,
  email,
  setName,
  setEmail,
}: {
  name: string;
  email: string;
  setName: (value: string) => void;
  setEmail: (value: string) => void;
}) {
  return (
    <>
      <label>
        氏名 <span className="required">必須</span>
        <input name="employee_name" value={name} onChange={(event) => setName(event.target.value)} placeholder="例：佐藤 花子" required />
      </label>
      <label>
        メールアドレス <span className="required">必須</span>
        <input name="employee_email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" required />
      </label>
    </>
  );
}

function ScoreField({ name, label, low, high }: { name: string; label: string; low: string; high: string }) {
  return (
    <fieldset className="score-field">
      <legend>{label}</legend>
      <div className="score-choices">
        {[1, 2, 3, 4, 5].map((score) => (
          <label key={score}>
            <input type="radio" name={name} value={score} defaultChecked={score === 3} />
            <span>{score}</span>
          </label>
        ))}
      </div>
      <div className="score-hints"><span>{low}</span><span>{high}</span></div>
    </fieldset>
  );
}

function MetricCard({ label, value, note, tone = "green" }: { label: string; value: string; note: string; tone?: string }) {
  return (
    <article className={`metric-card metric-${tone}`}>
      <p>{label}</p>
      <strong>{value}</strong>
      <span>{note}</span>
    </article>
  );
}

function EmptyState({ children }: { children: React.ReactNode }) {
  return <div className="empty-state"><span aria-hidden="true">○</span><p>{children}</p></div>;
}

export default function AttendanceExperience() {
  const [view, setView] = useState<View>("quick");
  const [data, setData] = useState<AppData>(EMPTY_DATA);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [accessCode, setAccessCode] = useState("");
  const [role, setRole] = useState<Role | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [quickStart, setQuickStart] = useState("09:00");
  const [quickEnd, setQuickEnd] = useState("18:00");
  const [quickStatus, setQuickStatus] = useState("出勤");
  const [actualStart, setActualStart] = useState("09:00");
  const [actualEnd, setActualEnd] = useState("18:00");
  const [actualBreak, setActualBreak] = useState(60);
  const [morningItems, setMorningItems] = useState<WorkItemDraft[]>([emptyWorkItem()]);
  const [checkoutItems, setCheckoutItems] = useState<WorkItemDraft[]>([emptyWorkItem()]);

  const loadData = useCallback(async (code: string, nextRole: Role): Promise<boolean> => {
    setLoading(true);
    try {
      const result = await fetch("/api/records", {
        cache: "no-store",
        headers: nextRole === "admin" ? { "x-hibi-admin-code": code } : { "x-hibi-access-code": code },
      });
      const payload = (await result.json()) as AppData & { error?: string };
      if (!result.ok) {
        if (result.status === 401) throw new Error(payload.error || (nextRole === "admin" ? "管理者コードが正しくありません。" : "社員アクセスコードが正しくありません。"));
        throw new Error(payload.error || "記録を読み込めませんでした。");
      }
      setData(payload);
      if (nextRole !== "admin") setAccessCode(code);
      setRole(nextRole);
      setAuthenticated(true);
      if (nextRole === "admin") setView((current) => (current === "line" || current === "export" || current === "review" ? current : "review"));
      return true;
    } catch (error) {
      setAuthenticated(false);
      setRole(null);
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "記録を読み込めませんでした。" });
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const savedName = window.localStorage.getItem("hibi-note-name");
    const savedEmail = window.localStorage.getItem("hibi-note-email");
    const savedAdminCode = window.sessionStorage.getItem("hibi-note-admin-session");
    const savedAccessCode = window.sessionStorage.getItem("hibi-note-access-code");
    const profileFrame = window.requestAnimationFrame(() => {
      if (savedName) setName(savedName);
      if (savedEmail) setEmail(savedEmail);
      if (savedAdminCode) void loadData(savedAdminCode, "admin");
      else if (savedAccessCode) void loadData(savedAccessCode, "member");
      else setLoading(false);
    });
    return () => window.cancelAnimationFrame(profileFrame);
  }, [loadData]);

  useEffect(() => {
    const targetId = window.location.hash.slice(1);
    if (!targetId) return;
    const alignTarget = () => document.getElementById(targetId)?.scrollIntoView({ block: "start" });
    const earlyTimer = window.setTimeout(alignTarget, 120);
    const settledTimer = window.setTimeout(alignTarget, 900);
    return () => {
      window.clearTimeout(earlyTimer);
      window.clearTimeout(settledTimer);
    };
  }, []);

  const persistProfile = () => {
    window.localStorage.setItem("hibi-note-name", name);
    window.localStorage.setItem("hibi-note-email", email);
  };

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const code = String(new FormData(event.currentTarget).get("access_code") || "").trim();
    if (!code) {
      setMessage({ tone: "error", text: "社員アクセスコードを入力してください。" });
      return;
    }
    const unlocked = await loadData(code, "member");
    if (unlocked) {
      window.sessionStorage.setItem("hibi-note-access-code", code);
      window.sessionStorage.removeItem("hibi-note-admin-session");
      setView("quick");
      setMessage({ tone: "success", text: "社内スペースを開きました。" });
    }
  }

  async function unlockAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const code = String(new FormData(event.currentTarget).get("admin_code") || "").trim();
    if (!code) {
      setMessage({ tone: "error", text: "管理者コードを入力してください。" });
      return;
    }
    const unlocked = await loadData(code, "admin");
    if (unlocked) {
      window.sessionStorage.setItem("hibi-note-admin-session", code);
      window.sessionStorage.setItem("hibi-note-admin-code", code);
      window.sessionStorage.removeItem("hibi-note-access-code");
      setView("review");
      setMessage({ tone: "success", text: "管理者一覧を開きました。" });
      document.querySelector("#workspace")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function lockWorkspace() {
    window.sessionStorage.removeItem("hibi-note-access-code");
    window.sessionStorage.removeItem("hibi-note-admin-session");
    setAccessCode("");
    setRole(null);
    setAuthenticated(false);
    setData(EMPTY_DATA);
    setView("quick");
    setMessage(null);
  }

  async function saveRecord(event: FormEvent<HTMLFormElement>, resource: string, successText: string) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const form = event.currentTarget;
      const values = Object.fromEntries(new FormData(form).entries()) as Record<string, unknown>;
      if (resource === "daily_reports") values.work_items = morningItems;
      if (resource === "attendance_records") values.work_items = checkoutItems;
      const result = await fetch("/api/records", {
        method: "POST",
        headers: { "content-type": "application/json", "x-hibi-access-code": accessCode },
        body: JSON.stringify({ resource, data: values }),
      });
      const payload = (await result.json()) as { error?: string; data?: AppData };
      if (!result.ok) throw new Error(payload.error || "保存できませんでした。");
      if (payload.data) setData(payload.data);
      persistProfile();
      setMessage({ tone: "success", text: successText });
      if (resource !== "attendance_logs") form.reset();
      if (resource === "daily_reports") setMorningItems([emptyWorkItem()]);
      if (resource === "attendance_records") setCheckoutItems([emptyWorkItem()]);
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "保存できませんでした。" });
    } finally {
      setSaving(false);
    }
  }

  function moveTo(next: View) {
    setView(next);
    setMessage(null);
    document.querySelector("#workspace")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const quickNeedsTimes = ["出勤", "遅刻", "早退"].includes(quickStatus);
  const calculatedMinutes = calculateWorkMinutes(actualStart, actualEnd, actualBreak);
  const currentMonth = todayLocal().slice(0, 7);
  const monthAttendance = data.attendance_records.filter((record) => record.date.startsWith(currentMonth));
  const monthLogs = data.attendance_logs.filter((record) => record.date.startsWith(currentMonth));
  const today = todayLocal();
  const todayReports = data.daily_reports.filter((report) => report.date === today);
  const clockedOutEmails = new Set(data.attendance_records.filter((record) => record.date === today).map((record) => record.employee_email));
  const pendingCheckout = todayReports.filter((report) => report.work_type === "通常勤務" && !clockedOutEmails.has(report.employee_email)).length;

  useEffect(() => {
    if (view !== "checkout" || !email) return;
    const report = data.daily_reports.find((entry) => entry.date === today && entry.employee_email.toLowerCase() === email.toLowerCase());
    const planned = parseWorkItems(report?.planned_work_items);
    if (!planned.length) return;
    // This effect intentionally hydrates the checkout draft when its source report changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCheckoutItems((current) => (current.some((entry) => entry.item.trim()) ? current : draftsFromItems(planned)));
  }, [view, email, data.daily_reports, today]);
  const totalWork = monthAttendance.reduce((sum, record) => sum + Number(record.work_minutes || 0), 0);
  const totalOvertime = monthAttendance.reduce((sum, record) => sum + Number(record.overtime_minutes || 0), 0);
  const averageScore = (field: keyof Pick<AttendanceLog, "enjoyment" | "importance" | "stress" | "cognitive_load">) => {
    if (!monthLogs.length) return 0;
    return monthLogs.reduce((sum, record) => sum + Number(record[field] || 0), 0) / monthLogs.length;
  };
  const stressCorrelation = pearsonCorrelation(monthLogs.map((record) => [Number(record.work_minutes), Number(record.stress)]));
  const recentLogs = data.attendance_logs.slice(0, 8);
  const bestLog = [...monthLogs].sort((a, b) => b.enjoyment + b.importance - (a.enjoyment + a.importance))[0];

  function download(filename: string, content: string) {
    const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const fileDate = today.replaceAll("-", "");

  return (
    <main>
      <header className="site-header">
        <a className="brand" href="#top" aria-label="丹内建機サービス 勤怠・日報 ホーム"><span className="brand-mark">丹</span><span>丹内建機サービス</span></a>
        <nav aria-label="メインナビゲーション">
          <a href="#why">できること</a><a href="#how">使い方</a><a href="#admin">管理者</a><a href="#workspace">記録する</a>
        </nav>
        <div className="header-actions">
          <a className="text-link" href="#admin">管理者ログイン</a>
          <a className="header-cta" href="#workspace">社員ログイン</a>
        </div>
      </header>

      <section className="hero" id="top">
        <div className="hero-copy">
          <p className="eyebrow">有限会社丹内建機サービス 社内専用</p>
          <h1>出勤・日報・退勤・休暇申請を、<span>ひとつの流れに。</span></h1>
          <p className="lead">社員はスマートフォンから短く登録。記録は会社のデータベースへ集約し、必要な確認だけを会社公式LINEから個人・管理グループへ届けます。</p>
          <div className="hero-actions">
            <a className="primary-button" href="#workspace">社員として利用する</a>
            <a className="text-link" href="#admin">管理者として確認する <span aria-hidden="true">→</span></a>
          </div>
          <ul className="trust-list" aria-label="サービスの特徴"><li>ChatGPT不要</li><li>会社コード保護</li><li>D1保存</li><li>LINE通知対応</li></ul>
        </div>
        <div className="hero-dashboard" aria-label="分析画面のプレビュー">
          <div className="preview-topline"><div><p>THIS MONTH</p><h2>働き方スナップショット</h2></div><span className="status-pill">自動集計</span></div>
          <div className="mini-metrics">
            <div><span>勤務時間</span><strong>{minutesToText(totalWork)}</strong></div>
            <div><span>楽しさ</span><strong>{averageScore("enjoyment").toFixed(1)}<small>/5</small></strong></div>
          </div>
          <div className="preview-bars">
            {[{ label: "重要度", value: averageScore("importance"), tone: "green" }, { label: "楽しさ", value: averageScore("enjoyment"), tone: "lime" }, { label: "ストレス", value: averageScore("stress"), tone: "coral" }].map((item) => (
              <div key={item.label}><span>{item.label}</span><i><b className={item.tone} style={{ width: `${Math.max(item.value * 20, 4)}%` }} /></i><em>{item.value.toFixed(1)}</em></div>
            ))}
          </div>
          <p className="preview-insight"><span>!</span>{monthLogs.length >= 3 ? "記録から、調子のよい働き方を分析しています。" : "3日分の記録で、最初の傾向が見えてきます。"}</p>
        </div>
      </section>

      <section className="proof-strip" aria-label="主な価値">
        <p><strong>30秒</strong><span>毎日の入力目安</span></p><p><strong>4業務</strong><span>勤怠・日報・退勤・休暇</span></p><p><strong>2経路</strong><span>個人LINE・管理グループ</span></p>
      </section>

      <section className="why-section" id="why">
        <div className="section-heading"><p className="eyebrow">ONE COMPANY WORKFLOW</p><h2>現場の入力を軽く、<br />会社の確認を確実に。</h2><p>細かな作文を増やさず、勤怠・日報・退勤・休暇申請を一つの社内フローとして記録します。</p></div>
        <div className="feature-grid">
          <article><span className="feature-number">01</span><h3>入力を、一か所に</h3><p>出勤、朝の日報、退勤実績、休暇申請を同じ画面から登録。勤務時間と時間外はこれまでどおり自動計算します。</p></article>
          <article><span className="feature-number">02</span><h3>確認を、LINEへ</h3><p>会社公式LINEを通知窓口にして、社員個人と出退勤管理グループへ必要な連絡だけを届けます。</p></article>
          <article><span className="feature-number">03</span><h3>個人情報を、分ける</h3><p>日報本文・ストレス値・休暇理由はデータベースへ保存し、LINEグループには詳しい内容を流しません。</p></article>
        </div>
      </section>

      <section className="how-section" id="how">
        <div className="section-heading compact"><p className="eyebrow">HOW IT WORKS</p><h2>社員の毎日は、3ステップ。</h2></div>
        <ol className="steps">
          <li><span>1</span><div><strong>朝の日報</strong><p>作業項目と予定時間を短く記録。</p></div></li>
          <li><span>2</span><div><strong>退勤実績</strong><p>同じ項目の実際の時間と勤務時間を確定。</p></div></li>
          <li><span>3</span><div><strong>LINEで確認</strong><p>申請結果や打刻漏れなど必要な連絡を受信。</p></div></li>
        </ol>
      </section>

      <section className="line-guide-section" id="line-guide">
        <div className="section-heading compact"><p className="eyebrow">LINE ONBOARDING</p><h2>会社公式LINEを、通知の入口に。</h2><p>正式な勤怠データはアプリへ保存し、LINEには提出状況や承認結果などの短い通知と確認リンクだけを送ります。</p></div>
        <div className="line-journeys">
          <article>
            <span className="journey-label">社員の方</span><h3>友だち追加から約3分</h3>
            <ol><li><b>1</b><p>会社公式LINEを友だち追加</p></li><li><b>2</b><p>アプリで個人連携コードを発行</p></li><li><b>3</b><p>個人トークへコードを送信</p></li></ol>
            <button type="button" className="primary-button" onClick={() => moveTo("line")}>社員のLINE連携へ</button>
          </article>
          <article className="admin-journey">
            <span className="journey-label">管理者の方</span><h3>会社アカウントを一度だけ設定</h3>
            <ol><li><b>1</b><p>会社名義のLINE公式アカウントを作成</p></li><li><b>2</b><p>Webhookと通知先を登録</p></li><li><b>3</b><p>個人・グループへテスト通知</p></li></ol>
            <button type="button" className="secondary-button" onClick={() => {
              if (role === "admin") moveTo("line");
              else document.querySelector("#admin")?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}>管理者設定を開く</button>
          </article>
        </div>
        <div className="line-safety"><strong>LINEに送る</strong><span>提出・退勤・申請の事実、確認リンク</span><strong>LINEに送らない</strong><span>日報本文、ストレス値、認知負荷、休暇理由の詳細</span></div>
      </section>

      <section className="admin-section" id="admin">
        <div className="section-heading compact"><p className="eyebrow">ADMIN LOGIN</p><h2>管理者は、入力の中身を確認する。</h2><p>社員は作業項目と時間だけを残します。管理者は誰が何をしたかを一覧で見ます。時間単価と金額は会社側の月末処理で扱います。</p></div>
        {!authenticated || role !== "admin" ? (
          <form className="access-gate admin-gate" onSubmit={(event) => void unlockAdmin(event)}>
            <div className="access-mark" aria-hidden="true">管</div>
            <span className="form-kicker">MANAGER ACCESS</span>
            <h3>管理者一覧を開く</h3>
            <p>管理者コードで、社員が登録した日報・退勤・届出を確認できます。社員アクセスコードとは別です。</p>
            <ul className="admin-help">
              <li>日付・氏名・作業項目・予定時間・実績時間</li>
              <li>退勤済みかどうか、届出の有無</li>
              <li>CSV出力とLINE通知先の設定</li>
            </ul>
            <label>管理者コード<input name="admin_code" type="password" autoComplete="current-password" placeholder="管理者コード" required /></label>
            <button className="save-button" disabled={loading}>{loading ? "確認中…" : "一覧を開く"}</button>
            <small>コードはこのタブを閉じるまで端末内に保持されます。社員入力には使いません。</small>
          </form>
        ) : (
          <p className="admin-connected">管理者として接続中です。下の一覧から入力内容を確認できます。</p>
        )}
      </section>

      <section className="workspace-section" id="workspace">
        <div className="workspace-shell">
          <div className="workspace-heading"><div><p className="eyebrow">{role === "admin" ? "ADMIN WORKSPACE" : "COMPANY WORKSPACE"}</p><h2>{role === "admin" ? "社員入力を確認する" : "今日の記録をはじめる"}</h2></div><div className="workspace-access"><span className="db-status"><i /> {authenticated ? (role === "admin" ? "管理者スペース接続中" : "社内スペース接続中") : "会社コードで保護"}</span>{authenticated && <button type="button" className="lock-button" onClick={lockWorkspace}>ロック</button>}</div></div>

          {message && <div className={`notice ${message.tone}`} role="status">{message.text}</div>}
          {loading && <div className="loading-line" role="status">記録を読み込んでいます…</div>}

          {!authenticated && (
            <form className="access-gate" onSubmit={(event) => void unlock(event)}>
              <div className="access-mark" aria-hidden="true">丹</div>
              <span className="form-kicker">COMPANY ACCESS</span>
              <h3>社内スペースを開く</h3>
              <p>ChatGPTのログインは不要です。会社から案内された社員アクセスコードを入力してください。</p>
              <label>社員アクセスコード<input name="access_code" type="password" autoComplete="current-password" placeholder="社員アクセスコード" required /></label>
              <button className="save-button" disabled={loading}>{loading ? "確認中…" : "社内スペースを開く"}</button>
              <small>コードはこのタブを閉じるまで端末内に保持されます。</small>
            </form>
          )}

          {authenticated && <>
          <div className="workspace-nav" role="tablist" aria-label={role === "admin" ? "管理者メニュー" : "記録メニュー"}>
            {(role === "admin" ? ADMIN_VIEW_ITEMS : VIEW_ITEMS).map((item) => <button key={item.id} type="button" role="tab" aria-selected={view === item.id} className={view === item.id ? "active" : ""} onClick={() => moveTo(item.id)}><span className="wide-label">{item.label}</span><span className="short-label">{item.short}</span></button>)}
          </div>

          {view === "review" && role === "admin" && <AdminReview data={data} onExport={() => setView("export")} />}

          {view === "quick" && role !== "admin" && (
            <form className="app-form" onSubmit={(event) => void saveRecord(event, "attendance_logs", "今日の記録を保存しました。分析にも反映されています。") }>
              <div className="form-intro"><div><span className="form-kicker">QUICK LOG</span><h3>日報・出退勤かんたん記録</h3><p>月末集計CSVと同じ項目に、4つの主観指標を追加して保存します。</p></div><span className="time-badge">目安 30秒</span></div>
              <div className="form-grid three">
                <label>日付 <span className="required">必須</span><input name="date" type="date" defaultValue={today} required /></label>
                <label>氏名 <span className="required">必須</span><input name="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="例：佐藤 花子" required /></label>
                <label>勤務区分 <span className="required">必須</span><select name="status" value={quickStatus} onChange={(event) => setQuickStatus(event.target.value)}>{STATUS_OPTIONS.map((option) => <option key={option}>{option}</option>)}</select></label>
              </div>
              {quickNeedsTimes && <div className="form-grid three time-grid">
                <label>出勤時間 <div className="input-with-action"><input name="start_time" type="time" value={quickStart} onChange={(event) => setQuickStart(event.target.value)} required /><button type="button" onClick={() => setQuickStart(currentTime())}>現在</button></div></label>
                <label>退勤時間 <div className="input-with-action"><input name="end_time" type="time" value={quickEnd} onChange={(event) => setQuickEnd(event.target.value)} required /><button type="button" onClick={() => setQuickEnd(currentTime())}>現在</button></div></label>
                <label>休憩（分）<input name="break_minutes" type="number" min="0" max="480" step="5" defaultValue="60" /></label>
              </div>}
              <label>日報メモ・理由・補足<textarea name="note" rows={3} placeholder="今日取り組んだこと、気づき、休みの理由など。短い箇条書きでも大丈夫です。" /></label>
              <div className="experience-panel"><div><p className="panel-title">今日の経験を4つだけ記録</p><p>正解はありません。直感で選ぶほど続けやすくなります。</p></div><div className="score-grid"><ScoreField name="enjoyment" label="楽しさ" low="つらい" high="楽しい" /><ScoreField name="importance" label="重要度" low="低い" high="高い" /><ScoreField name="stress" label="ストレス" low="少ない" high="強い" /><ScoreField name="cognitive_load" label="認知負荷" low="軽い" high="重い" /></div></div>
              <div className="form-footer"><p>氏名は次回入力を軽くするため、この端末にも保存されます。</p><button className="save-button" disabled={saving}>{saving ? "保存中…" : "この内容で記録する"}</button></div>
            </form>
          )}

          {view === "morning" && role !== "admin" && (
            <form className="app-form" onSubmit={(event) => void saveRecord(event, "daily_reports", "朝の日報を登録しました。") }>
              <div className="form-intro"><div><span className="form-kicker">MORNING REPORT</span><h3>朝の日報入力</h3><p>作業項目と予定時間を残します。単価は会社側で集計します。</p></div></div>
              <div className="form-grid two"><label>日付 <span className="required">必須</span><input name="date" type="date" defaultValue={today} required /></label><label>勤務区分<select name="work_type" defaultValue="通常勤務">{WORK_TYPES.map((option) => <option key={option}>{option}</option>)}</select></label><ProfileFields name={name} email={email} setName={setName} setEmail={setEmail} /></div>
              <div className="form-grid four"><label>出勤予定<input name="planned_start" type="time" defaultValue="09:00" required /></label><label>退勤予定<input name="planned_end" type="time" defaultValue="18:00" required /></label><label>休憩予定（分）<input name="planned_break_minutes" type="number" min="0" max="480" step="5" defaultValue="60" /></label><label>作業場所<input name="work_place" placeholder="現場名・倉庫など" /></label></div>
              <WorkItemsEditor items={morningItems} onChange={setMorningItems} hoursLabel="予定時間" />
              <label>備考<textarea name="memo" rows={2} /></label>
              <div className="form-footer"><p>項目は複数行追加できます。時間単価は社員画面には出しません。</p><button className="save-button" disabled={saving}>{saving ? "登録中…" : "日報を登録"}</button></div>
            </form>
          )}

          {view === "checkout" && role !== "admin" && (
            <form className="app-form" onSubmit={(event) => void saveRecord(event, "attendance_records", "退勤実績を確定しました。勤務時間を自動集計しました。") }>
              <div className="form-intro"><div><span className="form-kicker">CLOCK OUT</span><h3>退勤時の実績確定</h3><p>日跨ぎ勤務にも対応し、実働8時間を超えた分を時間外として計算します。</p></div><div className="calculation-preview"><span>勤務</span><strong>{minutesToText(calculatedMinutes)}</strong><small>時間外 {minutesToText(calculateOvertime(calculatedMinutes))}</small></div></div>
              <div className="form-grid two"><label>日付 <span className="required">必須</span><input name="date" type="date" defaultValue={today} required /></label><ProfileFields name={name} email={email} setName={setName} setEmail={setEmail} /></div>
              <div className="form-grid three"><label>実出勤時刻<div className="input-with-action"><input name="actual_start" type="time" value={actualStart} onChange={(event) => setActualStart(event.target.value)} required /><button type="button" onClick={() => setActualStart(currentTime())}>現在</button></div></label><label>実退勤時刻<div className="input-with-action"><input name="actual_end" type="time" value={actualEnd} onChange={(event) => setActualEnd(event.target.value)} required /><button type="button" onClick={() => setActualEnd(currentTime())}>現在</button></div></label><label>実休憩（分）<input name="actual_break_minutes" type="number" min="0" max="480" step="5" value={actualBreak} onChange={(event) => setActualBreak(Number(event.target.value))} /></label></div>
              <WorkItemsEditor items={checkoutItems} onChange={setCheckoutItems} hoursLabel="実際の時間" />
              <label>退勤メモ<textarea name="memo" rows={2} /></label>
              <div className="form-footer"><p>朝の日報がある場合は作業項目を引き継ぎます。同じ日付・メールアドレスで再登録すると更新します。</p><button className="save-button" disabled={saving}>{saving ? "確定中…" : "実績を確定"}</button></div>
            </form>
          )}

          {view === "leave" && role !== "admin" && (
            <form className="app-form" onSubmit={(event) => void saveRecord(event, "leave_requests", "届出を登録しました。") }>
              <div className="form-intro"><div><span className="form-kicker">LEAVE REQUEST</span><h3>欠勤・休暇などの届出</h3><p>口頭連絡だけにせず、月末確認できる記録として残します。</p></div></div>
              <div className="form-grid two"><label>届出日<input name="request_date" type="date" defaultValue={today} required /></label><label>対象日<input name="target_date" type="date" defaultValue={today} required /></label><ProfileFields name={name} email={email} setName={setName} setEmail={setEmail} /></div>
              <div className="form-grid four"><label>休暇種類<select name="leave_type">{LEAVE_TYPES.map((option) => <option key={option}>{option}</option>)}</select></label><label>取得形態<select name="acquisition_type">{ACQUISITION_TYPES.map((option) => <option key={option}>{option}</option>)}</select></label><label>理由（任意）<select name="reason" defaultValue=""><option value="">選択しない</option>{REASONS.map((option) => <option key={option}>{option}</option>)}</select></label><label>取得日数<input name="days_count" type="number" min="0" max="30" step="0.5" defaultValue="1" /></label></div>
              <label>理由の詳細・備考（任意）<textarea name="reason_detail" rows={4} /></label>
              <div className="form-footer"><p>体調に関する情報は必要最小限にし、詳しい相談は担当者へ直接行ってください。</p><button className="save-button" disabled={saving}>{saving ? "登録中…" : "届出を登録"}</button></div>
            </form>
          )}

          {view === "line" && <LineSetupPanel accessCode={accessCode} name={name} email={email} />}

          {view === "insights" && role !== "admin" && (
            <div className="analytics-view">
              <div className="metrics-grid"><MetricCard label="今月の勤務" value={minutesToText(totalWork)} note={`${monthAttendance.length}件の実績`} /><MetricCard label="今月の時間外" value={minutesToText(totalOvertime)} note="実働8時間超過分" tone="coral" /><MetricCard label="平均の楽しさ" value={`${averageScore("enjoyment").toFixed(1)} / 5`} note={`${monthLogs.length}日の主観記録`} tone="lime" /><MetricCard label="未退勤" value={`${pendingCheckout}件`} note="本日の通常勤務" tone="sand" /></div>
              <div className="analytics-grid">
                <section className="analysis-card"><div className="card-heading"><div><span className="form-kicker">PATTERN</span><h3>心身の負荷パターン</h3></div><span>{monthLogs.length}日分</span></div>{monthLogs.length ? <div className="big-score-grid"><div><strong>{averageScore("enjoyment").toFixed(1)}</strong><span>楽しさ</span></div><div><strong>{averageScore("importance").toFixed(1)}</strong><span>重要度</span></div><div><strong>{averageScore("stress").toFixed(1)}</strong><span>ストレス</span></div><div><strong>{averageScore("cognitive_load").toFixed(1)}</strong><span>認知負荷</span></div></div> : <EmptyState>記録を追加すると、4つの指標を比較できます。</EmptyState>}</section>
                <section className="analysis-card insight-card"><div className="card-heading"><div><span className="form-kicker">NEXT ACTION</span><h3>次の一手</h3></div></div><div className="action-message"><span aria-hidden="true">↗</span><div><strong>{monthLogs.length < 3 ? "まず3日、30秒記録を続ける" : averageScore("stress") >= 4 ? "負荷の高い仕事を一つ小さく分ける" : averageScore("cognitive_load") >= 4 ? "翌日の最重要事項を一つだけ決める" : "調子のよかった条件を再現する"}</strong><p>{monthLogs.length < 3 ? "傾向を断定せず、同じ尺度で記録を増やしましょう。" : bestLog ? `${bestLog.date}は楽しさ${bestLog.enjoyment}・重要度${bestLog.importance}でした。メモを振り返ってみましょう。` : "記録を振り返り、再現できる条件を一つ選びましょう。"}</p></div></div><p className="correlation-note">勤務時間とストレスの相関：{stressCorrelation === null ? "3件以上で算出" : `${stressCorrelation.toFixed(2)}（相関は因果関係を意味しません）`}</p></section>
              </div>
              <section className="records-card"><div className="card-heading"><div><span className="form-kicker">RECENT LOGS</span><h3>最近の記録</h3></div><button className="ghost-button" type="button" onClick={() => moveTo("export")}>CSVへ</button></div>{recentLogs.length ? <div className="table-scroll"><table><thead><tr><th>日付</th><th>氏名</th><th>区分</th><th>時間</th><th>楽しさ</th><th>重要度</th><th>ストレス</th><th>メモ</th></tr></thead><tbody>{recentLogs.map((record) => <tr key={record.id}><td>{record.date}</td><td>{record.name}</td><td><span className="table-pill">{record.status}</span></td><td>{minutesToText(record.work_minutes)}</td><td>{record.enjoyment}</td><td>{record.importance}</td><td>{record.stress}</td><td className="note-cell">{record.note || "—"}</td></tr>)}</tbody></table></div> : <EmptyState>まだ記録がありません。「かんたん記録」から始めてください。</EmptyState>}</section>
              <p className="health-note">この分析はセルフチェックの補助であり、医学的な診断ではありません。強い不安やストレスが続く場合は、医療機関や相談窓口にご相談ください。</p>
            </div>
          )}

          {view === "export" && (
            <div className="export-view">
              <div className="form-intro"><div><span className="form-kicker">ADMIN &amp; EXPORT</span><h3>管理・CSV出力</h3><p>既存の月末集計アプリへ渡す6列CSVと、各台帳の詳細CSVを出力できます。</p></div></div>
              <div className="export-main"><div><span className="file-icon">CSV</span><div><strong>月末集計アプリ連携用</strong><p>date, name, status, start_time, end_time, note</p><small>UTF-8 BOM付き・{data.attendance_logs.length}件</small></div></div><button className="save-button" type="button" disabled={!data.attendance_logs.length} onClick={() => download(`attendance_records_${fileDate}.csv`, buildCompatibilityCsv(data.attendance_logs))}>CSVをダウンロード</button></div>
              <div className="export-grid">
                <article><span>朝の日報</span><strong>{data.daily_reports.length}件</strong><button type="button" disabled={!data.daily_reports.length} onClick={() => download(`daily_reports_${today}.csv`, buildCsv(data.daily_reports.map((report) => ({ ...report, planned_work_items: formatWorkItems(parseWorkItems(report.planned_work_items)) })) as unknown as Record<string, unknown>[], ["id", "employee_name", "employee_email", "date", "work_type", "planned_start", "planned_end", "planned_break_minutes", "planned_work_items", "work_content", "work_place", "memo", "status", "created_at"]))}>詳細CSV</button></article>
                <article><span>勤怠実績</span><strong>{data.attendance_records.length}件</strong><button type="button" disabled={!data.attendance_records.length} onClick={() => download(`legacy_attendance_${today}.csv`, buildCsv(data.attendance_records.map((record) => ({ ...record, actual_work_items: formatWorkItems(parseWorkItems(record.actual_work_items)) })) as unknown as Record<string, unknown>[], ["id", "employee_name", "employee_email", "date", "actual_start", "actual_end", "actual_break_minutes", "work_minutes", "overtime_minutes", "actual_work_items", "actual_work_content", "status", "created_at"]))}>詳細CSV</button></article>
                <article><span>届出</span><strong>{data.leave_requests.length}件</strong><button type="button" disabled={!data.leave_requests.length} onClick={() => download(`leave_requests_${today}.csv`, buildCsv(data.leave_requests as unknown as Record<string, unknown>[], ["id", "employee_name", "employee_email", "request_date", "target_date", "leave_type", "acquisition_type", "reason", "reason_detail", "days_count", "status", "created_at"]))}>詳細CSV</button></article>
              </div>
              <div className="data-note"><strong>データの扱い</strong><p>記録はCloudflare D1に保存され、会社コードを確認できた端末だけが読み書きできます。日報本文・ストレス値・休暇理由の詳細はLINE通知に含めません。正式な勤怠・労務判断は会社規定に従って確認してください。</p></div>
            </div>
          )}
          </>}
        </div>
      </section>

      <section className="final-cta"><p className="eyebrow">SMALL LOG, BETTER WORK</p><h2>記録は短く。振り返りは深く。</h2><p>管理のためだけではない、明日の働き方を少しよくする日報へ。</p><button type="button" className="primary-button" onClick={() => moveTo("quick")}>今日の記録をはじめる</button></section>
      <footer><a className="brand" href="#top"><span className="brand-mark">丹</span><span>有限会社丹内建機サービス</span></a><p>勤怠・日報・退勤・休暇申請を社内で記録・確認するための業務システムです。</p><span>© 2026 有限会社丹内建機サービス</span></footer>
    </main>
  );
}
