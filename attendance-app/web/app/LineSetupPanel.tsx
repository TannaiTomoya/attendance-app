"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { readStored } from "../lib/browser-storage";

type Connection = {
  id: string;
  target_type: "user" | "group";
  label: string;
  employee_name: string;
  employee_email: string;
  is_admin: number;
  active: number;
  updated_at: string;
};

type DeliveryLog = {
  id: string;
  event_type: string;
  target_type: string;
  target_label: string;
  status: string;
  error: string;
  created_at: string;
};

type LineStatus = {
  configured: boolean;
  friendUrl: string;
  webhookUrl: string;
  personalConnections?: Array<{ id: string; label: string; employee_email: string; active: number; updated_at: string }>;
  connections?: Connection[];
  logs?: DeliveryLog[];
};

type Pairing = { command: string; code: string; expiresAt: string; friendUrl?: string };

async function parseResponse<T>(response: Response): Promise<T> {
  const payload = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error || "操作を完了できませんでした。");
  return payload;
}

export default function LineSetupPanel({ accessCode, name, email }: { accessCode: string; name: string; email: string }) {
  const [status, setStatus] = useState<LineStatus | null>(null);
  const [adminStatus, setAdminStatus] = useState<LineStatus | null>(null);
  const [adminCode, setAdminCode] = useState("");
  const [managerName, setManagerName] = useState("");
  const [managerEmail, setManagerEmail] = useState("");
  const pairingName = accessCode ? name : managerName;
  const pairingEmail = accessCode ? email : managerEmail;
  const [personalPairing, setPersonalPairing] = useState<Pairing | null>(null);
  const [groupPairing, setGroupPairing] = useState<Pairing | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadMemberStatus = useCallback(async () => {
    if (!accessCode) {
      setStatus(null);
      return;
    }
    const response = await fetch(`/api/line/status?email=${encodeURIComponent(email)}`, {
      cache: "no-store",
      headers: { "x-hibi-access-code": accessCode },
    });
    setStatus(await parseResponse<LineStatus>(response));
  }, [accessCode, email]);

  const loadAdminStatus = useCallback(async (code: string) => {
    const response = await fetch("/api/line/status", {
      cache: "no-store",
      headers: { "x-hibi-admin-code": code },
    });
    const payload = await parseResponse<LineStatus>(response);
    setAdminStatus(payload);
    setAdminCode(code);

  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadMemberStatus().catch((reason) => setError(reason instanceof Error ? reason.message : "LINE連携状況を確認できませんでした。"));
      const saved = !accessCode && readStored("sessionStorage", "hibi-note-admin-session");
      if (saved) void loadAdminStatus(saved).catch(() => setError("管理者コードを確認できませんでした。"));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [accessCode, loadAdminStatus, loadMemberStatus]);

  async function createPersonalPairing() {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/line/status", {
        method: "POST",
        headers: accessCode ? { "content-type": "application/json", "x-hibi-access-code": accessCode }
          : { "content-type": "application/json", "x-hibi-admin-code": adminCode },
        body: JSON.stringify({ action: "create_personal_code", employeeName: pairingName, employeeEmail: pairingEmail }),
      });
      setPersonalPairing(await parseResponse<Pairing>(response));
      setNotice("10分間有効な個人LINE連携コードを発行しました。");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "連携コードを発行できませんでした。");
    } finally { setBusy(false); }
  }

  async function unlockAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const code = String(new FormData(event.currentTarget).get("admin_code") || "").trim();
      await loadAdminStatus(code);
      setNotice("管理者用のLINE設定を開きました。");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "管理者コードを確認できませんでした。");
    } finally { setBusy(false); }
  }

  async function adminAction(action: string, connectionId?: string, enabled?: boolean) {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/line/status", {
        method: "POST",
        headers: { "content-type": "application/json", "x-hibi-admin-code": adminCode },
        body: JSON.stringify({ action, connectionId, enabled }),
      });
      const payload = await parseResponse<Pairing | { ok: true }>(response);
      if (action === "create_group_code") {
        setGroupPairing(payload as Pairing);
        setNotice("10分間有効なグループ登録コードを発行しました。");
      } else {
        setNotice(action === "send_test" ? "テスト通知を送信しました。" : "設定を更新しました。");
        await loadAdminStatus(adminCode);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "LINE設定を更新できませんでした。");
    } finally { setBusy(false); }
  }

  async function copy(text: string) {
    await navigator.clipboard.writeText(text);
    setNotice("コピーしました。LINEのトークへ貼り付けてください。");
  }

  const currentStatus = status ?? adminStatus;
  const personalLinked = accessCode ? Boolean(status?.personalConnections?.some(connection => connection.active))
    : Boolean(managerEmail && adminStatus?.connections?.some(connection => connection.target_type === "user" && connection.active && connection.employee_email === managerEmail.trim().toLowerCase()));

  return (
    <div className="line-setup-view">
      <div className="form-intro">
        <div><span className="form-kicker">LINE CONNECTION</span><h3>会社公式LINEと連携</h3><p>勤怠データはD1に保存し、LINEには提出・承認・確認など必要最小限の通知だけを送ります。</p></div>
        <span className={`connection-badge ${currentStatus?.configured ? "ready" : "waiting"}`}>{currentStatus?.configured ? "API接続準備済み" : "管理者設定待ち"}</span>
      </div>

      {(notice || error) && <div className={`notice ${error ? "error" : "success"}`} role="status">{error || notice}</div>}

      <section className="line-panel employee-line-panel">
        <div className="line-panel-heading"><div><span className="line-role">社員の方</span><h4>個人LINEを社員情報とつなぐ</h4></div><span className={`line-state ${personalLinked ? "connected" : ""}`}>{personalLinked ? "連携済み" : "未連携"}</span></div>
        <ol className="compact-steps">
          <li><span>1</span><p>会社公式LINEを友だち追加</p></li>
          <li><span>2</span><p>下のボタンで連携コードを発行</p></li>
          <li><span>3</span><p>表示された文章を個人トークへ送信</p></li>
        </ol>
        {!accessCode && <div className="pair-profile">
          <label>氏名<input value={managerName} onChange={event=>{setManagerName(event.target.value);setPersonalPairing(null);}} maxLength={80} disabled={busy} /></label>
          <label>メールアドレス<input type="email" value={managerEmail} onChange={event=>{setManagerEmail(event.target.value);setPersonalPairing(null);}} maxLength={160} disabled={busy} /></label>
        </div>}
        <div className="line-actions">
          {currentStatus?.friendUrl ? <a className="line-button" href={currentStatus.friendUrl} target="_blank" rel="noreferrer">LINEで友だち追加</a> : <span className="muted-action">公式アカウント作成後に友だち追加ボタンが有効になります</span>}
          <button className="ghost-button" type="button" onClick={() => void createPersonalPairing()} disabled={busy || !pairingName.trim() || !pairingEmail.includes("@") || !(accessCode || adminCode)}>個人連携コードを発行</button>
        </div>
        {accessCode && (!name || !email) && <p className="line-help">先に「朝の日報」または「退勤実績」で氏名・メールアドレスを入力してください。</p>}
        {personalPairing && <div className="pairing-code"><span>個人トークへ送る文章</span><strong>{personalPairing.command}</strong><button type="button" onClick={() => void copy(personalPairing.command)}>コピー</button><small>有効期限は発行から10分です。</small></div>}
      </section>

      <section className="line-panel admin-line-panel">
        <div className="line-panel-heading"><div><span className="line-role admin">管理者専用</span><h4>公式アカウントと通知先を設定</h4></div></div>
        {!adminStatus ? (
          <form className="admin-unlock" onSubmit={(event) => void unlockAdmin(event)}>
            <label>管理者コード<input name="admin_code" type="password" autoComplete="current-password" required /></label>
            <button className="save-button" disabled={busy}>管理者設定を開く</button>
          </form>
        ) : (
          <>
            <div className="admin-setup-grid">
              <article><span>01</span><h5>公式アカウント作成</h5><p>会社名義で作成し、Messaging APIを有効にします。</p><a href="https://entry.line.biz/start/jp/" target="_blank" rel="noreferrer">LINE公式アカウントを作成 ↗</a></article>
              <article><span>02</span><h5>Webhook設定</h5><p>LINE Developersへ下記URLを登録し、「Webhookの利用」をオンにします。</p><button type="button" className="copy-field" onClick={() => void copy(adminStatus.webhookUrl)}>{adminStatus.webhookUrl}</button><a href="https://developers.line.biz/console/" target="_blank" rel="noreferrer">LINE Developersを開く ↗</a></article>
              <article><span>03</span><h5>グループを登録</h5><p>公式アカウントを出退勤管理グループへ招待し、登録コードを送ります。</p><button type="button" className="ghost-button" disabled={busy} onClick={() => void adminAction("create_group_code")}>グループ登録コードを発行</button></article>
            </div>
            {groupPairing && <div className="pairing-code group"><span>出退勤管理グループへ送る文章</span><strong>{groupPairing.command}</strong><button type="button" onClick={() => void copy(groupPairing.command)}>コピー</button><small>有効期限は発行から10分です。</small></div>}
            <div className="connection-list">
              <div className="card-heading"><div><span className="form-kicker">DESTINATIONS</span><h4>登録済み通知先</h4></div><span>{adminStatus.connections?.filter((item) => item.active).length ?? 0}件</span></div>
              {adminStatus.connections?.length ? adminStatus.connections.map((connection) => (
                <article key={connection.id} className={connection.active ? "" : "inactive"}>
                  <div><span>{connection.target_type === "group" ? "グループ" : connection.is_admin ? "管理者個人" : "社員個人"}</span><strong>{connection.label}</strong><small>{connection.employee_email || "会社グループ"}</small></div>
                  <div className="connection-actions">
                    {connection.target_type === "user" && connection.active ? <button type="button" onClick={() => void adminAction("set_admin", connection.id, !connection.is_admin)}>{connection.is_admin ? "管理者通知を解除" : "管理者通知先にする"}</button> : null}
                    {connection.active && <button type="button" onClick={() => void adminAction("send_test", connection.id)}>テスト</button>}
                    {connection.active && <button type="button" className="danger-link" onClick={() => void adminAction("disconnect", connection.id)}>解除</button>}
                  </div>
                </article>
              )) : <p className="line-empty">まだ通知先は登録されていません。</p>}
            </div>
          </>
        )}
      </section>

      <div className="privacy-note"><strong>LINEへ送らない情報</strong><p>日報本文、ストレス値、認知負荷、休暇理由の詳細はLINE通知に含めません。アプリ内の記録は社員・管理者が全員分を閲覧でき、届出理由は詳細CSVにも含まれます。</p></div>
    </div>
  );
}
