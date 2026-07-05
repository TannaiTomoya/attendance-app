# 勤怠・日報アプリ群 — 現状整理（2026-07-05）

## 1. 全体構想（3アプリ）

| # | アプリ | 役割 | 状態 |
|---|---|---|---|
| 1 | 日報・出退勤かんたん記録アプリ | 毎日の記録入力 → CSV出力 | **CSV連携対応済み（ローカル）** / 公開版は未デプロイの可能性 |
| 2 | 勤怠・日報データ 月末集計アプリ | CSV読込 → 集計・要確認リスト・Excel出力 | **完成** |
| 3 | 給与計算補助アプリ | 支給額・控除額の確認 | **未着手** |

---

## 2. プロジェクト配置

| アプリ | パス | 公開URL |
|---|---|---|
| ① 記録アプリ | `/Users/tannaitomoya/日報・出退勤かんたん記録アプリ/attendance-app/` | https://daily-attendance-note.streamlit.app/ |
| ② 月末集計アプリ | `/Users/tannaitomoya/Desktop/kintai_excel_automation_app/` | 未公開（ローカルのみ） |

---

## 3. 業務フロー（CSV連携）

```
① 日報・出退勤かんたん記録アプリ
   「日報・出退勤入力」で記録 → CSVダウンロード
   ファイル名: attendance_records_YYYYMMDD.csv
        ↓
② 勤怠・日報データ 月末集計アプリ
   CSVアップロード → 社員別集計・要確認リスト → Excel出力
        ↓
③ 給与計算補助アプリ（将来）
   金額確認
```

---

## 4. 共通CSV仕様（連携の要）

**列名（固定）**

```
date,name,status,start_time,end_time,note
```

| 列 | 形式・内容 |
|---|---|
| date | YYYY-MM-DD |
| name | 氏名 |
| status | 出勤 / 休み / 遅刻 / 早退 / 有給 / 欠勤 |
| start_time | 出勤時間（休み・有給・欠勤は空） |
| end_time | 退勤時間（同上） |
| note | 日報メモ・理由・補足 |

- 文字コード: **UTF-8（BOM付き）**
- 両アプリで同じ列名を使用 → **そのままアップロード可能**

---

## 5. アプリ① — 日報・出退勤かんたん記録

### 変更済みファイル

- `attendance-app/app.py` — メイン実装
- `attendance-app/README.md` — 連携手順・画面構成

### 画面構成（7画面）

| 画面 | 機能 |
|---|---|
| **日報・出退勤入力**（デフォルト） | 入力 → 一覧 → CSV出力 |
| ダッシュボード | 本日・今月の集計 |
| 朝の日報入力 | 従来機能 |
| 退勤時の実績確定 | 従来機能 |
| 届出作成 | 従来機能 |
| 管理者確認画面 | 記録一覧（CSV用）含む |
| CSV出力 | 連携用CSV + 従来形式（折りたたみ） |

### 追加した主要機能

- `attendance_logs` テーブル（session_state / Supabase）
- `CSV_COLUMNS`, `STATUS_OPTIONS` 定数
- `build_export_dataframe()` — 統一形式に変換
- `export_filename()` — `attendance_records_YYYYMMDD.csv`
- `page_attendance_entry()` — 入力・一覧・CSVの3段構成

### 保存先

| 環境 | 保存先 |
|---|---|
| Supabase接続時 | Supabase（`attendance_logs` テーブル要作成） |
| 未接続時 | `session_state`（ブラウザを閉じると消える） |

### ローカル起動

```bash
cd "/Users/tannaitomoya/日報・出退勤かんたん記録アプリ/attendance-app"
source .venv/bin/activate
streamlit run app.py
# → http://localhost:8501
```

---

## 6. アプリ② — 勤怠・日報データ 月末集計

### ファイル

- `app.py` — メイン（変更なし・最初から連携形式対応）
- `requirements.txt` — streamlit, pandas, openpyxl
- `README.md`

### 機能

1. CSV / Excel アップロード
2. 読み込みデータ表示
3. 社員別集計（出勤日数・休み・遅刻・早退・有給・欠勤）
4. 要確認リスト（入力漏れ・重複など）
5. 月末確認用Excel（3シート）ダウンロード

### ローカル起動

```bash
cd /Users/tannaitomoya/Desktop/kintai_excel_automation_app
source .venv/bin/activate
streamlit run app.py
# → http://localhost:8501
```

---

## 7. 未対応・注意点

| 項目 | 内容 |
|---|---|
| 公開版への反映 | ①の改善はローカルのみ。Streamlit Cloudへ push が必要 |
| Supabase | `attendance_logs` テーブル未作成だと本番保存エラー |
| 記録の編集・削除 | 未実装（同一日・同一氏名は重複登録不可） |
| 月次フィルター | CSVは全件出力（当月のみ抽出は未実装） |
| 従来画面との統合 | 朝の日報・退勤確定・届出は別データ（CSV連携対象外） |
| ③給与計算補助 | 未着手 |

---

## 8. 今後の改善案（優先度順）

1. **GitHub push → Streamlit Cloud 再デプロイ**（公開版を最新化）
2. **Supabaseに `attendance_logs` テーブル作成**
3. **記録の編集・削除**
4. **月次フィルター**（月末CSV出力）
5. **従来画面からの自動変換**（1画面入力への統合）
6. **③給与計算補助アプリの新規作成**

---

## 9. 動作確認手順（E2E）

1. ①で記録を2〜3件入力
2. 「CSVをダウンロード」→ `attendance_records_YYYYMMDD.csv` 保存
3. ②にCSVをアップロード
4. 社員別集計・要確認リストを確認
5. 月末確認用Excelをダウンロード
