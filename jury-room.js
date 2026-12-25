/* IndustryBridge · the AI jury at work (organiser.js loads this file when somebody asks the jury).
 *
 *   const live = watchJury({ rpc, run, token, onEnd });   // rpc(name, args): a database function
 *   place.append(live.el);                                // it can be moved, and goes on in the background
 *   live.close();
 *
 * Five judges and a chair sit at one desk. A judge holds up its score, and a switch on the panel takes a judge out of the
 * jury. The lines come from the server (20261223400400_watch_jury.sql, _shared/agents/jury.ts), never from a judge.
 */
import { K } from './agents/cafe-scene.js';
import { mountDeskRoom } from './agents/desk-room.js';
import { foldRows, follow, runPanel } from './agents/run-watch.js';

const NEVER = 'What another judge says before it gave its own score';
const JUDGES = [
  { key: 'sponsor', name: 'Sponsor judge', at: 'Sponsor', img: 'jazz', site: 'Would a company pay for it?', about: 'Looks at the business value and how close it is to something a company could use.' },
  { key: 'technical', name: 'Technical judge', at: 'Technical', img: 'mechanic', site: 'Is it built well?', about: 'Looks at the technical depth, and whether the claims fit what the team shows.' },
  { key: 'ux', name: 'UX judge', at: 'UX', img: 'painter', site: 'Can people use it?', about: 'Looks at who the users are and how clear and usable it is.' },
  { key: 'social_impact', name: 'Social impact judge', at: 'Social impact', img: 'gardener', site: 'Who does it help?', about: 'Looks at who benefits, and at possible harm.' },
  { key: 'local_relevance', name: 'Malaysia judge', at: 'Malaysia', img: 'explorer', site: 'Does it fit Malaysia?', about: 'Looks at local needs, languages and the market.' },
].map(j => ({ ...j, never: NEVER, facts: { got: 'The text and the links of the entry', may: 'Give a score, and change it once after hearing the others' } }));
const CHAIR = { key: 'chair', name: 'Chair', at: 'Chair', img: 'sage', site: 'Writes the verdict', about: 'Weighs the reasons, writes the verdict and keeps the opinions that differ. Without the chair there is no verdict.',
  facts: { got: 'The entry, and the last word of each judge', may: 'Write the verdict. The decision stays yours' }, never: 'The scores you or another person gave', stop: 'Stop the jury now' };
const AT_DESK = [JUDGES[0], JUDGES[1], JUDGES[2], CHAIR, JUDGES[3], JUDGES[4]];

const CSS = `
.jr{border:1px solid var(--line,#e4e4df);border-radius:var(--radius-card,16px);overflow:hidden;background:var(--surface,#fff);margin-top:12px}
.jr-room{position:relative;height:290px;overflow:hidden;background:#efe2c0;container-type:inline-size}
.jr-msg{margin:0;padding:10px 18px;font-size:13.5px;line-height:1.45;color:var(--body-2,#3b3b36);border-bottom:1px solid var(--line,#e4e4df)}
.jr-msg:empty{display:none}.jr-msg.bad{color:#a92f41}
.jr .ap-head{position:static}
@container (max-width:640px){.jr-room .tr-who b{font-size:12px;padding:3px 4px 4px}}
@media (max-width:640px){.jr-room{display:none}}`;

/** A sheet of paper, and a pen that is up while the judge works. */
function paper(g, x, y, on) {
  g.r('rgba(42,29,24,.35)', x + 1, y + 16, 24, 2);
  g.r(K.ink, x + 2, y + 5, 22, 12); g.r('#fff8e6', x + 3, y + 6, 20, 10);
  for (const [i, w] of [14, 16, 9].entries()) g.r('#b9a98a', x + 5, y + 8 + i * 3, w);
  const up = on ? 5 : 0; for (let i = 0; i < 8; i++) g.r(i < 2 ? K.ink : '#c9572e', x + 17 + i, y + 12 - up - i, 2, 2);
}

export function watchJury({ rpc, run, token, onEnd = () => {}, everyMs = 1000 }) {
  if (!document.getElementById('jr-css')) { const s = document.createElement('style'); s.id = 'jr-css'; s.textContent = CSS; document.head.append(s); }
  if (!document.querySelector('link[data-desk-room]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./agents/desk-room.css', import.meta.url).href; l.dataset.deskRoom = ''; document.head.append(l); }
  const el = document.createElement('section'); el.className = 'jr'; el.setAttribute('aria-label', 'The AI jury at work');
  el.innerHTML = '<div class="jr-room"></div><p class="jr-msg" role="status"></p><div class="jr-rows"></div>';
  const fold = foldRows(el.querySelector('.jr-rows'), 'what each judge did');
  const say = (text, bad = false) => { const m = el.querySelector('.jr-msg'); m.textContent = text; m.classList.toggle('bad', bad); };
  const room = mountDeskRoom(el.querySelector('.jr-room'), { people: AT_DESK.map(({ key, at, img }) => ({ key, name: at, img })), thing: paper, onPick: key => { fold.show(true); p.panel.show(key); } });
  const off = new Set();
  let over = false;

  const p = runPanel(el.querySelector('.jr-rows'), { title: 'The jury', agents: [...JUDGES, CHAIR], async onSwitch(keys, turnOff) {
    if (over) return;
    if (keys.length > 1) keys = turnOff ? ['chair'] : keys.filter(k => off.has(k));   // "Turn all off" stops the jury; that is the chair's switch
    for (const k of keys) {
      try { await rpc('watch_off', { p_run: run, p_token: token, p_agent: k, p_off: turnOff }); } catch (e) { say(e.message, true); return; }
      turnOff ? off.add(k) : off.delete(k);
      p.panel.switched(k, turnOff); room.show(k, turnOff ? 'off' : 'idle'); if (turnOff) room.card(k, null);
    }
    say(off.has('chair') ? 'The jury stops. There is no verdict.' : off.size ? 'A judge that is turned off does not count, also when it already gave a score.' : '');
  } });

  function apply(events) {
    p.apply(events, { open: false });
    for (const e of events) {
      const isOff = e.state === 'off' || off.has(e.agent);
      if (e.kind === 'agent') { room.show(e.agent, isOff ? 'off' : { doing: 'on', failed: 'bad' }[e.state] || 'idle'); continue; }
      if (e.state === 'off') { room.show(e.agent, 'off', e.agent === 'chair' ? 'No verdict' : ''); room.card(e.agent, null); continue; }
      if (isOff) continue;
      room.show(e.agent, '', e.text);
      const score = e.state === 'done' && /(\d+) of 30$/.exec(e.text || '');
      if (score) room.card(e.agent, score[1]);
    }
  }
  const last = { chair: '' };
  const stop = follow({ rpc, run, token, everyMs,
    onEvents: events => { for (const e of events) if (e.agent === 'chair' && e.kind !== 'model') last.chair = e.state; apply(events); },
    onEnd(why) {
      over = true; el.classList.add('over'); fold.over(true);
      const how = why !== 'ended' ? why : last.chair === 'off' ? 'stopped' : last.chair === 'failed' ? 'failed' : 'done';
      if (how === 'stopped') say('You stopped the jury. There is no verdict.');
      if (how === 'gone') say('The jury goes on, and somebody watches it on another page. The verdict appears here when it is ready.');
      if (how === 'lost') say('The page lost the connection. The jury goes on, and the verdict appears here when it is ready.');
      if (how === 'failed') say('Not enough judges answered. The free AI models may be busy: please try again in a few minutes.', true);
      onEnd(how);
    } });
  return { el, get over() { return over; }, close() { stop(); el.remove(); } };
}
