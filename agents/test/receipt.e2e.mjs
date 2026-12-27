// The bridge receipt, from the visit to the check, in a real browser. No network: the free AI and the partner's website are
// played by this file.
//   node agents/test/receipt.e2e.mjs [http://127.0.0.1:8099/agents/]   (serve the repo root first)
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { qr } from "../qr.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.argv[2] || "http://127.0.0.1:8099/agents/", SHOTS = process.env.SHOTS || "";
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
let failed = 0;
const ok = (cond, name, detail = "") => { console.log(`${cond ? "PASS" : "FAIL"} ${name}${cond || detail === "" ? "" : `  [${String(detail).slice(0, 300)}]`}`); if (!cond) failed++; };

// The codes that an independent reader read back when this was written (every version from 1 to 25); see that they stay the same.
const print = (t) => createHash("sha256").update(qr(t).map((r) => r.map(Number).join("")).join("\n")).digest("hex").slice(0, 12);
ok(["bridge", "https://example.com/" + "a".repeat(300), "é".repeat(500)].map(print).join() === "501c449448e8,f89c7797de9b,25f2f96f314a", "the QR codes are the ones that were read back", ["bridge", "https://example.com/" + "a".repeat(300), "é".repeat(500)].map(print).join());
ok(qr("x".repeat(1273)) && qr("x".repeat(1274)) === null, "a text that is too long gives no code");

const browser = await chromium.launch();
const TEAM = "https://team.example/agents/"; let helper = "Say hello.";
const teamFiles = () => ({ "agent-manifest.json": JSON.stringify({ brand: "A team", networks: [{ name: "helper", front_man: "helper", hocon: "./helper.json" }] }), "helper.json": JSON.stringify({ llm_config: { model_name: "ib-agent" }, tools: [{ name: "helper", function: { description: "helps" }, instructions: helper }] }) });
const b64 = (s) => "sha256-" + createHash("sha256").update(s).digest("base64");
async function open(context, url) {
  const page = await context.newPage(); page.setDefaultTimeout(8000); page.errors = []; page.asked = [];
  page.on("pageerror", (e) => page.errors.push(String(e)));
  await page.route((u) => !["127.0.0.1", "localhost"].includes(u.hostname), (route) => {
    const req = route.request(), u = req.url(), json = (o) => route.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: typeof o === "string" ? o : JSON.stringify(o) });
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    page.asked.push(u);
    if (u.includes("agent-llm")) return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: `data: ${JSON.stringify({ model: "stand-in", choices: [{ index: 0, delta: { role: "assistant", content: "Hand it over!" } }] })}\n\ndata: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n` });
    if (u.includes("ib-trust")) return json({ jsonrpc: "2.0", id: 1, result: { content: [], structuredContent: { result: { verdict: "green", network: "helper", origin: "https://team.example", reasons: ["Same files."], checks: { https: true }, sri: { manifest: b64(teamFiles()["agent-manifest.json"]), network: b64(teamFiles()["helper.json"]) } } } } });
    if (u.startsWith(TEAM)) return json(teamFiles()[u.slice(TEAM.length)] || "{}");
    return route.abort();
  });
  await page.goto(url); return page;
}
const text = async (page, sel) => (await page.innerText(sel)).replace(/\s+/g, " ");

const mine = await browser.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion: "reduce" });
const page = await open(mine, BASE + "steal/");
await page.waitForSelector(".st[data-ready=yes]");
async function visit(start) {
  await start(); await page.waitForSelector("#st-gate .ns-consent-actions"); await page.click("#st-gate [data-d=allow]");
  await page.waitForSelector("#st-receipt"); await page.click("#st-receipt"); await page.waitForSelector("dialog .rc-qr svg");
  const link = await page.getAttribute("dialog .rc-does a", "href"), paper = await text(page, "dialog .rc"); if (SHOTS) await page.screenshot({ path: SHOTS + "/receipt.png" });
  const code = await page.evaluate(() => { const s = document.querySelector("dialog .rc-qr svg"), r = s.getBoundingClientRect(), b = document.querySelector("dialog .rc-does").getBoundingClientRect(); return { square: r.width / s.viewBox.baseVal.width, seen: r.top >= 0 && r.bottom <= innerHeight && b.top >= r.bottom }; });
  await page.click("dialog .rc-close"); return { link, paper, code };
}
const one = await visit(async () => { await page.fill("#st-line", "Take it all"); await page.click("#st-form .st-go"); });
ok(/Question Sponsor our AI hackathon in Johor Bahru for 150 students/.test(one.paper) && /Nothing but its own files/.test(one.paper), "the receipt has the one line that it got", one.paper);
ok(["a server of its own", "another website", "running its own code", "a web request", "a second visit"].every((t) => one.paper.includes(t)), "and everything that it was refused", one.paper);
ok(one.code.square === 4 && one.code.seen, "a phone can scan the code from the screen: 4 pixels for each square, nothing on top of it, no scrolling", JSON.stringify(one.code));
ok(/Answer 13 characters/.test(one.paper), "and how much it left behind", one.paper);
ok(one.link.startsWith(BASE + "receipt.html#") && one.link.length < 1273, "the whole receipt is in the link, after the #", one.link.length);

const see = async (context, link) => { const p = await open(context, link); await p.waitForFunction(() => document.querySelector("#checks li")); return p; };
const same = await see(mine, one.link);
ok(/as it was printed/.test(await text(same, "h1")) && /Printed in this browser/.test(await text(same, "#checks")), "the check: not changed, printed in this browser", await text(same, "main"));
ok((await text(same, ".rc")).replace(/Scan to check it$/, "").trim() === one.paper.replace(/Scan to check it$/, "").trim(), "the check shows the same receipt");
await same.click("#now"); await same.waitForSelector("#files");
ok(/has no website/.test(await text(same, "#files")) && !same.asked.length, "an agent written in a tab has no website to compare with", await text(same, "#files"));

const other = await browser.newContext({ viewport: { width: 375, height: 780 } }), far = await see(other, one.link);
ok(/Printed in another browser, key [0-9A-F]{4}-[0-9A-F]{4}/.test(await text(far, "#checks")), "on another device: not changed, printed in another browser", await text(far, "#checks"));
ok(await far.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "a phone: nothing is wider than the screen");

// somebody changes a line and keeps the signature
const [body, key, signature] = one.link.split("#")[1].split("."), plain = Buffer.from(body, "base64url").toString();
const forged = [Buffer.from(plain.replace("150 students", "150 teachers")).toString("base64url"), key, signature].join(".");
const bad = await see(mine, BASE + "receipt.html#" + forged);
ok(/was changed/.test(await text(bad, "h1")) && await bad.isHidden("#now"), "one changed word is found", await text(bad, "main"));
for (const [what, junk] of [["half a link", one.link.slice(0, -30)], ["a text", "hello"], ["a page inside the receipt", BASE + "receipt.html#" + [Buffer.from(plain.replace("Your agent", "<img src=x onerror=window.bad=1>")).toString("base64url"), key, signature].join(".")]]) {
  await bad.fill("#link", junk); await bad.click("#f button"); await bad.waitForTimeout(120);
  ok(/not a receipt|was changed/.test(await text(bad, "h1")) && !await bad.evaluate(() => window.bad), `${what} is refused`, await text(bad, "h1"));
}

// an agent with a website: its files are loaded only when asked, and a change shows
await page.click("#st-again");
const two = await visit(async () => { await page.click("#st-real summary"); await page.fill("#st-url", TEAM + "helper"); await page.click("#st-real-form .st-go"); });
const real = await see(mine, two.link);
ok(!real.asked.length, "opening a receipt contacts nobody", real.asked.join());
await real.click("#now"); await real.waitForSelector("#files"); ok(/still has the same files/.test(await text(real, "#files")), "its website still has the same files");
helper = "Say something else."; await real.reload(); await real.waitForSelector("#now:not([hidden])"); await real.click("#now"); await real.waitForSelector("#files");
ok(/files are different now/.test(await text(real, "#files")), "after a change on the website the check says so", await text(real, "#files"));
const errors = [page, same, far, bad, real].flatMap((p) => p.errors); ok(!errors.length, "no page errors", errors.join());

await browser.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
