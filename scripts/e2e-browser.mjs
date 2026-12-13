// Browser end-to-end run against a local build (needs playwright and a local Chrome; run from a folder that has playwright).
// 1. anvil --port 7301 --chain-id 4663 --fork-url <Robinhood Chain RPC or scripts/rpc-relay.mjs>
// 2. node scripts/e2e-setup.mjs http://127.0.0.1:7301 > e2e.json
// 3. build and start the site with NEXT_PUBLIC_ROBINHOOD_RPC_URL=http://127.0.0.1:7301 and NEXT_PUBLIC_CENSUM_LOCAL_RECORDER /
//    NEXT_PUBLIC_CENSUM_LOCAL_BLOCK from e2e.json (process environment, not an env file)
// 4. node e2e-browser.mjs e2e.json [http://localhost:7300]
// A fake EIP-6963 MetaMask (forwarding to anvil, which signs for the impersonated account) and a fake Phantom are injected.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";

const E = JSON.parse(readFileSync(process.argv[2] ?? "e2e.json", "utf8"));
const BASE = process.argv.slice(3).find((a) => !a.startsWith("--")) ?? "http://localhost:7300";
// --clip-only runs the layout checks alone (read-only, works against any build).
const CLIP_ONLY = process.argv.includes("--clip-only");
const ANVIL = E.anvil ?? "http://127.0.0.1:7301";
const results = [];
const ok = (name, cond, detail = "") => {
  results.push([cond ? "PASS" : "FAIL", name, detail]);
  console.log(cond ? "PASS" : "FAIL", name, detail);
};
const rpc = async (method, params = []) =>
  (await fetch(ANVIL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((r) => r.json())).result;

const wallet = (acct) => `(() => {
  const ANVIL = ${JSON.stringify(ANVIL)}; const acct = ${JSON.stringify(acct)};
  let chain = "0x1"; const listeners = {};
  const emit = (ev, v) => (listeners[ev] || []).forEach((f) => f(v));
  const fwd = async (method, params) => { const r = await fetch(ANVIL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json()); if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code, data: r.error.data }); return r.result; };
  const mm = { isMetaMask: true, on(ev, f) { (listeners[ev] = listeners[ev] || []).push(f); }, removeListener() {}, async request({ method, params }) {
    window.__log = window.__log || []; window.__log.push(method);
    if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct];
    if (method === "eth_chainId") return chain;
    if (method === "wallet_switchEthereumChain") { if (params[0].chainId !== "0x1237" || !window.__added) throw Object.assign(new Error("Unrecognized chain"), { code: 4902 }); chain = "0x1237"; emit("chainChanged", chain); return null; }
    if (method === "wallet_addEthereumChain") { window.__added = params[0]; chain = params[0].chainId; emit("chainChanged", chain); return null; }
    if (method === "wallet_revokePermissions") return null;
    if (method === "wallet_getCapabilities") throw Object.assign(new Error("not supported"), { code: 4200 });
    if (method === "eth_sendTransaction") { window.__sent = (window.__sent || 0) + 1; return fwd(method, [{ ...params[0], from: acct }]); }
    return fwd(method, params || []);
  } };
  const ph = { isPhantom: true, on() {}, removeListener() {}, async request() { throw new Error("no"); } };
  const icon = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>";
  const announce = () => {
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "1", name: "MetaMask", icon, rdns: "io.metamask" }, provider: mm }) }));
    window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: "2", name: "Phantom", icon, rdns: "app.phantom" }, provider: ph }) }));
  };
  window.addEventListener("eip6963:requestProvider", announce); announce();
})();`;

// Clipped text: every rendered text node inside `root` must be fully inside each ancestor that clips (overflow other than
// visible), and no element may use an ellipsis. The text's own extent comes from a Range, so its natural width is measured,
// not the box it was squeezed into.
const clippedText = (page, root) =>
  page.evaluate((sel) => {
    const out = [];
    for (const rootEl of document.querySelectorAll(sel)) {
      const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = n.textContent.trim();
        const el = n.parentElement;
        if (!text || !el || el.closest("[hidden],.sr-only,[aria-hidden=true]")) continue;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0);
        if (!rects.length) continue;
        const box = { l: Math.min(...rects.map((r) => r.left)), r: Math.max(...rects.map((r) => r.right)), t: Math.min(...rects.map((r) => r.top)), b: Math.max(...rects.map((r) => r.bottom)) };
        for (let a = el; a && a !== document.documentElement; a = a.parentElement) {
          const s = getComputedStyle(a);
          if (s.textOverflow === "ellipsis" && a.scrollWidth > a.clientWidth) out.push(`ellipsis "${text.slice(0, 40)}" ${a.scrollWidth}>${a.clientWidth}`);
          const clipX = s.overflowX !== "visible";
          const clipY = s.overflowY !== "visible";
          if (!clipX && !clipY) continue;
          const c = a.getBoundingClientRect();
          const bl = c.left + a.clientLeft;
          const bt = c.top + a.clientTop;
          if ((clipX && (box.l < bl - 1 || box.r > bl + a.clientWidth + 1)) || (clipY && (box.t < bt - 1 || box.b > bt + a.clientHeight + 1)))
            out.push(`clipped "${text.slice(0, 40)}" text ${Math.round(box.l)}-${Math.round(box.r)} box ${Math.round(bl)}-${Math.round(bl + a.clientWidth)} (${a.className || a.tagName})`);
        }
      }
    }
    return [...new Set(out)];
  }, root);

// Every run starts from the same chain state and leaves it as it found it.
const snapshot = CLIP_ONLY ? null : await rpc("evm_snapshot");
if (!CLIP_ONLY) {
  await rpc("anvil_setBalance", [E.wallet, "0x8ac7230489e80000"]); // 10 ETH for gas
  await rpc("anvil_impersonateAccount", [E.wallet]);
}

const browser = await chromium.launch({ channel: "chrome" });
async function actor(width = 1280, withWallet = true) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, bypassCSP: true });
  if (withWallet) await ctx.addInitScript(wallet(E.wallet));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  return { ctx, page };
}
const statusOf = (page, re) =>
  page.waitForFunction((src) => new RegExp(src, "i").test(document.querySelector("[data-testid=record-status]")?.textContent ?? ""), re.source, { timeout: 150000 }).then(
    async () => page.locator("[data-testid=record-status]").textContent(),
  );

// 1. One-click check without a wallet: all five pools computed in the browser, compared with the (empty) recorder.
if (!CLIP_ONLY) {
  const { ctx, page } = await actor(1280, false);
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  const t0 = Date.now();
  await page.click("[data-testid=pegnow-btn]");
  await page.waitForSelector("[data-testid=pegnow-result]", { timeout: 60000 });
  const ms = Date.now() - t0;
  const rows = await page.locator("[data-testid=pegnow-row]").count();
  const weighted = await page.locator("[data-testid=pegnow-weighted]").textContent();
  ok("one-click check lists every registered pool, no wallet", rows === 5, `${rows} rows in ${ms} ms`);
  ok("one-click check gives a liquidity-weighted figure near $1", /^\$(0\.99|1\.00)\d{2}$/.test(weighted ?? ""), weighted ?? "");
  ok("one-click check under 5 s", ms < 5000, `${ms} ms`);
  ok("v2 pair waits for the recorder's checkpoint", /checkpoint/.test((await page.locator("[data-testid=pegnow-row]").nth(3).textContent()) ?? ""));
  ok("no transaction sent by the one-click check", (await page.evaluate(() => window.__sent ?? 0)) === 0);
  await ctx.close();
}

// 2. Pool page: Phantom shown but disabled, connect adds the chain, record a v3 reading, then a repeat is refused in words
//    before the wallet opens; dry run without a wallet.
if (!CLIP_ONLY) {
  const { ctx, page } = await actor();
  await page.goto(`${BASE}/pool/${E.v3Pool}`, { waitUntil: "networkidle" });
  await page.click("[data-testid=dry-btn]");
  ok("dry run says a reading would be written", /Would pass: a reading of \$/.test((await statusOf(page, /Would/)) ?? ""));
  await page.click("[data-testid=record-btn]");
  await page.waitForSelector("[role=dialog]");
  const phantom = page.locator('[data-testid="wallet-app.phantom"]');
  ok("Phantom listed and disabled", (await phantom.count()) > 0 && (await phantom.first().isDisabled()));
  await page.locator('[data-testid="wallet-io.metamask"]').click();
  await page.waitForFunction(() => !document.querySelector("[role=dialog]"), null, { timeout: 20000 });
  ok("chain added on connect", await page.evaluate(() => Boolean(window.__added && window.__added.chainId === "0x1237")));
  await page.click("[data-testid=record-btn]");
  const st = await statusOf(page, /Recorded|failed|refus|not|less than/);
  ok("record(v3 pool) written from the visitor's wallet", /Recorded in block/.test(st ?? ""), st ?? "");
  const gas = await rpc("eth_getTransactionReceipt", [await page.evaluate(() => document.querySelector("[data-testid=record-status] a")?.href.split("/tx/")[1])]);
  if (gas) E.recordGas = Number(BigInt(gas.gasUsed));
  const sentBefore = await page.evaluate(() => window.__sent ?? 0);
  await page.click("[data-testid=record-btn]");
  const st2 = await statusOf(page, /less than 10 minutes|Recorded/);
  ok("a second reading inside 10 minutes is refused before the wallet opens", (await page.evaluate(() => window.__sent ?? 0)) === sentBefore && /less than 10 minutes/.test(st2 ?? ""), st2 ?? "");
  const chip = page.locator("[data-testid=account-chip]").first();
  ok("navbar shows the address chip", await chip.isVisible().catch(() => false));
  await chip.click();
  ok("account menu opens", await page.locator("[data-testid=account-menu]").waitFor({ state: "visible", timeout: 5000 }).then(() => true, () => false));
  await page.locator("[data-testid=account-disconnect]").click();
  ok("disconnect returns the Connect button", await page.locator("[data-testid=nav-connect]").first().isVisible().catch(() => false));
  await ctx.close();
}

// 3. v2 pair: the first record stores the checkpoint only; after the window (anvil time travel) a reading is written.
if (!CLIP_ONLY) {
  const { ctx, page } = await actor();
  await page.goto(`${BASE}/pool/${E.v2Pair}`, { waitUntil: "networkidle" });
  await page.click("[data-testid=dry-btn]");
  ok("v2 dry run says checkpoint only", /checkpoint only/.test((await statusOf(page, /Would/)) ?? ""));
  await page.click("[data-testid=record-btn]");
  await page.locator('[data-testid="wallet-io.metamask"]').click();
  await page.waitForFunction(() => !document.querySelector("[role=dialog]"), null, { timeout: 20000 });
  await page.click("[data-testid=record-btn]");
  ok("v2 checkpoint transaction mined", /Recorded in block/.test((await statusOf(page, /Recorded|failed|refus/)) ?? ""));
  await rpc("evm_increaseTime", [960]);
  await rpc("evm_mine");
  await page.click("[data-testid=dry-btn]");
  ok("after 16 minutes a v2 reading would be written", /a reading of \$/.test((await statusOf(page, /Would/)) ?? ""), await page.locator("[data-testid=record-status]").textContent());
  await ctx.close();
}

// 4. The site reads the new readings back: board "last reading", /evidence count, home one-click compares with chain.
if (!CLIP_ONLY) {
  const { ctx, page } = await actor(1280, false);
  let readings = null;
  for (let i = 0; i < 6 && !(readings?.list?.length >= 1); i++) {
    readings = await (await fetch(`${BASE}/api/readings`)).json();
    if (!(readings?.list?.length >= 1)) await new Promise((r) => setTimeout(r, 6000));
  }
  ok("/api/readings returns the reading", readings?.list?.length >= 1, `${readings?.list?.length} readings`);
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.click("[data-testid=pegnow-btn]");
  await page.waitForSelector("[data-testid=pegnow-result]", { timeout: 60000 });
  ok("one-click check compares with the last on-chain reading", /last on-chain reading \$/.test((await page.locator("[data-testid=pegnow-row]").first().textContent()) ?? ""));
  await ctx.close();
}

// 5. No sideways scroll and the header fits at 360-1440, before and after connect; no clipped text in the result card.
for (const w of [360, 390, 768, 1024, 1280, 1440]) {
  const { ctx, page } = await actor(w);
  for (const path of ["/", "/board", `/pool/${E.v3Pool}`, `/pool/${E.v4Pool}`, "/pools", "/method", "/evidence", "/token", "/roadmap"]) {
    await page.goto(BASE + path, { waitUntil: "domcontentloaded" });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (over > 0) ok(`no sideways scroll ${path} @${w}`, false, `${over}px`);
  }
  const headerOver = await page.evaluate(() => {
    const h = document.querySelector("header");
    return h ? h.scrollWidth - h.clientWidth : 0;
  });
  ok(`header fits @${w}`, headerOver <= 0, `${headerOver}px`);
  if (!CLIP_ONLY && (w === 360 || w === 1440)) {
    await page.goto(BASE + "/", { waitUntil: "networkidle" });
    await page.locator("[data-testid=nav-connect]").first().click();
    await page.locator('[data-testid="wallet-io.metamask"]').click();
    await page.waitForSelector("[data-testid=account-chip]", { timeout: 20000 });
    const after = await page.evaluate(() => {
      const h = document.querySelector("header");
      return Math.max(h ? h.scrollWidth - h.clientWidth : 0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
    });
    ok(`header fits after connect @${w}`, after <= 0, `${after}px`);
  }
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.click("[data-testid=pegnow-btn]");
  await page.waitForSelector("[data-testid=pegnow-result]", { timeout: 60000 });
  const clip = await clippedText(page, "[data-testid=pegnow-result], header");
  ok(`no clipped text in the one-click result and header @${w}`, clip.length === 0, clip.join(" | "));
  await ctx.close();
}

if (E.recordGas) console.log(`record(v3) gas on the fork: ${E.recordGas}`);
await browser.close();
if (!CLIP_ONLY) await rpc("evm_revert", [snapshot]);
const fails = results.filter((r) => r[0] === "FAIL").length;
console.log(`\n${results.length - fails} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
