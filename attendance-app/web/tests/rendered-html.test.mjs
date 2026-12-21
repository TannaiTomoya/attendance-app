import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { after, test } from "node:test";
import { Miniflare, Response } from "miniflare";

// The built entry imports cloudflare:workers. Run the same bundle that Wrangler
// would publish in workerd, with no remote D1 binding or outbound network.
const config = JSON.parse(await readFile(new URL("../wrangler.deploy.jsonc", import.meta.url), "utf8"));
const bundle = await readFile(new URL("../.wrangler/render-test/index.js", import.meta.url), "utf8");
const worker = new Miniflare({
  cf: false,
  workers: [{
    config: {
      name: "attendance-render-test",
      compatibilityDate: config.compatibility_date,
      compatibilityFlags: config.compatibility_flags,
      manifest: {
        mainModule: "index.js",
        modules: { "index.js": { type: "esm", contents: bundle } },
      },
      env: { ASSETS: { type: "fetcher", handler: () => new Response("Not found", { status: 404 }) } },
    },
    dev: {
      outboundService: { type: "fetcher", handler: () => new Response("Offline", { status: 503 }) },
    },
  }],
});
after(() => worker.dispose());

function render(pathname = "/") {
  return worker.dispatchFetch(`https://hibi-note-attendance.tomobou5912.workers.dev${pathname}`, {
    headers: { accept: "text/html" },
  });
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
