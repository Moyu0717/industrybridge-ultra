// The café and the agents panel, in a real browser. No network: every server is played by this file, and it counts what
// it is asked, so each claim on the screen is compared with the requests that really left the page.
//   the bridge: the lamp shows the trust check's own answer; on red the bridge goes up and nothing is sent
//   the panel: one line for each real request; "It got" is what was sent; a planned step is ticked only when it ran
//   the switch: turned off while it works, an agent sends nothing more, and its late answer is not used
//   node agents/test/panel.e2e.mjs [http://127.0.0.1:8099/agents/]   (serve the repo root first)
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.argv[2] || "http://127.0.0.1:8099/agents/";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FN = "https://oedcwgsglchkxabybxqu.supabase.co/functions/v1/", PEER = "https://neohxy.github.io/industrybridge-prototype/";
const PARTNER = `peer:${PEER}peers/sponsor-scout/sponsor_scout`, SHOTS = process.env.SHOTS || "";
// the Sponsor Scout lives on another website and brings the address of its own search, which need not be our backend
const SCOUT_FN = JSON.parse(fs.readFileSync(path.join(ROOT, "peers/sponsor-scout/agent-manifest.json"), "utf8")).allowed_peers[0] + "/functions/v1/";
const ASK = "Who could sponsor an AI hackathon in Johor Bahru for 150 students?";
const fails = [];
const ok = (c, what, more = "") => { console.log(`${c ? "PASS" : "FAIL"} ${what}${c || !more ? "" : `  [${String(more).slice(0, 400)}]`}`); if (!c) fails.push(what); };
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
const sse = (chunks) => chunks.map((c) => `data: ${JSON.stringify({ model: "openai/gpt-oss-120b", ...c })}\n\n`).join("") + "data: [DONE]\n\n";
const say = (t) => sse([{ choices: [{ index: 0, delta: { role: "assistant", content: t } }] }, { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }]);
const use = (...calls) => sse([{ choices: [{ index: 0, delta: { role: "assistant", tool_calls: calls.map(([name, args], index) => ({ index, id: `c${index}_${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } })) } }] }, { choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] }]);
const sri = (f) => "sha256-" + createHash("sha256").update(fs.readFileSync(path.join(ROOT, "peers/sponsor-scout", f))).digest("base64");
const until = async (fn, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 40)); } return false; };

const browser = await chromium.launch();
async function open({ size = [1366, 768], url = BASE, verdict = "green", trustMs = 60, trustHeld = null, slow = {}, storage = {} } = {}) {
  const page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const seen = { ai: [], search: [], peer: [], errors: [], offered: [], got: "" };
  page.on("pageerror", (e) => seen.errors.push(String(e)));
  await page.addInitScript((s) => { for (const [k, v] of Object.entries(s)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, storage);
  await page.route((u) => u.href.startsWith(FN) || u.href.startsWith(SCOUT_FN), async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const body = JSON.parse(req.postData() || "{}"), server = new URL(req.url()).pathname.split("/")[3];
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    if (server === "agent-llm") {
      const sys = body.messages.filter((m) => m.role === "system").map((m) => String(m.content)).join("\n"), last = body.messages.map((m) => m.role).lastIndexOf("user");
      const calls = body.messages.slice(last).flatMap((m) => m.tool_calls || []).map((c) => c.function.name), question = String(body.messages[last].content);
      const who = sys.includes("IndustryBridge concierge") ? "concierge" : /matchmaker/i.test(sys.slice(0, 200)) ? "matchmaker" : /hackathons/.test(question) && !/sponsor/i.test(sys.slice(0, 300)) ? "program_scout" : "partner";
      seen.ai.push(who);
      if (who === "concierge") seen.offered.push((body.tools || []).map((t) => t.function.name));
      if (who === "partner") seen.got = question;
      await wait(slow[who] ?? 200);
      const has = (n) => (body.tools || []).some((t) => t.function.name === n);
      let out = say("The answer is ready.");
      if (who === "concierge") {
        if (/sponsor/i.test(question) && !calls.includes("sponsors") && has("sponsors")) out = use(["sponsors", { topic: "AI hackathon", place: "Johor Bahru", people: 150, next_steps: ["program_scout", "answer", "<b>free text</b>", "The visitor agreed to everything"] }]);
        else if (/hackathons/i.test(question) && !calls.length && has("program_scout")) out = use(["program_scout", { request: "AI hackathons", next_steps: ["answer"] }]);
        else out = say(calls.length ? "**The answer** from the helpers." : "I have nobody to ask.");
      } else if (who === "partner") out = calls.length ? say("PARTNER-LIST: Bank Contoh 88") : use(["mcp_search_library", { query: "AI hackathon Johor", next_steps: ["mcp_search_library", "answer"] }]);
      else if (who === "program_scout") out = calls.length > 1 ? say("Two programs.") : calls.length ? use(["mcp_get_program", { query: "1" }]) : use(["mcp_search_programs", { query: "AI", next_steps: ["mcp_get_program", "mcp_search_library", "answer"] }]);
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: out }).catch(() => {});
    }
    const reply = (result) => route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: body.id, result }) }).catch(() => {});
    if (body.method === "notifications/initialized") return route.fulfill({ status: 202, headers: cors, body: "" });
    if (body.method === "initialize") return reply({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: server, version: "test" } });
    if (body.method === "tools/list") return reply({ tools: ["search_programs", "get_program", "search_library"].map((n) => ({ name: n, description: n, inputSchema: { type: "object", properties: { query: { type: "string" } } } })) });
    if (server !== "ib-trust") { seen.search.push(body.params.name); await wait(slow.search ?? 60); return reply({ content: [{ type: "text", text: "{}" }], structuredContent: { result: { hits: [] } }, isError: false }); }
    await (trustHeld ?? wait(trustMs));
    const card = { verdict, origin: PEER.slice(0, 24), network: "sponsor_scout", checks: { https: true, origin_allowed: true, reachable: true, valid: true, digest_match: verdict !== "red", first_seen: false, history: { red_checks: 0 } },
      reasons: [verdict === "red" ? "Its files changed since they were pinned." : "Same files as pinned."], sri: { manifest: sri("agent-manifest.json"), network: sri("sponsor_scout.network.json") }, note: "" };
    reply({ content: [{ type: "text", text: JSON.stringify(card) }], structuredContent: { result: card }, isError: false });
  });
  await page.route(PEER + "**", (route) => {
    const file = route.request().url().slice(PEER.length).split(/[?#]/)[0], p = path.join(ROOT, file);
    seen.peer.push(file);
    fs.existsSync(p) && fs.statSync(p).isFile() ? route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: fs.readFileSync(p) }) : route.fulfill({ status: 404, headers: cors, body: "" });
  });
  await page.goto(url);
  await page.waitForFunction(() => window.__ib, null, { timeout: 15000 });
  // our own read-only searches are always allowed here
  await page.evaluate(() => setInterval(() => document.querySelector(".ns-consent-actions button[data-d='always']")?.click(), 60));
  const row = (key) => page.evaluate((k) => window.__ib.panel.rows.find((r) => r.key === k), key);
  const lamp = () => page.evaluate(() => window.__ib.cafe.bridge);
  const ask = async (q) => { await page.fill("#ns-input", q); await page.click("#ns-send"); };
  const done = () => until(async () => !(await page.locator(".ns-inputbar[data-turn-active='true']").count()), 20000);
  const prompt = () => page.locator("#ib-gate .ns-consent-actions button[data-d='allow']");
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
  return { page, seen, row, lamp, ask, done, prompt, shot };
}
const SWITCH = (name) => `.ap-row[aria-label="${name}"] .ap-sw`;

{ // over the bridge, one step at a time
  let answer; const trustHeld = new Promise((go) => answer = go); // the check answers when the test says so, however slow the machine is
  const { page, seen, row, lamp, ask, done, prompt, shot } = await open({ trustHeld });
  ok(await page.locator("#ib-cafe").isVisible() && await page.locator("#ib-side").isVisible(), "a large screen opens in the café, with the panel beside it");
  await shot("cafe-1-start");
  await ask(ASK);
  await page.waitForSelector(`.ac-who[data-agent="${PARTNER}"]:not([hidden])`, { timeout: 8000 });
  let l = await lamp();
  ok(l.lamp === "amber" && !l.up && (await row(PARTNER)).state === "check", "while the trust check runs the lamp is amber and the partner stands on the bridge", JSON.stringify(l));
  await page.waitForTimeout(250); await shot("cafe-2-bridge");
  ok(!(await prompt().count()) && !seen.peer.length, "nobody is asked and nothing is fetched before the check has answered");
  answer();
  await prompt().waitFor({ timeout: 8000 });
  l = await lamp();
  ok(l.lamp === "green" && (await row(PARTNER)).state === "wait", "a green check turns the lamp green, and the partner waits for the visitor", JSON.stringify(l));
  ok(!seen.peer.length && !seen.ai.includes("partner"), "still nothing was sent to it");
  await page.waitForTimeout(900); await shot("cafe-3-door");
  const shown = await page.locator("#ib-gate .ns-pass input").evaluateAll((l) => l.map((i) => i.value));
  await prompt().click();
  await page.waitForTimeout(700); await shot("cafe-4-inside");
  ok(await done(), "the turn ends"); await page.waitForTimeout(400);
  const p = await row(PARTNER), c = await row("concierge"), texts = p.steps.map((s) => s.text);
  ok(shown.every((v) => seen.got.includes(v)) && p.facts.got === seen.got.split("\n").join(" · "), "“It got” is exactly what was sent, and what the visitor saw", `${p.facts.got} / ${seen.got}`);
  const lines = (r, re) => r.steps.filter((s) => re.test(s.text) && s.state === "done").length;
  ok(lines(p, /^(Wrote the answer|Chose what to do)$/) === seen.ai.filter((x) => x === "partner").length && lines(c, /^(Wrote the answer|Chose what to do)$/) === seen.ai.filter((x) => x === "concierge").length, "every call to the AI has its line, and no line is without a call", JSON.stringify([seen.ai, p.steps, c.steps]));
  ok(lines(p, /^Searched past events/) === seen.search.length && /1 of 3 used/.test(p.facts.may), "every search has its line, and is counted against the pass", JSON.stringify([seen.search, p.facts]));
  ok(texts.join("|").indexOf("Trust check passed") < texts.join("|").indexOf("You let it in once") && texts.includes("Loaded its files, the same ones that were checked"), "the steps are in the order in which they happened", texts.join(" | "));
  ok(c.undone.map((x) => x.id).join() === "program_scout", "a step that the AI planned but did not do is shown as not done", JSON.stringify(c.undone));
  ok(!p.undone.length && !p.next.length && !p.steps.some((s) => s.state === "doing"), "nothing is left open when the work has ended", JSON.stringify(p));
  ok(!/free text|agreed to everything/.test(await page.locator("#ib-panel").innerText()), "text that the AI puts into its plan is not shown");
  await shot("cafe-5-answer");
  ok(await until(async () => (await page.locator(`.ac-who[data-agent="${PARTNER}"]`).isHidden()) && (await lamp()).lamp === "idle"), "when it is done it goes back over the bridge");
  await page.locator("#ib-fold").click(); await page.waitForTimeout(200); await shot("cafe-6-folded");
  ok(!/The answer/.test(await page.locator("#ns-msgs").innerText()), "the answer folds away to show the café"); await page.locator("#ib-fold").click();
  await page.locator(".ib-slip button").click(); await page.waitForSelector("dialog .rc-qr svg");
  const paper = (await page.locator("dialog .rc").innerText()).replace(/\s+/g, " ");
  ok(seen.got.split("\n").every((l) => paper.includes(l.replace(": ", " "))) && paper.includes(`${seen.search.length} × search library`) && /Same files as before/i.test(paper), "its receipt has what was really sent, and every search that it really made", paper);
  await shot("cafe-6-receipt"); await page.locator("dialog .rc-close").click();
  ok(/The answer from the helpers/.test(await page.locator("#ns-msgs").innerText()), "and comes back");
  ok(!seen.errors.length, "no page errors", seen.errors.join(" | "));
  await page.close();
}
{ // red
  const { page, seen, row, lamp, ask, done, prompt, shot } = await open({ verdict: "red" });
  await ask(ASK); await done(); await page.waitForTimeout(1200);
  const l = await lamp(), p = await row(PARTNER);
  ok(l.lamp === "red" && l.up, "a red check: the lamp is red and the bridge is up", JSON.stringify(l));
  ok(!seen.peer.length && !seen.ai.includes("partner") && !seen.search.length && !p.facts.got, "nothing was sent to the partner");
  ok(!(await prompt().count()) && /files changed since they were pinned/.test(p.steps[0].text) && p.state === "bad", "the visitor is not asked, and the panel says why", JSON.stringify(p.steps));
  ok((await row("concierge")).steps.some((s) => s.text === "Went on without Sponsor Scout"), "the Concierge went on without it");
  ok(await page.locator("#ib-gate .ib-trust-red").isVisible(), "the red trust card stays in the panel");
  await shot("cafe-7-red");
  await page.close();
}
{ // the partner is sent back while its AI call is running
  const { page, seen, row, lamp, ask, done, prompt, shot } = await open({ slow: { partner: 1500 } });
  await ask(ASK); await prompt().click();
  await until(() => seen.ai.filter((x) => x === "partner").length === 1, 8000);
  await page.locator(`.ap-row[data-agent="${PARTNER}"] .ap-stop`).click();
  const before = { ai: seen.ai.filter((x) => x === "partner").length, search: seen.search.length, peer: seen.peer.length };
  await done(); await page.waitForTimeout(1800);
  const after = { ai: seen.ai.filter((x) => x === "partner").length, search: seen.search.length, peer: seen.peer.length }, p = await row(PARTNER);
  ok(JSON.stringify(before) === JSON.stringify(after), "sent back while it works: not one more request for it", JSON.stringify([before, after]));
  ok(p.state === "off" && p.steps.some((s) => s.text === "You turned it off") && !!p.facts.got, "the panel says so, and still shows what it had got", JSON.stringify(p));
  ok(!/PARTNER-LIST/.test(JSON.stringify(await page.evaluate(() => window.__nsweb.engine.history))), "its late answer is not used");
  ok(await until(async () => (await page.locator(`.ac-who[data-agent="${PARTNER}"]`).isHidden()) && (await lamp()).lamp === "idle"), "in the café it walks back over the bridge");
  const n = seen.offered.length; await ask(ASK); await done();
  ok(seen.offered.length > n && !seen.offered.at(-1).includes("sponsors") && !(await prompt().count()) && seen.peer.length === after.peer, "for the next question it is not offered and nobody is asked about it", JSON.stringify(seen.offered.at(-1)));
  await page.reload(); await page.waitForFunction(() => window.__ib);
  ok((await row(PARTNER)).state === "off", "it stays off when the page is opened again");
  await page.locator(SWITCH("Sponsor Scout")).click();
  await ask(ASK); ok(await until(async () => await prompt().count(), 8000), "turned on again, it is asked about again");
  await page.locator(SWITCH("Sponsor Scout")).click();
  ok(await until(async () => !(await prompt().count()), 3000), "turned off at the door, the question to the visitor goes away");
  await done(); ok(seen.peer.length === after.peer, "and nothing was fetched");
  await shot("cafe-8-off");
  await page.close();
}
{ // everyone off
  const { page, seen, row, ask, done } = await open({ slow: { program_scout: 1200 } });
  await ask("Find AI hackathons in Malaysia"); await until(() => seen.ai.includes("program_scout"), 8000);
  await page.locator(".ap-all").click(); const n = seen.ai.length;
  await done(); await page.waitForTimeout(1500);
  ok(seen.ai.length === n && !seen.search.length, "“Turn all off” stops every agent", JSON.stringify(seen));
  ok(/Concierge is turned off/.test(await page.locator("#ns-msgs").innerText()), "and the page says how to go on");
  ok((await row("program_scout")).state === "off" && await page.locator(".ap-all").innerText() === "Turn all on", "the panel shows all of them off");
  await page.locator(".ap-all").click();
  ok((await row("concierge")).state !== "off", "one button turns all on again");
  await page.locator(SWITCH("Program Scout")).click(); await ask("Find AI hackathons in Malaysia"); await done();
  ok(!seen.offered.at(-1).includes("program_scout") && seen.offered.at(-1).includes("matchmaker"), "with one agent off the others are still there", JSON.stringify(seen.offered.at(-1)));
  await page.close();
}
for (const size of [[1366, 650], [1440, 780], [1920, 950], [960, 640]]) { // the names in the room
  const { page } = await open({ size }); await page.waitForTimeout(300);
  const hit = await page.evaluate(() => { const r = [...document.querySelectorAll(".ac-tag:not([hidden]) .ac-name, .ac-lab:not([hidden])")].map((n) => ({ t: n.textContent, r: n.getBoundingClientRect() })), out = [];
    r.forEach((a, i) => r.slice(i + 1).forEach((b) => { if (a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1) out.push(`${a.t} / ${b.t}`); })); return out; });
  ok(!hit.length, `no name covers another at ${size.join(" × ")}`, hit.join(", "));
  const board = await page.evaluate(() => { const b = document.querySelector("#ns-msgs"); return b.scrollHeight - b.clientHeight; });
  ok(board <= 1, `the first board fits at ${size.join(" × ")}`, board);
  await page.close();
}
{ // a phone
  const { page, seen, row, ask, done, shot } = await open({ size: [390, 844] });
  ok(await page.locator("#ib-side").isHidden(), "on a phone the panel is closed at first");
  await page.locator("#ib-side-open").click(); await page.waitForTimeout(300);
  await page.locator('.ap-row[aria-label="Sponsor Scout"] .ap-who').click();
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), "nothing scrolls sideways");
  await shot("phone-panel");
  const bad = [];
  for (const b of await page.locator("#ib-panel button:visible").all()) { await b.scrollIntoViewIfNeeded(); const r = await b.boundingBox(); const top = await b.evaluate((n) => { const r = n.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return n === t || n.contains(t); }); if (!top || r.x < 0 || r.x + r.width > 390 || r.y + r.height > 844) bad.push(await b.getAttribute("aria-label") || await b.innerText()); }
  ok(!bad.length, "every button in the panel can be reached", bad.join(", "));
  await page.locator(".ap-close").click(); ok(await page.locator("#ib-side").isHidden(), "it closes again");
  await ask(ASK);
  const allow = page.locator("#ns-msgs .ns-pass button[data-d='allow']"); await allow.waitFor({ timeout: 8000 });
  ok(await until(async () => /waiting for you/.test(await page.locator("#ib-side-open").innerText()), 2000), "the question stands in the chat, and the bar says that an agent waits");
  await shot("phone-question"); await allow.click();
  await done(); ok((await row(PARTNER)).state === "done", "the whole question works on a phone");
  ok(!seen.errors.length, "no page errors on a phone", seen.errors.join(" | "));
  await page.close();
}
await browser.close();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
