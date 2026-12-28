// The agents page as a visitor sees it. No network: the AI router, the data servers and the trust service are faked;
// Sponsor Scout's files are served from this repository under their real address, so it is a different origin.
//   sample question -> permission + trust card for the partner site -> its agents join the map -> answer
//   saved run plays back without any AI call; on a phone the agents panel is a sheet (panel.e2e.mjs tests it closely)
//   node agents/test/page.e2e.mjs [http://127.0.0.1:8099/agents/]   (serve the repo root first)
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.argv[2] || "http://127.0.0.1:8099/agents/";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FN = "https://oedcwgsglchkxabybxqu.supabase.co/functions/v1/";
const PEER = "https://neohxy.github.io/industrybridge-prototype/";
// the Sponsor Scout lives on another website and brings the address of its own search, which need not be our backend
const SCOUT_FN = JSON.parse(fs.readFileSync(path.join(ROOT, "peers/sponsor-scout/agent-manifest.json"), "utf8")).allowed_peers[0] + "/functions/v1/";
const ASK = "Who could sponsor an AI hackathon in Johor Bahru for 150 students?";
const SHOTS = process.env.SHOTS || "";
const fails = [];
const ok = (c, what) => { console.log(`${c ? "PASS" : "FAIL"} ${what}`); if (!c) fails.push(what); };
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
const sse = (chunks) => chunks.map((c) => `data: ${JSON.stringify({ model: "openai/gpt-oss-120b", ...c })}\n\n`).join("") + "data: [DONE]\n\n";
const text = (t) => sse([{ choices: [{ index: 0, delta: { role: "assistant", content: t } }] }, { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }]);
const call = (name, args) => sse([{ choices: [{ index: 0, delta: { role: "assistant", tool_calls: [{ index: 0, id: "c_" + name, type: "function", function: { name, arguments: JSON.stringify(args) } }] } }] },
  { choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] }]);

const browser = await chromium.launch();
async function open(viewport, url = BASE, busyOnce = false) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: SHOTS ? 2 : 1 });
  const seen = { ai: 0, peer: [], errors: [] };
  page.on("pageerror", (e) => seen.errors.push(String(e)));
  await page.route((u) => u.href.startsWith(FN) || u.href.startsWith(SCOUT_FN), async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const body = JSON.parse(req.postData() || "{}"), server = new URL(req.url()).pathname.split("/")[3];
    await new Promise((r) => setTimeout(r, 250));
    if (server === "agent-llm") {
      seen.ai++;
      // the first call finds the shared models busy, as happens when two people ask at once
      if (busyOnce && seen.ai === 1) return route.fulfill({ status: 503, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ error: { message: "The agent models are busy right now.", type: "unavailable" } }) });
      const sys = body.messages.filter((m) => m.role === "system").map((m) => String(m.content)).join("\n");
      const called = (n) => body.messages.some((m) => (m.tool_calls || []).some((c) => c.function.name === n));
      const out = sys.includes("IndustryBridge concierge")
        ? called("sponsors") ? text("**Likely sponsors for a fintech hackathon in Penang**\n\n1. **Bank Contoh** · fit 88. Sponsored *Penang FinHack 2025*.\n2. **PayDemo** · fit 74. Sponsored *Campus Pay Challenge 2024*.\n\nNobody was contacted. You decide who to write to.") : call("sponsors", { topic: "Fintech hackathon", place: "Penang", people: 150 })
        : called("mcp_search_library") ? text("Bank Contoh 88, PayDemo 74") : call("mcp_search_library", { query: "fintech Penang" });
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: out });
    }
    const reply = (result) => route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: body.id, result }) });
    if (body.method === "notifications/initialized") return route.fulfill({ status: 202, headers: cors, body: "" });
    if (body.method === "initialize") return reply({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: server, version: "test" } });
    if (body.method === "tools/list") return reply({ tools: ["search_programs", "get_program", "search_library"].map((n) => ({ name: n, description: n, inputSchema: { type: "object", properties: { query: { type: "string" } } } })) });
    const result = server === "ib-trust"
      ? { verdict: "green", origin: "https://neohxy.github.io", network: "sponsor_scout", checks: { https: true, origin_allowed: true, reachable: true, valid: true, digest_match: true, first_seen: false, pinned_at: "2026-12-17T00:00:00Z", history: { red_checks: 0 } }, reasons: ["Same files as pinned by the IndustryBridge team (2026-12-17)."], sri: Object.fromEntries([["manifest", "agent-manifest.json"], ["network", "sponsor_scout.network.json"]].map(([k, f]) => [k, "sha256-" + createHash("sha256").update(fs.readFileSync(path.join(ROOT, "peers/sponsor-scout", f))).digest("base64")])),
          note: "This card shows only what IndustryBridge can check. It does not prove the agent is honest." }
      : { hits: [{ name: "Penang FinHack 2025", sponsors: ["Bank Contoh"] }] };
    reply({ content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: { result }, isError: false });
  });
  await page.route(PEER + "**", (route) => {
    const file = route.request().url().slice(PEER.length).split(/[?#]/)[0];
    seen.peer.push(file);
    const p = path.join(ROOT, file);
    fs.existsSync(p) && fs.statSync(p).isFile() ? route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: fs.readFileSync(p) }) : route.fulfill({ status: 404, headers: cors, body: "" });
  });
  await page.goto(url);
  await page.waitForSelector("#ns-input", { timeout: 30000 });
  await page.waitForFunction(() => window.__ib, null, { timeout: 15000 });
  return { page, seen };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const nodeClass = (page, name) => page.locator(".am-node", { hasText: name }).first().getAttribute("class");

{ // desktop: a sample question that needs the partner website
  const { page, seen } = await open({ width: 1366, height: 860 }, BASE, true);
  await shot(page, "1-start");
  ok(await page.locator(".ib-ask").count() === 3, "three sample questions on the first screen");
  ok(await page.locator("#ib-cafe").isVisible(), "a large screen opens in the café");
  await page.locator(".ib-view button", { hasText: "Simple" }).click();
  await page.locator(".ib-more > summary").click();
  ok(!(await page.locator("#ib-cafe").isVisible()) && await page.locator("#ib-map").isVisible(), "the simple view shows the chat, and the panel has the map");
  ok(await page.locator(".am-node").count() === 8 && !/object Object|undefined/.test(await page.locator("#ib-map").innerText()), "the map shows 4 agents, 2 data services and the two partners, all with names");
  await page.locator(".ib-ask", { hasText: "sponsor" }).click();
  await page.waitForFunction(() => /The AI is busy. Trying again/.test(document.querySelector("#ib-panel")?.innerText || ""), null, { timeout: 8000 });
  ok(true, "a busy AI service is explained, and the page tries again by itself");
  await page.waitForSelector(".ns-consent .ib-trust", { timeout: 30000 });
  const prompt = await page.locator(".ns-consent").last().innerText();
  ok(/Let Sponsor Scout in\? It is an agent on another website/.test(prompt) && /Trust card/.test(prompt), "the page asks before it contacts the partner, with its trust card");
  ok(seen.peer.length === 0, "nothing was fetched from the partner before the answer");
  ok(/wait/.test(await nodeClass(page, "Sponsor Scout")), "the map shows that the partner waits for permission");
  await shot(page, "2-permission");
  await page.locator(".ns-consent button[data-d='allow']").last().click();
  const t0 = Date.now();
  while (Date.now() - t0 < 30000) {
    const b = page.locator(".ns-consent-actions button[data-d='always']").first();
    if (await b.count()) { ok(/read-only/.test(await page.locator(".ns-consent").last().innerText()), "the data search prompt says what it is for"); await b.click(); }
    if (!(await page.locator(".ns-inputbar[data-turn-active='true']").count())) break;
    await page.waitForTimeout(150);
  }
  const answer = await page.locator(".ns-msg.bot").last().innerText();
  ok(/Bank Contoh/.test(answer), "the answer names the sponsors from the partner");
  ok(seen.peer.some((f) => f.endsWith("sponsor_scout.network.json")), "the partner's files came from its own address");
  ok(/done/.test(await nodeClass(page, "Sponsor Scout")) && await page.locator(".am-node", { hasText: "Sponsor Ranker" }).count() === 1, "the partner's own agent joined the map");
  ok(await page.locator(".ap-steps .done").count() >= 5, "the steps are listed in plain words");
  await shot(page, "3-answer");
  await page.locator(".am-node", { hasText: "Matchmaker" }).click();
  ok(/search_experts/.test(await page.locator(".am-info").innerText()), "clicking an agent shows its published instructions");
  await page.locator("#ns-newchat").click();
  ok(await page.locator(".ib-welcome").isVisible(), "New chat brings the first screen back");
  ok(seen.errors.length === 0, `no page errors ${seen.errors.join(" | ")}`);
  await page.close();
}
if (fs.existsSync(path.join(ROOT, "agents/examples/index.json"))) { // saved runs
  const list = JSON.parse(fs.readFileSync(path.join(ROOT, "agents/examples/index.json")));
  for (const s of list) {
    const { page, seen } = await open({ width: 1366, height: 860 }, BASE + "?replay=" + s.id);
    await page.waitForFunction(() => document.querySelectorAll(".ns-msg.bot[data-replay]:not(.ns-turn-status)").length === 1, null, { timeout: 40000 });
    ok(seen.ai === 0 && /Saved run from/.test(await page.locator(".ib-recorded").innerText()), `saved run "${s.id}" plays back, says so, and calls no AI`);
    await shot(page, "4-saved-" + s.id);
    await page.close();
  }
}
{ // a saved run and the visitor's own hands: a quick second click, New chat while it loads, a question right after it, Enter in a Chinese keyboard
  const { page, seen } = await open({ width: 1366, height: 860 });
  const board = () => page.locator(".ns-msg.user").count(), first = page.locator(".ib-replays button").first();
  await page.evaluate(() => { const b = document.querySelector(".ib-replays button"); b.click(); b.click(); });
  await page.waitForSelector("[data-replay]"); await page.waitForTimeout(400);
  ok(await board() === 1, "two quick clicks play a saved run once", await board());
  await page.locator("#ns-newchat").click(); await page.waitForTimeout(1200);
  ok(await board() === 0, "New chat ends it for good");
  await page.route("**/examples/*.json", async (r) => { await new Promise((go) => setTimeout(go, 500)); r.continue(); });
  await first.click(); await page.waitForTimeout(100); await page.evaluate(() => document.querySelector("#ns-newchat").click()); await page.waitForTimeout(1200);
  ok(await board() === 0, "New chat while a saved run loads: it does not start any more");
  await first.click(); await page.waitForSelector("[data-replay]"); await page.waitForTimeout(900);
  await page.fill("#ns-input", ASK);
  await page.evaluate(() => document.querySelector("#ns-input").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true })));
  await page.waitForTimeout(200);
  ok(seen.ai === 0 && await page.inputValue("#ns-input") === ASK, "Enter that picks a word in a Chinese keyboard sends nothing");
  await page.press("#ns-input", "Enter");
  const card = page.locator("#ib-gate .ns-consent-actions button[data-d='allow']");
  await card.waitFor({ timeout: 20000 });
  ok(await page.locator("[data-replay]").count() === 0 && await board() === 1, "an own question takes the place of the saved run");
  ok(/waiting for you/.test(await page.locator("#ib-side-open").innerText()), "and the café and the panel show the new run", await page.locator("#ib-side-open").innerText());
  await page.fill("#ns-input", "It is in March"); await page.click("#ns-send"); await page.waitForTimeout(300);
  ok(await card.count() === 1, "a second message leaves the open question to the visitor where it is");
  ok(seen.errors.length === 0, `no page errors ${seen.errors.join(" | ")}`);
  await page.close();
}
{ // phone
  const { page, seen } = await open({ width: 390, height: 844 });
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), "nothing scrolls sideways on a phone");
  await shot(page, "5-phone");
  await page.locator("#ib-side-open").click();
  ok(await page.locator("#ib-panel").isVisible(), "the bar opens the agents panel");
  await shot(page, "6-phone-map");
  ok(seen.errors.length === 0, "no page errors on a phone");
  await page.close();
}
await browser.close();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
