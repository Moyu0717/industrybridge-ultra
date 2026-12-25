// agent-switch.js — IndustryBridge addition: the visitor can turn any agent off, also while it is working.
//
// Off is enforced by the runtime, not by the page that shows the button:
//   - the model call and the search that are running are cancelled, and an answer that still arrives is not used;
//   - the agent is not started again, by any other agent, until the visitor turns it on;
//   - for an agent from another website its pass ends, and it is not even asked about.
// The other agents are told that it is off, so the answer can say whose help is missing.
// What was already sent cannot be called back, so nothing here hides it.
//
// A key is the agent's name for an agent of this website, and "peer:" + address for one of another website: its own
// helpers go with it.
const STORE = "ib-agents-off";

export class AgentOff extends Error {
  constructor(key) { super("The visitor turned this agent off."); this.name = "AgentOff"; this.code = "AGENT_OFF"; this.key = key; }
}

export const peerKey = (url) => "peer:" + url;

export class AgentSwitch extends EventTarget {
  constructor({ storage } = {}) {
    super();
    try { this.storage = storage ?? globalThis.localStorage; } catch { this.storage = null; }
    let saved = [];
    try { saved = JSON.parse(this.storage?.getItem(STORE) || "[]"); } catch { /* private window */ }
    this.off = new Set(Array.isArray(saved) ? saved.filter((k) => typeof k === "string").slice(0, 60) : []);
    this.stops = new Map(); // key -> AbortController of the current "on" time
  }

  isOff(key) { return this.off.has(key); }

  /** Aborted the moment the agent is turned off. */
  signal(key) {
    if (!this.stops.has(key)) {
      const stop = new AbortController();
      if (this.isOff(key)) stop.abort(new AgentOff(key));
      this.stops.set(key, stop);
    }
    return this.stops.get(key).signal;
  }

  set(keys, off) {
    const changed = [keys].flat().filter((k) => this.isOff(k) !== off);
    if (!changed.length) return;
    for (const key of changed) {
      if (off) this.off.add(key); else { this.off.delete(key); this.stops.delete(key); }
    }
    try { this.storage?.setItem(STORE, JSON.stringify([...this.off])); } catch { /* private window: until the page closes */ }
    this.dispatchEvent(new CustomEvent("change", { detail: { keys: changed, off } }));
    if (off) for (const key of changed) this.stops.get(key)?.abort(new AgentOff(key));
  }
}

/** One signal for an agent and everyone it works for: when the one who asked is turned off, its helpers stop too. */
export function offSignal(sw, keys) {
  const signals = sw ? keys.filter(Boolean).map((k) => sw.signal(k)) : [];
  return signals.length > 1 ? AbortSignal.any(signals) : signals[0];
}

/** Runs one step for these agents. It ends as soon as one is turned off, whatever the step itself does with the signal. */
export function whileOn(sw, keys, step) {
  const signal = offSignal(sw, keys);
  if (!signal) return step(undefined);
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) return stop();
    signal.addEventListener("abort", stop, { once: true });
    Promise.resolve().then(() => step(signal)).then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}
