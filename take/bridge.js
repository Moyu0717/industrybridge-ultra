/* IndustryBridge · the way from the photo to the University Agent, which lives on another website.
 *
 * It is the bridge of the agents page and not a copy: the same engine, the same trust check, the same card at the door and
 * the same visitor pass (../agents/passes.json). Only the words on the pass leave, and only after the visitor agrees.
 * No AI model of ours takes part: a script offers the title of the problem, once. The University Agent itself is played
 * by the free AI. What this page shows comes from what its search returned, never from what a model wrote.
 */
import { Engine } from '../agents/runtime/engine.js';
import { TraceBus } from '../agents/runtime/trace.js';
import { AgentSwitch } from '../agents/runtime/agent-switch.js';
import { setSiteRouter } from '../agents/runtime/byok.js';
import { askAtDoor } from '../agents/runtime/pass-card.js';
import { injectTrustCss, trustCheck } from '../agents/trust-card.js';

const json = async p => { const r = await fetch(new URL(p, import.meta.url), { cache: 'no-store' }); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };
/** The people for the page: the ones the agent chose, in its order, else the first of the search. */
export function chosen(items, words) {
  const at = x => words.toLowerCase().indexOf(x.name.toLowerCase()), named = items.filter(x => at(x) >= 0).sort((a, b) => at(a) - at(b));
  const used = new Set(), out = [];   // two authors of one paper are one reason, so the second is left out
  for (const x of named.length ? named : items) { const p = x.papers.find(y => !used.has(y.title)); if (p) { used.add(p.title); out.push({ ...x, papers: [p] }); } }
  return out.slice(0, 3);
}
/**
 * One visit. mount(el) shows the card at the door, onIn() is called when the agent may come in.
 * Resolves to {people, state}: "in", "declined", "refused" (the trust check), "late" or "failed". Never throws.
 */
export async function askUniversity({ router, token, title, text, mount, onIn, wait = 45000, choose = 12000 }) {
  let state = 'failed', timer, soon;
  const trace = new TraceBus(), seen = [];
  try {
    const [passes, links] = await Promise.all([json('../agents/passes.json'), json('../agents/links.json')]), url = links.networks.industrybridge.university, host = new URL(url).host;
    setSiteRouter(router, token); injectTrustCss();
    const doors = new AgentSwitch({ storage: { getItem: () => null, setItem() {} } });   // its own switches, not the ones of the agents page
    const engine = new Engine({ originUrl: new URL('./', import.meta.url).href.replace(/\/$/, ''), trace, byokKey: token, routerOverride: router });
    Object.assign(engine, { agentSwitch: doors, passes, trustCheck, agentLabel: () => 'University Agent (demo)',
      describePeer: () => ({ peerLabel: 'University Agent (demo)', title: 'Ask the University Agent?', about: 'It lives on another website and finds researchers in public records of papers.' }),
      // our side is a script: it offers the title, and hears the answer
      playAs: (llm, { top }) => (!top ? llm : Object.assign(Object.create(llm), { chat: async req => {
        const tool = (req.tools || []).map(t => t.function).find(f => f.name === 'university'), first = !req.messages.some(m => m.role === 'tool');
        return { content: first ? '' : 'Done.', finishReason: 'stop', usage: null, model: 'a script', toolCalls: first && tool ? [{ id: 'photo_1', type: 'function', function: { name: tool.name, arguments: JSON.stringify({ problem: title }) } }] : [] };
      } })),
      onConsent: async info => {
        const said = await askAtDoor(info, { trustCheck, mount });
        state = said === 'allow' ? 'in' : info.gate?.closed ? 'refused' : 'declined';
        if (said === 'allow') { onIn(); timer = setTimeout(leave, wait); }
        return said;
      } });
    const leave = () => { state = 'late'; doors.set(['peer:' + url], true); };
    // with three people found, the agent gets a little time to choose; after that the page takes the first of the search
    trace.addEventListener('event', e => { seen.push(e.detail); if (e.detail.kind === 'found' && found(seen).length > 2) soon ??= setTimeout(leave, choose); });
    await engine.loadTop(); engine.top.network.setLink('university', url);
    await engine.runTurn(`${title}. ${text}`);
    const words = seen.filter(e => e.kind === 'agent_result' && e.origin === host).map(e => e.text || '').join('\n');
    return { state, people: chosen(found(seen), words) };
  } catch (e) { console.warn('university', e); return { state: state === 'in' ? 'failed' : state, people: chosen(found(seen), '') }; }
  finally { clearTimeout(timer); clearTimeout(soon); }
}
/** What the searches of the visit returned, each person once. */
const found = seen => [...new Map(seen.filter(e => e.kind === 'found').flatMap(e => e.items || []).map(x => [x.name, x])).values()];
