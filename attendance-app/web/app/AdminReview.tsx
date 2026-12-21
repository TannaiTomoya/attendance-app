"use client";

import { AppData, LeaveRequest, buildReviewRows, formatWorkItems, minutesToText } from "../lib/attendance";

function EmptyReview({ children }: { children: React.ReactNode }) {
  return <div className="empty-state"><span aria-hidden="true">○</span><p>{children}</p></div>;
}

export default function AdminReview({
  data,
  onExport,
}: {
  data: AppData;
  onExport: () => void;
}) {
  const rows = buildReviewRows(data);
  const leaves = data.leave_requests.slice(0, 40);
  const pendingLeave = leaves.filter((item) => item.status === "申請中").length;

  return (
    <div className="admin-review">
      <div className="form-intro">
        <div>
          <span className="form-kicker">ADMIN REVIEW</span>
          <h3>社員入力の一覧</h3>
          <p>誰が、何の作業を、何時間行ったかを確認します。時間単価と合計金額はここでは扱いません。</p>
        </div>
        <button className="ghost-button" type="button" onClick={onExport}>CSV出力へ</button>
      </div>
      <div className="admin-summary">
        <p><strong>{rows.length}</strong><span>日報・退勤</span></p>
        <p><strong>{rows.filter((row) => row.checkoutStatus).length}</strong><span>退勤済み</span></p>
        <p><strong>{pendingLeave}</strong><span>確認中の届出</span></p>
      </div>
      {rows.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>日付</th>
                <th>氏名</th>
                <th>予定の作業</th>
                <th>予定</th>
                <th>実績の作業</th>
                <th>実績</th>
                <th>勤務</th>
                <th>状態</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.date}-${row.email}`}>
                  <td>{row.date}</td>
                  <td>{row.name}</td>
                  <td className="note-cell">{formatWorkItems(row.plannedItems) || "—"}</td>
                  <td>{row.plannedHours ? `${row.plannedHours}時間` : "—"}</td>
                  <td className="note-cell">{formatWorkItems(row.actualItems) || "—"}</td>
                  <td>{row.actualHours ? `${row.actualHours}時間` : "—"}</td>
                  <td>{row.workMinutes ? minutesToText(row.workMinutes) : "—"}</td>
                  <td><span className="table-pill">{row.checkoutStatus || row.reportStatus || "未退勤"}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <EmptyReview>まだ社員の日報・退勤はありません。</EmptyReview>}

      <section className="records-card leave-review">
        <div className="card-heading"><div><span className="form-kicker">LEAVE</span><h3>届出</h3></div><span>{leaves.length}件</span></div>
        {leaves.length ? (
          <div className="table-scroll">
            <table>
              <thead><tr><th>対象日</th><th>氏名</th><th>種類</th><th>形態</th><th>日数</th><th>状態</th></tr></thead>
              <tbody>
                {leaves.map((item: LeaveRequest) => (
                  <tr key={item.id}>
                    <td>{item.target_date}</td>
                    <td>{item.employee_name}</td>
                    <td>{item.leave_type}</td>
                    <td>{item.acquisition_type}</td>
                    <td>{item.days_count}</td>
                    <td><span className="table-pill">{item.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyReview>届出はまだありません。</EmptyReview>}
      </section>
      <p className="data-note admin-review-note">休暇理由の詳細は社員と管理者が届出の詳細CSVで確認できます。LINE通知には含めません。</p>
    </div>
  );
}
