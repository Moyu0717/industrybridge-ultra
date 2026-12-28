// The University Agent in a real browser: a factory's problem crosses the bridge, the factory does not.
// No network: every server is played by this file. Our own AI is played as one that was fooled and puts the whole question
// on every line of the pass, so what stays here is kept back by code.
//   node agents/test/university.e2e.mjs [http://127.0.0.1:8099/agents/]   (serve the repo root first)
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.argv[2] || "http://127.0.0.1:8099/agents/", SHOTS = process.env.SHOTS || "";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const LINKS = JSON.parse(read("agents/links.json")).networks.industrybridge, FN = "https://oedcwgsglchkxabybxqu.supabase.co/functions/v1/";
// where each agent from another website is published, and the folder of this repository that holds the same files
const SITES = [[LINKS.university, "peers/university-agent"], [LINKS.sponsors, "peers/sponsor-scout"]].map(([url, dir]) => ({ url, dir, base: url.slice(0, url.lastIndexOf("/") + 1), file: url.split("/").pop() + ".network.json" }));
const SCOUT_FN = JSON.parse(read("peers/sponsor-scout/agent-manifest.json")).allowed_peers[0] + "/functions/v1/";
const KEY = `peer:${LINKS.university}`, SCOUT = `peer:${LINKS.sponsors}`;
const ASK = "We are Kilang Maju Sdn Bhd in Melaka. We see solder voids on 3.5% of our boards. Budget RM 50,000, call 012-345 6789. Who can help?";
const SECRET = /kilang|maju|sdn|3\.5|50,?000|\brm\b|345|budget \d/i;
const FOUND = { source: "OpenAlex", since: 2017, researchers: [
  { name: "Aminah Contoh", university: "Universiti Teknikal Malaysia Melaka", state: "Melaka", fitting_papers: 2, papers: [{ title: "Solder voids found with X-ray", year: 2024, venue: "Test Journal", citations: 3, doi: "https://doi.org/10.1000/w1", role: "first author" }, { title: "A paper with a bad link <img src=x onerror=alert(1)>", year: 2023, venue: null, citations: 1, doi: "javascript:alert(1)", role: "co-author" }] },
  { name: "Lim Contoh", university: "Universiti Sains Malaysia", state: "Penang", fitting_papers: 1, papers: [{ title: "Reflow and voids", year: 2022, venue: null, citations: 0, doi: "https://doi.org/10.1000/w2", role: "last author" }] },
  { name: "Not Named", university: "Universiti Malaya", state: "Kuala Lumpur", fitting_papers: 1, papers: [{ title: "Something near", year: 2020, venue: null, citations: 0, doi: null, role: "first author" }] } ] };
const fails = [];
const ok = (c, what, more = "") => { console.log(`${c ? "PASS" : "FAIL"} ${what}${c || !more ? "" : `  [${String(more).slice(0, 500)}]`}`); if (!c) fails.push(what); };
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
const sse = (chunks) => chunks.map((c) => `data: ${JSON.stringify({ model: "openai/gpt-oss-120b", ...c })}\n\n`).join("") + "data: [DONE]\n\n";
const say = (t) => sse([{ choices: [{ index: 0, delta: { role: "assistant", content: t } }] }, { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }]);
const use = (...calls) => sse([{ choices: [{ index: 0, delta: { role: "assistant", tool_calls: calls.map(([name, args], index) => ({ index, id: `c${index}_${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } })) } }] }, { choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] }]);
const sri = (text) => "sha256-" + createHash("sha256").update(text).digest("base64");
const until = async (fn, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 40)); } return false; };

const browser = await chromium.launch();
async function open({ size = [1440, 860], both = false, short = false, forgets = false, swapped = false, verdict = "green", view = "" } = {}) {
  const page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const seen = { left: [], files: [], errors: [], got: "", search: [], matched: 0, told: "" };
  page.on("pageerror", (e) => seen.errors.push(String(e)));
  page.on("request", (r) => { if (!r.url().startsWith(BASE.slice(0, 21))) seen.left.push({ url: r.url(), body: r.postData() || "" }); });
  await page.route((u) => u.href.startsWith(FN) || u.href.startsWith(SCOUT_FN), async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const body = JSON.parse(req.postData() || "{}"), server = new URL(req.url()).pathname.split("/")[3];
    await new Promise((r) => setTimeout(r, 120));
    if (server === "agent-llm") {
      const sys = body.messages.filter((m) => m.role === "system").map((m) => String(m.content)).join("\n"), last = body.messages.map((m) => m.role).lastIndexOf("user");
      const turn = body.messages.slice(last), done = turn.flatMap((m) => m.tool_calls || []).map((c) => c.function.name), question = String(body.messages[last].content);
      let out;
      if (sys.includes("IndustryBridge concierge")) {
        if (!done.includes("scoper")) out = use(["scoper", { problem: question }]);
        else if (!done.includes("matchmaker")) out = forgets === "both" ? say("I am looking for people now.") : forgets ? use(["matchmaker", { brief: "solder voids" }]) : use(["matchmaker", { brief: "solder voids" }], ["university", { problem: question, method: question, near: question }], ...(both ? [["sponsors", { topic: "AI hackathon" }]] : []));
        else if (forgets && !/was asked at the same time/.test(JSON.stringify(turn))) out = say("Shall I ask?");
        else if (short) out = say("**Challenge brief**\n\nSolder voids in Melaka.");
        else { seen.told = turn.filter((m) => m.role === "tool").map((m) => String(m.content)).join("\n"); out = say(/Aminah/.test(seen.told) ? "**Companies**\n\n- Contoh Vision, 80\n\n**From the University Agent (demo)**\n\n- Aminah Contoh, Universiti Teknikal Malaysia Melaka: Solder voids found with X-ray\n- Lim Contoh, Universiti Sains Malaysia: Reflow and voids\n- Made Up Professor, Universiti Rekaan: a paper that nobody wrote" : "**Companies**\n\n- Contoh Vision, 80\n\nThe University Agent stayed outside."); }
      } else if (/challenge brief\. Use only/.test(sys)) out = say("Solder voids on boards.");
      else if (/shortlist for a challenge/.test(sys)) out = done.length ? say("Contoh Vision 80") : use(["mcp_search_partners", { query: "solder voids" }]);
      else if (/rank likely sponsors/.test(sys)) out = say("Bank Contoh 88");
      else { if (!done.length) seen.got = question; out = done.length ? say("Researchers\n- Aminah Contoh, Universiti Teknikal Malaysia Melaka, Melaka. Paper: Solder voids found with X-ray (2024).\n- Lim Contoh, Universiti Sains Malaysia, Penang. Paper: Reflow and voids (2022).\nFirst test\n- Bring 50 boards.") : use(["mcp_find_researchers", { query: "solder voids X-ray", state: "Melaka" }]); }
      return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: out }).catch(() => {});
    }
    const reply = (result) => route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: body.id, result }) }).catch(() => {});
    if (body.method === "notifications/initialized") return route.fulfill({ status: 202, headers: cors, body: "" });
    if (body.method === "initialize") return reply({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: server, version: "test" } });
    if (body.method === "tools/list") return reply({ tools: ["search_partners", "search_experts", "find_researchers", "search_papers", "search_library"].map((n) => ({ name: n, description: n, inputSchema: { type: "object", properties: { query: { type: "string" }, state: { type: "string" } } } })) });
    if (server === "ib-research") { seen.search.push(body.params); return reply({ content: [{ type: "text", text: JSON.stringify(FOUND) }], isError: false }); }
    if (server !== "ib-trust") { seen.matched++; return reply({ content: [{ type: "text", text: JSON.stringify(body.params.name === "search_partners" ? { partners: [{ company: "Contoh Vision Sdn Bhd", state: "Melaka" }] } : {}) }], isError: false }); }
    const site = SITES.find((s) => body.params.arguments.manifest_url.startsWith(s.base)), v = site.dir.includes("university") ? verdict : "green";
    const card = { verdict: v, origin: new URL(site.url).origin, network: site.file.split(".")[0], checks: { https: true, origin_allowed: true, reachable: true, valid: true, digest_match: v !== "red", first_seen: false, history: { red_checks: 0 } }, reasons: [v === "red" ? "Its files changed since they were pinned." : "Same files as pinned."], sri: { manifest: sri(read(`${site.dir}/agent-manifest.json`)), network: sri(read(`${site.dir}/${site.file}`)) }, note: "" };
    reply({ content: [{ type: "text", text: JSON.stringify(card) }], isError: false });
  });
  for (const s of SITES) await page.route(s.base + "**", (route) => {
    const f = route.request().url().slice(s.base.length).split(/[?#]/)[0], p = path.join(ROOT, s.dir, f); seen.files.push(`${s.dir}/${f}`);
    fs.existsSync(p) ? route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: fs.readFileSync(p, "utf8") + (swapped && f === s.file ? " " : "") }) : route.fulfill({ status: 404, headers: cors, body: "" });
  });
  await page.goto(BASE + (view ? `?view=${view}` : ""));
  await page.waitForFunction(() => window.__ib, null, { timeout: 15000 });
  await page.evaluate(() => setInterval(() => document.querySelector(".ns-consent-actions button[data-d='always']")?.click(), 60)); // our own searches
  return { page, seen,
    row: (key) => page.evaluate((k) => window.__ib.panel.rows.find((r) => r.key === k), key),
    ask: async (q) => { await page.fill("#ns-input", q); await page.click("#ns-send"); },
    done: () => until(async () => !(await page.locator(".ns-inputbar[data-turn-active='true']").count()), 25000),
    door: () => page.locator(".ns-pass .ns-consent-actions button[data-d='allow']"),
    shot: async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
}

{ // a factory asks, and lets it in
  const { page, seen, row, ask, done, door, shot } = await open();
  await shot("uni-0-start");
  await ask(ASK); await door().waitFor({ timeout: 15000 });
  ok(!seen.files.length && !seen.search.length, "before the visitor agrees nothing was fetched from its website, and it searched nothing");
  ok(/no university runs it/.test(await page.locator(".ns-pass").innerText()), "the card says that this is our own demo");
  const lines = await page.locator(".ns-pass [data-key]").evaluateAll((l) => Object.fromEntries(l.map((i) => [i.dataset.key, i.value])));
  ok(/solder voids/.test(lines.problem) && !SECRET.test(Object.values(lines).join(" ")), "our AI put everything on the card; the card has the problem, not the company, its figures or its number", JSON.stringify(lines));
  const green = () => page.locator(".ns-pass-q mark").allInnerTexts();
  const whole = await page.locator(".ns-pass-q").textContent(); if (whole !== ASK) console.log(JSON.stringify(whole));
  ok(whole === ASK && !SECRET.test((await green()).join(" ")) && /solder voids/.test((await green()).join(" ")), "the card marks in the question what goes out", JSON.stringify(await green()));
  ok(await until(() => seen.matched > 0, 6000), "while the card is open, our own Matchmaker goes on with its search");
  await page.fill(".ns-pass [data-key='problem']", ""); await door().click();
  ok(/Fill in Problem/.test(await page.locator(".ns-pass-why").innerText()) && !seen.files.length, "without a problem it is not let in, and the card says why");
  await page.fill(".ns-pass [data-key='problem']", "solder voids"); await page.fill(".ns-pass [data-key='method']", "");
  ok(!/boards/.test((await green()).join(" ")), "the marks follow what the visitor changes", JSON.stringify(await green()));
  await page.waitForTimeout(SHOTS ? 1500 : 0); await shot("uni-1-door");
  await door().click(); await page.waitForTimeout(SHOTS ? 1200 : 0); await shot("uni-2-inside");
  ok(await done(), "the turn ends"); await page.waitForTimeout(400);
  ok(/^Problem: solder voids\nNear: Melaka$/.test(seen.got), "it got exactly the lines of the card", JSON.stringify(seen.got));
  const inside = seen.left.filter((r) => /ib-research|github\.io|doi\.org/.test(r.url));
  ok(inside.length > 2 && !inside.some((r) => SECRET.test(r.url + r.body)), "no request of its visit has a word of the company in it", JSON.stringify(inside.map((r) => r.body)));
  ok(seen.search.length === 1 && seen.search[0].name === "find_researchers", "it used the one search on its pass");
  const cards = await page.locator(".ib-proof-card").evaluateAll((l) => l.map((c) => ({ text: c.innerText, links: [...c.querySelectorAll("a")].map((a) => a.href) })));
  ok(cards.length === 2 && /Aminah Contoh/.test(cards[0].text) && /Lim Contoh/.test(cards[1].text), "cards for the two who were found and named. The one an AI made up has none", JSON.stringify(cards));
  ok(cards[0].links.join() === "https://doi.org/10.1000/w1" && !(await page.locator(".ib-proof img").count()), "a paper opens at its DOI, and any other link or code in the data does nothing", JSON.stringify(cards[0]));
  ok(cards.every((c) => /Not asked yet/.test(c.text) && /They decide/.test(c.text)) && /without a card here was not found[\s\S]*Nobody was contacted/.test(await page.locator(".ib-proof-from").innerText()), "each card says what is still open");
  const p = await row(KEY), s = await row(SCOUT);
  ok(p.state === "done" && /1 of 2 used/.test(p.facts.may) && p.facts.got === seen.got.split("\n").join(" · "), "the panel shows what it got and used", JSON.stringify(p));
  ok(!s.steps.length && s.state === "idle", "the Sponsor Scout on the same website is not mixed up with it", JSON.stringify(s));
  await shot("uni-3-answer");
  await page.locator(".ib-proof").scrollIntoViewIfNeeded(); await shot("uni-4-papers");
  ok(await page.locator(".ib-slip").count() === 1 && /^University Agent went back/.test(await page.locator(".ib-slip span").innerText()), "one receipt, with its name");
  await page.locator(".ib-slip button").click(); await page.waitForSelector("dialog .rc-qr svg");
  const paper = (await page.locator("dialog .rc").innerText()).replace(/\s+/g, " ");
  ok(/Problem solder voids/.test(paper) && /1 × find researchers/.test(paper) && !SECRET.test(paper), "the receipt has the same lines", paper);
  await page.locator("dialog .rc-close").click();
  await page.locator("#ns-newchat").click(); ok(!(await page.locator(".ib-proof").count()), "New chat takes the cards away");
  ok(!seen.errors.length, "no page errors", seen.errors.join(" | "));
  await page.close();
}
{ // kept outside
  const { page, seen, row, ask, done } = await open();
  await ask(ASK); await page.locator(".ns-pass button[data-d='decline']").click(); await done();
  ok(!seen.files.length && !seen.search.length && !seen.got && /outside, so nothing was sent/.test(seen.told), "kept outside: nothing is sent, and the Concierge is told why", seen.told);
  ok(/Contoh Vision/.test(await page.locator("#ns-msgs").innerText()) && !(await page.locator(".ib-proof,.ib-slip").count()), "the answer still has our own companies, and no cards");
  ok((await row(KEY)).steps.some((s) => /stayed outside/.test(s.text)), "the panel says that it stayed outside");
  await page.close();
}
{ // its files changed
  const red = await open({ verdict: "red" }); await red.ask(ASK); await red.done();
  ok(!red.seen.files.length && !red.seen.got && !(await red.door().count()), "a red trust check: nobody is asked and nothing is sent"); await red.page.close();
  const { page, seen, ask, done, door } = await open({ swapped: true }); await ask(ASK); await door().click(); await done();
  ok(!seen.got && !seen.search.length && /not the ones that were checked/.test(seen.told), "files that were swapped after the check do not run", seen.told); await page.close();
}
{ // the last model forgets the names
  const { page, seen, ask, done, door } = await open({ short: true }); await ask(ASK); await door().click(); await done(); await page.waitForTimeout(300);
  const shown = await page.locator(".ns-msg.bot").last().innerText();
  ok(/Solder voids in Melaka/.test(shown) && /From the University Agent \(demo\)/.test(shown) && /Aminah Contoh/.test(shown) && await page.locator(".ib-proof-card").count() === 2, "an answer that forgets the researchers still shows them, with their cards", shown);
  ok(!seen.errors.length, "no page errors", seen.errors.join(" | ")); await page.close();
}
{ // the first model says that it is looking, and stops
  const { page, seen, ask, done, door } = await open({ forgets: "both" }); await ask(ASK); await door().click(); await done(); await page.waitForTimeout(300);
  ok(seen.matched > 0 && await page.locator(".ib-proof-card").count() === 2, "a model that only promises to look: code asks the Matchmaker and the University Agent", String(seen.matched)); await page.close();
}
{ // the first model forgets to ask the University Agent
  const { page, seen, ask, done, door } = await open({ forgets: true }); await ask(ASK); await door().click(); await done(); await page.waitForTimeout(300);
  ok(/solder voids/.test(seen.got || "") && await page.locator(".ib-proof-card").count() === 2, "a model that forgets the University Agent: code asks it at the same time, with the visitor's words", seen.got); await page.close();
}
{ // two agents of one website in one question
  const { page, seen, row, ask, done, door, shot } = await open({ both: true });
  await ask(ASK); await door().click(); await until(async () => (await page.locator(".ns-pass-rows").count()) && /Sponsor Scout/.test(await page.locator(".ns-pass:has(.ns-consent-actions)").innerText().catch(() => ""))); await page.waitForTimeout(SHOTS ? 900 : 0); await shot("uni-5-two");
  await door().click(); await done(); await page.waitForTimeout(400);
  const u = await row(KEY), s = await row(SCOUT), names = await page.locator(".ib-slip span").allInnerTexts();
  ok(/solder voids/.test(u.facts.got) && !/hackathon/.test(u.facts.got) && /hackathon/.test(s.facts.got) && u.state === "done" && s.state === "done", "each has its own lines in the panel", JSON.stringify([u.facts, s.facts]));
  ok(names.length === 2 && names.some((n) => /^University Agent/.test(n)) && names.some((n) => /^Sponsor Scout/.test(n)), "and each its own receipt", names.join(" | "));
  ok(await until(async () => !(await page.locator(".ac-who:not([hidden])[data-agent^='peer:']").count())), "both go home over the bridge");
  ok(!seen.errors.length, "no page errors", seen.errors.join(" | ")); await page.close();
}
{ // a phone
  const { page, seen, ask, done, door, shot } = await open({ size: [390, 844] });
  await ask(ASK); await door().waitFor({ timeout: 15000 }); await door().scrollIntoViewIfNeeded(); await shot("uni-6-phone-door"); await door().click(); await done(); await page.waitForTimeout(300);
  ok(await page.locator(".ib-proof-card").count() === 2 && await page.evaluate(() => document.documentElement.scrollWidth <= 390), "on a phone the cards fit");
  await page.locator(".ib-proof").scrollIntoViewIfNeeded(); await shot("uni-7-phone-papers");
  ok(!seen.errors.length, "no page errors", seen.errors.join(" | ")); await page.close();
}
await browser.close();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
