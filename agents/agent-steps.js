// agent-steps.js · turns the runtime's own trace into the lines of agent-panel.js.
//
// Every line stands for something the browser really did: a call to the AI model, a search, a file that was loaded, a
// question to the visitor. The agents cannot write a line. The one thing that comes from them is the plan, and that is
// a list of tool names from a closed set (withPlans in runtime/runner.js), so it cannot carry a sentence of theirs.
import { readNetwork } from "./agent-map.js";
import { peerKey } from "./runtime/agent-switch.js";

const human = (s) => String(s || "").replace(/^mcp_/, "").replace(/[_-]+/g, " ").trim().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const clip = (s, n) => { s = String(s ?? "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const parse = (a) => { if (typeof a !== "string") return a || {}; try { return JSON.parse(a) || {}; } catch { return {}; } };
const words = (args) => clip(Object.entries(parse(args)).filter(([k, v]) => k !== "next_steps" && v != null && typeof v !== "object").map(([, v]) => v).join(" · "), 220);
const VERBS = { search: ["Search", "Searching", "Searched"], get: ["Read", "Reading", "Read"], list: ["List", "Listing", "Listed"], find: ["Look for", "Looking for", "Looked for"] };
/** search_experts -> "Search experts", "Searching experts" or "Searched experts". `labels` may name what is searched. */
const toolText = (tool, tense = 0, labels = {}) => { tool = String(tool || "").replace(/^mcp_/, ""); const [, verb, what] = tool.match(/^(search|get|list|find)_(.+)$/) || []; return verb ? `${VERBS[verb][tense]} ${labels[tool]?.what || what.replace(/_/g, " ")}` : `${["Use", "Using", "Used"][tense]} ${human(tool).toLowerCase() || "a tool"}`; };

// what an agent from another website reached for, and did not get
const REFUSED = {
  mcp: "Wanted to call a server that is not on its pass", remote: "Wanted to bring in another website. Not on its pass",
  coded: "Wanted to run its own code. Not on its pass", toolbox: "Wanted to send a web request. Not on its pass",
  again: "Was called a second time. One question, one visit",
};

/** The rows of the panel, read from the published network file and the passes. */
export function panelAgents({ network, links = {}, labels = {}, cast = {}, passes = null }) {
  const g = readNetwork(network, links), name = (k, other) => labels[k]?.name || other;
  const at = new Map([...g.agents, ...g.services, ...g.peers].map((n) => [n.id, n]));
  const own = [...g.agents].sort((a, b) => (b.name === g.front) - (a.name === g.front)).map((a) => ({
    key: a.name, name: name(a.name, human(a.name)), img: cast[a.name] || "you", site: "This website", about: labels[a.name]?.about || clip(a.about, 120), instructions: a.instructions,
    facts: { may: g.edges.filter((e) => e.from === a.id).map((e) => at.get(e.to)).flatMap((n) => (n.tools ? n.tools.map((t) => toolText(t, 0, labels)) : [`Ask ${name(n.slot || n.name, human(n.name))}`])).map((t, i) => (i ? t[0].toLowerCase() + t.slice(1) : t)).join(", ") || "Only the AI model" },
  }));
  const out = g.peers.map((p) => ({
    key: peerKey(p.url), name: name(p.slot, p.name), img: cast[p.slot] || "you", site: `From ${p.host}`, foreign: true, about: labels[p.slot]?.about || clip(p.about, 120),
    never: "Your login, your contact details, this chat", stop: "Send it back over the bridge", facts: { may: mayUse(passes?.passes?.[p.url], 0) },
  }));
  return [...own.slice(0, 1), ...out, ...own.slice(1)];
}
const mayUse = (pass, used) => (pass?.searches || []).map((s) => `${s.label}, ${used ? `${used} of ${s.max_calls || 3} used` : `up to ${s.max_calls || 3} times`}`).join(", ") || "Nothing but its own files";

export function stepsFromTrace(panel, { network, links = {}, labels = {}, passes = null, ownKey = false }) {
  const g = readNetwork(network, links), hosts = new Map(g.peers.map((p) => [p.host, p]));
  const spans = new Map(), used = new Map(), out = new Set(); // out: partners that did not come in this time
  const nameOf = (k) => labels[k]?.name || human(k), front = g.front;
  const keyAt = (host) => { const p = hosts.get(host); return p ? peerKey(p.url) : ""; };
  const above = (id, kind) => { for (let i = 0; id && i < 60; i++) { const s = spans.get(id); if (!s) return null; if (s.kind === kind) return s; id = s.parent; } return null; };
  const service = (url) => { const s = g.services.find((x) => x.url === url); return s ? labels[s.host]?.name || s.host : ""; };
  // A tool as the visitor knows it. A name chosen by another website is shown only when this page knows it.
  const toolName = (tool, foreign) => {
    if (tool === "answer") return "Write the answer";
    if (labels[tool] || (!foreign && g.agents.some((a) => a.name === tool))) return `Ask ${nameOf(tool)}`;
    if (foreign && !/^mcp_(search|get|list|find)_[a-z_]{1,24}$/.test(tool)) return "Ask its own helper";
    return toolText(tool, 0, labels);
  };

  function apply(ev) {
    if (!ev) return;
    const { phase, kind, id } = ev, end = phase === "end", bad = ev.status === "error", stopped = ev.status === "steered" || /turned this agent off/.test(ev.error || "");
    if (kind === "run" && phase === "start") { reset(); panel.status(front, "on"); panel.facts(front, { got: clip(ev.input, 220) }); panel.step(front, { id, state: "done", text: "Got your question", at: ev.wall ?? 0 }); panel.open(front); }
    if (phase === "start") spans.set(id, { kind, parent: ev.parent, agent: ev.agent, tool: ev.tool, args: ev.args, key: kind === "agent" ? keyAt(ev.origin) || ev.agent : "" });
    const who = above(ev.parent, "agent")?.key || (kind === "run" ? front : "");
    const line = (key, doing, done, failed, more = {}) => {
      if (phase === "start") panel.step(key, { id, state: "doing", text: doing, at: ev.wall ?? 0, ...more });
      else if (end) panel.step(key, stopped ? { id, state: "off" } : { id, state: bad ? "failed" : "done", text: bad ? failed : done, ms: ev.durationMs, ...more });
    };

    if (kind === "agent") {
      const s = spans.get(id), key = s.key;
      if (!key || key === front) return;
      if (phase === "start") {
        panel.status(key, "on");
        const t = above(ev.parent, "tool");
        if (!keyAt(ev.origin)) { panel.facts(key, { got: words(t?.args) }); panel.step(key, { id, state: "done", text: `Got a task from ${nameOf(front)}`, at: ev.wall ?? 0 }); }
      } else if (end && !keyAt(ev.origin) && !stopped) panel.status(key, bad ? "bad" : "done");
    } else if (kind === "model_call" && who) {
      if (phase === "update") { if (ev.waitingMs && spans.get(id)?.waited !== ev.waitingMs) { spans.get(id).waited = ev.waitingMs; panel.step(who, { id, state: "doing", text: `The AI is busy. Trying again in ${Math.round(ev.waitingMs / 1000)} s` }); } return; }
      const said = end && !bad && !(ev.toolCalls || []).length;
      line(who, "Thinking", said ? "Wrote the answer" : "Chose what to do", "The AI model did not answer", said ? { does: "answer" } : {});
      if (end && ev.respModel) panel.facts(who, { model: `${String(ev.respModel).split("/").pop()}, ${ownKey ? "with your key" : "free"}` });
    } else if (kind === "plan" && who) {
      const foreign = who.startsWith("peer:");
      panel.plan(who, (ev.next || []).map((n) => ({ id: n, text: toolName(n, foreign) })));
    } else if (kind === "tool" && who && ev.toolKind !== "MCP") {
      const foreign = who.startsWith("peer:"), other = labels[ev.tool]?.name || (foreign ? "its own helper" : human(ev.tool));
      const p = g.peers.find((x) => x.slot === ev.tool), alone = end && p && out.has(peerKey(p.url));
      line(who, `Waiting for ${other}`, alone ? `Went on without ${other}` : `Heard back from ${other}`, `${other} could not help`, { does: ev.tool });
    } else if (kind === "mcp_call" && who) {
      if (ev.method === "tools/call") {
        const a = parse(ev.args), q = a.arguments?.query || a.arguments?.topic || "", what = q ? ` for “${clip(q, 70)}”` : "";
        line(who, toolText(a.name, 1, labels) + what, toolText(a.name, 2, labels) + what, "The search did not answer", { does: above(ev.parent, "tool")?.tool || a.name });
        if (phase === "start") {
          const n = (used.get(who) || 0) + 1; used.set(who, n);
          const p = g.peers.find((x) => peerKey(x.url) === who);
          if (p) panel.facts(who, { may: mayUse(passes?.passes?.[p.url], n) });
        }
      } else if (ev.method === "initialize" || ev.method === "tools/list") { // two requests, one line
        const at = `open ${who} ${ev.url}`;
        if (phase === "start") panel.step(who, { id: at, state: "doing", text: `Connecting to ${service(ev.url) || "the search"}` });
        else if (bad) panel.step(who, { id: at, state: stopped ? "off" : "failed", text: "Could not connect to the search" });
        else if (ev.method === "tools/list") panel.step(who, { id: at, state: "done", text: `Connected to ${service(ev.url) || "the search"}` });
      }
    } else if (kind === "pass_refused") {
      const key = ev.what === "again" ? keyAt(ev.peerOrigin) : who;
      if (key) panel.step(key, { id: `refused ${ev.what} ${ev.tool || ""}`, state: "failed", text: REFUSED[ev.what] || "Wanted something that is not on its pass", at: ev.wall ?? 0 });
    } else if (kind === "gate") gate(ev, who);
    else if (kind === "remote_fetch" && keyAt(ev.peerOrigin)) {
      line(keyAt(ev.peerOrigin), "Loading its files", "Loaded its files, the same ones that were checked", clip(`It had to leave: ${ev.error || "its files did not load"}`, 120));
      if (end && bad) panel.status(keyAt(ev.peerOrigin), "bad");
    } else if (kind === "remote_call" && keyAt(ev.peerOrigin)) {
      const key = keyAt(ev.peerOrigin);
      if (phase === "start") { panel.status(key, "on"); panel.facts(key, { got: String(ev.requestPayload?.user_message?.text || "").split("\n").join(" · ") }); panel.step(key, { id: id + "in", state: "done", text: "Came in with your pass", at: ev.wall ?? 0 }); }
      else if (end && !stopped) { panel.step(key, { id, state: bad ? "failed" : "done", text: bad ? "Could not finish" : `Gave its answer to ${nameOf(front)}. Its pass has ended`, ms: ev.durationMs }); panel.status(key, bad ? "bad" : "done"); }
    } else if (kind === "run" && end) panel.status(front, bad ? "bad" : "done");
  }

  function gate(ev, who) {
    const key = ev.target === "network" ? keyAt(ev.peerOrigin) : who;
    if (!key) return;
    const id = `gate ${ev.peerOrigin}`, set = (part, state, text) => panel.step(key, { id: id + part, state, text, at: ev.wall ?? 0 });
    if (ev.target !== "network") {
      const what = labels[ev.peerOrigin]?.name || ev.peerOrigin;
      if (ev.state === "asked") { set("ask", "wait", `Waiting for your OK to search ${what}`); panel.status(key, "wait"); }
      if (ev.state === "decided") { set("ask", ev.decision === "decline" ? "failed" : "done", ev.decision === "decline" ? "You did not allow the search" : ev.decision === "always" ? "You allowed searches for this visit" : "You allowed this search"); panel.status(key, "on"); }
      return;
    }
    if (ev.state === "asked") { panel.open(key); set("check", "doing", "On the bridge: checking its website and files"); panel.status(key, "check"); }
    else if (ev.state === "checked") {
      if (ev.verdict === "red") set("check", "failed", clip(`Trust check failed. ${ev.reason || ""}`, 150));
      else if (!ev.files) set("check", "failed", "Its files could not be checked");
      else set("check", "done", ev.verdict === "green" ? "Trust check passed" : clip(`Its files were read. ${ev.reason || ""}`, 150));
      if (ev.verdict !== "red") { set("ask", "wait", ev.files ? "Waiting for your OK at the door" : "Waits outside. You can check again"); panel.status(key, "wait"); }
    } else if (ev.state === "decided") {
      if (ev.decision !== "allow") out.add(key);
      if (ev.decision === "allow") { set("ask", "done", "You let it in once"); panel.status(key, "on"); }
      else if (ev.why && /refused/.test(ev.why)) { set("ask", "failed", "The bridge went up. Nothing was sent to it"); panel.status(key, "bad"); }
      else { set("ask", "done", "It stayed outside. Nothing was sent to it"); panel.status(key, "idle"); }
    }
  }
  function reset() { spans.clear(); used.clear(); out.clear(); panel.clear(); }
  return { apply, reset };
}
