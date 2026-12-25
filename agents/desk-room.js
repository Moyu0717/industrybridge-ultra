/* IndustryBridge · a room where a few agents work side by side: the café's walls and floor (cafe-scene.js), one long desk,
 * and in front of each agent a lamp that is on while it works. Used by a phone call (phone/room.js) and the jury (jury-room.js).
 *
 *   const room = mountDeskRoom(el, { people: [{ key, name, img }], thing: (g, x, y, on) => {} });   // thing: what each has on the desk
 *   room.show("caller", "on", "Reading the price back");   // idle | on | hear | bad | off, and what to say
 */
import { K, pen, plant, room as walls, shelf } from './cafe-scene.js';

const ART = new URL('../art/cast/', import.meta.url).href;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function lampOn(g, x, y, state) {
  const [glow, light] = { on: ['rgba(166,232,107,.4)', K.lime], hear: ['rgba(255,217,138,.4)', '#ffd98a'], bad: ['rgba(233,80,70,.4)', '#e0503f'] }[state] || ['rgba(0,0,0,0)', '#6b4a34'];
  g.r(glow, x - 3, y - 3, 13, 11); g.r(K.ink, x, y, 7, 5); g.r(light, x + 1, y + 1, 5, 3);
}

export function mountDeskRoom(el, { people, thing, onPick = () => {} }) {
  const doc = el.ownerDocument, state = new Map(people.map(p => [p.key, { mood: 'idle', say: '' }]));
  let front = null, seats = [], p = null;
  el.classList.add('tr');
  const actors = new Map(people.map(a => {
    const n = doc.createElement('button'); n.type = 'button'; n.className = 'tr-who'; n.setAttribute('aria-label', `${a.name}: show what it does`);
    n.innerHTML = `<span class="tr-say"></span><i class="tr-card" hidden></i><b>${esc(a.name)}</b><img src="${ART + a.img}.webp" alt="">`;
    n.onclick = () => onPick(a.key); el.append(n); return [a.key, n];
  }));
  function canvas(z) {
    const k = doc.createElement('canvas'); k.width = p.W; k.height = p.H; k.className = 'tr-px'; k.setAttribute('aria-hidden', 'true');
    k.style.cssText = `width:${p.W * p.px}px;height:${p.H * p.px}px;z-index:${z}`; el.prepend(k); return k.getContext('2d');
  }
  function layout() {
    const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
    el.querySelectorAll('canvas.tr-px').forEach(n => n.remove());
    const px = Math.max(1.5, Math.floor(Math.min(h / 250, w / 300) * 4) / 4), W = Math.ceil(w / px), H = Math.ceil(h / px), WL = H - 62;
    const deskW = Number(getComputedStyle(el).getPropertyValue('--desk')) || 1;   // the part of the room beside the phone
    p = { px, W, H, WL, RX: W, cx: W + 200, row: 0, paper: { x: W + 200 }, guest: { x: W + 200, y: H + 200 } };
    const back = pen(canvas(0));
    walls(back, p);
    const D = Math.round(W * deskW), top = H - 58;
    el.style.setProperty('--desktop', `${top * px}px`);
    seats = people.map((_, i) => Math.round(12 + (D - 24) * (i + .5) / people.length));
    people.forEach((a, i) => {
      const n = actors.get(a.key), tall = 58; n.style.left = `${seats[i] * px}px`; n.style.top = `${(top + 15) * px}px`; n.style.setProperty('--tall', `${tall * px}px`);
      n.style.setProperty('--wide', `${(D - 24) / people.length * px - 8}px`);
    });
    const c = canvas(3); front = () => { c.clearRect(0, 0, W, H); desk(pen(c), D, top); };
    front();
  }
  function desk(g, D, top) {
    g.r('rgba(60,35,15,.3)', 4, H() - 3, D + 6, 3);
    g.r(K.ink, 3, top + 6, D, H() - top - 8); g.r('#e6c08a', 4, top + 7, D - 2, 11); g.r('#f3d6a4', 4, top + 7, D - 2, 2); g.r('#b98a55', 4, top + 17, D - 2, 2); g.r('#744a2e', 4, top + 19, D - 2, H() - top - 23);
    for (let x = 8; x < D - 12; x += 21) { const wide = Math.min(18, D - 6 - x); g.r('#8a5a38', x, top + 23, wide, H() - top - 30); g.r('#a26d45', x, top + 23, wide); g.r('#a26d45', x, top + 23, 1, H() - top - 30); g.r('#5b3822', x + wide - 1, top + 23, 1, H() - top - 30); }
    people.forEach((a, i) => { const s = state.get(a.key), on = s.mood === 'on' || s.mood === 'hear'; thing(g, seats[i] - 25, top - 6, on); lampOn(g, seats[i] + 13, top + 9, s.mood); });
  }
  const H = () => p.H;
  new ResizeObserver(layout).observe(el); layout();

  return {
    show(key, mood, say = '') {
      const n = actors.get(key), s = state.get(key); if (!n) return;
      if (mood) { s.mood = mood; n.dataset.mood = mood; if (front) front(); }
      if (say) { n.querySelector('.tr-say').textContent = say.length > 70 ? say.slice(0, 69).trimEnd() + '…' : say; for (const o of actors.values()) o.classList.toggle('says', o === n); clearTimeout(s.timer); s.timer = setTimeout(() => n.classList.remove('says'), 5200); }
    },
    /** Holds up a card: a score, or nothing to put it down. */
    card(key, text) { const c = actors.get(key)?.querySelector('.tr-card'); if (c) { c.textContent = text ?? ''; c.hidden = text == null; } },
    /** Who is here now, and under which name: { caller: 'Phone line' }. The others rest. */
    cast(names) { for (const a of people) { const n = actors.get(a.key); n.classList.toggle('rests', !(a.key in names)); n.querySelector('b').textContent = names[a.key] || a.name; } },
    clear() { for (const [k, n] of actors) { state.get(k).mood = 'idle'; n.dataset.mood = 'idle'; n.classList.remove('says'); n.querySelector('.tr-card').hidden = true; } if (front) front(); },
  };
}
