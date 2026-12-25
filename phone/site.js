/* IndustryBridge · "Ask by phone" on the website (offers-room.js loads this file when it is needed).
 *
 *   openCall({ cfg, client, candidate, name })   asks the server to call the solver and opens a panel with the four agents
 *   openCall({ ..., call })                      opens the panel of a call that is already running
 *   openCall({ ..., trial })                     in the trial: a phone on the page rings, and the visitor answers as the solver
 *   lines(ask)                                   what a call brought, in the same words as the mail (a row of phone_asks)
 */
import { resultLines } from './agents.js';
import { callPanel, follow } from './watch.js';

const HERE = new URL('./', import.meta.url).href;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const lines = ask => resultLines(ask.result || {}, ask.status);

const CSS = `
.ph-drawer{position:fixed;z-index:10000;top:0;right:0;bottom:var(--ph-foot,0px);display:flex;background:#fff;color:#121210;border-left:1px solid #d3d3cc;box-shadow:-18px 0 44px rgba(20,26,14,.2);font:14px/1.5 "Inter","Segoe UI",system-ui,sans-serif}
.ph-drawer .ph-list{width:min(400px,100vw);overflow:auto;scrollbar-width:thin}
.ph-drawer .ph-wire{margin:0;padding:12px 18px;background:rgba(214,150,40,.14);color:#6d420a;font-size:13px}
.ph-drawer .ph-wire:empty{display:none}
.ph-drawer .ph-here{width:380px;padding:18px 22px;overflow:auto;background:#efe2c0;display:flex;flex-direction:column;gap:12px}
.ph-drawer .ph-here>p{margin:0;font-size:13.5px;color:#3a2a1c}
.ph-drawer .hs{flex:1;min-height:440px;max-height:660px}
@media (max-width:820px){.ph-drawer{left:0;top:auto;height:min(92dvh,calc(100dvh - var(--ph-foot,0px)));flex-direction:column;overflow:auto;border-left:0;border-radius:20px 20px 0 0;box-shadow:0 -18px 44px rgba(20,26,14,.35)}.ph-drawer .ph-list{width:auto;overflow:visible;flex:none}.ph-drawer .ph-here{width:auto;flex:none;height:560px;border-radius:20px 20px 0 0}}`;

let open = null;   // one drawer at a time
export function openCall({ cfg, client, candidate, name, call = null, trial = null, onStart = () => {}, onEnd = () => {} }) {
  if (open) { if (open.live) { open.el.querySelector('.ap-close')?.focus(); return open.ready; } open.close(); }
  if (!document.getElementById('ph-css')) { const s = document.createElement('style'); s.id = 'ph-css'; s.textContent = CSS; document.head.append(s); }
  const el = document.createElement('section'), back = document.activeElement;
  el.className = 'ph-drawer'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', `The call to ${name}`);
  el.innerHTML = `${trial ? '<div class="ph-here"><p></p><div class="ph-set"></div></div>' : ''}<div class="ph-list"><div class="ph-rows"></div><p class="ph-wire" role="status"></p></div>`;
  el.style.setProperty('--ph-foot', `${document.querySelector('.tr-bar')?.offsetHeight || 0}px`);
  document.body.append(el);
  const say = t => { el.querySelector('.ph-wire').textContent = t; };
  const me = open = { el, live: true, stop: () => {}, line: null, close() { if (me.line?.live) me.line.hangUp(); me.stop(); el.remove(); removeEventListener('keydown', key); if (open === me) open = null; back?.focus?.(); } };
  const key = e => { if (e.key === 'Escape' && !e.defaultPrevented) me.close(); };
  addEventListener('keydown', key);
  const over = () => { me.live = false; onEnd(); };
  const start = trial ? onScreen : onServer;
  me.ready = start().catch(e => { me.live = false; say(e.message); throw e; });
  me.ready.catch(() => {});
  return me.ready;

  /* the real line: the server dials, this page reads the lines of the run */
  async function onServer() {
    const token = (await client.auth.getSession()).data.session?.access_token;
    const post = async (door, body) => {
      const r = await fetch(`${cfg.url}/functions/v1/voice/${door}`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: cfg.key, authorization: `Bearer ${token}` }, body: JSON.stringify(body) }).catch(() => { throw new Error('Could not reach IndustryBridge. Check your connection and try again.'); });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'The call could not start. Please try again.');
      return j;
    };
    const p = callPanel(el.querySelector('.ph-rows'), { kind: 'phone_out', title: `The call to ${name}`, onClose: () => me.close(),
      onSwitch: (agent, off) => { if (run) post('off', { run: run.run, token: run.token, agent, off }).catch(e => say(e.message)); } });
    let run = call;
    if (!run) { run = await post('ask', { candidate }); onStart(run); }
    me.stop = follow({ rpc: async (fn, args) => { const { data, error } = await client.rpc(fn, args); if (error) throw error; return data; }, run: run.run, token: run.token, onEvents: p.apply,
      onEnd: why => { if (why === 'lost') say('The page lost the connection. The call goes on, and the result is shown here when it is over.'); over(); } });
  }

  /* the trial: the same agents, a phone on this page, and the sample instead of the database */
  async function onScreen() {
    const [{ createLine, nextWords }, { mountHandset }] = await Promise.all([import('./line.js'), import('./handset.js'),
      document.querySelector('link[data-handset]') || new Promise(done => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = HERE + 'handset.css'; l.dataset.handset = ''; l.onload = l.onerror = done; document.head.append(l); })]);
    const off = new Set(), hint = el.querySelector('.ph-here>p');
    const p = callPanel(el.querySelector('.ph-rows'), { kind: 'phone_out', title: `The call to ${name}`, onClose: () => me.close(),
      onSwitch: (agent, isOff) => { isOff ? off.add(agent) : off.delete(agent); if (isOff && agent === 'caller' && me.line?.live) me.line.stop(); } });
    const run = await client.rpc('ask_by_phone', { p_candidate: candidate });
    if (run.error) throw new Error(run.error.message);
    onStart(run.data);
    hint.innerHTML = `In the trial no phone rings anywhere. <strong>You are ${esc(name)} now</strong>: pick up and answer.`;
    let last = '';
    const phone = mountHandset(el.querySelector('.ph-set'), { onPickUp: () => { phone.talk({ with: 'IndustryBridge AI' }); line.pickUp(); }, onRefuse: () => line.refuse(), onHangUp: () => line.hangUp(), onSay: w => line.hear(w), onCutIn: h => line.cutIn(h) });
    const line = me.line = createLine({ net: trial.phone.net, rpc: trial.phone.rpc({ onEvents: p.apply, off }), onEvents: p.apply, isOff: () => [...off], ui: {
      ring: () => phone.ring({ from: 'IndustryBridge', note: 'An AI is calling for a company' }), quiet: phone.quiet,
      words: (t, end) => { phone.words(t, end); last += t; if (end) { phone.suggest(nextWords(last)); last = ''; } },
      over: async () => { phone.over(); const done = () => client.from('phone_asks').select('status').eq('id', run.data.ask).maybeSingle().then(r => /^(done|no_answer|failed|stopped)$/.test(r.data?.status)); for (let i = 0; i < 60 && !await done(); i++) await new Promise(r => setTimeout(r, 300)); hint.textContent = 'The call is over. The result is on the page behind this panel.'; over(); },
    } });
    phone.dialing({ to: 'IndustryBridge', note: 'The Brief writer prepares the call' });
    const r = await line.ask(run.data.ask);
    if (r !== 'dialing') { phone.dialing({ to: 'No call', note: 'The Caller was turned off before the phone rang.' }); over(); }
  }
}
