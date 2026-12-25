// agent-panel.js · who is working, what each one did, does now and means to do next, what it got, and a switch to turn
// it off. Plain ES module, no dependencies. It knows nothing about where its records come from, so the same panel can
// show agents in the browser (agent-steps.js), a phone call or a jury.
//
//   const panel = mountAgentPanel(element, { agents: [{ key, name, img, site, never, stop }], art: "./cafe/", onSwitch: (keys, off) => … });
//   panel.step("scoper", { id: "7", state: "doing", text: "Writing the brief" });     // doing | wait | done | failed | off
//   panel.step("scoper", { id: "7", state: "done", ms: 1200 });
//   panel.plan("scoper", [{ id: "answer", text: "Write the answer" }]);               // what it says it will do next
//   panel.facts("scoper", { got: "…", may: "…", model: "…" });
//   panel.status("scoper", "on");                                                     // idle | on | check | hear | wait | done | bad
//
// Steps are facts from the program that runs the agent. A plan is only what the agent says: it is shown in grey, and it
// is ticked by a step with the same id and by nothing else. What is left when the agent stops is shown as "Not done".
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const clip = (s, n) => { s = String(s ?? "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const secs = (ms) => `${Math.max(0.1, ms / 1000).toFixed(ms < 9500 ? 1 : 0)} s`;
const clock = (at) => new Date(at).toLocaleTimeString("en-GB");

const STATUS = { idle: "Resting", on: "Working", check: "Being checked", hear: "Listening", wait: "Waiting for you", done: "Done", bad: "Could not finish", off: "Turned off" };
const BUSY = ["on", "check", "hear", "wait"];

const CSS = `
.ap{font:14px/1.45 var(--font-body,Inter,"Segoe UI",system-ui,sans-serif);color:var(--fg,#121210)}
.ap *{box-sizing:border-box}
.ap-head{position:sticky;top:0;z-index:3;display:flex;align-items:center;gap:8px;padding:14px 18px 12px;background:var(--surface,#fff);border-bottom:1px solid var(--line,#e4e4df)}
.ap-head div{flex:1;min-width:0}
.ap-head h2{font:600 18px/1.2 var(--font-display,inherit);letter-spacing:-.01em;margin:0}
.ap-head p{margin:2px 0 0;font-size:12.5px;color:var(--muted,#696962)}
.ap-head button{font:600 13px/1 var(--font-body,inherit);min-height:36px;padding:0 14px;border:1px solid var(--line-2,#d3d3cc);border-radius:999px;background:none;color:var(--body-2,#3b3b36);cursor:pointer;white-space:nowrap}
.ap-head button:hover{border-color:var(--fg,#121210);color:var(--fg,#121210)}
.ap-head .ap-close{width:36px;padding:0;font-size:18px}
.ap-row{border-bottom:1px solid var(--line,#e4e4df);scroll-margin-top:70px}
.ap-row.open{background:var(--surface-2,#fafaf8)}
.ap-top{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;padding-right:18px}
.ap-who{display:grid;grid-template-columns:36px minmax(0,1fr) auto;gap:11px;align-items:center;width:100%;min-height:58px;padding:8px 0 8px 18px;border:0;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer}
.ap-who img{height:38px;justify-self:center}
.ap-who b{display:block;font-weight:600;font-size:14.5px;line-height:1.25}
.ap-who small{display:block;font-size:12.5px;line-height:1.35;color:var(--muted,#696962);overflow-wrap:anywhere}
.ap-who:hover b{text-decoration:underline;text-underline-offset:3px}
.ap-row.off .ap-who img{filter:grayscale(1) opacity(.55)}
.ap-st{font:600 11.5px/1 var(--font-body,inherit);padding:5px 8px 6px;border-radius:999px;background:#ecece7;color:#5c5c56;white-space:nowrap}
.ap-st:is(.on,.check,.hear){background:rgba(111,138,58,.18);color:#48631f}.ap-st.wait{background:rgba(214,150,40,.2);color:#7a4a08}.ap-st.off,.ap-st.bad{background:rgba(184,58,75,.1);color:#a92f41}
.ap-sw{position:relative;width:38px;height:22px;border:0;border-radius:99px;background:var(--moss-deep,#5c7a2c);cursor:pointer;transition:background .15s}
.ap-sw::before{content:"";position:absolute;inset:-11px -8px}
.ap-sw::after{content:"";position:absolute;left:19px;top:3px;width:16px;height:16px;border-radius:50%;background:#fff;transition:left .15s}
.ap-sw[aria-checked="false"]{background:#8f8f88}.ap-sw[aria-checked="false"]::after{left:3px}
.ap-body{padding:0 18px 14px}
.ap-body[hidden]{display:none}
.ap-steps{list-style:none;margin:0;padding:10px 12px;border:1px solid var(--line,#e4e4df);border-radius:12px;background:var(--surface,#fff);display:grid;gap:7px}
.ap-steps:empty{display:none}
.ap-steps li{display:grid;grid-template-columns:16px minmax(0,1fr) auto;gap:9px;align-items:start;font-size:13.5px;line-height:1.4;color:var(--body-2,#3b3b36);overflow-wrap:anywhere}
.ap-steps i{position:relative;width:16px;height:16px;margin-top:2px;border-radius:50%;border:2px solid #8a8a82}
.ap-steps .done i{background:var(--fg,#121210);border-color:var(--fg,#121210)}
.ap-steps .done i::after{content:"";position:absolute;left:3.5px;top:.5px;width:3.5px;height:6.5px;border:solid #fff;border-width:0 1.8px 1.8px 0;rotate:45deg}
.ap-steps .doing,.ap-steps .wait{font-weight:600;color:var(--fg,#121210)}
.ap-steps .doing i{border-color:var(--moss-deep,#5c7a2c);border-right-color:transparent;animation:ap-turn 1s linear infinite}
.ap-steps .wait i{border-color:#c98a1c;background:rgba(214,150,40,.25)}
.ap-steps :is(.failed,.off){color:#a92f41}
.ap-steps :is(.failed,.off) i{border-color:#a92f41}
.ap-steps :is(.failed,.off) i::after{content:"";position:absolute;left:2px;right:2px;top:5px;height:2px;background:#a92f41}
.ap-steps :is(.next,.undone){color:var(--muted,#696962)}
.ap-steps .undone span{text-decoration:line-through}
.ap-steps .says{display:block;font-size:12.5px;color:var(--muted,#696962);padding-top:3px}
.ap-steps time{font-size:12px;font-weight:400;line-height:1.6;color:var(--muted,#696962);white-space:nowrap;font-variant-numeric:tabular-nums}
@keyframes ap-turn{to{rotate:1turn}}
.ap-facts{margin:10px 0 0;display:grid;grid-template-columns:94px minmax(0,1fr);font-size:13px;line-height:1.45}
.ap-facts :is(dt,dd){margin:0;padding:6px 0;border-top:1px solid var(--line,#e4e4df);overflow-wrap:anywhere}
.ap-facts :is(dt,dd):is(:nth-child(1),:nth-child(2)){border-top:0}
.ap-facts dt{color:var(--muted,#696962)}.ap-facts .no{color:#a92f41}
.ap-none{margin:0;font-size:13px;color:var(--muted,#696962)}
.ap-how{margin-top:8px;font-size:13px}
.ap-how summary{cursor:pointer;color:var(--muted,#696962);padding:4px 0}
.ap-how pre{margin:6px 0 0;max-height:220px;overflow:auto;white-space:pre-wrap;font:12px/1.5 var(--font-mono,ui-monospace,Menlo,Consolas,monospace);color:var(--body-2,#3b3b36)}
.ap-stop{display:block;width:100%;min-height:42px;margin-top:12px;border:1px solid rgba(184,58,75,.5);border-radius:10px;background:var(--surface,#fff);color:#a92f41;font:600 13.5px/1 var(--font-body,inherit);cursor:pointer}
.ap-stop:hover{background:rgba(184,58,75,.07)}.ap-stop[hidden]{display:none}
@media (prefers-reduced-motion:reduce){.ap *{animation:none!important;transition:none!important}}
`;

export function mountAgentPanel(el, { title = "Agents", agents = [], art = "./cafe/", onSwitch = () => {}, onClose = null, onChange = null } = {}) {
  const doc = el.ownerDocument;
  if (!doc.getElementById("agent-panel-css")) { const s = doc.createElement("style"); s.id = "agent-panel-css"; s.textContent = CSS; doc.head.append(s); }
  el.classList.add("ap");
  el.innerHTML = `<div class="ap-head"><div><h2>${esc(title)}</h2><p role="status"></p></div><button type="button" class="ap-all"></button>${onClose ? `<button type="button" class="ap-close" aria-label="Close the ${esc(title.toLowerCase())} panel">×</button>` : ""}</div><div class="ap-list"></div>`;
  const list = el.querySelector(".ap-list"), sum = el.querySelector(".ap-head p"), all = el.querySelector(".ap-all"), rows = new Map(), dirty = new Set();
  let frame = 0;

  function define(a) {
    const n = doc.createElement("section"); n.className = "ap-row"; n.dataset.agent = a.key; n.setAttribute("aria-label", a.name);
    const id = "ap-" + rows.size;
    n.innerHTML = `<div class="ap-top"><button type="button" class="ap-who" aria-expanded="false" aria-controls="${id}"><img src="${esc(art + a.img)}.webp" alt=""><span><b>${esc(a.name)}</b><small>${esc(a.site)}</small></span><span class="ap-st"></span></button>
      <button type="button" class="ap-sw" role="switch" aria-checked="true" aria-label="${esc(a.name)}"></button></div>
      <div class="ap-body" id="${id}" hidden><ol class="ap-steps"></ol><p class="ap-none"></p><dl class="ap-facts"></dl>${a.instructions ? `<details class="ap-how"><summary>Its instructions</summary><pre>${esc(a.instructions)}</pre></details>` : ""}
      <button type="button" class="ap-stop" hidden>${esc(a.stop || "Turn it off now")}</button></div>`;
    const r = { ...a, el: n, state: "idle", off: false, steps: new Map(), next: [], undone: [], facts: { ...a.facts } };
    n.querySelector(".ap-who").onclick = () => open(a.key, n.querySelector(".ap-body").hidden);
    n.querySelector(".ap-sw").onclick = () => onSwitch([a.key], !r.off);
    n.querySelector(".ap-stop").onclick = () => onSwitch([a.key], true);
    rows.set(a.key, r); list.append(n); touch(r);
  }
  all.onclick = () => { const on = [...rows.values()].filter((r) => !r.off); onSwitch(on.length ? on.map((r) => r.key) : [...rows.keys()], on.length > 0); };
  if (onClose) el.querySelector(".ap-close").onclick = onClose;

  const touch = (r) => { dirty.add(r); frame ||= requestAnimationFrame(paint); };
  const line = (cls, text, time = "") => `<li class="${cls}"><i></i><span>${esc(text)}</span><time>${esc(time)}</time></li>`;
  function paint() {
    frame = 0;
    for (const r of dirty) {
      const st = r.off ? "off" : r.state, $ = (s) => r.el.querySelector(s);
      r.el.classList.toggle("off", r.off);
      $(".ap-st").className = "ap-st " + st; $(".ap-st").textContent = STATUS[st];
      $(".ap-sw").setAttribute("aria-checked", String(!r.off));
      $(".ap-steps").innerHTML = [...r.steps.values()].map((s) => line(s.state, s.text, s.state === "doing" || s.state === "wait" ? "now" : s.ms != null ? secs(s.ms) : s.at ? clock(s.at) : "")).join("")
        + (r.next.length && r.foreign ? `<li class="says">It says it will do this next:</li>` : "") + r.next.map((p) => line("next", p.text, "next")).join("") + r.undone.map((p) => line("undone", p.text, "not done")).join("");
      const f = [["It got", r.facts.got], ["It may use", r.facts.may], ["It never gets", r.never, "no"], ["AI model", r.facts.model]].filter(([, v]) => v);
      $(".ap-facts").innerHTML = f.map(([k, v, c]) => `<dt>${k}</dt><dd${c ? ` class="${c}"` : ""}>${esc(v)}</dd>`).join("");
      $(".ap-none").textContent = r.steps.size ? "" : r.off ? "It is turned off. Nobody can ask it until you turn it on." : r.about || "";
      $(".ap-stop").hidden = r.off || !BUSY.includes(r.state);
    }
    dirty.clear();
    const c = counts(), plural = [c.working && `${c.working} working`, c.waiting && `${c.waiting} waiting for you`, c.off && `${c.off} turned off`].filter(Boolean);
    sum.textContent = plural.join(" · ") || "Nobody is working right now";
    all.textContent = c.off === rows.size ? "Turn all on" : "Turn all off";
    onChange?.(c);
  }
  function counts() {
    const live = [...rows.values()].filter((r) => !r.off);
    return { working: live.filter((r) => ["on", "check", "hear"].includes(r.state)).length, waiting: live.filter((r) => r.state === "wait").length, off: rows.size - live.length };
  }
  const on = (key, fn) => { const r = rows.get(key); if (r) { fn(r); touch(r); } };

  /** One step. The same id again changes that step. A plan item with this id is now a step. */
  function step(key, s) {
    on(key, (r) => {
      const old = r.steps.get(s.id);
      r.steps.set(s.id, { at: Date.now(), ...old, ...s, text: clip(s.text ?? old?.text, 160) });
      if (s.does) r.next = r.next.filter((p) => p.id !== s.does);
      while (r.steps.size > 40) r.steps.delete(r.steps.keys().next().value);
    });
  }
  const plan = (key, items) => on(key, (r) => { r.next = items.slice(0, 5).map((p) => ({ id: p.id, text: clip(p.text, 80) })); });
  const facts = (key, f) => on(key, (r) => Object.assign(r.facts, f));
  function status(key, s) {
    on(key, (r) => {
      r.state = s;
      if (BUSY.includes(s)) return;
      for (const x of r.steps.values()) if (x.state === "doing" || x.state === "wait") x.state = s === "bad" ? "failed" : "off";
      r.undone.push(...r.next); r.next = [];
    });
  }
  function switched(key, off) {
    on(key, (r) => {
      const busy = BUSY.includes(r.state); r.off = off;
      if (off && busy) { status(key, "idle"); step(key, { id: "off" + Date.now(), state: "off", text: "You turned it off" }); }
    });
  }
  function open(key, yes = true) {
    const r = rows.get(key); if (!r) return;
    r.el.classList.toggle("open", yes); r.el.querySelector(".ap-body").hidden = !yes; r.el.querySelector(".ap-who").setAttribute("aria-expanded", String(yes));
  }
  function show(key) { open(key); const r = rows.get(key); r?.el.scrollIntoView({ block: "nearest" }); r?.el.querySelector(".ap-who").focus({ preventScroll: true }); }
  /** Before a new question. What was turned off stays off. */
  function clear() { for (const r of rows.values()) { r.steps.clear(); r.next = []; r.undone = []; r.state = "idle"; r.facts = { ...r.base }; touch(r); } }

  agents.forEach((a) => { define(a); rows.get(a.key).base = { ...a.facts }; });
  paint();
  return { step, plan, facts, status, switched, open, show, clear, counts, get rows() { return [...rows.values()].map((r) => ({ key: r.key, state: r.off ? "off" : r.state, steps: [...r.steps.values()], next: r.next, undone: r.undone, facts: r.facts })); } };
}
