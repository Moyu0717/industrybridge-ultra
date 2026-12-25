/* IndustryBridge · "Start from a photo" on the form for a new problem (organiser.js loads this file when somebody presses the button).
 *
 *   const photo = mountPhoto(el, { read, maxChars, onDraft, onNote });
 *     read({ image, hint, clip }, { onPart, signal })   the three agents: on the server (readOnServer) or in the trial (trial/world.js)
 *     onDraft({ title, sentences, questions })    what goes into the form. The person changes it before anything is posted.
 *
 * The picture is made smaller in the browser first, which also drops the place and the time a phone writes into it.
 * A short clip becomes one picture too: four moments of it, side by side. The clip and its sound stay in the browser.
 * The Looker sees the picture, the Writer only gets its notes, and the Checker strikes out what the picture does not show
 * (supabase/functions/_shared/photo_brief.ts). Each has a switch: without the Checker the draft is marked as not checked.
 */
import { foldRows, runPanel } from './agents/run-watch.js';

export const SAMPLE = { src: 'art/sample-board.jpg', hint: 'Solder joins two pins of a chip. We only find out at the final test.' };

const AGENTS = [
  { key: 'looker', name: 'Looker', img: 'detective', site: 'Sees the photo', about: 'Writes down what is visible, and what it is not sure about.', facts: { got: 'The photo and your sentence', may: 'Take notes' }, never: 'Your company, your budget. It may not describe people or copy names and numbers', stop: 'Stop now' },
  { key: 'writer', name: 'Writer', img: 'painter', site: 'Writes the draft', about: 'Turns the notes into a few sentences, and asks what the photo cannot show. Without it you get the notes.', facts: { got: 'The notes of the Looker and your sentence', may: 'Write a draft' }, never: 'The photo', stop: 'Give me the notes instead' },
  { key: 'checker', name: 'Checker', img: 'clockbot', site: 'Compares the draft with the photo', about: 'Strikes out every line that the photo does not show and you did not say.', facts: { got: 'The photo and the draft', may: 'Strike out lines' }, never: 'Your company, your budget', stop: 'Take the draft as it is' },
];

const CSS = `
.pb{display:grid;gap:12px;padding:14px;border:1px solid var(--line-2,#d3d3cc);border-radius:14px;background:var(--surface-2,#fafaf8)}
.pb [hidden]{display:none!important}
.pb p{margin:0;font-size:13.5px;line-height:1.45;color:var(--body-2,#3b3b36)}
.pb-pick{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.pb-pick input[type=file]{position:absolute;width:1px;height:1px;opacity:0}
.pb-pick label{cursor:pointer}.pb-pick input:focus-visible+label{outline:2px solid currentColor;outline-offset:3px}
.pb-look{display:grid;grid-template-columns:200px minmax(0,1fr);gap:14px;align-items:start}
.pb-look img{width:100%;border-radius:10px;display:block;background:#e6e6e0}
.pb-look>div{display:grid;gap:10px}
.pb-box{border:1px solid var(--line,#e4e4df);border-radius:12px;overflow:hidden;background:var(--surface,#fff)}
.pb-rows .ap-head{position:static}
.pb-msg.bad{color:#a92f41}
@media (max-width:560px){.pb-look{grid-template-columns:minmax(0,1fr)}.pb-look img{max-height:220px;object-fit:cover}}`;

/** The picture as JPEG, small enough for the door it goes through. */
export async function shrink(file, maxChars) {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('This picture cannot be opened here. Please use a JPEG or PNG.'); });
  const c = document.createElement('canvas'), g = c.getContext('2d');
  for (const side of [1280, 1024, 800, 640, 480]) {
    const k = Math.min(1, side / Math.max(bmp.width, bmp.height)); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    for (const q of [.82, .68, .54]) { const url = c.toDataURL('image/jpeg', q); if (url.length <= maxChars) return url; }
  }
  throw new Error('This picture is too large.');
}
/** Four moments of a clip in one picture, with a number in the corner of each. */
export async function moments(file, maxSeconds = 60) {
  const v = document.createElement('video'), url = URL.createObjectURL(file), bad = 'This clip cannot be opened here. Please use MP4, or take a photo.';
  const once = (name, act, ms = 8000) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error(bad)), ms); v.addEventListener(name, () => { clearTimeout(t); ok(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); no(new Error(bad)); }, { once: true }); act(); });
  try {
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    await once('loadeddata', () => { v.src = url; v.load(); });
    if (!Number.isFinite(v.duration)) { await once('seeked', () => { v.currentTime = 1e7; }); }   // a clip recorded in a browser does not know how long it is
    const long = Number.isFinite(v.duration) ? v.duration : v.currentTime;
    if (long > maxSeconds + 1) throw new Error(`This clip is too long. Please keep it under ${maxSeconds === 60 ? 'a minute' : maxSeconds + ' seconds'}.`);
    if (!v.videoWidth || !long) throw new Error(bad);
    const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight)), w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k), c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = w * 2 + 6; c.height = h * 2 + 6; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 4; i++) {
      await once('seeked', () => { v.currentTime = long * (i + .5) / 4; });
      const x = (i % 2) * (w + 6), y = (i >> 1) * (h + 6), r = Math.max(11, Math.round(h / 16));
      g.drawImage(v, x, y, w, h);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x + r + 5, y + r + 5, r, 0, 7); g.fill(); g.fillStyle = '#111'; g.font = `700 ${Math.round(r * 1.2)}px sans-serif`; g.fillText(i + 1, x + r + 5, y + r + 6);
    }
    return c;
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}
/** A file of ours, unchanged, so that the trial knows it again. */
const asIs = async src => { const b = await (await fetch(new URL(src, import.meta.url))).blob(); return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); }); };

/** Whether the server can read photos: a model that may see them is set up. */
let known = null;
export const serverReady = cfg => known ??= fetch(`${cfg.functions || cfg.url + '/functions/v1'}/photo-brief`, { headers: { apikey: cfg.key } }).then(r => r.ok ? r.json() : {}).then(j => j.ready === true, () => false);

/** The agents on the server: one JSON per line. */
export const readOnServer = cfg => async ({ image, hint, clip }, { onPart, signal }) => {
  const r = await fetch(`${cfg.functions || cfg.url + '/functions/v1'}/photo-brief`, { method: 'POST', signal, headers: { 'content-type': 'application/json', apikey: cfg.key }, body: JSON.stringify({ image, hint, ...(clip ? { clip } : {}) }) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'The photo could not be read. Please try again.');
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader(); let rest = '', result = null;
  for (;;) {
    const { value, done } = await reader.read(); rest += value || '';
    const lines = rest.split('\n'); rest = done ? '' : lines.pop();
    for (const l of lines) if (l.trim()) { const p = JSON.parse(l); if (p.error) throw new Error(p.error); if (p.result) result = p.result; onPart(p); }
    if (done) break;
  }
  if (!result) throw new Error('The connection broke. Please try again.');
  return result;
};

export function mountPhoto(el, { read, maxChars = 1_200_000, sample = true, onDraft }) {
  if (!document.getElementById('pb-css')) { const s = document.createElement('style'); s.id = 'pb-css'; s.textContent = CSS; document.head.append(s); }
  el.classList.add('pb');
  el.innerHTML = `<div class="pb-pick"><input type="file" id="pb-file" accept="image/*,video/*"><label for="pb-file" class="btn ghost sm">Choose a photo or a clip</label>${sample ? '<button type="button" class="btn ghost sm" data-pb="sample">Try a sample picture</button>' : ''}</div>
    <p>Show what goes wrong, from close by. Leave out faces, names and screens. An AI model reads the photo for this draft, and we do not save it. Of a clip it gets four still pictures, without the sound.</p>
    <div class="pb-look" hidden><img alt="The photo you chose"><div><label class="field" style="margin:0">What goes wrong here? (optional)<textarea class="text-input" rows="2" maxlength="300" style="height:auto" placeholder="One sentence in your own words"></textarea></label>
      <div class="og-acts"><button type="button" class="btn primary sm" data-pb="go">Write a draft from it</button></div></div></div>
    <p class="pb-msg" role="status"></p><div class="pb-box" hidden><div class="pb-rows"></div></div>`;
  const $ = s => el.querySelector(s), look = $('.pb-look'), hint = $('.pb-look textarea'), go = $('[data-pb=go]'), msg = $('.pb-msg');
  const say = (t, bad = false) => { msg.textContent = t; msg.classList.toggle('bad', bad); };
  let image = null, clip = false, run = null, panel = null;
  const off = new Set(), fold = foldRows($('.pb-rows'), 'what the three agents did', { again: true });

  function show(url, words = '', moving = false) { image = url; clip = moving; $('.pb-look img').src = url; $('.pb-look img').alt = moving ? 'Four moments of your clip' : 'The photo you chose'; hint.value = words || hint.value; look.hidden = false; say(''); go.focus({ preventScroll: true }); look.scrollIntoView({ block: 'nearest' }); }
  $('#pb-file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; stop(); const moving = f.type.startsWith('video/'); say(moving ? 'Opening the clip…' : ''); try { show(await shrink(moving ? await moments(f) : f, maxChars), '', moving); } catch (x) { say(x.message, true); } };
  if (sample) $('[data-pb=sample]').onclick = async () => { stop(); try { show(await asIs(SAMPLE.src), SAMPLE.hint); } catch { say('The sample could not be loaded.', true); } };
  go.onclick = start;

  function draw() {
    if (panel) return;
    panel = runPanel($('.pb-rows'), { title: 'Three agents read it', agents: AGENTS, onSwitch(keys, turnOff) {
      if (keys.length > 1 && turnOff) keys = ['looker'];   // without the Looker there is nothing for the others
      for (const k of keys) { turnOff ? off.add(k) : off.delete(k); panel.panel.switched(k, turnOff); }
      if (run && turnOff) early();
    } });
  }
  /** Somebody turned an agent off while they work: what is ready counts, and the rest is not done. */
  function early() {
    const r = run; if (!r) return;
    if (off.has('looker')) return end(r, () => say('Stopped. The photo was not used.'));
    if (off.has('writer') && r.seen && !r.draft) return end(r, () => { onDraft({ title: '', sentences: r.seen.seen.map(s => /[.!?]$/.test(s) ? s : s + '.'), questions: [] }); say('The notes of the Looker are in the form. Write the rest yourself.'); });
    if (off.has('checker') && r.draft) return end(r, () => { onDraft(r.draft); say('The draft is in the form. Nobody compared it with the photo: please read it closely.'); });
  }
  function end(r, then) { if (run !== r) return; run = null; r.stop.abort(); fold.over(true); go.disabled = false; go.textContent = 'Write it again'; for (const a of AGENTS) if (['on', 'hear'].includes(panel.panel.rows.find(x => x.key === a.key).state)) panel.panel.status(a.key, 'idle'); then(); }
  const stop = () => { if (run) end(run, () => {}); };

  async function start() {
    if (run || !image) return;
    draw(); $('.pb-box').hidden = false;
    if (off.has('looker')) { fold.show(true); return say('The Looker is turned off. Turn it on to read the photo.', true); }
    fold.over(false); panel.panel.clear(); say('');
    const r = run = { stop: new AbortController(), seen: null, draft: null };
    go.disabled = true; go.textContent = 'Reading…';
    try {
      const res = await read({ image, hint: hint.value.trim(), ...(clip ? { clip } : {}) }, { signal: r.stop.signal, onPart(p) {
        if (run !== r) return;
        if (p.lines) panel.apply(p.lines, { open: false });
        if (p.seen) r.seen = p.seen;
        if (p.draft) { r.draft = p.draft; onDraft(p.draft); }
        if (p.seen || p.draft) early();
      } });
      end(r, () => {
        onDraft(res);
        say(['The draft is in the form. Change what is not right before you post it.', !res.checked ? 'The Checker did not answer, so please read it closely.' : res.removed ? `The Checker struck out ${res.removed === 1 ? 'one line' : res.removed + ' lines'} that the photo does not show.` : '',
          res.private_things ? 'There may be a person, a name or a label in the photo. The draft leaves them out.' : ''].filter(Boolean).join(' '));
      });
    } catch (e) { end(r, () => say(e.message, true)); }
  }
  return { stop };
}

/** The questions a photo cannot answer, with a line for each answer. answers() gives what was filled in, as text for the problem. */
export function mountQuestions(el, questions) {
  el.innerHTML = questions.length ? '<p class="og-note" style="margin:0">The photo cannot answer these. Fill in what you know:</p>' : '';
  const rows = questions.map(q => { const l = document.createElement('label'); l.className = 'field'; l.style.margin = 0; l.textContent = q; const i = document.createElement('input'); i.className = 'text-input'; i.maxLength = 300; l.append(i); el.append(l); return [q, i]; });
  return { answers: () => rows.filter(([, i]) => i.value.trim()).map(([q, i]) => `${q} ${i.value.trim()}`).join('\n') };
}
