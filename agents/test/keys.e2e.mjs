// Where a visitor's own AI key goes, in a real browser. No network: every host is played by this file.
// The rule: a key goes only to its provider, straight from the browser. It never reaches IndustryBridge's own servers or
// another provider, also when the page cannot tell which provider the key is from, or when an old saved setup is broken.
//   node agents/test/keys.e2e.mjs [http://127.0.0.1:8099/agents/]   (serve the repo root first)
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.argv[2] || "http://127.0.0.1:8099/agents/", HOME = new URL(BASE).host;
const OURS = "oedcwgsglchkxabybxqu.supabase.co", SITE_TOKEN = "ib-site-default";
const KNOWN = [
  ["Otari", "otk_v1_us_SECRET", "api.otari.ai"], ["Otari EU", "otk_v1_eu_SECRET", "eu.api.otari.ai"], ["OpenRouter", "sk-or-v1-SECRET", "openrouter.ai"],
  ["Groq", "gsk_SECRET", "api.groq.com"], ["OpenAI", "sk-proj-SECRET", "api.openai.com"], ["Anthropic", "sk-ant-SECRET", "api.anthropic.com"],
  ["Google AI Studio", "AIzaSECRET", "generativelanguage.googleapis.com"],
];
const ODD = "odd-SECRET-key", ODD_URL = "https://llm.my-provider.example/v1", ODD_HOST = new URL(ODD_URL).host;
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const fails = [];
const ok = (c, what, more = "") => { console.log(`${c ? "PASS" : "FAIL"} ${what}${c ? "" : " " + more}`); if (!c) fails.push(what); };

const browser = await chromium.launch();
async function visitor(store) {
  const ctx = await browser.newContext(), page = await ctx.newPage(), sent = [], errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.setDefaultTimeout(15000);
  if (store) await ctx.addInitScript((s) => { if (!localStorage.getItem("nsweb-byok-profiles-v1")) localStorage.setItem("nsweb-byok-profiles-v1", s); }, JSON.stringify(store));
  await ctx.route((u) => u.host !== HOME, async (route) => {
    const r = route.request(), host = new URL(r.url()).host;
    if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    sent.push({ host, all: r.url() + JSON.stringify(await r.allHeaders()) + (r.postData() || "") });
    if (r.url().endsWith("/models")) return route.fulfill({ status: 404, headers: cors, body: "" });
    if (r.url().endsWith("/chat/completions")) return route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body:
      `data: ${JSON.stringify({ model: "m", choices: [{ index: 0, delta: { role: "assistant", content: "Hello from " + host } }] })}\n\ndata: ${JSON.stringify({ model: "m", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n` });
    return route.fulfill({ status: 404, headers: cors, body: "" });
  });
  const open = async (path = "") => { await page.goto(BASE + path); if (!path) await page.waitForFunction(() => window.__ib); };
  const ask = async () => {
    await page.waitForFunction(() => window.__ib);
    await page.fill("#ns-input", "Hello"); await page.click("#ns-send");
    await page.waitForFunction(() => /Hello from|Problem: |never sent/.test([...document.querySelectorAll(".ns-msg.bot")].pop()?.innerText || ""));
    return page.locator(".ns-msg.bot").last().innerText();
  };
  const holders = (key) => [...new Set(sent.filter((s) => s.all.includes(key)).map((s) => s.host))].join(",");
  const panel = () => page.click("#ib-model-open");
  return { ctx, page, sent, errors, open, ask, holders, panel };
}

for (const [name, key, host] of KNOWN) {   // pasted into the chat's own settings panel
  const v = await visitor();
  await v.open(); await v.panel(); await v.page.fill("#ns-key", key);
  await Promise.all([v.page.waitForNavigation(), v.page.click("#ns-apply")]);
  const said = await v.ask();
  ok(said.includes("Hello from " + host) && v.holders("SECRET") === host, `${name}: the key goes to ${host} and nowhere else`, `${v.holders("SECRET")} | ${said}`);
  await v.ctx.close();
}
{ // a key nobody recognises, in the panel
  const v = await visitor();
  await v.open(); await v.panel(); await v.page.fill("#ns-key", ODD); await v.page.click("#ns-apply"); await v.page.waitForTimeout(400);
  ok(await v.page.inputValue("#ns-router") === "" && /Provider URL|provider's URL/.test(await v.page.locator("#ns-profile-hint").innerText()), "an unknown key: the page asks for the provider's address and does not guess");
  ok(v.holders(ODD) === "", "an unknown key: nothing was sent", v.holders(ODD));
  await v.page.fill("#ns-router", `https://${OURS}/functions/v1/agent-llm`); await v.page.fill("#ns-model", "m"); await v.page.click("#ns-apply"); await v.page.waitForTimeout(400);
  ok(v.holders(ODD) === "", "our own server is refused as the address, also when typed by hand", v.holders(ODD));
  await v.page.fill("#ns-router", ODD_URL); await v.page.fill("#ns-model", ""); await v.page.click("#ns-apply"); await v.page.waitForTimeout(400);
  ok(v.holders(ODD) === "", "it also needs a model before it starts", v.holders(ODD));
  await v.page.fill("#ns-model", "their-model");
  await Promise.all([v.page.waitForNavigation(), v.page.click("#ns-apply")]);
  const said = await v.ask();
  ok(said.includes(ODD_HOST) && v.holders(ODD) === ODD_HOST, "with an address, it goes only there", `${v.holders(ODD)} | ${said}`);
  await v.ctx.close();
}
{ // the AI model page
  const v = await visitor(), p = v.page, msg = () => p.locator("#msg").innerText(), now = () => p.locator("#now-title").innerText();
  await v.open("settings.html");
  ok(await p.inputValue("#provider") === "" && await p.inputValue("#router") === "", "the AI model page starts with no provider chosen");
  await p.fill("#key", ODD); ok(/cannot tell/.test(await msg()) && await p.inputValue("#router") === "", "an unknown key does not go to the provider the list happens to show");
  await p.click("#check"); await p.click("#save"); await p.waitForTimeout(300);
  ok(v.holders(ODD) === "" && /free site router/.test(await now()), "and it is not sent or saved", v.holders(ODD));
  for (const [name, key, host] of KNOWN) {
    await p.fill("#key", key); await p.click("#check"); await p.waitForFunction(() => !/Checking/.test(document.querySelector("#msg").innerText));
    const got = v.holders("SECRET").split(",").filter(Boolean); v.sent.length = 0;
    ok(got.join() === host, `${name}: "Check the key" asks ${host} only`, got.join());
  }
  await p.fill("#key", "otk_v1_us_SECRET"); await p.fill("#router", "https://api.groq.com/openai/v1"); await p.click("#check"); await p.click("#save"); await p.waitForTimeout(300);
  ok(v.holders("SECRET") === "" && /looks like a key from Otari/.test(await msg()), "a key and another provider's address do not go together", v.holders("SECRET"));
  await p.fill("#key", ""); await p.fill("#key", "otk_v1_us_SECRET"); await p.selectOption("#provider", { label: "Otari · Billing may be required" }); await p.click("#save");
  ok(/your own key: Otari$/.test(await now()), "it is saved under its own provider's name", await now());
  await v.open();
  ok((await v.ask()).includes("api.otari.ai") && v.holders("SECRET") === "api.otari.ai", "and the agents use it there", v.holders("SECRET"));
  ok(v.errors.length === 0, "no page errors", v.errors.join(" | "));
  await v.ctx.close();
}
for (const [what, router] of [["no address", ""], ["our server as its address", `https://${OURS}/functions/v1/agent-llm`]]) {   // left behind by an older version
  const v = await visitor({ version: 1, selectedId: "a", updatedAt: "2026-12-20T00:00:00Z", profiles: [{ id: "a", name: "Old", key: "old-SECRET", model: "m", router, updatedAt: "2026-12-20T00:00:00Z" }] });
  await v.open(); const said = await v.ask();
  ok(v.holders("SECRET") === "" && said.includes(OURS) && v.holders(SITE_TOKEN) === OURS, `an old saved setup with ${what}: the key stays in the browser, the free router answers`, `${v.holders("SECRET")} | ${said}`);
  await v.panel(); ok(/not used/.test(await v.page.locator("#ib-model-where").innerText()), "the AI model panel says why the saved key is not used");
  await v.open("settings.html"); ok(/not used/.test(await v.page.locator("#now-sub").innerText()), "the AI model page says that the saved key is not used");
  await v.ctx.close();
}
await browser.close();
console.log(fails.length ? `${fails.length} failed` : "all passed");
process.exit(fails.length ? 1 : 0);
