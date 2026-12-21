# 丹内建機サービス 勤怠・日報管理（React / TypeScript版）

有限会社丹内建機サービスの出勤・日報・退勤・休暇申請を記録し、会社公式LINEから個人・出退勤管理グループへ必要な通知を送るCloudflare Workersアプリです。

## 公開URL

- [Vercel版の社員画面](https://tannai-kenki-attendance.vercel.app/#workspace)
- [Cloudflare Workers版](https://hibi-note-attendance.tomobou5912.workers.dev/)
- ChatGPTアカウントは不要です。
- 勤怠データとAPIは社員アクセスコードで保護します。

## 既存仕様との互換性

- 勤務時間 = 実退勤 − 実出勤 − 休憩分
- 時間外 = `max(勤務時間 − 480分, 0)`
- 日跨ぎ勤務に対応
- 月末連携CSVは `date,name,status,start_time,end_time,note` の6列を維持
- UTF-8 BOM付きCSV
- 朝の日報、退勤実績、欠勤・休暇届、管理・詳細CSVを維持

## 構成

- React 19 / TypeScript / Vinext
- Cloudflare Workers（無料枠を優先）
- Cloudflare D1（構造化データの永続保存）
- 社員アクセスコードはCloudflare Secret `HIBI_ACCESS_CODE` で管理
- 管理者コードはCloudflare Secret `HIBI_ADMIN_CODE` で管理
- LINE WebhookはHMAC-SHA256署名を検証
- LINEの連携コードは一度だけ使用でき、10分で失効

## LINE設定

日報提出・退勤登録・休暇申請の通知は、どちらの画面から登録しても Vercel 版の社員画面にリンクします。リンク先は `lib/line.ts` の `WORKSPACE_URL` で管理し、社員コードや氏名は URL に含めません。Webhook は引き続き Workers で受信します。

Cloudflareへ次の値を登録します。値はソースコードへ保存しません。

- `LINE_CHANNEL_SECRET`: Messaging APIのChannel secret
- `LINE_CHANNEL_ACCESS_TOKEN`: 長期Channel access token
- `LINE_FRIEND_URL`: 会社公式LINEの友だち追加URL
- Webhook URL: `https://hibi-note-attendance.tomobou5912.workers.dev/api/line/webhook`

LINE DevelopersでWebhookを有効にし、グループ通知を使う場合は「Allow bot to join group chats」も有効にします。

## 開発

Node.js 24 を推奨します。Wrangler の動作には Node.js 22.19.0 以上が必要です。

```bash
npm ci
npm run dev
npm test
npm run typecheck
npm run lint
npm run test:render
npm run build:vercel
npm audit
```

ローカル確認用の社員コードは `local-preview`、管理者コードは `local-admin` です。本番コードはソースへ保存しません。

### 依存関係の更新

GitHub Actions では push と pull request ごとに、勤怠・認可テスト、型チェック、Workers の描画テスト、Vercel 用ビルド、開発用を含む依存関係の監査を実行します。

`package.json` の `overrides` は、Drizzle Kit が使う `@esbuild-kit/core-utils` の `esbuild` と、画像生成に使う `satori` の `fflate` だけを修正版に固定します。上流の更新時には、固定を外しても `npm audit` で指摘が出ず、`npm run db:generate` と両ビルドが成功することを確認してください。

スキーマ生成の検証は作業コピーで行います。現状では `drizzle/meta` のスナップショットが 0001 までのため、`0002_work_items.sql` で追加済みの2列が再び生成されます。重複するSQLを適用しないでください。依存関係だけの更新にDB移行は不要です。

## デプロイ

```bash
npm run build
npx wrangler d1 migrations apply hibi-note-attendance-db --remote --config wrangler.deploy.jsonc
npx wrangler deploy --config wrangler.deploy.jsonc
```

本アプリは確認と月末集計を補助するプロトタイプであり、正式な労務管理システムではありません。

## Vercel 版の画面（2026-12-21）

既存の Workers のデータ、コード、LINE Webhook を維持し、共通の React 画面だけを Vite で静的に書き出します。依存関係は npm ci で用意します。

```sh
npm run typecheck
npm test
npm run test:render
npm run build:vercel
```

配信元は生成された out ディレクトリです。vercel/vercel.json の転送先は /api/records と /api/line/status のみ。Webhook は上記 Workers URL のままです。Vercel に DB や認証コードを設定しません。ローカルで out を配信するだけでは API に接続しません。テスト用のコードはローカルの Workers 開発環境でのみ使用してください。

権限の正本はリポジトリ直下の docs/authorization.md です。社員と管理者が全員分のデータを取得し、出力できます。共有できない情報は入力しないでください。アクセスコードを再入力しても、異なるオリジンでブラウザに保存した氏名やメールは引き継がれません。
