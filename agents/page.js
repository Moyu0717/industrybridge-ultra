// The IndustryBridge agents page: starts the browser runtime, then adds the first screen, the café, the agents panel and
// saved runs. The café, the panel and the map all show the same trace of what the browser really does.
import { boot } from "./runtime/index.js";
import { getSelectedByokProfile, isUsableByokSetup, loadTabByokSetup, saveTabByokSetup, selectByokProfile, setSiteRouter } from "./runtime/byok.js";
import { renderMarkdown } from "./runtime/cruse-render.js";
import { displayNames } from "./runtime/turn-status.js";
import { trustCheck } from "./trust-card.js";
import { mountAgentMap } from "./agent-map.js";
import { mountAgentCafe } from "./agent-cafe.js";
import { mountAgentPanel } from "./agent-panel.js";
import { panelAgents, stepsFromTrace } from "./agent-steps.js";
import { AgentSwitch, peerKey } from "./runtime/agent-switch.js";
import { mountGuide } from "./guide.js";
import { peopleIn, proofCards } from "./proof.js";
import { receiptsFrom, showReceipt } from "./receipt.js";

const DATA_HOST = "oedcwgsglchkxabybxqu.supabase.co";
const ROUTER = `https://${DATA_HOST}/functions/v1/agent-llm`;
const $ = (s, r = document) => r.querySelector(s);
const app = $("#app");

// Plain names for the people reading the map. The published network file keeps the technical ones.
const LABELS = {
  concierge: { name: "Concierge", about: "Takes your question and shares out the work" },
  scoper: { name: "Scoper", about: "Writes the brief", doing: "Writing the brief…", did: "The brief is ready" },
  matchmaker: { name: "Matchmaker", about: "Finds experts and companies", doing: "Looking for people who can help…", did: "Here are my matches" },
  program_scout: { name: "Program Scout", about: "Finds hackathons", doing: "Looking for hackathons…", did: "Here is what I found" },
  university: { name: "University Agent", about: "Finds researchers by their papers. Our own demo: no university runs it", bye: "Here are the papers. Goodbye!" },
  research_liaison: { name: "Research Liaison", doing: "Looking who published on this…" },
  sponsors: { name: "Sponsor Scout", about: "Ranks likely sponsors" },
  sponsor_ranker: { name: "Sponsor Ranker", doing: "Ranking likely sponsors…" },
  "ib-match": { name: "Experts and companies", about: "University experts, solution companies" },
  "ib-data": { name: "Programs and events", about: "Open programs, past hackathons" },
  [DATA_HOST]: { name: "IndustryBridge data", about: "read-only search" },
  // what a search looks through, for the lines "Searched …" in the panel
  search_library: { what: "past events" }, search_partners: { what: "companies" }, get_challenge: { what: "one challenge" }, get_program: { what: "one program" },
};
// Who plays whom in the café (artwork from the Meetup Hall).
const CAST = { concierge: "concierge", scoper: "scoper", matchmaker: "matchmaker", program_scout: "program-scout", sponsors: "sponsor-scout", university: "university-agent", "@you": "you", "@host": "gate-guard" };
const ASKS = [
  { who: "Company", text: "Who can spot PCB defects with cameras at our Melaka factory?" },
  { who: "Student", text: "Find AI hackathons in Malaysia I can join as a student." },
  { who: "Organiser", text: "Who could sponsor an AI hackathon in Johor Bahru for 150 students?" },
];

for (const [k, v] of Object.entries(LABELS)) if (v.name) displayNames[k] = v.name;

// Café or simple view: the address (?view=chat) wins, then the visitor's last choice. Small windows get the simple view.
// The agents panel stands beside the page on a wide window, lies over it on a smaller one, and is a sheet on a phone.
const small = matchMedia("(max-width: 940px)"), wide = matchMedia("(min-width: 1200px)");
let view = new URLSearchParams(location.search).get("view") || recall("ib-agents-view") || "cafe";
function recall(k) { try { return localStorage.getItem(k); } catch { return null; } }
function keep(k, v) { try { localStorage.setItem(k, v); } catch { /* private window */ } }
function paintView() {
  app.dataset.view = view === "chat" || small.matches ? "chat" : "cafe";
  $("#ib-cafe").hidden = app.dataset.view !== "cafe";
  document.querySelectorAll(".ib-view button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === app.dataset.view)));
}
paintView();
const side = $("#ib-side"), sideOpen = $("#ib-side-open");
function showSide(on) { side.hidden = !on; app.dataset.side = on ? "open" : "closed"; sideOpen.setAttribute("aria-expanded", String(on)); }
showSide(wide.matches && recall("ib-agents-side") !== "closed");

const siteBase = new URL("./", location.href).href.replace(/\/$/, "");
// Visitors with no key of their own use the site's default router (agent-llm). The runtime needs a non-empty credential
// before it calls a real router, so it gets a fixed, public site token: not a secret, it only marks "site default".
// A visitor who saved their own key and their provider's address keeps using those. The runtime refuses to send any key
// but the site token to our router, so a visitor's key never reaches us.
const SITE_TOKEN = "ib-site-default";
setSiteRouter(ROUTER, SITE_TOKEN);
const own = loadTabByokSetup(getSelectedByokProfile());
const agentSwitch = new AgentSwitch(); // who the visitor turned off
const opts = {
  originUrl: siteBase,
  sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase + "/").href,
  agentSwitch,
  agentLabel: (key) => names.get(key),
  trustCheck, // before a partner site is contacted: its trust card. A red card blocks it.
  // Plain words for the permission prompt.
  describePeer: (info) => info.kind !== "mcp"
    ? { peerLabel: LABELS[info.peerLabel]?.name || info.peerLabel, title: `Let ${LABELS[info.peerLabel]?.name || info.peerLabel} in? It is an agent on another website.`, about: LABELS[info.peerLabel]?.about }
    : info.peerOrigin === DATA_HOST
      ? { peerLabel: "IndustryBridge data", title: "Let the agents search IndustryBridge data?", why: "They look up experts, companies, programs and past events. It is read-only: nothing is saved." }
      : { peerLabel: info.peerOrigin, title: `Let the agents use ${info.peerOrigin}?`, why: "This is not an IndustryBridge service. The text below is sent to it." },
  // What an agent from another website may get and do. If this file cannot be read, partners get the guest pass.
  passes: await fetch("./passes.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
  answerHosts: [location.host, "neohxy.github.io", "ib-university-demo.github.io", "moyu0717.github.io"],
};
const names = new Map(); // agent key -> the name the visitor knows
const ownKey = isUsableByokSetup(own);
if (!ownKey) { opts.byokKey = SITE_TOKEN; opts.router = ROUTER; }

start().catch((e) => { $('[data-ns-slot="chat"]').textContent = "The agents could not start: " + e.message; console.error(e); });

async function start() {
  const { engine, trace } = await boot(app, opts);
  const links = (await fetch("./links.json", { cache: "no-store" }).then((r) => r.json()).catch(() => ({}))).networks?.industrybridge || {};
  const shared = { network: engine.top.network.config, links, labels: LABELS, cast: CAST, passes: opts.passes, ownKey };
  const art = new URL("cafe/", siteBase + "/").href;
  const map = mountAgentMap($("#ib-map"), { ...shared, siteLabel: "This website" });
  const cafe = mountAgentCafe($("#ib-cafe"), { ...shared, art, onPick: (key) => { showSide(true); panel.show(key); }, onPlan: layBoard });
  const rows = panelAgents(shared);
  rows.forEach((r) => names.set(r.key, r.name));
  const panel = mountAgentPanel($("#ib-panel"), {
    agents: rows, art,
    onSwitch: (keys, off) => agentSwitch.set(keys, off),
    onClose: () => { showSide(false); keep("ib-agents-side", "closed"); sideOpen.focus(); },
    onChange: (c) => {
      sideOpen.textContent = "Agents" + (c.waiting ? ` · ${c.waiting} waiting for you` : c.working ? ` · ${c.working} working` : c.off ? ` · ${c.off} off` : " · all resting");
      sideOpen.classList.toggle("wait", c.waiting > 0);
    },
  });
  sideOpen.addEventListener("click", () => { showSide(true); keep("ib-agents-side", "open"); $(".ap-close").focus({ preventScroll: true }); });
  side.addEventListener("keydown", (e) => { if (e.key === "Escape") $(".ap-close").click(); });
  const steps = stepsFromTrace(panel, shared);
  const show = (keys, off) => keys.forEach((k) => { panel.switched(k, off); cafe.switched(k, off); });
  agentSwitch.addEventListener("change", (e) => show(e.detail.keys, e.detail.off));
  show(rows.map((r) => r.key).filter((k) => agentSwitch.isOff(k)), true);
  mountModelPanel();
  const HELLO = "Hello! Tell me your problem";
  cafe.greet(HELLO);
  let replaying = false;
  // one event for all three; the map takes the questions to the visitor through its own two calls
  function play(ev) {
    if (ev.kind === "gate" && ev.state === "asked") map.waiting(ev);
    if (ev.kind === "gate" && ev.state === "decided") map.decided(ev);
    if (ev.kind === "gate" && ev.state === "asked" && app.dataset.view === "cafe") showSide(true); // the question is in the panel
    map.apply(ev); cafe.apply(ev); steps.apply(ev);
    if (ev.kind === "model_call" && ev.waitingMs) { // on a phone this line is all there is to see
      const t = document.querySelector(".ns-turn-status-text");
      if (t) t.textContent = `The free AI is busy. Trying again in ${Math.round(ev.waitingMs / 1000)} seconds…`;
    }
    if (ev.kind === "gate" && ev.target === "network") { // the line under the question, while the visitor decides
      const t = document.querySelector(".ns-turn-status-text"), who = names.get(peerKey(ev.peerUrl)) || ev.peerOrigin;
      if (t && ev.state !== "decided") t.textContent = ev.state === "asked" ? `Checking ${who} on the bridge…` : ev.verdict === "red" ? `${who} may not come in` : ev.files ? `${who} is at the door. You decide` : `${who} waits outside. You decide`;
    }
  }
  trace.addEventListener("event", (e) => { if (!replaying) play(e.detail); });
  const quiet = () => { map.reset(); cafe.reset(); steps.reset(); cafe.greet(HELLO); };

  // Our sample experts and companies are made up and carry "(demo …)" in the data. A model sometimes leaves that out, so the
  // page puts it back wherever such a name appears in an answer.
  const MADE_UP = /(Lensa Automation|Pintar Vision Integrators|Lim Shu Fen|Ravi Chandran|Amirul Hakim)(?!\s*\((?:demo|fictional))/g;
  new MutationObserver((list) => {
    for (const el of new Set(list.map((m) => (m.target.nodeType === 1 ? m.target : m.target.parentElement)?.closest(".ns-msg.bot") || null).concat([...$("#ns-msgs").querySelectorAll(".ns-msg.bot:last-child")]))) {
      if (!el) continue;
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [];
      while (w.nextNode()) nodes.push(w.currentNode);
      nodes.forEach((n, i) => {
        const next = nodes[i + 1]?.data ?? "";
        const t = n.data.replace(MADE_UP, (name, _x, at) => (at + name.length === n.data.length && /^\s*\((demo|fictional)/.test(next) ? name : name + " (demo)"));
        if (t !== n.data) n.data = t;
      });
    }
  }).observe($("#ns-msgs"), { childList: true, subtree: true, characterData: true });

  // --- first screen ---------------------------------------------------------
  const msgs = $("#ns-msgs"), input = $("#ns-input"), send = $("#ns-send");
  input.placeholder = "Describe a problem, or ask about hackathons";
  input.setAttribute("aria-label", "Ask the agents");
  const welcome = document.createElement("div");
  welcome.className = "ib-welcome"; welcome.dataset.welcome = "true";
  welcome.innerHTML = `<h1>Bring a problem. The agents find who can solve it.</h1>
    <p>Four agents work here in your browser, and two more live on other websites. No key needed, and they ask before they contact anyone.</p>
    <button type="button" class="ib-guide">Not sure what to write? Let our agent ask you</button>
    <div class="ib-asks">${ASKS.map((a, i) => `<button type="button" class="ib-ask" data-ask="${i}"><em>${a.who}</em><span>${a.text}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>`).join("")}</div>
    <p class="ib-replays" hidden></p>`;
  msgs.append(welcome);
  // In the café an open question stands at the top of the panel, and a refused trust card stays there until the next
  // question. In the simple view both are part of the chat.
  const gate = $("#ib-gate"), seats = new Map();     // a card in the panel -> its place in the chat
  const OPEN = ".ns-consent-actions, .ib-trust-red";
  function placeConsents() {
    const inCafe = app.dataset.view === "cafe";
    for (const n of msgs.querySelectorAll(".ns-consent")) if (inCafe && n.querySelector(OPEN)) { const seat = document.createComment("prompt"); n.before(seat); seats.set(n, seat); gate.append(n); }
    for (const [n, seat] of seats) if (!inCafe || !n.querySelector(OPEN)) { seat.isConnected ? seat.replaceWith(n) : n.remove(); seats.delete(n); }
  }
  new MutationObserver(placeConsents).observe(gate, { childList: true, subtree: true });
  // The blackboard: the questions to pick from, then the question at work, then the answer. The answer can be folded away
  // to look at the café.
  const fold = $("#ib-fold");
  function paintBoard() {
    const asked = [...msgs.querySelectorAll(".ns-msg.user")].pop();
    const answered = !!asked && [...msgs.children].some((n) => n.matches(".ns-msg.bot:not(.ns-turn-status,.ns-consent)") && asked.compareDocumentPosition(n) & 4);
    const stage = !asked ? "ask" : answered ? "answer" : "work";
    if (stage !== app.dataset.stage) { app.dataset.stage = stage; app.dataset.fold = ""; }
    fold.hidden = stage !== "answer" || app.dataset.view !== "cafe";
    fold.textContent = app.dataset.fold ? "Show the answer" : "Look at the café";
  }
  fold.addEventListener("click", () => { app.dataset.fold = app.dataset.fold ? "" : "yes"; paintBoard(); toQuestion(); });
  // the board starts at the latest question, so an answer is read from its first line
  const toQuestion = () => { const q = [...msgs.querySelectorAll(".ns-msg.user")].pop(); if (q && app.dataset.view === "cafe") msgs.scrollTop = q.offsetTop - 12; };
  new MutationObserver((list) => {
    placeConsents(); paintBoard();
    if (list.some((m) => [...m.addedNodes].some((n) => n.classList?.contains("bot") && !n.classList.contains("ns-turn-status")))) requestAnimationFrame(toQuestion);
  }).observe(msgs, { childList: true });
  paintBoard();
  const run = (text) => { stopReplay(); input.value = text; send.click(); };
  // A question of the visitor's own, sent with the button or with Enter: a saved run ends first, and what the last question
  // left in the panel goes. While a turn runs, a second message only adds to it: an open question to the visitor stays.
  function beforeSend() {
    if (!input.value.trim() || $(".ns-inputbar").dataset.turnActive === "true") return;
    if (msgs.querySelector("[data-replay]") || replaying) { stopReplay(); quiet(); }
    gate.replaceChildren(); seats.clear();
  }
  send.addEventListener("click", beforeSend, true);
  app.addEventListener("keydown", (e) => { if (e.target === input && e.key === "Enter" && !e.isComposing) beforeSend(); }, true);
  const guide = mountGuide({ art, send: run, ask: async (messages) => { // the free router, or the visitor's own provider and key
    const r = await fetch(`${ownKey ? own.router.replace(/\/$/, "") : ROUTER}/chat/completions`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${ownKey ? own.key : SITE_TOKEN}` }, signal: AbortSignal.timeout(9000),
      body: JSON.stringify({ model: ownKey ? own.model : "ib-agent", messages, temperature: 0.2, max_tokens: 2500, stream: false }) });
    return r.ok ? (await r.json()).choices?.[0]?.message?.content || "" : "";
  } });
  welcome.querySelector(".ib-guide").addEventListener("click", () => guide.open());
  welcome.addEventListener("click", (e) => { const b = e.target.closest("[data-ask]"); if (b) run(ASKS[b.dataset.ask].text); });
  $("#ns-newchat").addEventListener("click", () => { stopReplay(); msgs.querySelectorAll(".ib-slip,.ib-proof").forEach((n) => n.remove()); gate.replaceChildren(); seats.clear(); quiet(); paintBoard(); });

  // --- the receipt of an agent from another website: what it got, used and was refused. Only for a visit that really took
  // place here, so a saved run has none.
  let asked = 0;                                      // where the events of the question at work begin
  trace.addEventListener("event", ({ detail: ev }) => {
    if (ev.kind !== "run" || ev.origin !== location.host) return;
    if (ev.phase === "start") { asked = trace.events.length - 1; return; }
    const mine = trace.events.slice(asked);
    if (ev.phase === "end" && ev.status !== "error") setTimeout(() => showProof(mine), 50); // under the answer, which the chat adds first
    if (ev.phase === "end") for (const receipt of receiptsFrom(trace.events, { from: asked, nameOf: (url) => names.get(peerKey(url)) })) setTimeout(() => {
      const d = document.createElement("div"); d.className = "ib-slip";
      d.innerHTML = `<span></span><button type="button">See its receipt</button>`;
      d.firstChild.textContent = `${receipt.name} went back over the bridge.`;
      d.lastChild.onclick = () => showReceipt(receipt, new URL("receipt.html", siteBase + "/"));
      msgs.append(d);
    }, 60);
  });

  // The papers behind the researchers whom the answer names, from the search result itself (proof.js).
  function showProof(events, replayed = false) {
    const answer = events.filter((e) => e.kind === "agent_result").pop()?.text ?? "", people = peopleIn(events, answer);
    if (!people.length) return;
    const box = proofCards(people); if (replayed) box.dataset.replay = "1";
    msgs.append(box); toQuestion();
  }

  // --- saved runs: a real run recorded earlier, played back without calling any AI ----------------------------------
  const saved = await fetch("./examples/index.json").then((r) => (r.ok ? r.json() : [])).catch(() => []);
  let timers = [], shown = 0;   // shown: which saved run is on the board; a file that arrives after that is not played
  function stopReplay() {
    timers.forEach(clearTimeout); timers = []; replaying = false; shown++;
    msgs.querySelectorAll("[data-replay]").forEach((n) => n.remove());
  }
  async function replay(entry) {
    stopReplay(); quiet();
    const mine = shown, rec = await fetch("./examples/" + entry.file).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (mine !== shown || !rec) return;
    replaying = true;
    const add = (cls, fill) => { const d = document.createElement("div"); d.className = cls; d.dataset.replay = "1"; fill(d); msgs.append(d); msgs.scrollTop = msgs.scrollHeight; return d; };
    add("ns-msg user", (d) => { d.textContent = rec.question; });
    add("ib-recorded", (d) => {
      d.innerHTML = `<span>Saved run from ${new Date(rec.recorded_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}, played back. No AI is called.</span><button type="button">Run it live</button>`;
      d.querySelector("button").onclick = () => { $("#ns-newchat").click(); run(rec.question); };
    });
    const status = add("ns-msg bot ns-turn-status", (d) => { d.innerHTML = `<span class="ns-turn-status-spinner"></span><span class="ns-turn-status-text">Working…</span>`; });
    // the real run took longer; pauses are shortened to at most 0.9 s, or 1.8 s in the café, where people have to walk
    const slow = app.dataset.view === "cafe" ? 2 : 1;
    let at = 0, last = rec.events[0]?.t ?? 0;
    for (const ev of rec.events) {
      at += Math.min(900, Math.max(0, ev.t - last) / 3) * slow; last = ev.t;
      timers.push(setTimeout(() => play(ev), at));
      if (ev.kind === "gate" && ev.target === "network") at += 800 * slow;   // time to see each step on the bridge
    }
    timers.push(setTimeout(() => { status.remove(); add("ns-msg bot", (d) => renderMarkdown(d, rec.answer)); showProof([...rec.events, { kind: "agent_result", text: rec.answer }], true); replaying = false; }, at + 250));
  }
  if (saved.length) {
    const p = welcome.querySelector(".ib-replays"); p.hidden = false;
    p.append("In a hurry? Watch a saved run for ");
    saved.forEach((s, i) => { const b = document.createElement("button"); b.type = "button"; b.textContent = s.title; b.onclick = () => replay(s); p.append(i ? " · " : "", b); });
    const wanted = new URLSearchParams(location.search).get("replay");
    if (wanted) { const hit = saved.find((s) => s.id === wanted) || saved[0]; replay(hit); }
  }

  // --- switches -------------------------------------------------------------
  const setView = () => { paintView(); placeConsents(); paintBoard(); requestAnimationFrame(toQuestion); };
  $(".ib-view").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-view]"); if (!b) return;
    view = b.dataset.view; keep("ib-agents-view", view);
    setView();
  });
  small.addEventListener("change", setView);
  const log = $("#ib-log");
  const paintLog = () => { log.textContent = app.dataset.dev === "true" ? "Hide the technical log" : "Show the technical log"; };
  log.addEventListener("click", () => { $("#ns-devtoggle").click(); paintLog(); });
  paintLog();
  wide.addEventListener("change", () => showSide(wide.matches && recall("ib-agents-side") !== "closed"));
  window.__ib = { map, cafe, panel, replay: (id) => replay(saved.find((s) => s.id === id) || saved[0]) };
}

// Where the board and the input stand: they belong to the café's wall and floor, which move with the window.
function layBoard(p) {
  const s = $(".ib-stage").style;
  s.setProperty("--px", p.px); s.setProperty("--room", p.RX * p.px + "px"); s.setProperty("--floor", p.low * p.px + "px"); s.setProperty("--wall", p.WL * p.px + "px");
}

// The AI model panel: which AI answers now, and the runtime's own form for a visitor's key.
function mountModelPanel() {
  const panel = $("#ib-model"), button = $("#ib-model-open"), key = $("#ns-key");
  $("#ib-model-now").textContent = ownKey ? "Your own key is in use" : "Free AI, no key needed";
  $("#ib-model-where").textContent = ownKey ? `Model ${own.model}. Your browser sends it only to ${new URL(own.router).host}.`
    : (own.key ? "Your saved key is not used, because its provider address or model is missing. Add them below. " : "") + "About 150 calls a day for each visitor, on providers that do not train on your data.";
  $(".ns-settings", panel).open = true;
  $(".ns-key-help", panel).hidden = !!key.value;
  const show = (on) => {
    panel.hidden = !on; button.setAttribute("aria-expanded", String(on));
    if (on) key.focus({ preventScroll: true }); else button.focus();
  };
  button.addEventListener("click", () => show(panel.hidden));
  $("#ib-model-close").addEventListener("click", () => show(false));
  panel.addEventListener("keydown", (e) => { if (e.key === "Escape") show(false); });
  const free = $("#ib-model-free");
  free.hidden = !own.key;
  free.addEventListener("click", () => { selectByokProfile(""); saveTabByokSetup(null); location.reload(); });
}
