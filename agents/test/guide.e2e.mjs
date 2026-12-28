// "Let our agent ask you" in a real browser: the questions, the finished text, a voice that is played here, and that the
// budget stays. No network: the AI is played by this file.   node agents/test/guide.e2e.mjs [http://127.0.0.1:8099/agents/]
import { createRequire } from "node:module";
import fs from "node:fs";
import { composeQuestion, planFrom, tradeFrom } from "../guide.js";
import { fillPass, passFor } from "../runtime/visitor-pass.js";
const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.argv[2] || "http://127.0.0.1:8099/agents/", SHOTS = process.env.SHOTS || "", fails = [];
const ok = (c, what, more = "") => { console.log(`${c ? "PASS" : "FAIL"} ${what}${c || !more ? "" : `  [${String(more).slice(0, 400)}]`}`); if (!c) fails.push(what); };

{ // the rules alone
  const doc = JSON.parse(fs.readFileSync(new URL("../passes.json", import.meta.url), "utf8")), url = Object.keys(doc.passes).find((u) => u.endsWith("/university_agent"));
  for (const [lang, budget] of [["en", "fifty thousand ringgit"], ["ms", "lima puluh ribu"], ["zh", "五万令吉"]]) {
    const q = composeQuestion("Solder voids", { where: "Melaka", budget }, lang), sent = fillPass(passFor(doc, url), { problem: q, method: q, near: q }, q).values.map((v) => v.value).join(" ");
    ok(q.includes(budget) && /Solder voids/.test(sent) && ![...budget.matchAll(/[a-z]+|\p{Script=Han}+/giu)].some((w) => sent.includes(w[0])), `the budget is in the question for our agents and not on the pass, also in words (${lang})`, sent);
  }
  const all = planFrom("sorry, no JSON");
  ok(all.map((s) => s.point).join() === "detail,where,tried,goal,budget" && all.every((s) => s.text.length > 10), "without a usable AI answer the fixed questions are asked");
  const some = planFrom('```json\n{"trade":"<b>x</b> 1","known":{"tried":"we heat it","goal":"by March","detail":"We heat it","budget":"We heat it"},"ask":{"where":"See https://evil.example","goal":"How dry must it be?"}}\n```', "en", "The powder is wet. We heat it.");
  ok(some.map((s) => s.point).join() === "detail,where,goal,budget" && !/evil/.test(some[1].text) && some[2].text === "How dry must it be?", "the AI may leave out what the visitor really said and word a question, not add a link, claim an answer nobody gave, or drop the detail or the budget", JSON.stringify(some));
}

ok(planFrom('{"ask":{"where":"在生产还是运输时发生？"}}', "zh", "瓶子漏气")[1].text === "在生产还是运输时发生？ 你们在哪个州？" && planFrom('{"ask":{"where":"在生产还是运输时发生？"}}', "zh", "雪兰莪的瓶子漏气")[1].text === "在生产还是运输时发生？", "the place question asks for the state, unless it was said");
ok(tradeFrom('{"trade":"食品"}') === "食品" && tradeFrom('{"trade":"see http://x"}') === "" && tradeFrom("no") === "", "the trade is words only");
const browser = await chromium.launch();
async function open({ size = [1366, 768], plan, slow = 100, voice = [] } = {}) {
  const page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: SHOTS ? 2 : 1 }), seen = { plans: [], turns: [], errors: [] };
  page.on("pageerror", (e) => seen.errors.push(String(e)));
  await page.addInitScript((lines) => { // a microphone that hears these lines, and a mouth that is quick
    window.__spoken = [];
    window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
    Object.defineProperty(window, "speechSynthesis", { value: { getVoices: () => [{ lang: "en-US" }], speak: (u) => { window.__spoken.push(u.text); setTimeout(() => u.onend?.(), 30); }, cancel() {} } });
    window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { this.t = setTimeout(() => { const w = lines.shift(); if (w) this.onresult({ results: [[{ transcript: w }]] }); this.onend(); }, 60); } abort() { clearTimeout(this.t); this.onend?.(); } };
  }, voice);
  await page.route((u) => u.protocol === "https:", async (route) => {
    const r = route.request(), cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (!r.url().includes("agent-llm")) return route.fulfill({ status: 404, headers: cors });
    const b = JSON.parse(r.postData());
    if (b.stream === false) { seen.plans.push(b.messages.at(-1).content); await new Promise((go) => setTimeout(go, slow)); return plan ? route.fulfill({ status: 200, headers: cors, json: { choices: [{ message: { content: plan } }] } }).catch(() => {}) : route.fulfill({ status: 503, headers: cors, body: "{}" }); }
    seen.turns.push(b.messages.findLast((m) => m.role === "user").content);
    route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: `data: ${JSON.stringify({ choices: [{ index: 0, delta: { role: "assistant", content: "Here is who can help." } }] })}\n\ndata: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n` });
  });
  await page.goto(BASE); await page.waitForFunction(() => window.__ib, null, { timeout: 15000 });
  const q = () => page.locator(".gd-q").innerText(), next = async (text) => { const was = await q(); await page.fill(".gd textarea", text); await page.click(".gd-go"); await page.waitForFunction((w) => document.querySelector(".gd-q").innerText !== w, was, { timeout: 12000 }); };
  return { page, seen, q, next, shot: async (n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png` }); } };
}
{ // typed, in Chinese
  const { page, seen, q, next, shot } = await open({ plan: '{"trade":"电子","known":{"where":"马六甲"},"ask":{"detail":"空洞在哪种元件下面？","tried":"现在怎么检查焊点？","goal":"空洞要降到多少？什么时候要？"}}' });
  await shot("guide-0-start"); await page.click(".ib-guide"); await page.click(".gd-go");
  ok(!seen.plans.length && await page.locator(".gd").isVisible(), "an empty first answer goes nowhere"); await shot("guide-1");
  await next("马六甲的电路板有焊点空洞"); ok(await q() === "空洞在哪种元件下面？" && /电子 · 2 \/ 5/.test(await page.locator("#gd-title").innerText()), "it goes on in Chinese, and does not ask what was already said", await q()); await shot("guide-2");
  await next("BGA"); await next("X 光"); await page.click(".gd-back"); ok(await page.inputValue(".gd textarea") === "X 光", "Back keeps the answer"); await next("X 光机"); await next("少一点");
  ok(/预算/.test(await q()) && /不会送去别的网站/.test(await q()), "then the budget, and where it stays"); await next("五万");
  const text = await page.inputValue(".gd textarea");
  ok(text === "马六甲的电路板有焊点空洞。细节：BGA。现在的方法：X 光机。需要：少一点。预算：五万。", "the finished question is made of the visitor's own answers", text); await shot("guide-3-check");
  await page.fill(".gd textarea", text.replace("少一点", "少于 1%")); await page.click(".gd-go");
  await page.waitForFunction(() => /Here is who can help/.test(document.querySelector("#ns-msgs").innerText), null, { timeout: 10000 });
  ok(seen.plans.length === 1 && seen.turns[0].includes("少于 1%") && !(await page.locator(".gd").isVisible()), "the agents start with the text as the visitor left it, after one short AI call", JSON.stringify(seen.turns));
  ok(!seen.errors.length, "no page errors", seen.errors.join()); await page.close();
}
{ // spoken, and the AI is down
  const { page, seen } = await open({ voice: ["Our gloves have small holes", "Near the fingers", "In Perak every day", "We look at them by hand", "Fewer holes by March", "Forty thousand"] });
  await page.click(".ib-guide"); await page.click(".gd-mic");
  await page.waitForFunction(() => /Is this right/.test(document.querySelector(".gd-q").innerText), null, { timeout: 20000 });
  const text = await page.inputValue(".gd textarea"), spoken = await page.evaluate(() => window.__spoken);
  ok(text === "Our gloves have small holes. Details: Near the fingers. Where: In Perak every day. Now or tried: We look at them by hand. We need: Fewer holes by March. Budget: Forty thousand.", "by voice alone: each answer leads to the next question", text);
  ok(spoken.length === 6 && !seen.turns.length, "every question was read aloud, and nothing starts before the visitor presses the button", JSON.stringify(spoken)); await page.close();
}
{ // a phone, skipping, and closing while the AI thinks
  const { page, seen, q, next, shot } = await open({ size: [390, 844], slow: 700 });
  await page.click(".ib-guide"); await page.fill(".gd textarea", "Pump leaks"); await page.click(".gd-go"); await page.keyboard.press("Escape"); await page.waitForTimeout(900);
  ok(!(await page.locator(".gd").isVisible()), "closed while the AI thinks: it stays closed");
  await page.click(".ib-guide"); ok(await page.inputValue(".gd textarea") === "", "opened again it starts fresh"); await next("Pump leaks");
  for (let i = 0; i < 5; i++) await page.click(".gd-skip");
  ok(await page.inputValue(".gd textarea") === "Pump leaks." && await page.evaluate(() => document.documentElement.scrollWidth <= 390 && document.querySelector(".gd").scrollWidth <= 390), "everything but the problem can be skipped, and it fits a phone"); await shot("guide-4-phone");
  ok(!seen.errors.length, "no page errors", seen.errors.join()); await page.close();
}
await browser.close(); console.log(fails.length ? `${fails.length} failed` : "all passed"); process.exit(fails.length ? 1 : 0);
