/* IndustryBridge · agents that work on the server, on the agent panel (agent-panel.js), one row each. The lines come from the
 * server (watch_run, read again every second with the token of the run) or from the same agents working in this page.
 * Used by a phone call (phone/watch.js) and by the jury (jury-room.js). */
import { mountAgentPanel } from './agent-panel.js';

const ART = new URL('../art/cast/', import.meta.url).href;
const STATUS = { planned: 'idle', doing: 'on', wait: 'hear', done: 'done', failed: 'bad', off: 'idle' };

/** agents: [{ key, name, img, site, about, facts, never, stop }]. onSwitch(keys, off) is told what somebody pressed. */
export function runPanel(el, { title, agents, onSwitch, onClose = null, onChange = null }) {
  const panel = mountAgentPanel(el, { title, art: ART, agents, onClose, onChange, onSwitch });
  const known = new Set(agents.map(a => a.key));
  function apply(events, { open = true } = {}) {
    for (const e of events) {
      if (!known.has(e.agent)) continue;
      if (e.kind === 'agent') { panel.status(e.agent, STATUS[e.state] || 'on'); if (open && e.state === 'doing') panel.open(e.agent); continue; }
      const at = e.at ? Date.parse(e.at) : Date.now();
      panel.step(e.agent, { id: e.step, state: e.state, text: e.text, ...(e.state === 'doing' ? { at } : {}), ...(e.ms != null ? { ms: e.ms } : { at }) });
      if (e.model) panel.facts(e.agent, { model: String(e.model).split('/').pop() });
    }
  }
  return { panel, apply };
}

/** When the work is over the rows fold away under one button. Their switches go too, unless the same agents can work `again`.
 *  over(true) at the end, over(false) when it starts again, show(true) opens the rows. */
export function foldRows(rows, what, { again = false } = {}) {
  if (!document.getElementById('rw-css')) { const s = document.createElement('style'); s.id = 'rw-css'; s.textContent = '.rw-more{display:none;width:100%;padding:12px 18px;border:0;background:none;font:600 13.5px/1.4 var(--font-body,inherit);color:var(--body-2,#3b3b36);text-align:left;cursor:pointer}.rw-more:hover{text-decoration:underline;text-underline-offset:3px}.rw-more.over{display:block}.rw-more.over+*{border-top:1px solid var(--line,#e4e4df)}.rw-more.over:not(.open)+*,.rw-more.over+* .ap-stop,.rw-more.over:not(.again)+* :is(.ap-all,.ap-sw){display:none}'; document.head.append(s); }
  const b = document.createElement('button'); b.type = 'button'; b.className = `rw-more${again ? ' again' : ''}`; rows.before(b);
  const show = yes => { b.classList.toggle('open', yes); b.setAttribute('aria-expanded', String(yes)); b.textContent = `${yes ? 'Hide' : 'Show'} ${what}`; };
  b.onclick = () => show(!b.classList.contains('open')); show(false);
  return { show, over(yes) { b.classList.toggle('over', yes); if (!yes) show(false); } };
}

/** Reads the lines of a run until it ends. rpc(name, args) is a database function; gives back a function that stops. */
export function follow({ rpc, run, token, onEvents, onEnd = () => {}, everyMs = 1000 }) {
  let after = 0, on = true, misses = 0;
  (async () => {
    while (on) {
      try {
        const r = await rpc('watch_run', { p_run: run, p_token: token, p_after: after });
        misses = 0;
        if (!r) { onEnd('gone'); return; }
        if (r.events.length) { after = r.events.at(-1).seq; onEvents(r.events); }
        if (r.ended && r.events.length < 200) { onEnd('ended'); return; }
      } catch (e) { if (++misses > 8) { onEnd('lost'); return; } }
      await new Promise(done => setTimeout(done, document.hidden ? everyMs * 4 : everyMs));
    }
  })();
  return () => { on = false; };
}
