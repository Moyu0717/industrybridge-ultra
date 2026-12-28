/* IndustryBridge · a phone on the screen instead of Twilio.
 *
 * The agents, the rules and every step of a call are the ones the server runs (agents.js is built from supabase/functions/_shared).
 * This file only stands in for what surrounds them: Twilio (ring, pick up, words in both directions, hang up), the
 * database functions of a call, and the mail. Nobody is really called and nothing is written to the server.
 *
 *   const line = createLine({ net, ui, rpc, mail });      // ui: { ring(), words(text, last), quiet(ms), over(why) }
 *   line.ask(id)       the AI calls the person at the screen, for a company     line.hotline()   the person calls IndustryBridge
 *   line.pickUp() · line.hear("words") · line.cutIn(heard) · line.key("5") · line.hangUp()
 */
import * as A from './agents.js';

const ENV = { DEMO_MODE: 'false', TWILIO_ACCOUNT_SID: 'screen', TWILIO_AUTH_TOKEN: 'screen', TWILIO_NUMBER: 'screen', GROQ_API_KEY: 'public-router' };
const env = n => ENV[n];
const RING_MS = 40000;
const parse = t => new DOMParser().parseFromString(t, 'text/xml');

/** The models of a call on the screen: the server's own llm() with its checks, answered by the public model router. */
export function publicLlm({ url, key, fetch: f = fetch }) {
  return async req => {
    let model = null;
    const llm = A.createLlm({ store: new A.MemoryStore(), env, fetch: async (_u, init) => {
      for (let i = 0; ; i++) {
        const r = await f(`${url}/functions/v1/agent-llm/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: key }, body: init.body, signal: init.signal });
        model = r.headers.get('x-ib-model') || model;
        if (r.ok || i || r.status !== 503) return r;
      }
    } });
    const r = await llm({ ...req, jobClass: 'ib:confidential', confidential: true, timeoutMs: Math.max(req.timeoutMs || 0, 15000), models: [{ provider: 'groq', model: 'openai/gpt-oss-120b' }] });
    return { ...r, model: model ? model.split('/').pop() : r.model };
  };
}

/** The hotline's searches, through the public read-only MCP servers. */
function publicTools({ url, key, fetch: f = fetch }) {
  return A.TOOLS.map(t => ({ ...t, async call(args) {
    const r = await f(`${url}/functions/v1/${t.server}`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', apikey: key },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: t.name, arguments: args } }), signal: AbortSignal.timeout(15000) });
    const out = (await r.json()).result || {};
    if (out.isError) throw new Error((out.content && out.content[0] && out.content[0].text) || 'no answer');
    return out.structuredContent ? out.structuredContent.result : null;
  } }));
}

export function createLine({ net, ui, rpc = null, mail = async () => {}, llm = null, site = '', onEvents = () => {}, isOff = () => [] }) {
  const calls = new Map(), f = net.fetch || fetch;
  let session = null, now = null;   // now: { sid, ask, ringing, live }

  const d = { env, rpc, llm: llm || publicLlm(net), mail, base: 'screen', site: async () => site,
    call: async sid => calls.get(sid) || null, forget: async sid => { calls.delete(sid); },
    async fetch(url, init) {   // the two things the server asks of Twilio: call somebody, and change a call
      const form = new URLSearchParams(init.body);
      if (/\/Calls\.json$/.test(url)) {
        now = { sid: 'CA' + Math.random().toString(16).slice(2), ask: new URLSearchParams(form.get('Url').split('?')[1]).get('ask'), ringing: true };
        const me = now;
        setTimeout(async () => { if (now !== me) return; await A.callNews(d, me.ask, 'ringing'); ui.ring(); }, 500);
        me.timer = setTimeout(() => { if (now === me && me.ringing) end('no-answer'); }, RING_MS);
        return Response.json({ sid: me.sid }, { status: 201 });
      }
      const say = form.get('Twiml') && parse(form.get('Twiml')).querySelector('Say');
      if (session) session.close();
      if (say) { ui.words(say.textContent, true); await ui.quiet(4000); }
      end('completed');
      return Response.json({});
    } };

  const store = { get: async sid => structuredClone(calls.get(sid) || null), save: async s => { if (now && now.sid === s.call_sid) calls.set(s.call_sid, structuredClone(s)); }, callsSince: async () => 0 };
  const watch = { begin: async () => ({ run: 'screen', code: null }), open: () => new A.Watch(async e => { if (e.length) onEvents(e); return isOff(); }, A.HOTLINE_AGENTS) };
  async function chat(body, _caller, signal) {
    const r = await f(`${net.url}/functions/v1/agent-llm/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: net.key }, body: JSON.stringify(body), signal });
    return { ok: r.ok, status: r.status, body: r.body, model: r.headers.get('x-ib-model') };
  }
  function open(twiml) {
    const relay = parse(twiml).querySelector('ConversationRelay');
    if (!relay) { ui.words(parse(twiml).querySelector('Say').textContent, true); ui.quiet(2500).then(() => end('completed')); return null; }
    session = new A.VoiceSession({ secret: ENV.TWILIO_AUTH_TOKEN, store, chat, tools: publicTools(net), toolCtx: () => ({}), watch, pause: ms => ui.quiet(ms),
      role: async m => m.customParameters.ask ? await A.askRole(d, m.customParameters.ask, m.callSid) || 'nobody' : null,
      send: m => { if (!now) return false; if (m.type === 'text') ui.words(m.token, m.last); if (m.type === 'end') end('completed'); return true; } });
    const params = Object.fromEntries([...relay.querySelectorAll('Parameter')].map(p => [p.getAttribute('name'), p.getAttribute('value')]));
    const ready = session.onMessage(JSON.stringify({ type: 'setup', callSid: now.sid, from: 'screen', customParameters: params }));
    ui.words(relay.getAttribute('welcomeGreeting'), true);
    return ready;
  }
  async function end(status) {
    const was = now; if (!was) return;
    now = null; clearTimeout(was.timer);
    if (session) session.close(); session = null;
    ui.over(status);
    if (was.ask) await A.callNews(d, was.ask, status); else { onEvents([{ step: 'over', agent: 'phone_line', kind: 'note', state: 'done', text: 'Hung up' }, { step: 'agent', agent: 'phone_line', kind: 'agent', state: 'done' }]); calls.delete(was.sid); }
  }

  return {
    ask: id => A.startAsk(d, id),
    async hotline() { now = { sid: 'CA' + Math.random().toString(16).slice(2) }; await open(A.twiml({ wsUrl: 'screen', token: await A.callToken(ENV.TWILIO_AUTH_TOKEN, now.sid) })); },
    async pickUp() { if (!now || !now.ringing) return; now.ringing = false; clearTimeout(now.timer); await open(await A.answered(d, now.ask, now.sid, { wsUrl: 'screen', after: 'screen' })); },
    refuse: () => end('busy'),
    hear: words => session && session.onMessage(JSON.stringify({ type: 'prompt', voicePrompt: words, last: true })),
    cutIn: heard => session && session.onMessage(JSON.stringify({ type: 'interrupt', utteranceUntilInterrupt: heard })),
    key: digit => session && session.onMessage(JSON.stringify({ type: 'dtmf', digit })),
    hangUp: () => end(now && now.ringing ? 'canceled' : 'completed'),
    /** "Hang up now" on the panel: the way the server does it. */
    stop: () => now && A.hangUp(d, now.sid, !now.ringing),
    get live() { return !!now; },
  };
}

/**
 * The database functions of one call, for a page without a database. `facts` is what phone_ask_facts gives; `floor` the
 * lowest price of the person who is called. The rules themselves are in 20261223400300_ask_by_phone.sql and 20261215100100_offers.sql.
 */
export function memoryRpc({ facts, floor = 0, onEvents = () => {}, off = new Set() }) {
  const w = { facts: { run: 'screen', status: 'queued', may_call: true, phone: '+10000000000', result: {}, ...facts }, offers: [], off };
  w.rpc = async (fn, a) => {
    const f = w.facts;
    if (fn === 'phone_ask_facts') return structuredClone(f);
    if (fn === 'phone_ask_set') {
      if (['done', 'no_answer', 'failed', 'stopped'].includes(f.status)) return false;
      f.status = a.p_status;
      for (const k of ['call_sid', 'brief']) if (a.p_patch[k]) f[k] = a.p_patch[k];
      f.result = { ...f.result, ...a.p_patch.result };
      return true;
    }
    if (fn === 'watch_add') { if (a.p_events.length) onEvents(a.p_events); return [...off]; }
    if (fn === 'make_offer') { const ok = a.p_price_rm >= floor; if (ok) w.offers.push(a); return ok ? { ok } : { ok, reason: 'below_floor' }; }
    return true;   // watch_end, bridge_respond, phone_stop: the result already says it
  };
  return w;
}

/** What to press next on the screen phone, after the last words of the AI. */
const NEXT = [[/introducing your colleague/i, ['Yes, I can introduce you', 'I would rather not']], [/first consultation|better number/i, ['About RM 800 for a session', 'I am not sure']], [/pass it on to the company\?|tell the company that it is roughly/i, ['Yes, please', 'No, leave it out']],
  [/speaking with|is that you/i, ['Yes, speaking', 'No, wrong number']], [/good time/i, ['Yes, go on', 'I am driving']], [/shall i send|may i send/i, ['Yes, send it', 'No, that is wrong']], [/how long would you need/i, ['Twelve weeks', 'Four months']],
  [/from when/i, ['From February, two days a week', 'That is all, goodbye']], [/not interested\?/i, ['Yes, tell them', 'No, wait']], [/goodbye/i, []]];
const OPEN = ['What data do you have?', 'I am overseas next week, but my colleague specialises in this', 'Which company is it?', 'RM 38,000 in ten weeks', 'RM 48,000 in three months', 'It is not for me'];
export const nextWords = said => (NEXT.find(([re]) => re.test(said.slice(-160))) || [0, OPEN])[1];
