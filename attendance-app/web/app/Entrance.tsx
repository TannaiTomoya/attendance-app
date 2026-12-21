"use client";

import { useEffect, useState, type FormEventHandler } from "react";
import {
  UserRound, ShieldCheck, Eye, EyeOff, LogIn, LockKeyhole, CalendarDays, ChevronDown,
  Sunrise, ClipboardCheck, CalendarClock, MessageCircle, BookOpen, Building2,
} from "lucide-react";

type Login = FormEventHandler<HTMLFormElement>;
const guides = [
  {icon: Sunrise, title: "朝の日報", cue: "作業を始める前に", body: "作業項目と予定時間を短く記録します。たとえば「バケット補修」を選んで予定を2時間に。現場が変わる日は作業場所も添えます。"},
  {icon: ClipboardCheck, title: "退勤実績", cue: "道具を片づけたら", body: "今日の朝の日報と同じメールアドレスで開くと、作業項目と予定時間を引き継げます。実際にかかった時間に直し、出退勤時刻と休憩を確かめて確定します。"},
  {icon: CalendarClock, title: "休暇の届出", cue: "休む日が決まったら", body: "「届出」で対象日と休暇の種類、終日・半日などの取得形態を選びます。欄には社内で共有できる範囲の内容だけを記入してください。"},
  {icon: MessageCircle, title: "LINE連携", cue: "通知を受け取るには", body: "会社公式LINEを、通知の入口に。友だちに追加し、ログイン後の「LINE連携」で発行した個人連携コードを10分以内に個人トークへ送ります。日報本文、ストレス値、認知負荷、休暇理由の詳細は通知に含めません。"},
];

export function Header() {
  return <header className="mast" id="top"><div className="frame">
    <a className="wordmark" href="#top">
      <img src="/mark.svg" width="54" height="34" alt="" />
      <span>丹内建機サービス<small lang="en">TANNAI KENKI SERVICE</small></span>
    </a>
    <nav aria-label="案内">
      <a href="#how"><BookOpen size={18} />使い方</a>
      <a href="https://tannai-kenki-iwate.co.jp/" target="_blank" rel="noreferrer"><Building2 size={18} />会社サイト</a>
    </nav>
  </div></header>;
}

export function Guide() {
  return <section className="guide frame" id="how" aria-labelledby="guide-heading">
    <h2 id="guide-heading">使い方</h2>
    <div className="guide-list">
      {guides.map(({icon: Icon, title, cue, body})=>
        <details key={title} name="help" id={title === "LINE連携" ? "line-guide" : undefined}>
          <summary><Icon size={24} strokeWidth={1.8}/><span><b>{title}</b><small>{cue}</small></span><ChevronDown className="down" size={17}/></summary>
          <p>{body}</p>
        </details>
      )}
    </div>
    <footer className="app-foot"><span>有限会社丹内建機サービス</span><span>勤怠・日報・退勤・休暇申請</span></footer>
  </section>;
}

export function Entrance({memberLogin, adminLogin, loading, error, onLoginIntent}: {
  memberLogin: Login; adminLogin: Login; loading: boolean; error?: string; onLoginIntent: () => void;
}) {
  const [admin, setAdmin] = useState(false);
  const [shown,setShown] = useState(false);
  const [date,setDate] = useState("");
  useEffect(() => {
    const update = () => setDate(new Intl.DateTimeFormat("ja-JP", {
      timeZone: "Asia/Tokyo", year:"numeric", month:"long",day:"numeric",weekday:"short"
    }).format(new Date()));
    update();
    const timer = window.setInterval(update,60000);
    const onHash = (event?: HashChangeEvent) => {
      if (location.hash === "#admin" || location.hash === "#workspace") {
        if (event) onLoginIntent();
        setAdmin(location.hash === "#admin"); setShown(false);
      }
      if (location.hash === "#line-guide") document.querySelector("details#line-guide")?.setAttribute("open","");
    };
    onHash();
    window.addEventListener("hashchange",onHash);
    return () => {clearInterval(timer); window.removeEventListener("hashchange",onHash);};
  },[onLoginIntent]);
  function choose(asAdmin:boolean) {
    onLoginIntent();
    if (asAdmin===admin) return;
    setAdmin(asAdmin); setShown(false);
    history.replaceState(null,"",asAdmin?"#admin":"#workspace");
  }
  const field = admin ? "admin_code" : "access_code";
  const label = admin ? "管理者コード" : "社員アクセスコード";
  return <section id="workspace" className="entrance frame" aria-labelledby="app-name">
    <div className="cover">
      <img src="/workshop.webp" srcSet="/workshop-small.webp 800w, /workshop.webp 1280w" sizes="(max-width:760px) 100vw, 600px" fetchPriority="high" alt="" width="1280" height="640" />
      <span className="today">{date && <><CalendarDays size={17} />{date}</>}</span>
      <div className="cover-text"><span className="flag">社員専用</span>
        <h1 id="app-name">勤怠・日報管理</h1>
        <p>出勤・日報・退勤・休暇申請を、ひとつの画面で。</p>
      </div>
    </div>
    <div className="login" id="admin">
      <h2>ログイン</h2>
      <div className="role-switch" role="group" aria-label="ログイン区分">
        <button type="button" disabled={loading} aria-pressed={!admin} onClick={()=>choose(false)}><UserRound size={19}/>社員</button>
        <button type="button" disabled={loading} aria-pressed={admin} onClick={()=>choose(true)}><ShieldCheck size={19}/>管理者</button>
      </div>
      <form key={field} method="post" onSubmit={admin?adminLogin:memberLogin} aria-busy={loading}>
        <label htmlFor={field}>{label}</label>
        <div className="code-field">
          <input id={field} name={field} type={shown?"text":"password"} disabled={loading} onInput={onLoginIntent}
            autoComplete={admin?"section-admin current-password":"section-member current-password"}
            autoCapitalize="none" autoCorrect="off" spellCheck={false}
            placeholder={label+"を入力"} aria-describedby={error?"login-error":undefined} maxLength={128} required/>
          <button type="button" aria-label={shown?"コードを隠す":"コードを表示"} onClick={()=>setShown(!shown)}>
            {shown?<EyeOff size={21}/>:<Eye size={21}/>}
          </button>
        </div>
        {error&&<p id="login-error" className="notice error" role="alert">{error}</p>}
        <button className="enter" disabled={loading}><LogIn size={19}/>{loading?"確認中…":admin?"管理者一覧を開く":"社内スペースを開く"}</button>
      </form>
      <p className="privacy"><LockKeyhole size={16}/>会社コードで保護</p>
      <p className="instructions">{admin?"社員が登録した日報・退勤・届出を確認できます。":"会社から案内されたコードをお使いください。"}</p>
      {!admin&&<span className="visually-hidden">管理者の方は「管理者」を選び「管理者一覧を開く」で社員が登録した日報・退勤・届出を確認できます。</span>}
    </div>
  </section>;
}
