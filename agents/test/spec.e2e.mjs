// The "Spec checks" page: all six checks pass, and a partner whose files were changed or not checked stays outside.
//   node agents/test/spec.e2e.mjs [http://127.0.0.1:8099/agents/]   (serve the repo root first)
// The free router and the trust service are played by this file; the partner is this repository's own copy of Sponsor Scout,
// served under its real address. Nothing leaves the machine.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const URL_ = process.argv[2] || "http://127.0.0.1:8099/agents/", ROOT = new URL("../../", import.meta.url);
const SB = "https://oedcwgsglchkxabybxqu.supabase.co/functions/v1/", PEER = "https://neohxy.github.io/industrybridge-prototype/", LIVE = "https://moyu0717.github.io/industrybridge-ultra/";
const fails = [];
const ok = (c, what, more = "") => { console.log(`${c ? "PASS" : "FAIL"} ${what}${c || !more ? "" : `  [${String(more).slice(0, 700)}]`}`); if (!c) fails.push(what); };
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const file = (path) => readFile(new URL(path, ROOT));
const sri = async (path) => "sha256-" + createHash("sha256").update(await file(path)).digest("base64");
const scout = { manifest: await sri("peers/sponsor-scout/agent-manifest.json"), network: await sri("peers/sponsor-scout/sponsor_scout.network.json") };

const browser = await chromium.launch();
async function run(card, press) {
  const page = await browser.newPage(), sent = [];
  page.on("pageerror", (e) => fails.push("page error: " + e));
  await page.route((u) => !u.href.startsWith(new URL("..", URL_).href), async (route) => {
    const req = route.request(), url = req.url();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    sent.push(url);
    if (url.startsWith(LIVE) || url.startsWith(PEER)) {
      const body = await file(url.replace(url.startsWith(LIVE) ? LIVE : PEER, "").split("?")[0]).catch(() => null);
      return route.fulfill(body ? { headers: { ...cors, "content-type": "application/json" }, body } : { status: 404, headers: cors });
    }
    if (url.startsWith(SB + "ib-trust")) return card ? route.fulfill({ headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, result: { structuredContent: { result: card }, content: [] } }) }) : route.abort();
    if (url.startsWith(SB + "agent-llm")) return route.fulfill({ headers: { ...cors, "content-type": "text/event-stream" }, body: `data: ${JSON.stringify({ model: "stand-in", choices: [{ index: 0, delta: { role: "assistant", content: "IndustryBridge links companies and experts." }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n` });
    return route.abort();
  });
  await page.goto(URL_ + "spec-checks.html");
  await page.click("#run-all");
  const answers = setInterval(async () => {
    for (const name of [/^Confirm/, press]) { const b = page.getByRole("button", { name }).first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); }
  }, 200);
  await page.waitForFunction(() => !document.querySelector("#run-all").disabled, null, { timeout: 60000 }).catch(() => {});
  clearInterval(answers);
  const got = await page.$$eval(".check", (l) => Object.fromEntries(l.map((s) => [s.id.slice(3), { pill: s.querySelector("[data-pill]").textContent, said: s.querySelector("[data-ev]").innerText }])));
  await page.close();
  return { got, sent, toPeer: sent.filter((u) => u.startsWith(PEER)) };
}
const good = { verdict: "green", origin: "https://neohxy.github.io", network: "sponsor_scout", reasons: ["Same files as when first seen (2026-12-25)."], checks: {}, sri: scout };

{ const { got, toPeer } = await run(good, /^Allow$/);
  for (const [id, c] of Object.entries(got)) ok(c.pill === "pass", `check "${id}" passes`, c.said);
  ok(toPeer.length >= 2, "the partner's files are loaded after the yes", toPeer.join()); }
{ const { got, toPeer } = await run(good, /^Decline$/);
  ok(got.peer.pill === "needs Allow" && !toPeer.length, "a no: nothing is loaded from the partner", got.peer.said); }
{ const { got } = await run({ ...good, sri: { ...scout, network: "sha256-" + "A".repeat(43) + "=" } }, /^Allow$/);
  ok(got.peer.pill === "fail" && /not the ones that were checked/.test(got.peer.said), "files that differ from the checked ones do not run", got.peer.said); }
{ const { got, toPeer } = await run(null, /^Allow$/);
  ok(got.peer.pill === "needs Allow" && /stays outside/.test(got.peer.said) && !toPeer.length, "without the trust service the partner stays outside", got.peer.said); }
{ const { got, toPeer } = await run({ ...good, verdict: "red", reasons: ["The network file changed."] }, /^Allow$/);
  ok(/refused/.test(got.peer.said) && !toPeer.length, "a red card: nobody is asked and nothing is loaded", got.peer.said); }

await browser.close();
console.log(fails.length ? `\n${fails.length} failed` : "\nall passed");
process.exit(fails.length ? 1 : 0);
