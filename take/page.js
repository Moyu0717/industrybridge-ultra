/* IndustryBridge · from a photo to a price in one go: three agents read the photo, the public search finds experts, and an AI
 * phones one of them. Everything here is a part that the website already has, joined without a stop in between:
 *   the photo   readPhoto (supabase/functions/_shared/photo_brief.ts), as in the trial
 *   the expert  search_experts of the public ib-match server
 *   the call    phone/line.js with the Brief writer, the Caller, the Checker and the Note writer of the server
 * Only a demo expert is ever called, and the phone is the one on this page: the visitor picks it up and answers. Real
 * people are listed with what they published, and nobody contacts them from here.
 */
import { SAMPLE, moments, shrink } from '../photo-brief.js';
import { resultLines } from '../phone/agents.js';
import { createLine, memoryRpc, nextWords, publicLlm } from '../phone/line.js';
import { mountHandset } from '../phone/handset.js';
import { withRules } from '../phone/rules.js';

const NET = { url: 'https://oedcwgsglchkxabybxqu.supabase.co', key: 'sb_publishable_mP3yXoJN5Mx6eofcLSK9-A_Rs6RHgS8' };
const $ = (s, r = document) => r.querySelector(s), main = $('.ot'), sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const STAND_IN = { name: 'Dr. Aina Rahman (demo expert)', university: 'Demo Research Lab (fictional)', fields: [], demo: true };
const isDemo = x => /\(demo\b/i.test(x.name || ''), plain = n => String(n).replace(/ \(demo[^)]*\)/i, '');

/* ---- the clock and the steps ---- */
const STEPS = [['photo', 'Photo'], ['problem', 'Problem'], ['expert', 'Expert'], ['call', 'Call'], ['price', 'Price']];
const clockText = ms => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
let run = null;
function step(name) {
  const now = performance.now();
  if (run.at) run.took[run.at] = now - run.since;
  run.at = name; run.since = now; main.dataset.now = name;
  $('#ot-steps').innerHTML = STEPS.map(([k, t]) => { const ms = run.took[k], on = k === name; return `<li class="${on ? 'on' : ms !== undefined ? 'ok' : ''}"${on ? ' aria-current="step"' : ''}><b>${t}</b><span>${ms !== undefined && !on ? `${Math.max(0.1, ms / 1000).toFixed(ms < 9500 ? 1 : 0)} s` : ''}</span></li>`; }).join('');
}

/* ---- a ring tone, made here so that no file is loaded ---- */
let audio = null;
const ears = () => { try { audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch { /* no sound */ } };   // a press on the page allows sound
function ringing() {
  if (!audio || localStorage.getItem('ib-phone-sound') === 'off') return () => {};
  const out = audio.createGain(); out.gain.value = 0; out.connect(audio.destination);
  const tones = [425, 480].map(f => { const o = audio.createOscillator(); o.frequency.value = f; o.connect(out); o.start(); return o; });
  for (let i = 0, t = audio.currentTime; i < 14; i++, t += 3) for (const s of [0, .6]) { out.gain.setTargetAtTime(.07, t + s, .015); out.gain.setTargetAtTime(0, t + s + .4, .03); }
  if (!calm) navigator.vibrate?.([400, 200, 400]);
  return () => { out.gain.cancelScheduledValues(0); out.gain.value = 0; tones.forEach(o => o.stop()); navigator.vibrate?.(0); };
}

/* ---- 1. the photo ---- */
/** The agents of the photo. The sample has saved answers (trial/recorded.json), so that it works when the free AI is busy. */
async function read(image, hint, clip, onPart) {
  const [A, { keyOf }, recorded] = await Promise.all([import('../trial/agents.js'), import('../trial/world.js'), fetch('../trial/recorded.json').then(r => r.json())]);
  const live = publicLlm({ ...NET }), llm = async req => {
    const hit = recorded.llm[keyOf(req.system, req.prompt, (req.models || [])[0] || null, ...(req.images || []))];
    if (!hit) return live(req);
    run.saved = true; await sleep(calm ? 0 : Math.min(hit.ms || 1500, 2200));
    return { text: '', json: structuredClone(hit.json), provider: hit.provider, model: hit.model, fallback: false, attempts: [] };
  };
  return A.readPhoto(llm, { image, hint, ...(clip ? { clip } : {}) }, { emit: onPart }).catch(e => { throw e.attempts ? new Error('The free AI models are busy, or used up for today. The sample photo works all the time.') : e; });
}
const doing = text => { $('.ot-doing')?.remove(); if (text) { const p = document.createElement('p'); p.className = 'ot-doing'; p.textContent = text; $('.ot-words').append(p); } };
function showProblem(d, final) {
  $('.ot-words').innerHTML = `<h2></h2><p class="ot-text"></p>${final && d.questions?.length ? `<details><summary>What an expert will ask</summary><ul>${d.questions.map(q => `<li>${esc(q)}</li>`).join('')}</ul></details>` : ''}`;
  $('.ot-words h2').textContent = d.title; $('.ot-text').textContent = d.sentences.join(' ');
}

/* ---- 2. the expert ---- */
/** Only the title goes there, and the search is by meaning, so it finds the field and not just the same words. */
async function findExperts(d) {
  const r = await fetch(`${NET.url}/functions/v1/ib-match`, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json', accept: 'application/json', apikey: NET.key },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search_experts', arguments: { query: d.title, limit: 8 } } }) });
  const out = (await r.json()).result;
  if (!r.ok || !out || out.isError) throw new Error('The expert search did not answer.');
  return out.structuredContent?.result ?? JSON.parse(out.content[0].text);
}
/** The four best, and among them the demo expert who can be called. Without one in the list a stand-in takes the call. */
function choose(found) {
  const top = found.slice(0, 4), callee = found.find(isDemo) || STAND_IN;
  return { callee, rows: top.includes(callee) ? top : [...top.slice(0, 3), callee] };
}
function showExperts({ callee, rows }) {
  const el = $('#ot-experts'); el.hidden = false;
  el.innerHTML = `<h2>${rows.length > 1 ? 'Who could solve it' : 'An expert for the call'}</h2><ol>${rows.map((x, i) => `<li style="--i:${i}"${x === callee ? ' class="call"' : ''}><b></b><span></span><small></small>${x === callee ? ' <em>You play this one</em>' : ''}</li>`).join('')}</ol>`;
  rows.forEach((x, i) => { const li = $(`li:nth-child(${i + 1})`, el); $('b', li).textContent = plain(x.name); $('span', li).textContent = [...(x.fields || []).slice(0, 2)].join(', ') || 'Takes the call for this page';
    $('small', li).textContent = isDemo(x) ? 'Made up, for this demo' : x.university || ''; });
}

/* ---- 3. the call ---- */
function call(d, callee) {
  return new Promise(done => {
    let hush = () => {}, said = '', over = false;
    const facts = { ask: 'screen', candidate_id: 'photo', challenge_id: 'photo', code: 'photo', solver: plain(callee.name), title: d.title, summary: d.sentences.join(' ') }, world = memoryRpc({ facts });
    const ended = () => ['done', 'no_answer', 'failed', 'stopped'].includes(world.facts.status);
    const line = run.line = createLine({ net: NET, rpc: world.rpc, llm: withRules(publicLlm(NET), () => { run.rules = true; phone.note('The free AI is busy, so simple rules listen to you now.'); }), ui: {
      ring: () => { hush = ringing(); phone.ring({ from: 'IndustryBridge', note: `For ${plain(callee.name)}` }); if (innerWidth < 941) $('#ot-phone').scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' }); },
      quiet: phone.quiet,
      words: (t, last) => { phone.words(t, last); said += t; if (last) { phone.suggest(nextWords(said)); said = ''; } },
      over: async () => { hush(); if (over) return; over = true; phone.over(); step('price'); for (let i = 0; i < 100 && !ended(); i++) await sleep(200); done(world.facts); },
    } });
    run.pickUp = () => { hush(); phone.talk({ with: 'IndustryBridge AI' }); line.pickUp(); };
    phone.dialing({ to: plain(callee.name), note: 'The AI gets ready to call' });
    line.ask('screen').then(r => { if (r !== 'dialing' && !over) { over = true; done({ status: 'failed', result: {} }); } });
  });
}
const phone = mountHandset($('#ot-phone'), { onPickUp: () => run?.pickUp(), onRefuse: () => run?.line?.refuse(), onHangUp: () => run?.line?.hangUp(), onSay: w => run?.line?.hear(w), onCutIn: h => run?.line?.cutIn(h) });
const rest = () => phone.idle(`<b>${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</b><p>Nobody is calling yet</p>`);

/* ---- all of it ---- */
async function start(image, hint, clip = false) {
  if (run && !run.over) return;
  ears();
  const mine = run = { took: {}, at: '', since: 0, t0: performance.now(), over: false, saved: false, rules: false };
  $('#ot-start').hidden = true; $('#ot-film').hidden = false; $('#ot-end').replaceChildren(); $('#ot-experts').hidden = true; $('.ot-words').replaceChildren(); $('.ot-pic img').src = image; rest();
  main.classList.add('busy'); scrollTo(0, 0); step('photo');
  const tick = setInterval(() => { $('#ot-clock').textContent = clockText(performance.now() - mine.t0); }, 250); $('#ot-clock').textContent = '0:00';
  let error = '', facts = null;
  try {
    doing('Looking at the photo');
    const d = await read(image, hint, clip, p => { if (p.seen) { step('problem'); $('.ot-words').innerHTML = `<ul class="ot-seen">${p.seen.seen.map((s, i) => `<li style="--i:${i}">${esc(s)}</li>`).join('')}</ul>`; doing('Writing down the problem'); } if (p.draft) { showProblem(p.draft); doing('Comparing every line with the photo'); } });
    showProblem(d, true); step('expert');
    const box = $('#ot-experts'); box.hidden = false; box.innerHTML = '<p class="ot-doing">Searching the experts</p>';
    let found = []; try { found = await findExperts(d); } catch (e) { console.warn('experts', e); }
    const chosen = choose(found); showExperts(chosen); if (!found.length) box.insertAdjacentHTML('beforeend', '<p class="ot-small">The expert search did not answer, so a made-up expert takes the call.</p>');
    await sleep(calm ? 0 : 2600);
    step('call'); facts = await call(d, chosen.callee);
  } catch (e) { error = e.message; }
  clearInterval(tick); const total = performance.now() - mine.t0; $('#ot-clock').textContent = clockText(total); mine.over = true; main.classList.remove('busy');
  paintEnd({ error, facts, total });
}
function paintEnd({ error, facts, total }) {
  const el = $('#ot-end'), r = facts?.result || {}, priced = r.outcome === 'offer' && r.price_rm;
  const lines = facts ? resultLines(r, facts.status).slice(priced ? 1 : 0) : [];
  main.dataset.now = 'end'; $('#ot-steps li[aria-current]')?.classList.replace('on', priced || r.outcome === 'referral' ? 'ok' : 'no'); doing('');
  el.innerHTML = `<div class="ot-price${priced ? '' : ' none'}"><h2></h2><p></p><ul></ul><div class="ot-go"><button type="button" class="main">Another photo</button></div></div>`;
  $('h2', el).textContent = priced ? `RM ${Number(r.price_rm).toLocaleString('en-US')}${r.weeks ? ` in about ${r.weeks} weeks` : ''}` : error ? 'It stopped here' : lines.shift() || 'No price this time';
  $('p', el).textContent = error || (priced ? `${clockText(total)} after the photo. Nothing is binding until a person accepts it.` : `${clockText(total)} after the photo.`);
  $('ul', el).innerHTML = lines.map(l => `<li>${esc(l)}</li>`).join('');
  const how = [run.saved && 'The answers about the sample photo are saved ones. The search and the call were live.', run.rules && 'The free AI was busy during the call, so simple rules understood your answers.'].filter(Boolean).join(' ');
  if (how) $('ul', el).insertAdjacentHTML('afterend', `<p class="ot-small">${how}</p>`);
  // the last step is a person's: nothing goes on without this press
  if (priced || r.outcome === 'referral') {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'yes'; b.textContent = priced ? 'Accept this price' : 'Ask for the introduction';
    b.onclick = () => { const p = document.createElement('p'); p.className = 'ot-agreed'; p.setAttribute('role', 'status'); p.textContent = priced ? 'You accepted. On the platform the expert hears it now, and the project starts.' : 'You said yes. On the platform the expert is asked to introduce you now.'; b.replaceWith(p); };
    $('.ot-go', el).prepend(b);
  }
  $('button.main', el).onclick = () => { $('#ot-film').hidden = true; $('#ot-start').hidden = false; main.dataset.now = 'start'; rest(); };
  el.firstChild.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
}

/* ---- the first screen ---- */
const asIs = async src => { const b = await (await fetch(src)).blob(); return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); }); };
$('#ot-sample').onclick = async () => { ears(); start(await asIs(new URL('../' + SAMPLE.src, import.meta.url)), SAMPLE.hint); };
$('#ot-file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; ears();
  const film = f.type.startsWith('video/'), note = $('.ot-note');
  try { start(await shrink(film ? await moments(f) : f, 90000), $('#ot-hint').value.trim(), film); } catch (err) { note.textContent = err.message; note.classList.add('bad'); }
};
$('#ot-form').onsubmit = e => e.preventDefault();
addEventListener('pagehide', () => { if (run?.line?.live) run.line.hangUp(); });
Object.defineProperty(window, '__take', { get: () => run });   // for debugging, and for the test
rest();
main.dataset.ready = 'yes';
