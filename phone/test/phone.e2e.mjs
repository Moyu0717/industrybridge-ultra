// The phone page in a real browser, with the AI, the search servers and the database played by this file.
//   a whole call: the brief, a price that is too low, a price that is sent, the note; what each agent was given
//   the switches: Caller off = "hang up now"; Checker off = no price by phone
//   the hotline, a declined call, watching a real call with its code, and the size of a phone
//   node phone/test/phone.e2e.mjs [http://127.0.0.1:8099/phone/]   (serve the repo root first)
import { createRequire } from "node:module";
import { answerOf, cors, whoAsks } from "./ai.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.argv[2] || "http://127.0.0.1:8099/phone/", SB = "https://oedcwgsglchkxabybxqu.supabase.co/";
const fails = [];
const ok = (c, what, more = "") => { console.log(`${c ? "PASS" : "FAIL"} ${what}${c || !more ? "" : `  [${String(more).slice(0, 500)}]`}`); if (!c) fails.push(what); };
const sse = (o) => [{ choices: [{ index: 0, delta: o }] }, { choices: [{ index: 0, delta: {}, finish_reason: o.tool_calls ? "tool_calls" : "stop" }] }].map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";

const browser = await chromium.launch();
async function open({ size = [1366, 768], db = {} } = {}) {
  const page = await browser.newPage({ viewport: { width: size[0], height: size[1] } });
  const seen = { ai: [], other: [], rpc: [], errors: [] };
  page.on("pageerror", (e) => seen.errors.push(String(e)));
  await page.addInitScript(() => localStorage.setItem("ib-phone-sound", "off"));
  await page.route((u) => !u.href.startsWith(new URL("..", BASE).href), async (route) => {
    const req = route.request(), url = req.url();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const body = JSON.parse(req.postData() || "{}"), json = (o, status = 200) => route.fulfill({ status, headers: { ...cors, "content-type": "application/json", "x-ib-model": "openai/gpt-oss-120b" }, body: JSON.stringify(o) }).catch(() => {});
    if (url.startsWith(SB + "rest/v1/rpc/")) { const fn = url.split("/").pop(); seen.rpc.push([fn, body]); return fn in db ? json(typeof db[fn] === "function" ? db[fn](body) : db[fn]) : json({ message: "no such function" }, 404); }
    if (url.includes("/agent-llm/")) {
      const who = whoAsks(body), all = JSON.stringify(body.messages);
      seen.ai.push({ who, all });
      if (who === "Hotline") {
        const text = body.messages.at(-1).role === "tool" ? "I found Dr. Azman Jalar in Bangi." : "";
        return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: sse(text ? { role: "assistant", content: text } : { role: "assistant", tool_calls: [{ index: 0, id: "c1", type: "function", function: { name: "search_experts", arguments: JSON.stringify({ query: "solder", limit: 3 }) } }] }) }).catch(() => {});
      }
      return json(answerOf(body));
    }
    seen.other.push(url);
    if (/\/ib-(match|data)$/.test(url)) return json({ jsonrpc: "2.0", id: 1, result: { content: [], structuredContent: { result: { count: 1, experts: [{ name: "Dr. Azman Jalar", university: "UKM" }] } } } });
    return json({}, 404);
  });
  await page.goto(BASE);
  const at = (s) => page.waitForFunction((x) => document.querySelector(".ph").dataset.now === x, s, { timeout: 15000 });
  const log = () => page.locator(".hs-log").innerText();
  const say = async (words, expect) => { await page.fill(".hs-say input", words); await page.keyboard.press("Enter"); await page.waitForFunction((x) => (document.querySelector(".hs-log p:last-child:not(.is-me)")?.textContent || "").includes(x), expect, { timeout: 12000 }).catch(async () => ok(false, `the AI answers "${words}" with "${expect}"`, await log())); };
  const pickUp = async () => { await page.click("[data-do=ask]"); await page.click(".hs-yes"); await say("Yes, speaking", "good time"); await say("Yes, go on", "What do you think?"); };
  return { page, seen, at, log, say, pickUp, panel: () => page.locator(".ph-side").innerText(), board: () => page.locator(".ph-board").innerText() };
}

{ // a whole call
  const { page, seen, at, log, say, pickUp, panel, board } = await open();
  ok(/An AI phones the expert/i.test(await board()) && (await page.locator(".tr-who").count()) === 4, "the first screen says what this is and shows the four agents");
  await pickUp();
  ok(/this is an AI assistant calling from IndustryBridge/.test(await log()), "the AI says that it is an AI before anything else");
  await say("What data do you have?", "250,000 labelled images");
  await say("Which company is it?", "not allowed to say");
  await say("I could do it for thirty eight thousand in ten weeks", "Shall I send this");
  await say("yes, send it", "under the lowest price");
  const low = await panel() + await board();
  ok(!/38,?000|lowest price you|refused|too low/i.test((await panel()).replace(/It never gets[\s\S]*?\n[^\n]*\n/g, "")), "the panel does not show that a price was refused", low);
  await say("RM 48,000 and twelve weeks", "Shall I send this");
  await say("yes, send it", "the company has it now");
  await say("That is all, goodbye", "Goodbye");
  await at("over"); await page.waitForFunction(() => /What the company gets/.test(document.querySelector(".ph-board").innerText), null, { timeout: 10000 }).catch(() => {});
  const got = await board();
  ok(/RM 48,000 for the whole project, about 12 weeks/.test(got) && /They have done this before/.test(got), "the company gets the price and the note", got);
  ok(!/38|thirty|which company/i.test(got), "the company does not get the refused price or the question for its name", got);
  const prompts = seen.ai.map((x) => x.all).join("\n");
  ok(!/42,?000|Demo Circuits/.test(prompts), "no agent was given the lowest price or the company's name");
  ok(["Brief writer", "Caller", "Checker", "Note writer"].every((w) => seen.ai.some((x) => x.who === w)), "four agents worked", seen.ai.map((x) => x.who));
  ok(!seen.other.length && seen.rpc.every(([f]) => f === "phone_line"), "nothing was sent to a phone company or a database", JSON.stringify([seen.other, seen.rpc]));
  ok(!seen.errors.length, "no errors on the page", seen.errors.join());
  await page.close();
}
{ // the switches
  const { page, seen, at, say, pickUp, board } = await open();
  await pickUp();
  await page.locator(".ap-row", { hasText: "Checker" }).locator(".ap-sw").click();
  await say("RM 48,000 and twelve weeks", "Shall I send this");
  await say("yes, send it", "cannot send a price by phone");
  ok(!seen.ai.some((x) => x.who === "Checker"), "without the Checker no price is sent");
  await page.locator(".ap-row", { hasText: "Caller" }).first().locator(".ap-sw").click();
  await at("over"); const calls = seen.ai.length; await page.waitForTimeout(1500);
  ok(/ended before there was an answer/.test(await board()), "Caller off: the call ends", await board());
  ok(seen.ai.slice(calls).every((x) => x.who !== "Caller"), "after that the Caller sends nothing more");
  await page.click("[data-do=ask]"); await page.click(".hs-no"); await at("over");
  await page.waitForFunction(() => /Nobody picked up/.test(document.querySelector(".ph-board").innerText), null, { timeout: 5000 }).then(() => ok(true, "a declined call: the company hears that nobody picked up")).catch(async () => ok(false, "a declined call", await board()));
  await page.close();
}
{ // the hotline
  const { page, seen, say, panel, at } = await open();
  await page.click("[data-do=hotline]"); await say("I need an expert for solder joints", "Azman Jalar");
  ok(seen.other.length === 1 && /ib-match$/.test(seen.other[0]) && /Found|Looked|expert/i.test(await panel()), "the hotline looks it up on the public server, and the panel shows it", seen.other.join() + await panel());
  await page.click(".hs-off"); await at("over");
  ok(!(await page.locator(".hs-off").count()), "hang up ends it");
  await page.close();
}
{ // watching a real call with its code
  const lines = [{ seq: 1, step: "a", agent: "phone_line", kind: "agent", state: "doing" }, { seq: 2, step: "1", agent: "phone_line", kind: "note", state: "done", text: "Picked up the phone" }];
  const { page, seen, panel } = await open({ db: { phone_line: "+1 555 010 0100", watch_code: (b) => b.p_code === "123456" ? { ok: true, run: "r1", token: "t1", kind: "phone_in" } : { ok: false, reason: "No call has this code. Ask for a new one on the phone." }, watch_run: (b) => ({ ended: false, events: lines.filter((e) => e.seq > b.p_after) }), watch_off: true } });
  await page.waitForSelector("#ph-real form");
  await page.fill("#ph-real input", "999999"); await page.click("#ph-real button"); await page.waitForFunction(() => /No call has this code/.test(document.querySelector("#ph-real output").textContent));
  await page.fill("#ph-real input", "123456"); await page.click("#ph-real button"); await page.waitForFunction(() => /Picked up the phone/.test(document.querySelector(".ph-side").innerText), null, { timeout: 5000 });
  ok(/Phone line/.test(await panel()), "the code opens the panel of the real call");
  await page.locator(".ap-sw").first().click(); await page.waitForTimeout(300);
  const off = seen.rpc.find(([f]) => f === "watch_off");
  ok(off && off[1].p_off === true && off[1].p_token === "t1", "\"hang up now\" goes to the server with the token of this call", JSON.stringify(off));
  await page.close();
}
{ // a phone in the hand
  const { page, pickUp } = await open({ size: [390, 760] });
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  ok(await wide() && await page.locator("[data-do=ask]").isVisible(), "a small screen: nothing is cut off at the side");
  await pickUp();
  const box = await page.locator(".hs-off").boundingBox();
  ok(await wide() && box.y + box.height <= 760, "a small screen: hang up is always in reach", JSON.stringify(box));
  await page.click("#ph-agents"); ok(await page.locator(".ap-row").first().isVisible(), "a small screen: the panel opens from below");
  await page.close();
}
await browser.close();
if (fails.length) { console.log(`\n${fails.length} FAILED`); process.exit(1); }
console.log("\nall passed");
