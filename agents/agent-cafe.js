// agent-cafe.js · an agent network as people at work in a café. Plain ES module, no dependencies.
//
//   import { mountAgentCafe } from "./agent-cafe.js";
//   const cafe = mountAgentCafe(element, { network, links, labels, cast, art: "./cafe/", onPick: (key) => … });
//   trace.addEventListener("event", (e) => cafe.apply(e.detail));   // the events of the nsDeploy browser runtime
//   cafe.switched("scoper", true);                                  // the visitor turned an agent off (true) or on
//   cafe.speak("scoper", "Hello");                                 // words that the page has from that agent
//   cafe.reset();                                                   // before a new question
//
// Every move comes from an event of the page's own trace: an agent that starts gets its task from the counter, and one
// that searches walks to the shelf or the board. An agent from another website has to cross the bridge. It stops in the
// middle until its trust check has answered: the lamp shows that answer, and on red the bridge goes up. Then it waits at
// the door until the visitor lets it in, and walks back when it is done. Nothing is scripted and nothing is sent
// anywhere. agent-panel.js says the same in words.
import { readNetwork, visitorOf } from "./agent-map.js";
import { paintCafe } from "./cafe-scene.js";
import { peerKey } from "./runtime/agent-switch.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const human = (s) => String(s || "").replace(/^mcp_/, "").replace(/[_-]+/g, " ").trim().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const clip = (s, n) => { s = String(s ?? "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const secs = (ms) => (ms == null ? "" : `${Math.max(0.1, ms / 1000).toFixed(ms < 9500 ? 1 : 0)} s`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const parse = (a) => { if (typeof a !== "string") return a; try { return JSON.parse(a); } catch { return null; } };

const ICONS = {
  task: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h11l2 2v14l-2 2H7l-2-2V5z" fill="#fff7df" stroke="#2a1d18" stroke-width="2"/><path d="M9 8h7M9 12h7M9 16h4" stroke="#5c7a3c" stroke-width="2"/></svg>`,
  result: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 6h7l2 3h11v11H2z" fill="#a6e86b" stroke="#2a1d18" stroke-width="2"/><path d="m8 14 3 3 5-5" fill="none" stroke="#2a1d18" stroke-width="2.4"/></svg>`,
};

// What an agent from another website says when it reaches for something that is not on its pass, and the door host's answer.
const WANTS = {
  mcp: ["Let me call my own server", "That is not on its pass"], remote: ["I will bring in a friend", "One pass, one agent"],
  coded: ["Let me run my own code", "No code from outside"], toolbox: ["Just one quick web request", "Not on its pass either"],
};

const CSS = `
.ac{position:absolute;inset:0;overflow:hidden;background:#86b45c;font:14px/1.4 var(--font-body,Inter,"Segoe UI",system-ui,sans-serif);color:#1b1b18;user-select:none;-webkit-user-select:none}
.ac-px{position:absolute;image-rendering:pixelated;pointer-events:none}
.ac-who,.ac-tag{position:absolute;left:0;top:0;width:max-content;transition:transform var(--t,.8s) linear}
.ac-who{border:0;background:none;padding:0;margin:0;transform:translate(calc(var(--x)*var(--px)*1px - 50%),calc(var(--y)*var(--px)*1px - 100%))}
.ac-tag{z-index:2950;pointer-events:none;transform:translate(calc(var(--x)*var(--px)*1px - 50%),calc((var(--y) - 48)*var(--px)*1px - 100%))} /* name and speech stay in front of the furniture */
button.ac-who{cursor:pointer}
:is(.ac-who,.ac-tag)[hidden]{display:none}
.ac-who img{display:block;height:calc(47*var(--px)*1px);margin:0 auto;filter:drop-shadow(0 3px 0 rgba(40,25,15,.28));transform-origin:50% 100%;animation:ac-breathe 2.6s ease-in-out infinite;animation-delay:var(--d,0s)}
.ac-who.left img{scale:-1 1}
.ac-who.walk img{animation:ac-walk .34s steps(2,jump-none) infinite}
.ac-who.cheer img{animation:ac-cheer .42s ease-out 3}
.ac-who.off img{filter:grayscale(1) brightness(.8) opacity(.65);animation:none}
@keyframes ac-breathe{50%{transform:scaleY(1.018)}}
@keyframes ac-walk{0%{transform:translateY(0) rotate(-3deg)}100%{transform:translateY(-6px) rotate(3deg)}}
@keyframes ac-cheer{50%{transform:translateY(-14px)}}
.ac-name,.ac-lab{font:500 clamp(13px,calc(5.6*var(--px)*1px),18px)/1 var(--font-pixel);white-space:nowrap;background:#2a1d18;color:#f8ead0;box-shadow:0 3px 0 #150d0a}
.ac-name{display:block;padding:5px 8px 6px}
.ac-tag.on .ac-name{background:#a6e86b;color:#1c2b10}.ac-tag.wait .ac-name{background:#ffc24a;color:#2a1d18}.ac-tag.bad .ac-name{background:#c23a2b;color:#fff}
.ac-tag.me .ac-name{background:#fff6df;color:#2a1d18}.ac-tag.off .ac-name{background:#5d5650;color:#e6e0d6}
.ac-who:focus-visible{outline:0}.ac-who:focus-visible+.ac-tag .ac-name{outline:3px solid #fff;outline-offset:3px}
button.ac-who:hover+.ac-tag .ac-name{filter:brightness(1.25)}
.ac-say{position:absolute;left:50%;bottom:calc(100% + 7px);transform:translateX(calc(-50% + var(--sx,0px)));width:max-content;max-width:min(230px,30vw);padding:7px 12px;border-radius:12px;background:#fff;color:#1b1b18;text-align:left;font-size:13.5px;line-height:1.35;box-shadow:0 2px 0 rgba(40,25,15,.25),0 6px 16px rgba(40,25,15,.18);opacity:0;scale:.9;transition:opacity .18s,scale .18s;pointer-events:none}
.ac-say::after{content:"";position:absolute;left:calc(50% - var(--sx,0px) - 6px);bottom:-5px;width:12px;height:12px;background:inherit;rotate:45deg}
.ac-say.show{opacity:1;scale:1}
.ac-say small{color:#6f6f68;font-size:12px;margin-left:5px;white-space:nowrap}
.ac-say.warn{background:#fff3d6}.ac-say.bad{background:#ffe3e3}
.ac-tag.bar .ac-say{left:calc(100% + 9px);bottom:auto;top:-4px;transform:none;max-width:min(210px,26vw)} /* behind the counter: the bubble opens to the side, below the blackboard */
.ac-tag.bar .ac-say::after{left:-5px;bottom:auto;top:13px}
.ac-lab{position:absolute;left:calc(var(--x)*var(--px)*1px);top:calc(var(--y)*var(--px)*1px);transform:translate(calc(-50% + var(--sx,0px)),var(--up,0));padding:5px 8px 6px;font-size:clamp(12px,calc(5*var(--px)*1px),16px);text-align:center;pointer-events:none}
.ac-lab small{display:block;margin-top:3px;font:inherit;color:#a6e86b}
.ac-lab.on,.ac-lab.green{background:#a6e86b;color:#1c2b10}.ac-lab.wait,.ac-lab.amber{background:#ffc24a;color:#2a1d18}.ac-lab.red{background:#c23a2b;color:#fff}
.ac-lab[hidden]{display:none}
.ac-set :is(.ac-who,.ac-tag){transition:none}
.ac-item{position:absolute;left:0;top:0;z-index:3000;width:32px;height:32px;margin:-62px 0 0 -16px;pointer-events:none;transform:translate(calc(var(--x)*var(--px)*1px),calc(var(--y)*var(--px)*1px));transition:transform .62s cubic-bezier(.4,0,.4,1),opacity .2s}
.ac-item svg{display:block;width:100%;filter:drop-shadow(0 4px 3px rgba(40,25,15,.35))}
@media (prefers-reduced-motion:reduce){.ac *,.ac-who.walk img,.ac-who img{animation:none!important;transition:none!important}}
`;

export function mountAgentCafe(el, { network, links = {}, labels = {}, cast = {}, art = "./cafe/", you = "You", onPick = null, onPlan = null } = {}) {
  const doc = el.ownerDocument;
  if (!doc.getElementById("agent-cafe-css")) { const s = doc.createElement("style"); s.id = "agent-cafe-css"; s.textContent = CSS; doc.head.append(s); }
  const g = readNetwork(network, links), visitor = visitorOf(g.peers);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const label = (key, fallback) => labels[key]?.name || fallback;
  el.classList.add("ac");

  // --- the room: painted for the size of the window, and again when that changes --------------------------------------
  const outside = g.peers.length > 0;
  let scene = null, plan = null, bridge = { lamp: "idle", up: false };
  const paint = () => {
    const width = el.clientWidth, height = el.clientHeight;
    if (!width || !height || (plan?.width === width && plan.height === height)) return;
    scene = paintCafe(el, { width, height, shelves: g.services.length, bridge: outside });
    plan = { ...scene.plan, width, height };
    scene.set(bridge);
    el.style.setProperty("--px", plan.px);
    el.classList.add("ac-set");                          // straight to their places, not walking there
    for (const a of actors.values()) put(a, a.spot);
    el.getBoundingClientRect(); el.classList.remove("ac-set");
    for (const l of labs) stick(l);
    onPlan?.(plan);
  };
  const light = (lamp, up = bridge.up) => { bridge = { lamp, up }; scene?.set(bridge); };

  const actors = new Map(), desks = new Map(), labs = [], spans = new Map(), timers = new Set();
  let epoch = 0;                       // a new question cancels whatever was still walking
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  function lab(html, spot, { up = false, hidden = false } = {}) {
    const n = doc.createElement("div"); n.className = "ac-lab"; n.innerHTML = html; n.hidden = hidden; n.style.zIndex = 2900;
    n.style.setProperty("--up", up ? "-100%" : "0"); el.append(n);
    const l = { el: n, spot }; labs.push(l);
    return l;
  }
  function stick(l) {
    const [x, y] = l.spot(plan);
    l.el.style.setProperty("--x", x); l.el.style.setProperty("--y", y); l.el.style.setProperty("--sx", "0px");
    const over = x * plan.px + l.el.offsetWidth / 2 + 6 - plan.width, under = l.el.offsetWidth / 2 + 4 - x * plan.px;
    l.el.style.setProperty("--sx", `${Math.round(over > 0 ? -over : Math.max(0, under))}px`);
  }
  const SPOTS = [["shelfSpot", (p) => [p.shelf.x + 29, p.shelf.y + 77]], ["boardSpot", (p) => [p.board.x + 25, p.board.y + 65]]];
  g.services.forEach((s, i) => {
    const [spot, at] = SPOTS[i % SPOTS.length];
    desks.set(s.url, { ...s, spot, lab: i < SPOTS.length ? lab(esc(label(s.name, human(s.name))), at) : null });
  });
  const lampLab = outside ? lab("", (p) => [p.lamp.x + 7, p.lamp.y - 5], { up: true, hidden: true }) : null;
  const homes = [...new Set(g.peers.map((p) => p.host).filter(Boolean))];
  if (outside) lab(homes.length > 1 ? "Other websites" : `${esc(labels[homes[0]]?.name || homes[0] || "another website")}<small>another website</small>`, (p) => [p.house.x + 31, p.house.y - 4], { up: true });
  function sign(text, cls) { if (!lampLab) return; lampLab.el.hidden = !text; lampLab.el.className = "ac-lab " + (cls || ""); lampLab.el.textContent = text || ""; if (plan) stick(lampLab); }

  // --- the people -------------------------------------------------------------
  function actor(key, name, img, home, { kind = "", about = "", hidden = false } = {}) {
    const n = doc.createElement(kind ? "div" : "button");
    n.className = "ac-who" + (kind ? " " + kind : ""); n.hidden = hidden;
    n.innerHTML = `<img src="${esc(art + img)}.webp" alt="" draggable="false">`;
    n.style.setProperty("--d", `${-(actors.size * 0.7) % 2.6}s`);
    const tag = doc.createElement("div"); tag.className = "ac-tag" + (kind === "me" ? " me" : key === g.front ? " bar" : ""); tag.hidden = hidden; tag.setAttribute("aria-hidden", "true");
    tag.innerHTML = `<span class="ac-say"></span><span class="ac-name">${esc(name)}</span>`;
    const a = { key, name, el: n, tag, home, spot: home, at: [0, 0], queue: Promise.resolve(), waiting: 0 };
    if (!kind) { n.type = "button"; n.dataset.agent = key; n.setAttribute("aria-label", `${name}. ${about} Show what it does`); n.addEventListener("click", () => onPick?.(key)); }
    el.append(n, tag); actors.set(key, a);
    return a;
  }
  const front = g.agents.find((a) => a.name === g.front);
  [front, ...g.agents.filter((a) => a !== front)].filter(Boolean).forEach((a, i) =>
    actor(a.name, label(a.name, human(a.name)), cast[a.name] || "you", (p) => p.homes[i % p.homes.length], { about: labels[a.name]?.about || a.about }));
  const me = actor("@you", you, cast["@you"] || "you", (p) => p.you, { kind: "me" });
  const host = outside ? actor("@host", "Door host", cast["@host"] || "gate-guard", (p) => p.host, { kind: "host" }) : null;
  const desk = actors.get(g.front);
  // Agents from other websites. One who comes while another is here stands a little aside, so that both can be seen.
  const guests = new Map(g.peers.map((peer) => {
    let i = 0;
    const aside = (spot, dx, dy) => (p) => [p[spot][0] + dx * i, p[spot][1] + dy * i], at = { far: aside("far", -6, 5), mid: aside("mid", 12, 0), door: aside("door", 10, 6), inside: aside("inside", -34, 4) };
    return [peer.id, Object.assign(actor(peerKey(peer.url), label(peer.slot, peer.name), cast[peer.slot] || "you", at.far, { about: peer.about, hidden: true }), { peer, at4: at, aside: (n) => { i = n; } })];
  }));

  function put(a, spot) {
    a.spot = spot; a.at = spot(plan);
    for (const n of [a.el, a.tag]) { n.style.setProperty("--x", a.at[0]); n.style.setProperty("--y", a.at[1]); }
    a.el.style.zIndex = Math.round(a.at[1] * 3);
  }

  // --- what people do ------------------------------------------------------
  function say(a, text, { ms = 0, cls = "", note = "" } = {}) {
    if (!a) return;
    const b = a.tag.firstChild;
    clearTimeout(a.quiet);
    if (!text) { b.classList.remove("show"); return; }
    b.className = "ac-say " + cls; b.innerHTML = esc(text) + (note ? `<small>${esc(note)}</small>` : "");
    if (plan && a !== desk) { // keep the bubble inside the picture; the door host's opens to the left, over the room
      const x = a.at[0] * plan.px, half = b.offsetWidth / 2 + 8, lean = a === host ? -Math.max(0, half - 48) : 0;
      b.style.setProperty("--sx", `${Math.round(lean + Math.max(0, half - x) - Math.max(0, x + half - plan.width))}px`);
    }
    b.classList.add("show");
    if (ms) a.quiet = setTimeout(() => b.classList.remove("show"), ms);
  }
  const mark = (a, s) => { a?.tag.classList.remove("on", "wait", "bad"); if (s) a?.tag.classList.add(s); };
  const appear = (a, yes) => { a.el.hidden = a.tag.hidden = !yes; };
  async function walk(a, spot) {
    if (!plan) return;
    const from = a.at; put(a, spot);
    const dx = (a.at[0] - from[0]) * plan.px, dist = Math.hypot(dx, (a.at[1] - from[1]) * plan.px);
    if (still || dist < 4) return;
    const t = Math.min(1.6, Math.max(0.3, dist / (a.waiting > 2 ? 900 : 380)));
    for (const n of [a.el, a.tag]) n.style.setProperty("--t", t.toFixed(2) + "s");
    a.el.classList.toggle("left", dx < -8);
    a.el.classList.add("walk");
    await sleep(t * 1000);
    a.el.classList.remove("walk", "left");
  }
  /** One thing after another for each person, so quick steps can still be seen. */
  function then(a, fn) {
    if (!a) return;
    const mine = epoch;
    a.waiting++;
    a.queue = a.queue.then(() => (mine === epoch ? fn() : null)).catch(() => {}).finally(() => { a.waiting--; });
  }
  async function pass(from, to, kind) {
    if (!from || !to || still || !plan) return;
    const n = doc.createElement("div"); n.className = "ac-item"; n.innerHTML = ICONS[kind];
    n.style.setProperty("--x", from.at[0]); n.style.setProperty("--y", from.at[1]); el.append(n);
    n.getBoundingClientRect();
    n.style.setProperty("--x", to.at[0]); n.style.setProperty("--y", to.at[1]);
    await sleep(620); n.style.opacity = 0; later(() => n.remove(), 220);
  }

  // --- the bridge ----------------------------------------------------------
  const leave = async (a) => {
    if (a.el.hidden) return;
    if (a.spot === a.at4.inside) await walk(a, a.at4.door);
    if (a.spot === a.at4.door) await walk(a, a.at4.mid);
    await walk(a, a.at4.far);
    say(a, ""); mark(a, ""); appear(a, false);
    if (atLamp === a) { light("idle", false); sign(""); }   // the lamp belongs to the last one who was checked
  };
  let atLamp = null;
  let refused = false;                                   // the bridge is up, or will be when the walk back has ended
  function gate(ev, guest) {
    const d = [...desks.values()].filter((x) => x.host === ev.peerOrigin && x.lab);
    if (ev.target !== "network") {                       // may the agents search? The shelf and the board are ours
      d.forEach((x) => x.lab.el.classList.toggle("wait", ev.state === "asked"));
      return;
    }
    if (!guest) return;
    const { far: FAR, mid: MID, door: DOOR, inside: INSIDE } = guest.at4;
    if (ev.state !== "decided") atLamp = guest;
    if (ev.state === "asked") {
      refused = false; light("amber", false); sign("Checking its files…", "amber");
      then(guest, async () => { guest.aside([...guests.values()].filter((o) => o !== guest && !o.el.hidden).length); put(guest, FAR); appear(guest, true); guest.el.getBoundingClientRect(); mark(guest, "wait"); await walk(guest, MID); });
    } else if (ev.state === "checked") {
      if (ev.verdict === "red") {                        // the bridge goes up, and nothing was sent
        refused = true;
        then(guest, async () => {
          mark(guest, "bad"); mark(host, "bad"); await walk(guest, FAR);
          light("red", true); sign("Trust check failed", "red"); say(host, "The bridge is up. Nothing was sent", { cls: "bad" });
        });
      } else if (!ev.files) {
        light("amber", false); sign("Could not check its files", "amber");
        then(guest, async () => say(host, "I cannot see its files, so it waits out there", { cls: "warn" }));
      } else {
        const green = ev.verdict === "green";
        light(green ? "green" : "amber", false); sign(green ? "Trust check ✓" : ev.firstVisit ? "First visit, files read" : "Not sure. You decide", green ? "green" : "amber");
        then(guest, async () => { await walk(guest, DOOR); say(guest, "May I come in?"); say(host, green ? "Files in order. You decide" : "Have a look at its card. You decide", { cls: green ? "" : "warn" }); });
      }
    } else if (ev.state === "decided") {
      if (ev.decision === "allow") then(guest, async () => { say(host, "Go ahead", { ms: 1800 }); say(guest, "Thank you!", { ms: 1500 }); mark(guest, "on"); if (guest.spot !== DOOR) await walk(guest, DOOR); await walk(guest, INSIDE); });
      else if (refused) return;                          // it goes back by itself, and the bridge stays up
      else then(guest, async () => { say(guest, guest.off ? "" : "All right. Maybe another time", { ms: 1800 }); say(host, ""); await sleep(guest.off || still ? 0 : 900); await leave(guest); });
    }
  }

  // --- events --------------------------------------------------------------
  const above = (id) => { for (let i = 0; id && i < 40; i++) { const s = spans.get(id); if (!s) return null; if (s.who) return s.who; id = s.parent; } return null; };
  const phrase = (key, which, fallback) => labels[key]?.[which] || fallback;

  function apply(ev) {
    if (!ev) return;
    const { phase, kind } = ev, guest = guests.get(visitor(ev)?.id) || null, INSIDE = guest?.at4.inside, DOOR = guest?.at4.door;
    if (kind === "run" && phase === "start") { reset(); then(desk, async () => { mark(desk, "on"); say(desk, phrase(g.front, "doing", "Let me see who can help…")); }); }
    if (phase === "start" && ev.id) spans.set(ev.id, { parent: ev.parent, who: null });
    if (phase === "update") {
      if (kind === "model_call" && ev.waitingMs && spans.get(ev.id) && spans.get(ev.id).waited !== ev.waitingMs) {
        spans.get(ev.id).waited = ev.waitingMs;
        const a = above(ev.parent) || desk;
        then(a, async () => say(a, "The free AI is busy. I will try again", { cls: "warn", note: `in ${Math.round(ev.waitingMs / 1000)} s` }));
      }
      return;
    }
    if (kind === "gate") gate(ev, guest);
    else if (kind === "agent") {
      const from = !!guest, a = guest || actors.get(ev.agent);
      if (!a) return;
      if (phase === "start") {
        spans.get(ev.id).who = a;
        if (a === desk) return;
        if (from) then(a, async () => { mark(a, "on"); say(a, phrase(ev.agent, "doing", "Working on it…")); });
        else then(a, async () => {
          say(desk, `${a.name}, this one is for you`, { ms: 1600 });
          await pass(desk, a, "task");
          mark(a, "on"); say(a, phrase(ev.agent, "doing", "Working on it…"));
        });
      } else if (phase === "end" && a !== desk && !from) {
        const bad = ev.status === "error";
        then(a, async () => {
          await walk(a, a.home);
          if (a.off) return;
          mark(a, bad ? "bad" : "");
          say(a, bad ? "I could not finish this" : phrase(ev.agent, "did", "Done"), { ms: 5200, cls: bad ? "bad" : "", note: bad ? "" : secs(ev.durationMs) });
          if (!bad) await pass(a, desk, "result");
        });
      }
    } else if (kind === "mcp_call" && ev.method === "tools/call") {
      const d = desks.get(ev.url), a = above(ev.parent);
      if (!d || !a) return;
      const args = parse(ev.args), q = args?.arguments?.query || args?.arguments?.topic || "";
      if (phase === "start") then(a, async () => {
        const i = [...actors.values()].indexOf(a) % 3;
        await walk(a, (p) => [p[d.spot][0] + (d.spot === "shelfSpot" ? 1 : -1) * i * 12, p[d.spot][1] + i * 4]);
        d.lab?.el.classList.add("on"); say(a, q ? `Searching “${clip(q, 54)}”` : "Looking it up…");
        await sleep(a.waiting > 3 ? 350 : 900);
      });
      else if (phase === "end") then(a, async () => {
        const bad = ev.status === "error";
        d.lab?.el.classList.remove("on");
        if (a.off) return;
        say(a, bad ? "The search did not answer" : "Got it", { ms: bad ? 0 : 1500, cls: bad ? "bad" : "", note: bad ? "" : secs(ev.durationMs) });
        await sleep(a.waiting > 3 ? 150 : 450);
        if (a.waiting < 2) await walk(a, a === guest ? INSIDE : a.home);
      });
    } else if (kind === "pass_refused" && outside) {           // it wanted more than its pass gives, or our own agent did
      const mine = ev.what !== "again" && guest && WANTS[ev.what];
      if (mine) then(guest, async () => { mark(guest, "on"); say(guest, mine[0], { cls: "warn" }); await sleep(still ? 0 : 900); say(host, mine[1], { cls: "warn", ms: 2600 }); await sleep(still ? 0 : 700); });
      else if (ev.what === "again") then(desk, async () => { say(host, "It had its one visit", { cls: "warn", ms: 2600 }); });
    } else if (kind === "remote_fetch" && phase === "end" && ev.status === "error" && guest) {
      const swapped = /not the ones/i.test(ev.error || "");
      then(guest, async () => {
        say(host, swapped ? "Its files changed after the check. Out it goes" : "Its files did not load", { cls: "bad" }); mark(guest, "bad");
        await leave(guest);
        if (swapped) { light("red", true); sign("Files changed", "red"); }
      });
    } else if (kind === "remote_call" && guest) {
      if (phase === "start") then(guest, async () => { appear(guest, true); if (guest.spot !== INSIDE) await walk(guest, INSIDE); say(desk, `Welcome, ${guest.name}. Here is the question`, { ms: 1800 }); await pass(desk, guest, "task"); mark(guest, "on"); });
      if (phase === "end") then(guest, async () => {
        const bad = ev.status === "error";
        await walk(guest, INSIDE);
        if (guest.off) return leave(guest);
        mark(guest, bad ? "bad" : "");
        say(guest, bad ? "Sorry, I could not finish this" : phrase(guest.peer.slot, "bye", "Here is my list. Goodbye!"), { ms: 3200, cls: bad ? "bad" : "", note: bad ? "" : secs(ev.durationMs) });
        if (!bad) await pass(guest, desk, "result");
        await sleep(still ? 0 : 1500);
        if (labels[guest.peer.slot]?.search) { say(guest, ""); say(host, labels[guest.peer.slot].search, { ms: 4200 }); await walk(guest, DOOR); await sleep(still ? 0 : 1300); } // its bag is looked into at the door
        await leave(guest);                              // its pass ends with its answer
      });
    } else if (kind === "run" && phase === "end") {
      const bad = ev.status === "error", mine = epoch;
      Promise.race([Promise.all([...actors.values()].map((a) => a.queue)), sleep(3500)]).then(() => {
        if (mine !== epoch) return;
        mark(desk, bad ? "bad" : "");
        say(desk, bad ? "That did not work" : phrase(g.front, "did", "The answer is on the board"), { ms: bad ? 0 : 6000, cls: bad ? "bad" : "", note: bad ? "" : secs(ev.durationMs) });
        if (!bad) for (const a of actors.values()) if (!a.el.hidden && !a.off) { a.el.classList.add("cheer"); later(() => a.el.classList.remove("cheer"), 1400); }
      });
    }
  }

  function switched(key, off) {
    const a = actors.get(key);
    if (!a) return;
    a.off = off; for (const n of [a.el, a.tag]) n.classList.toggle("off", off);
    if (!off) return;
    mark(a, ""); say(a, "");
    then(a, () => (a.peer ? leave(a) : walk(a, a.home)));
  }

  function reset() {
    epoch++;
    timers.forEach(clearTimeout); timers.clear(); spans.clear();
    el.querySelectorAll(".ac-item").forEach((n) => n.remove());
    for (const d of desks.values()) d.lab?.el.classList.remove("on", "wait");
    for (const a of actors.values()) {
      a.queue = Promise.resolve(); a.waiting = 0;
      clearTimeout(a.quiet); say(a, ""); mark(a, ""); a.el.classList.remove("cheer", "walk", "left");
      if (a.peer) { appear(a, false); if (plan) put(a, a.home); } else walk(a, a.home);
    }
    atLamp = null; light("idle", false); sign("");
  }

  paint();
  const seen = new ResizeObserver(() => paint()); seen.observe(el);
  return { apply, reset, switched, settled: () => Promise.all([...actors.values()].map((a) => a.queue)), greet: (text) => say(desk, text),
    speak: (key, text) => { const a = actors.get(key); if (a) then(a, async () => { for (const o of actors.values()) if (o !== a) say(o, ""); say(a, clip(text, 110), { ms: 9000 }); await sleep(still ? 0 : 1100); }); }, // words that the page has from the agent itself (agents/talk/)
    ask: (text) => say(me, clip(text, 70), { ms: 6000 }), graph: g, get plan() { return plan; }, get bridge() { return bridge; } };
}
