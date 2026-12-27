// "Ask by phone" and "Phone calls" on the website, in a real browser. The AI is played by ai.mjs.
//   the trial: the company asks, a phone on the page rings, the visitor answers as the solver, the price is in the price talks
//   the real page with a played server: who may be called and when, the call through /voice/ask, the lines of watch_run, "hang up now"
//   my agent: give a number, prove it, pause, delete; nothing of it while there is no phone line
//   node phone/test/site.e2e.mjs [http://127.0.0.1:8099/]   (serve the repo root first; SUPABASE_JS=file plays the CDN)
import { createRequire } from "node:module";
import { answerOf, cors, whoAsks } from "./ai.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.argv[2] || "http://127.0.0.1:8099/", LIB = process.env.SUPABASE_JS || "", SHOTS = process.env.SHOTS || "";
const fails = [];
const ok = (c, what, more = "") => { console.log(`${c ? "PASS" : "FAIL"} ${what}${c || !more ? "" : `  [${String(more).slice(0, 500)}]`}`); if (!c) fails.push(what); };
const browser = await chromium.launch();

async function open(size, server = () => null) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: SHOTS ? 2 : 1 }), page = await ctx.newPage(), seen = { ai: [], posts: [], errors: [] };
  ctx.setDefaultTimeout(15000);
  page.on("pageerror", (e) => seen.errors.push(String(e)));
  await page.addInitScript(() => localStorage.setItem("ib-phone-sound", "off"));
  if (LIB) await ctx.route(/supabase-js/, (r) => r.fulfill({ contentType: "text/javascript", path: LIB }));
  await ctx.route(/\.supabase\.co\//, (route) => {
    const req = route.request(), url = req.url();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const json = (o, status = 200) => route.fulfill({ status, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(o) }).catch(() => {});
    if (url.includes("/agent-llm/")) { const body = JSON.parse(req.postData()); seen.ai.push([whoAsks(body), JSON.stringify(body.messages)]); return json(answerOf(body)); }
    const door = url.split("/functions/v1/voice/")[1], body = JSON.parse(req.postData() || "null");
    seen.posts.push([door || url, body, req.headers().authorization]);
    const r = door && server(door, body);
    return r ? json(r[1], r[0]) : route.abort();
  });
  return { page, seen, shot: async (n) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/site-${n}.png` }); } };
}
const say = async (page, words, expect) => { await page.fill(".hs-say input", words); await page.keyboard.press("Enter"); await page.waitForFunction((x) => (document.querySelector(".hs-log p:last-child:not(.is-me)")?.textContent || "").includes(x), expect, { timeout: 12000 }).catch(async () => ok(false, `the AI answers "${words}" with "${expect}"`, await page.locator(".hs-log").innerText())); };

for (const [name, size] of [["desktop", [1440, 900]], ["phone", [390, 780]]]) { // the trial
  const { page, seen, shot } = await open(size);
  await page.goto(BASE + "index.html?trial=company#offers");
  const lim = page.locator(".ofr .thread", { hasText: "Lim Shu Fen" });
  await lim.locator("[data-ask]").waitFor();
  const all = await page.locator(".ofr .thread").count(), can = await page.locator(".ofr [data-ask]").count();
  ok(can > 0 && can <= all, `${name}: only demo solvers can be called`, `${can} of ${all}`);
  await lim.locator("[data-ask]").click();
  ok(/says that it is an AI[\s\S]*without your company's name[\s\S]*does not know your budget/.test(await lim.innerText()), `${name}: before the call the page says what the AI will and will not say`, await lim.innerText());
  await lim.locator("[data-nocall]").click(); ok(await page.locator(".ph-drawer").count() === 0 && !seen.ai.length, `${name}: "Not now" calls nobody`);
  await lim.locator("[data-ask]").click(); await lim.locator("[data-call]").click();
  await page.click(".hs-yes"); await shot(name + "-ring");
  await say(page, "Yes, speaking", "good time"); await say(page, "Yes, go on", "What do you think?");
  await say(page, "RM 48,000 in twelve weeks", "Shall I send this"); await shot(name + "-call");
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: the drawer fits the screen`);
  await say(page, "Yes, send it", "the company has it now"); await say(page, "goodbye", "Goodbye");
  await lim.locator("text=/They have done this before/").waitFor();
  const t = await lim.innerText();
  ok(/On the phone[\s\S]*Price: RM 48,000 for the whole project, about 12 weeks/.test(t) && /RM 48,000 · 12 weeks by phone/.test(t) && await lim.locator("[data-accept]").count() === 1, `${name}: the price is in the price talks, and only the company can accept it`, t);
  ok(!/thirty/.test(t), `${name}: a price that was not sent is not in the note`, t);
  const org = await page.evaluate(async () => { const w = await IB.trial.ready, c = w.store.get("challenges").find((x) => x.code === "CH001"); return w.store.get("organisations").find((o) => o.id === c.org_id)?.name || ""; });
  ok(!!org && !seen.ai.some(([, m]) => m.includes(org)), `${name}: no agent was given the company's name`, org);
  ok(!seen.posts.length, `${name}: nothing was sent to a server but the questions to the AI`, JSON.stringify(seen.posts));
  await page.keyboard.press("Escape"); ok(await page.locator(".ph-drawer").count() === 0, `${name}: Escape closes the panel`); await shot(name + "-after");
  ok(!seen.errors.length, `${name}: no errors on the page`, seen.errors.join());
  await page.context().close();
}

/** A page of ours with a client that answers from `db`: tables by name, functions by name. */
async function fake(html, db, server) {
  const o = await open([1280, 860], server);
  await o.page.exposeFunction("answer", (kind, name, args) => { const v = db[kind][name]; return v === undefined ? { data: null, error: { message: "Could not find the function" } } : { data: typeof v === "function" ? v(args) : v, error: null }; });
  await o.page.route(BASE + "fake.html", (r) => r.fulfill({ contentType: "text/html", body: `<!DOCTYPE html><meta name="viewport" content="width=device-width"><main id="main"></main><script>window.IB_SUPABASE={url:"https://test.supabase.co/",key:"public"}</script><script src="offers-room.js"></script><script>
    const table = (name) => { let one = false; const keep = []; const q = new Proxy({}, { get: (_t, k) => k === "then" ? (res, rej) => window.answer("tables", name).then((r) => ({ ...r, data: r.data && r.data.filter((row) => keep.every((f) => f(row))) })).then((r) => one ? { ...r, data: (r.data || [])[0] || null } : r).then(res, rej) : (...a) => { if (k === "maybeSingle") one = true; if (k === "eq") keep.push((row) => row[a[0]] === a[1]); if (k === "in") keep.push((row) => a[1].includes(row[a[0]])); return q; } }); return q; };
    window.client = { from: table, rpc: (fn, args) => window.answer("rpc", fn, args), auth: { getSession: async () => ({ data: { session: { access_token: "jwt-of-nadia", user: { id: "u1", user_metadata: {} } } } }) } };
    ${html}</script>` }));
  await o.page.goto(BASE + "fake.html");
  return o;
}
{ // the real page: the server is played
  const lines = [], asks = [], K = (id, e) => ({ id, code: id, challenge_id: "c1", solver_type: "expert", expert_id: e, partner_id: null, rank: 1, score: 90 });
  const db = { tables: { experts: [{ id: "e1", name: "Dr. Lim", claimed_by: "x1", source: "site" }, { id: "e2", name: "Dr. Tan", claimed_by: "x2", source: "site" }, { id: "e3", name: "Dr. Noor", claimed_by: "x3", source: "site" }], partners: [], offers: [], invitations: [], challenges: [{ id: "c1", code: "CH001", title: "Solder joints", status: "receiving", owner_id: "u1" }],
    candidates: [K("k1", "e1"), K("k2", "e2"), K("k3", "e3")], phone_asks: () => asks },
    rpc: { who_takes_calls: [{ candidate_id: "k1", from: 9, to: 18, now: true }, { candidate_id: "k2", from: 9, to: 12, now: false }], watch_run: (a) => ({ ended: lines.some((l) => l.last), events: lines.filter((l) => l.seq > a.p_after) }) } };
  const server = (door, body) => { if (door === "ask") { asks.unshift({ id: "a1", challenge_id: "c1", candidate_id: body.candidate, status: "dialing", result: {}, created_at: new Date().toISOString() }); lines.push({ seq: 1, step: "a", agent: "caller", kind: "agent", state: "doing" }, { seq: 2, step: "1", agent: "caller", kind: "note", state: "done", text: "Dialing" }); return [200, { ask: "a1", run: "r1", token: "t1" }]; }
    if (door === "off") { asks[0].status = "stopped"; lines.push({ seq: 3, step: "2", agent: "caller", kind: "note", state: "off", text: "The call was ended", last: true }); return [200, { off: ["caller"], ended: false, kind: "phone_out" }]; } };
  const { page, seen } = await fake('IB.offers.mountRoom(document.getElementById("main"), { client, pollMs: 400 })', db, server);
  const lim = page.locator(".thread", { hasText: "Dr. Lim" }), tan = page.locator(".thread", { hasText: "Dr. Tan" }), noor = page.locator(".thread", { hasText: "Dr. Noor" });
  await lim.locator("[data-ask]").waitFor();
  ok(/takes calls from 9:00 to 12:00, Malaysian time/.test(await tan.innerText()) && await tan.locator("[data-ask]").count() === 0, "outside the hours a solver chose there is no button, only the hours", await tan.innerText());
  ok(!/calls/.test((await noor.innerText()).replace(/counters/g, "")) && await noor.locator("[data-ask]").count() === 0, "a solver who did not agree to calls: not a word about it", await noor.innerText());
  await lim.locator("[data-ask]").click(); await lim.locator("[data-call]").click();
  await page.waitForFunction(() => /Dialing/.test(document.querySelector(".ph-drawer")?.innerText || ""));
  const [door, body, auth] = seen.posts[0];
  ok(door === "ask" && body.candidate === "k1" && Object.keys(body).length === 1 && auth === "Bearer jwt-of-nadia", "the server is asked with the login of the company, and only told which solver", JSON.stringify(seen.posts[0]));
  await page.keyboard.press("Escape"); await lim.locator("[data-watch]").click();
  await page.waitForFunction(() => /Dialing/.test(document.querySelector(".ph-drawer")?.innerText || "")); ok(seen.posts.length === 1, "the panel can be opened again without a second call");
  await page.locator(".ph-drawer .ap-sw").first().click();
  await lim.locator("text=/The call was ended before there was an answer/").waitFor();
  ok(seen.posts.at(-1)[0] === "off" && seen.posts.at(-1)[1].agent === "caller" && seen.posts.at(-1)[1].off === true && seen.posts.at(-1)[1].token === "t1", "Caller off: the server is told to hang up", JSON.stringify(seen.posts.at(-1)));
  ok(!seen.errors.length, "no errors on the real page", seen.errors.join());
  await page.context().close();
}
{ // the server refuses
  const db = { tables: { experts: [{ id: "e1", name: "Dr. Lim", claimed_by: "x1" }], partners: [], offers: [], invitations: [], challenges: [{ id: "c1", code: "CH001", title: "Solder joints", status: "receiving", owner_id: "u1" }], candidates: [{ id: "k1", challenge_id: "c1", expert_id: "e1", rank: 1 }], phone_asks: [] }, rpc: { who_takes_calls: [{ candidate_id: "k1", from: 0, to: 24, now: true }] } };
  const { page } = await fake('IB.offers.mountRoom(document.getElementById("main"), { client, pollMs: 400 })', db, () => [400, { error: "This solver was called three times today. Try again tomorrow." }]);
  await page.locator("[data-ask]").click(); await page.locator("[data-call]").click();
  ok(await page.waitForFunction(() => /called three times today/.test(document.querySelector(".ph-drawer")?.innerText || ""), null, { timeout: 5000 }).then(() => true, () => false), "a limit of the server is said in words");
  await page.context().close();
  delete db.rpc.who_takes_calls; delete db.tables.phone_asks;
  const old = await fake('IB.offers.mountRoom(document.getElementById("main"), { client, pollMs: 300 })', db);
  await old.page.waitForSelector(".thread"); await old.page.waitForTimeout(900);
  ok(await old.page.locator("[data-ask]").count() === 0 && !old.seen.errors.length, "a server without the phone line: the page is as it was");
  await old.page.context().close();
}
{ // my agent
  let me = { set: false, line: "+1 555 010 0100" }; const calls = [];
  const db = { tables: { experts: [{ id: "e1", code: "DX01", name: "Dr. Lim", university: "Demo", fields: [], claimed_by: "u1" }], partners: [], offer_floors: [], agent_settings: [] },
    rpc: { my_phone: () => me, set_my_phone: (a) => { calls.push(a); me = a.p_phone === null ? { set: false, line: me.line } : { set: true, ends: "789", confirmed: !!me.confirmed, paused: !!a.p_paused, from: a.p_from, to: a.p_to, code: me.confirmed ? null : "482913", until: new Date(Date.now() + 18e5).toISOString(), line: me.line }; return me; } } };
  const { page, seen, shot } = await fake('IB.offers.mountMyAgent(document.getElementById("main"), { client })', db);
  const card = page.locator("#ofr-phone"); await card.locator("[data-phone]").waitFor(); await shot("number");
  await card.locator("[data-phone]").fill("012-345 6789"); await card.locator("[data-agree]").check(); await card.locator("[data-put]").click();
  await card.locator("text=482913").waitFor();
  ok(calls[0].p_agree === true && calls[0].p_from === 9 && calls[0].p_to === 18 && /ends in 789/.test(await card.innerText()) && !/6789/.test(await card.innerText()), "a number needs a tick, and is proved by a call with a code", JSON.stringify(calls[0]));
  me = { ...me, confirmed: true, code: null };
  await card.locator("[data-pause]").waitFor(); ok(true, "after the call the card changes by itself");
  await card.locator("[data-pause]").check(); await card.locator("[data-put]").click(); await card.locator("text=/calls are paused/").waitFor();
  await card.locator("[data-del]").click(); await card.locator("text=/Your number is deleted/").waitFor();
  ok(calls.at(-1).p_phone === null, "\"Delete my number\" deletes it");
  ok(!seen.errors.length, "no errors in my agent", seen.errors.join()); await page.context().close();
  delete db.rpc.my_phone;
  const old = await fake('IB.offers.mountMyAgent(document.getElementById("main"), { client })', db);
  await old.page.locator("#ofr-phone >> text=/not open yet/").waitFor(); ok(await old.page.locator("#ofr-phone input").count() === 0, "without a phone line the card asks for no number, and links to the call on the screen");
  await old.page.context().close();
}
await browser.close();
if (fails.length) { console.log(`\n${fails.length} FAILED`); process.exit(1); }
console.log("\nall passed");
