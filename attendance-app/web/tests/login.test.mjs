// Run after test:render and build:vercel. All requests stay in this process.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, test } from "node:test";
import { Miniflare, Response } from "miniflare";
import { chromium } from "playwright-core";

const origin = "https://attendance.invalid";
const memberKey = "hibi-note-access-code";
const adminKey = "hibi-note-admin-session";
const member = "Fixture-Employee+1";
const admin = "Fixture-Manager+2";
const config = JSON.parse(await readFile("wrangler.deploy.jsonc", "utf8"));
const bundle = await readFile(".wrangler/render-test/index.js", "utf8");
const worker = new Miniflare({
  cf: false,
  workers: [{
    config: {
      name: "login-test", compatibilityDate: config.compatibility_date, compatibilityFlags: config.compatibility_flags,
      manifest: { mainModule: "index.js", modules: { "index.js": { type: "esm", contents: bundle } } },
      env: {
        DB: { type: "d1", id: "login-test-only" },
        HIBI_ACCESS_CODE: { type: "text", value: member },
        HIBI_ADMIN_CODE: { type: "text", value: admin },
      },
    },
    dev: { outboundService: { type: "fetcher", handler: () => new Response("Offline", { status: 503 }) } },
  }],
});
after(() => worker.dispose());
const browser = await chromium.launch({ channel: "chrome", args: ["--disable-background-networking"] });
after(() => browser.close());

async function open(t, { saved, delay = false, hash = "", wrongRole = false, noStorage = false } = {}) {
  const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 390, height: 850 } });
  t.after(() => page.close());
  page.setDefaultTimeout(6000);
  const requests = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  await page.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin || request.method() !== "GET" || url.search) {
      errors.push("Unexpected request");
      return route.abort();
    }
    if (url.pathname !== "/api/records") {
      return route.fulfill({ path: "out" + (url.pathname === "/" ? "/index.html" : url.pathname) });
    }
    const headers = request.headers();
    const m = headers["x-hibi-access-code"];
    const a = headers["x-hibi-admin-code"];
    if (!!m === !!a) errors.push("Missing or mixed credentials");
    const result = await worker.dispatchFetch(request.url(), { headers });
    requests.push([m ? "member" : "admin", result.status]);
    const json = await result.json();
    if (wrongRole) json.role = "admin";
    return route.fulfill({ status: result.status, json });
  });
  await page.addInitScript(({ saved, delay, noStorage }) => {
    if (noStorage) {
      for (const key of ["localStorage", "sessionStorage"]) {
        Object.defineProperty(window, key, { get() { throw new DOMException("Blocked", "SecurityError"); } });
      }
    }
    // Reload must see exactly what the app left behind, without reseeding.
    if (saved && performance.getEntriesByType("navigation")[0]?.type !== "reload") {
      sessionStorage.setItem(...saved);
    }
    if (!delay) return;
    // Hold the first parsed reply even if the network request has already finished.
    const read = window.Response.prototype.json;
    window.Response.prototype.json = async function () {
      const data = await read.call(this);
      if (!window.releaseRestore) await new Promise(resolve => { window.releaseRestore = resolve; });
      return data;
    };
  }, { saved, delay, noStorage });
  await page.goto(origin + "/" + hash);
  await page.locator(".today svg").waitFor();
  if (delay) await page.waitForFunction(() => !!window.releaseRestore);
  return { page, requests, input: page.locator("#access_code") };
}

for (const [label, key, value, status] of [
  ["期限切れの社員", memberKey, "expired", 401],
  ["有効な管理者", adminKey, admin, 200],
]) {
  test(label + "の自動復帰中も手入力した社員コードを初回のEnterで送り、遅れた応答を無視する", async t => {
    const { page, requests, input } = await open(t, { saved: [key, value], delay: true });
    await input.pressSequentially(member);
    assert.equal(await page.locator("button.enter").isEnabled(), true);
    await input.press("Enter");
    await page.locator(".experience-panel").waitFor();
    await page.evaluate(() => {
      window.releaseRestore();
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    assert.deepEqual(requests, [[key === memberKey ? "member" : "admin", status], ["member", 200]]);
    assert.equal(await page.locator(".experience-panel").isVisible(), true);
    assert.equal(await page.locator(".admin-review, #login-error").count(), 0);
    assert.deepEqual(await page.evaluate(() => Object.keys(sessionStorage)), [memberKey]);
  });
}

test("古い社員コードの401を手入力と区別し、再読込で無効なコードを再送しない", async t => {
  const { page, requests } = await open(t, { saved: [memberKey, "expired"] });
  assert.match(await page.getByRole("alert").innerText(), /保存/);
  assert.equal(await page.evaluate(key => sessionStorage.getItem(key), memberKey), null);
  await page.reload();
  await page.locator("button.enter:enabled").waitFor();
  assert.deepEqual(requests, [["member", 401]]);
});

test("管理者コードを社員欄で拒否し、同じ欄で正しい社員コードを再送できる", async t => {
  const { page, input, requests } = await open(t);
  await input.fill(admin);
  await input.press("Enter");
  assert.match(await page.getByRole("alert").innerText(), /社員.*一致しません/);
  assert.equal(await page.locator(".workspace-shell").count(), 0);
  await input.fill(member);
  await input.press("Enter");
  await page.locator(".experience-panel").waitFor();
  assert.deepEqual(requests, [["member", 401], ["member", 200]]);
});

test("社員用の入口で保存済みの管理者コードを送信しない", async t => {
  const { page, input, requests } = await open(t, { saved: [adminKey, admin], hash: "#workspace" });
  await input.fill(member);
  await input.press("Enter");
  await page.locator(".experience-panel").waitFor();
  assert.deepEqual(requests, [["member", 200]]);
});

test("社員コードの入力を始めたら、送信前でも管理者の自動復帰を取り消す", async t => {
  const { page, input, requests } = await open(t, { saved: [adminKey, admin], delay: true });
  await input.pressSequentially(member.slice(0, 2));
  await page.evaluate(() => {
    window.releaseRestore();
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  assert.equal(await page.locator(".workspace-shell").count(), 0);
  assert.equal(await input.inputValue(), member.slice(0, 2));
  assert.deepEqual(requests, [["admin", 200]]);
});

test("管理者の入口では保存済みの社員コードを送らず、管理者として認証する", async t => {
  const { page, requests } = await open(t, { saved: [memberKey, member], hash: "#admin" });
  const input = page.locator("#admin_code");
  await input.fill(admin);
  await input.press("Enter");
  await page.locator(".admin-review").waitFor();
  assert.deepEqual(requests, [["admin", 200]]);
  assert.deepEqual(await page.evaluate(() => Object.keys(sessionStorage)), [adminKey]);
});

test("応答の権限が選んだ区分と違う場合は記録を開かずコードを保存しない", async t => {
  const { page, input } = await open(t, { wrongRole: true });
  await input.fill(member);
  await input.press("Enter");
  await page.getByRole("alert").waitFor();
  assert.equal(await page.locator(".workspace-shell").count(), 0);
  assert.deepEqual(await page.evaluate(() => Object.keys(sessionStorage)), []);
});

test("社員ログインの失敗後に再読込しても中断した管理者セッションに戻らない", async t => {
  const { page, input, requests } = await open(t, { saved: [adminKey, admin], delay: true });
  await input.fill("wrong");
  await input.press("Enter");
  await page.getByRole("alert").waitFor();
  await page.evaluate(() => window.releaseRestore());
  assert.deepEqual(await page.evaluate(() => Object.keys(sessionStorage)), []);
  await page.reload();
  await page.locator("button.enter:enabled").waitFor();
  assert.deepEqual(requests, [["admin", 200], ["member", 401]]);
});

test("端末への保存が無効でも社員ログインとロックができる", async t => {
  const { page, input, requests } = await open(t, { noStorage: true });
  await input.fill(member);
  await input.press("Enter");
  await page.locator(".experience-panel").waitFor();
  await page.getByRole("button", { name: "ロック", exact: true }).click();
  await input.waitFor();
  assert.deepEqual(requests, [["member", 200]]);
});
