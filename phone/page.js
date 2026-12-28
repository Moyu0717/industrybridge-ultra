/* IndustryBridge · the phone page: an AI calls you as if you were the expert, or you call the hotline. The call runs on the
 * screen (line.js) with the same agents and rules as a call through Twilio. When a real number is set, its caller can
 * also watch here with the code that the line says. */
import { resultLines } from './agents.js';
import { createLine, memoryRpc, nextWords, publicLlm } from './line.js';
import { withRules } from './rules.js';
import { callPanel, follow } from './watch.js';
import { mountHandset } from './handset.js';
import { mountRoom } from './room.js';

const NET = { url: 'https://oedcwgsglchkxabybxqu.supabase.co', key: 'sb_publishable_mP3yXoJN5Mx6eofcLSK9-A_Rs6RHgS8' };
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rm = n => `RM ${Number(n).toLocaleString('en-US')}`;

/* CH001, one of the demo problems of the platform, and the demo expert at the top of its shortlist. */
const ASK = {
  ask: 'screen', candidate_id: 'CH001-E1', challenge_id: 'CH001', code: 'CH001', solver: 'Dr. Lim Shu Fen', company: 'Demo Circuits Sdn Bhd',
  title: 'Cut false calls on solder joint inspection without letting defects through',
  summary: 'We assemble PCBs for automotive electronics. On one line the inspection machine flags about 6,000 solder joints per shift, and 92% of them are fine. Two operators re-check every one under a microscope. We want a second opinion on the images that halves the false calls and lets no extra defect through. It must run inside the plant.',
  deliverables: ['Trained AI model that works with the inspection machine', 'Software that runs inside the plant', 'Validation report', 'Training for the operators'],
  goal: 'False calls down from 92% to 46% or less, with no more missed defects, over a 4-week pilot',
  data: 'About 250,000 labelled JPEG images from 18 months, and the XML results of the machine', state: 'Melaka', market_low: 50000, market_high: 80000, bid_deadline: '2027-01-29',
};
const HOTLINE = ['Which hackathons can I join now?', 'I need an expert for solder joint inspection', 'Thank you, goodbye'];
let said = '';
function words(text, last) {
  phone.words(text, last); said += text;
  if (last) { phone.suggest(kind === 'phone_in' ? HOTLINE : nextWords(said)); said = ''; }
}

const main = $('.ph'), board = $('#ph-board'), side = $('#ph-side'), openSide = $('#ph-agents');
let floor = 42000, off = new Set(), panel = null, line = null, world = null, kind = 'phone_out', unwatch = null;
const PEOPLE = [{ key: 'brief_writer', name: 'Brief writer', img: 'painter' }, { key: 'caller', name: 'Caller', img: 'dj' }, { key: 'checker', name: 'Checker', img: 'clockbot' }, { key: 'note_writer', name: 'Note writer', img: 'redpanda' }];
const room = mountRoom($('#ph-room'), { people: PEOPLE, onPick: key => { showSide(true); panel.panel.show(kind === 'phone_in' ? 'phone_line' : key); } });
const phone = mountHandset($('#ph-phone'), {
  onPickUp: async () => { if (!line) return; phone.talk({ with: 'IndustryBridge AI' }); now('talk'); drawBoard(); await line.pickUp(); },
  onRefuse: () => line.refuse(), onHangUp: () => line.hangUp(), onSay: words => line.hear(words), onCutIn: heard => line.cutIn(heard),
});

/* ---- what the board says ---- */
const now = s => { main.dataset.now = s; };
function drawBoard() {
  const s = main.dataset.now;
  if (s === 'idle') {
    board.innerHTML = `<h1>An AI phones the expert for a company</h1>
      <p>A company in Melaka has a problem and wants to know if you can solve it. Let it ring, pick up, ask questions and give a price. Four agents do the work beside you, and you can stop each of them.</p>
      <div class="ph-go"><button type="button" class="main" data-do="ask">Let it ring</button><button type="button" data-do="hotline">Call the hotline</button></div>
      <label class="ph-floor">Your lowest price <span>RM <input type="number" min="0" step="1000" value="${floor}" inputmode="numeric"></span></label>
      <p class="ph-small">The AI never sees this number. A lower price is refused, and the company does not hear about it.</p>
      <p class="ph-small">The call is on your screen and no real phone rings. An AI model reads what you say, so leave out private details.</p>
      <div id="ph-real"></div>`;
    board.querySelector('input').onchange = e => { floor = Math.max(0, Math.round(Number(e.target.value) || 0)); };
    realLine();
  } else if (kind === 'phone_in') {
    board.innerHTML = s === 'over' ? `<h2>The call is over</h2><p>The words of the call are gone. Nothing was saved.</p>${again()}` : `<h2>You are on the hotline</h2><p>Ask about hackathons you can join, past ones, experts or companies. The AI looks it up in our lists and reads the answer.</p>`;
  } else if (s === 'over') {
    if (!ended()) { board.innerHTML = '<h2>The call is over</h2><p>The Note writer sums it up for the company.</p>'; return; }
    const f = world.facts, lines = resultLines(f.result, f.status);
    board.innerHTML = `<h2>What the company gets</h2><ul>${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul><p class="ph-small">Nothing is binding until a person accepts it. The words of the call are deleted.</p>${again()}`;
  } else {
    board.innerHTML = `<h2>${s === 'ring' ? 'A company asks for you' : 'You are Dr. Lim Shu Fen'}</h2><dl><dt>Problem</dt><dd>${esc(ASK.title)}</dd><dt>Where</dt><dd>${esc(ASK.state)}</dd><dt>Usual price</dt><dd>${rm(ASK.market_low)} to ${rm(ASK.market_high)}</dd><dt>Only you know</dt><dd>Your lowest price, ${rm(floor)}</dd></dl>`;
  }
  board.querySelectorAll('[data-do]').forEach(b => { b.onclick = () => start(b.dataset.do); });
}
const ended = () => ['done', 'no_answer', 'failed', 'stopped'].includes(world.facts.status);
const again = () => `<div class="ph-go"><button type="button" class="main" data-do="ask">${kind === 'phone_in' ? 'Let an AI call you' : 'Call again'}</button><button type="button" data-do="hotline">Call the hotline</button></div>`;

/* ---- the agents ---- */
const MOOD = { planned: 'idle', doing: 'on', wait: 'hear', done: 'idle', failed: 'bad', off: 'off' };
function onEvents(events) {
  panel.apply(events);
  for (const e of events) {
    const who = e.agent === 'phone_line' ? 'caller' : e.agent;
    if (e.kind === 'agent') room.show(who, MOOD[e.state] || 'on'); else room.show(who, null, e.text);
  }
}
function newPanel(k, onSwitch) {
  kind = k; off = new Set(); room.clear(); room.cast(k === 'phone_in' ? { caller: 'Phone line' } : Object.fromEntries(PEOPLE.map(p => [p.key, p.name])));
  side.innerHTML = '';
  panel = callPanel(side, { kind: k, title: 'Agents on this call', onClose: () => showSide(false), onChange: c => { openSide.textContent = c.working ? `Agents · ${c.working} working` : 'Agents'; },
    onSwitch: onSwitch || ((agent, isOff) => { isOff ? off.add(agent) : off.delete(agent); room.show(agent === 'phone_line' ? 'caller' : agent, isOff ? 'off' : 'idle'); if (isOff && (agent === 'caller' || agent === 'phone_line') && line?.live) line.stop(); }) });
}
function showSide(on) { main.dataset.side = on ? 'open' : 'shut'; openSide.setAttribute('aria-expanded', String(on)); }
openSide.onclick = () => showSide(main.dataset.side !== 'open');

/* ---- a call ---- */
async function start(what) {
  if (line?.live) return;
  stopWatching();
  newPanel(what === 'ask' ? 'phone_out' : 'phone_in');
  world = memoryRpc({ facts: ASK, floor, onEvents, off });
  const mine = line = createLine({ net: NET, rpc: world.rpc, llm: withRules(publicLlm(NET), () => phone.note('The free AI is busy, so simple rules listen to you now.')), onEvents, isOff: () => [...off], ui: {
    ring: () => { now('ring'); drawBoard(); phone.ring({ from: 'IndustryBridge', note: 'An AI is calling for a company' }); },
    words, quiet: phone.quiet,
    over: async () => { phone.over(); now('over'); drawBoard(); for (let i = 0; i < 80 && kind === 'phone_out' && line === mine && !ended(); i++) await new Promise(r => setTimeout(r, 250)); if (line === mine && main.dataset.now === 'over') drawBoard(); },
  } });
  openSide.hidden = false;
  if (what === 'ask') {
    now('ring'); drawBoard(); phone.dialing({ to: 'IndustryBridge', note: 'The Brief writer prepares the call' });
    const r = await line.ask('screen');
    if (r !== 'dialing' && line === mine) { phone.dialing({ to: 'No call', note: 'The Caller was turned off before the phone rang.' }); now('over'); drawBoard(); }
  } else {
    now('talk'); drawBoard(); phone.talk({ with: 'IndustryBridge hotline' }); await line.hotline();
  }
}

/* ---- the real number ---- */
async function rpc(fn, args = {}) {
  const r = await fetch(`${NET.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: NET.key }, body: JSON.stringify(args) });
  if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).message || 'No answer'), { status: r.status });
  return r.json();
}
let number;
async function realLine() {
  if (number === undefined) number = await rpc('phone_line').catch(() => null);
  const el = $('#ph-real'); if (!el || !number) return;
  el.innerHTML = `<p>Or use your own phone: <a href="tel:${esc(number)}">${esc(number)}</a>. The line says a code of six digits.</p><form><input inputmode="numeric" maxlength="6" pattern="[0-9]{6}" placeholder="Code" aria-label="Code of six digits" required><button>Watch your call</button><output></output></form>`;
  el.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const out = el.querySelector('output'); out.textContent = '';
    const w = await rpc('watch_code', { p_code: el.querySelector('input').value }).catch(() => null);
    if (!w?.ok) { out.textContent = w?.reason || 'The server did not answer. Please try again.'; return; }
    stopWatching(); newPanel(w.kind === 'phone_out' ? 'phone_out' : 'phone_in', (agent, isOff) => rpc('watch_off', { p_run: w.run, p_token: w.token, p_agent: agent, p_off: isOff }).catch(() => {}));
    openSide.hidden = false; showSide(true); out.textContent = 'You are watching your call.';
    unwatch = follow({ rpc, run: w.run, token: w.token, onEvents, onEnd: () => { out.textContent = 'The call is over.'; } });
  };
}
function stopWatching() { if (unwatch) unwatch(); unwatch = null; }

/* ---- the first screen ---- */
newPanel('phone_out');
showSide(matchMedia('(min-width: 1200px)').matches);
openSide.hidden = false;
drawBoard();
phone.idle(`<b>${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</b><p>Nobody is calling yet</p>`);
addEventListener('pagehide', () => { if (line?.live) line.hangUp(); });
