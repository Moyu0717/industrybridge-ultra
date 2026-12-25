/* IndustryBridge · a phone on the page: it rings, it is picked up, the AI's words are spoken and written, the person speaks or
 * types. It knows nothing about who talks; phone/line.js does.
 *
 *   const phone = mountHandset(el, { onPickUp, onRefuse, onHangUp, onSay(words), onCutIn(heard) });
 *   phone.ring({ from, note }) · phone.talk({ with, note }) · phone.words(text, last) · await phone.quiet(ms) · phone.over(text)
 */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const I = {
  up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1.5 1.5 0 0 1-1.6 1.5A16 16 0 0 1 3.5 5.6 1.5 1.5 0 0 1 5 4z"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 14.5c5-5 13-5 18 0l-2 2.8-4-1.3v-2.6a12 12 0 0 0-6 0V16l-4 1.3z"/></svg>',
  mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>',
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path class="on" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/><path class="off" d="m16 9.5 5 5m0-5-5 5"/></svg>',
};
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;

export function mountHandset(el, { onPickUp, onRefuse, onHangUp, onSay, onCutIn = () => {} }) {
  el.classList.add('hs');
  el.innerHTML = `<div class="hs-top"><i></i></div><div class="hs-screen"></div>`;
  const screen = el.querySelector('.hs-screen');
  let bubble = null, heard = '', timer = 0, since = 0, busy = false, ear = null, handsFree = false;
  let loud = localStorage.getItem('ib-phone-sound') !== 'off', speaking = 0, voice = null;

  /* ---- the voice ---- */
  const synth = window.speechSynthesis;
  const pickVoice = () => { const v = synth ? synth.getVoices().filter(x => /^en/i.test(x.lang)) : []; voice = v.find(x => /natural|google us|samantha|aria|jenny/i.test(x.name)) || v.find(x => x.default) || v[0] || null; };
  if (synth) { pickVoice(); synth.addEventListener?.('voiceschanged', pickVoice); }
  function speak(text) {
    if (!loud || !synth || !text.trim() || !synth.getVoices().length) return;
    const u = new SpeechSynthesisUtterance(text); if (voice) u.voice = voice; u.lang = 'en-US'; u.rate = 1.04;
    let done = false; const end = () => { if (!done) { done = true; speaking--; if (!speaking && handsFree) listen(); } };
    speaking++; u.onend = u.onerror = end; setTimeout(end, 2500 + text.length * 110);   // some browsers never say that they finished
    if (ear) ear.abort();
    synth.speak(u);
  }
  const hush = () => { if (synth) synth.cancel(); speaking = 0; };
  async function quiet(ms) { const until = Date.now() + (loud ? ms + 2500 : Math.min(ms, 1800)); await sleep(500); while (speaking && Date.now() < until) await sleep(120); if (!loud) await sleep(Math.max(0, until - Date.now() - 500)); }

  /* ---- the ear ---- */
  const micButton = () => screen.querySelector('.hs-mic');
  function listen() {
    if (!Speech || ear || !micButton()) return;
    hush();
    const r = ear = new Speech(); r.lang = 'en-US'; r.interimResults = true;
    const input = screen.querySelector('input'); let said = '';
    r.onresult = e => { said = [...e.results].map(x => x[0].transcript).join(' ').trim(); if (input) input.value = said; };
    r.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { handsFree = false; note('The browser did not allow the microphone. You can type instead.'); } };
    r.onend = () => { ear = null; paintMic(); if (said) { if (input) input.value = ''; say(said); } else if (handsFree && !speaking && !busy) setTimeout(() => { if (handsFree) listen(); }, 400); };
    r.start(); paintMic();
  }
  const paintMic = () => { const b = micButton(); if (!b) return; b.setAttribute('aria-pressed', String(handsFree)); b.classList.toggle('on', !!ear); };

  /* ---- the screens ---- */
  const face = (from, small) => `<div class="hs-face" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M2 17c3-6.5 7-9.5 10-9.5s7 3 10 9.5"/><path d="M6.5 16.5v-4M10 16.5V10M14 16.5V10M17.5 16.5v-4"/></svg></div><h2>${esc(from)}</h2><p>${esc(small)}</p>`;
  function idle(html) { stop(); el.dataset.is = 'idle'; screen.innerHTML = `<div class="hs-idle">${html}</div>`; }
  function ring({ from, note }) {
    stop(); el.dataset.is = 'ring';
    screen.innerHTML = `<div class="hs-call">${face(from, note)}</div><div class="hs-ends"><button type="button" class="hs-no">${I.down}<span>Decline</span></button><button type="button" class="hs-yes">${I.up}<span>Pick up</span></button></div>`;
    screen.querySelector('.hs-yes').onclick = () => { if (synth && loud) synth.speak(new SpeechSynthesisUtterance('')); onPickUp(); };   // the press lets the page speak
    screen.querySelector('.hs-no').onclick = onRefuse;
    screen.querySelector('.hs-yes').focus({ preventScroll: true });
  }
  function dialing({ to, note }) { stop(); el.dataset.is = 'wait'; screen.innerHTML = `<div class="hs-call">${face(to, note)}</div>`; }
  function talk({ with: who, chips = [] }) {
    stop(); el.dataset.is = 'talk'; since = Date.now(); bubble = null; heard = '';
    screen.innerHTML = `<div class="hs-head"><div><b>${esc(who)}</b><span class="hs-time">0:00</span></div><button type="button" class="hs-sound" aria-pressed="${loud}" aria-label="Speak the words aloud">${I.sound}</button></div>
      <div class="hs-log" role="log" aria-label="What was said"></div>
      <div class="hs-chips"></div>
      <form class="hs-say"><input type="text" autocomplete="off" maxlength="400" placeholder="Type what you say" aria-label="Type what you say">${Speech ? `<button type="button" class="hs-mic" aria-pressed="false" aria-label="Speak with the microphone">${I.mic}</button>` : ''}<button type="submit">Say it</button></form>
      <button type="button" class="hs-off">${I.down} Hang up</button>`;
    timer = setInterval(() => { const s = Math.floor((Date.now() - since) / 1000), t = screen.querySelector('.hs-time'); if (t) t.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, 500);
    screen.querySelector('.hs-off').onclick = onHangUp;
    screen.querySelector('.hs-sound').onclick = e => { loud = !loud; localStorage.setItem('ib-phone-sound', loud ? 'on' : 'off'); e.currentTarget.setAttribute('aria-pressed', String(loud)); if (!loud) hush(); };
    screen.querySelector('form').onsubmit = e => { e.preventDefault(); const i = screen.querySelector('input'), t = i.value.trim(); if (t) { i.value = ''; say(t); } };
    suggest(chips);
    const m = micButton(); if (m) m.onclick = () => { handsFree = !handsFree; paintMic(); if (handsFree) listen(); else if (ear) ear.stop(); };
    if (matchMedia('(min-width: 900px)').matches) screen.querySelector('input').focus({ preventScroll: true });
  }
  /** Short answers to press instead of typing. */
  function suggest(list) { const el = screen.querySelector('.hs-chips'); if (!el) return; el.innerHTML = list.map(c => `<button type="button">${esc(c)}</button>`).join(''); el.scrollLeft = 0; el.querySelectorAll('button').forEach(b => { b.onclick = () => say(b.textContent); }); }
  function line(cls, text) { const log = screen.querySelector('.hs-log'); if (!log) return null; const n = document.createElement('p'); n.className = cls; n.textContent = text; log.append(n); log.scrollTop = log.scrollHeight; return n; }
  const note = text => line('is-note', text);
  function thinking(on) { const log = screen.querySelector('.hs-log'); if (!log) return; log.querySelector('.is-wait')?.remove(); if (on) { const n = line('is-wait', ''); n.innerHTML = '<i></i><i></i><i></i>'; n.setAttribute('aria-label', 'The AI is thinking'); } }
  function say(text) {
    if (el.dataset.is !== 'talk') return;
    if (speaking || (bubble && heard)) { onCutIn(heard); hush(); }
    bubble = null; heard = ''; busy = true;
    line('is-me', text); thinking(true); onSay(text);
  }
  /** Words of the AI as they arrive; `last` ends the sentence. */
  function words(text, last) {
    if (text) {
      thinking(false);
      if (!bubble) { bubble = line('is-ai', ''); heard = ''; }
      if (bubble) { bubble.textContent = (bubble.textContent + text).replace(/\s+/g, ' ').trimStart(); heard = bubble.textContent; bubble.parentNode.scrollTop = 1e6; }
      speak(text);
    }
    if (last) { bubble = null; heard = speaking ? heard : ''; busy = false; if (handsFree && !speaking) listen(); }
  }
  function stop() { clearInterval(timer); hush(); handsFree = false; if (ear) ear.abort(); ear = null; bubble = null; busy = false; }
  function over(html) { clearInterval(timer); handsFree = false; if (ear) ear.abort(); el.dataset.is = 'over'; thinking(false); for (const s of ['.hs-chips', '.hs-say', '.hs-off']) screen.querySelector(s)?.remove(); if (html) { const n = document.createElement('div'); n.className = 'hs-after'; n.innerHTML = html; screen.append(n); return n; } }
  return { idle, ring, dialing, talk, words, suggest, quiet, over, note, say, el, get state() { return el.dataset.is; } };
}
