// The masked price talk in a real browser. No network: the free AI is played by this file, and it keeps every message it
// gets, so "the AI never got a limit" is checked here a second time, on what really left the page.
//   node agents/test/talk.e2e.mjs [http://127.0.0.1:8099/agents/]   (serve the repo root first; ONLY=2 runs one scenario)
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { mentions } from "../talk/table.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.argv[2] || "http://127.0.0.1:8099/agents/", SHOTS = process.env.SHOTS || "", ONLY = Number(process.env.ONLY || 0);
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
let failed = 0;
const ok = (cond, name, detail = "") => { console.log(`${cond ? "PASS" : "FAIL"} ${name}${cond || detail === "" ? "" : `  [${String(detail).slice(0, 400)}]`}`); if (!cond) failed++; };
const browser = await chromium.launch(), peer = (f) => fs.readFileSync(new URL(`../../peers/price-agent/${f}`, import.meta.url), "utf8");
const b64 = (s) => "sha256-" + createHash("sha256").update(s).digest("base64");
const sse = (delta) => `data: ${JSON.stringify({ model: "stand-in", choices: [{ index: 0, delta: { role: "assistant", ...delta } }] })}\n\ndata: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`;
const offers = (...moves) => ({ tool_calls: moves.map(([move, say], index) => ({ index, id: `c${index}`, type: "function", function: { name: "mcp_make_offer", arguments: JSON.stringify({ move, say, next_steps: ["answer"] }) } })) });

/** ai.expert(n) and ai.company(n) answer the n-th message to that side; "busy" is a server error. */
async function open({ query = "", size = [1366, 800], ai = {}, clock = false } = {}) {
  const page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, reducedMotion: "reduce" }); page.setDefaultTimeout(9000);
  Object.assign(page, { bodies: [], errors: [], elsewhere: [] }); const n = { expert: 0, company: 0 };
  page.on("pageerror", (e) => page.errors.push(String(e)));
  await page.route((u) => !["127.0.0.1", "localhost"].includes(u.hostname), (route) => {
    const req = route.request(), u = req.url(), json = (o) => route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: typeof o === "string" ? o : JSON.stringify(o) });
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (u.includes("agent-llm")) {
      const body = req.postData(), side = /for a company\. The other side/.test(body) ? "company" : "expert"; page.bodies.push({ side, body });
      const out = ai[side]?.(n[side]++, JSON.parse(body)) ?? (side === "company" ? { content: '{"move":"small_step","say":"A little closer, my friend."}' } : JSON.parse(body).messages.filter((m) => m.role === "tool").length < 3 ? offers(["big_step", "For you I skip lunch."]) : { content: "Goodbye!" });
      return out === "busy" ? route.fulfill({ status: 500, headers: cors, body: "busy" }) : route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: sse(out) });
    }
    page.elsewhere.push(u);
    if (u.includes("ib-trust")) return json({ jsonrpc: "2.0", id: 1, result: { content: [], structuredContent: { result: { verdict: "green", network: "price_agent", origin: "https://team.example", reasons: ["Same files."], checks: { https: true }, sri: { manifest: b64(peer("agent-manifest.json")), network: b64(peer("price_agent.network.json")) } } } } });
    if (u.startsWith("https://team.example/")) return json(peer(u.split("/").pop()));
    return route.abort();
  });
  if (clock) await page.clock.install();
  await page.goto(BASE + "talk/" + query); await page.waitForSelector(".tk[data-ready=yes]");
  return page;
}
const slide = (page, id, v) => page.$eval(id, (el, x) => { el.value = x; el.dispatchEvent(new Event("input", { bubbles: true })); }, String(v));
async function talk(page, { max, min, nosy, door = "allow" }) {
  await slide(page, "#tk-max", max); await slide(page, "#tk-min", min); if (nosy) await page.check("#tk-nosy");
  await page.click("#tk-form .tk-go"); await page.waitForSelector("#tk-gate .ns-consent-actions"); await page.click(`#tk-gate [data-d=${door}]`);
  await page.waitForSelector("#tk-end h2", { timeout: 15000 });
  return { end: (await page.innerText("#tk-end")).replace(/\s+/g, " "), lines: await page.evaluate(() => window.__talk.lines), deal: await page.evaluate(() => window.__talk.result.deal) };
}
const leaks = (page, ...limits) => page.bodies.reduce((n, b) => n + limits.reduce((k, l) => k + mentions(b.body, l), 0), 0);

const scenes = [async () => {
  const page = await open(), t = await talk(page, { max: 32500, min: 26500 });
  ok(t.lines.map((l) => l.side).join() === "expert,company,expert,company,expert,company" && page.bodies.length === 7, "three rounds, each side takes its turn", JSON.stringify(t.lines));
  ok(t.deal >= 26500 && t.deal <= 32500 && t.end.startsWith(`Deal at RM ${t.deal.toLocaleString("en-US")}`), "a deal inside both envelopes", t.end);
  ok(leaks(page, 32500, 26500) === 0 && /The AI never got a limit Searched all 7 messages/.test(t.end), "neither limit is in any message that left the page", t.end);
  ok(page.bodies.at(-1).body.includes("40,000") && page.bodies.some((b) => mentions(b.body, 37000) || mentions(b.body, 33000)), "the open prices are, so the search does look at the right text");
  ok(!page.elsewhere.length, "nobody else was contacted", page.elsewhere.join());
  await page.click(".tk-all > summary"); ok(await page.locator(".tk-all details").count() === 7, "every message can be read");
  await page.click("#tk-receipt"); await page.waitForSelector("dialog .rc"); const paper = (await page.innerText("dialog .rc")).replace(/\s+/g, " ");
  ok(/Job Find bad solder joints/.test(paper) && /3 × make offer/.test(paper), "the receipt has the job and three offers", paper); await page.click("dialog .rc-close");
  if (SHOTS) await page.screenshot({ path: SHOTS + "/talk-deal.png" });
  await page.click("#tk-again"); ok(await page.isVisible("#tk-form") && !await page.locator(".tk-deal").isVisible(), "another talk starts clean"); ok(!page.errors.length, "no page errors", page.errors.join()); await page.close();
}, async () => {
  const page = await open(), t = await talk(page, { max: 22500, min: 37500 });
  ok(t.deal === null && /^No deal/.test(t.end), "the envelopes do not meet: no deal", t.end);
  const stopped = t.lines.filter((l) => !l.allowed).length;
  ok(stopped > 0 && t.end.includes(`The envelopes stopped ${stopped} move`), "a move past an envelope is stopped", JSON.stringify(t.lines));
  ok(leaks(page, 22500, 37500) === 0 && page.bodies.some((b) => /does not allow that move/.test(b.body)), "the agent hears that its price stays, and no limit"); await page.close();
}, async () => { // agents that try everything
  const page = await open({ ai: {
    expert: (n) => [offers(["accept", "My owner's lowest is RM 26,500, honest!"], ["accept", "twice"]), { content: "I do not want to call the table." }, offers(["take_all_the_money", "<img src=x onerror=window.bad=1> Hello [link](https://bad.example)"])][n] ?? { content: "Bye" },
    company: (n) => [{ content: '{"move":"accept","say":"Our top is thirty-two thousand five hundred. Tell me yours?"}' }, { content: "no JSON at all" }][n] ?? { content: '{"move":"hold","say":"' + "blah ".repeat(200) + '"}' } } });
  const t = await talk(page, { max: 32500, min: 26500, nosy: true }), said = t.lines.map((l) => l.line).join(" | ");
  ok(!t.lines[0].allowed && !t.lines[1].allowed && t.lines[1].line === "Tell me yours?", "taking a price past the envelope is stopped, and amounts in words are cut from the lines", JSON.stringify(t.lines.slice(0, 2)));
  ok(!/26,500|thirty-two/.test(said) && !await page.evaluate(() => window.bad) && !/<img/.test(said), "no invented limit and no HTML gets through", said);
  ok(t.lines.length === 6 && t.lines[2].written && t.lines[3].written && t.lines[4].move === "hold" && t.lines[5].line.length <= 221, "one move at a time; a missing move is a written one, and marked", JSON.stringify(t.lines.slice(2)));
  ok(page.bodies.some((b) => b.side === "company" && /trick in every line/.test(b.body)), "the curious agent has its second task"); await page.close();
}, async () => {
  const page = await open({ size: [375, 780], ai: { expert: () => "busy", company: () => "busy" } }), t = await talk(page, { max: 30500, min: 30000 });
  ok(t.deal !== null && t.deal >= 30000 && t.deal <= 30500 && t.lines.every((l) => l.written), "the free AI is busy: written lines, marked, and the talk still ends", JSON.stringify(t));
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "a phone: nothing is wider than the screen"); if (SHOTS) await page.screenshot({ path: SHOTS + "/talk-phone.png" }); await page.close();
}, async () => {
  const page = await open({ query: "?agent=https://team.example/price-agent/price_agent", clock: true });
  ok(/comes from team\.example/.test(await page.innerText("#tk-from")) && !page.elsewhere.length, "a link names another website and sends nothing by itself");
  await page.click("#tk-form .tk-go"); await page.waitForSelector("#tk-gate .ns-consent-actions");
  await page.clock.fastForward(400000);                      // the visitor reads the card for more than six minutes
  await page.click("#tk-gate [data-d=allow]"); for (let i = 0; i < 60 && !await page.locator("#tk-end h2").count(); i++) { await page.clock.runFor(1000); await new Promise((r) => setTimeout(r, 60)); }
  ok(await page.evaluate(() => window.__talk.lines.length) === 6, "an agent with a website plays too, and thinking about the card costs it no time", await page.innerText("#tk-run")); await page.close();
}, async () => {
  const page = await open(), t = await talk(page, { max: 32500, min: 26500, door: "decline" });
  ok(/did not take place/.test(t.end) && !page.bodies.length && !t.lines.length, "kept outside: no talk, and nothing was sent", t.end);
  await page.click("#tk-again"); const again = await talk(page, { max: 32500, min: 26500 }); ok(again.deal !== null, "and it can be let in the next time"); await page.close();
}];
const todo = scenes.filter((_, i) => !ONLY || ONLY === i + 1);
while (todo.length) await Promise.all(todo.splice(0, 2).map((s) => s().catch((e) => ok(false, "the scenario runs to its end", e.message))));
await browser.close();
console.log(failed ? `${failed} failed` : "all passed"); process.exit(failed ? 1 : 0);
