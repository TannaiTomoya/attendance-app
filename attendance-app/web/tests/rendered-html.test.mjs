import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

async function render(pathname = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`https://hibi-note-attendance.tomobou5912.workers.dev${pathname}`, {
      headers: { accept: "text/html" },
    }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("丹内建機サービスのLPと主要操作をサーバー描画する", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>丹内建機サービス｜勤怠・日報管理<\/title>/);
  assert.match(html, /出勤・日報・退勤・休暇申請を/);
  assert.match(html, /勤怠・日報・退勤・休暇申請/);
  assert.match(html, /管理者一覧を開く/);
  assert.match(html, /社員が登録した日報・退勤・届出を確認/);
  assert.match(html, /作業項目と予定時間を短く記録/);
  assert.match(html, /会社コードで保護/);
  assert.match(html, /会社公式LINEを、通知の入口に/);
  assert.match(html, /日報本文、ストレス値、認知負荷、休暇理由の詳細/);
  assert.doesNotMatch(html, /codex-preview|Your site is taking shape|SkeletonPreview/);
});

test("共有用メタデータとスターター削除を確認する", async () => {
  const response = await render();
  const html = await response.text();
  assert.match(html, /property="og:title" content="丹内建機サービス｜勤怠・日報管理"/);
  assert.match(html, /hibi-note-attendance\.tomobou5912\.workers\.dev\/og-company\.png/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);

  const packageJson = await readFile(new URL("../package.json", import.meta.url), "utf8");
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
  await assert.rejects(access(new URL("../app/_sites-preview/SkeletonPreview.tsx", import.meta.url)));
});
