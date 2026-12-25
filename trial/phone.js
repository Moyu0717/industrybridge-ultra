/* IndustryBridge · trial: "Ask by phone" without a phone. The visitor presses the button as the company, and a phone on the
 * same page rings: they pick it up and answer as the solver (phone/site.js, phone/line.js).
 *  - The rules are the ones in supabase/migrations/20261223400300_ask_by_phone.sql. Only demo solvers take calls here.
 *  - The Caller, the Brief writer, the Checker and the Note writer are the server's own (phone/agents.js).
 *  - No number is asked for or kept.
 */
export function createPhone({ rest, store, one, set, cand, stop, now, isDemo, actor, as, bridge }) {
  const OPEN = ['invited', 'receiving', 'comparing', 'selecting', 'negotiating'], ENDED = ['done', 'no_answer', 'failed', 'stopped'];
  const rows = (t, f) => store.get(t).filter(f), ownerOf = k => (one('experts', k.expert_id) || one('partners', k.partner_id) || {}).claimed_by || null;
  const owns = ch => (one('challenges', ch) || {}).owner_id === actor();
  const takes = k => isDemo(k) && !!ownerOf(k) && !rows('invitations', i => i.candidate_id === k.id && i.response === 'declined').length;
  const quiet = new Set();   // who said "do not call me again"

  /** For the pages: the same functions as on the server. */
  const rpc = {
    phone_line: () => null,
    my_phone: () => ({ set: false, line: null }),
    who_takes_calls: ({ p_ch }) => owns(p_ch) ? rows('candidates', k => k.challenge_id === p_ch && takes(k) && !quiet.has(ownerOf(k))).map(k => ({ candidate_id: k.id, from: 0, to: 24, now: true })) : [],
    ask_by_phone({ p_candidate }) {
      const k = one('candidates', p_candidate), c = k && one('challenges', k.challenge_id);
      if (!k || !owns(k.challenge_id)) stop('This solver is not on your shortlist.');
      if (!OPEN.includes(c.status)) stop(`This challenge is not open for offers (${c.status}).`);
      if (!takes(k) || quiet.has(ownerOf(k))) stop('This solver does not take calls.');
      if (rows('offers', o => o.candidate_id === k.id && o.status === 'accepted').length) stop('You already have a deal with this solver.');
      for (const a of rows('phone_asks', a => !ENDED.includes(a.status))) set('phone_asks', a.id, { status: 'stopped', ended_at: now() });   // the page was closed during a call
      const [a] = rest.insert('phone_asks', { challenge_id: c.id, candidate_id: k.id, asked_by: actor(), solver_owner: ownerOf(k), run: 'screen', is_demo: true });
      return { ask: a.id, run: 'screen', token: 'screen' };
    },
  };

  /** For the call itself (phone/line.js): what the server's agents ask the database. onEvents gets the lines for the panel. */
  const server = ({ onEvents, off }) => async (fn, a) => as('server', () => {
    const ask = one('phone_asks', a.p_ask), k = ask && one('candidates', ask.candidate_id), c = ask && one('challenges', ask.challenge_id);
    if (fn === 'watch_add') { if (a.p_events.length) onEvents(a.p_events); return [...off]; }
    if (fn === 'watch_end') return true;
    if (fn === 'phone_ask_facts') {
      if (!ask) return null;
      const b = rows('challenge_briefs', x => x.challenge_id === c.id)[0] || {}, org = one('organisations', c.org_id) || {};
      return structuredClone({ ask: ask.id, run: ask.run, status: ask.status, candidate_id: k.id, challenge_id: c.id, call_sid: ask.call_sid, brief: ask.brief, result: ask.result || {}, phone: '+10000000000', may_call: true,
        solver: String(cand(k.id).solver_name).replace(/ \(demo[^)]*\)/, ''), title: c.title, summary: b.brief_summary, deliverables: b.deliverables, goal: b.success_kpi, data: b.data_needed, state: c.location_state,
        market_low: c.market_low, market_high: c.market_high, bid_deadline: c.bid_deadline, company: org.name, code: c.code });
    }
    if (fn === 'phone_ask_set') {
      if (!ask || ENDED.includes(ask.status)) return false;
      const p = a.p_patch || {}, s = a.p_status;
      set('phone_asks', ask.id, { status: s, call_sid: p.call_sid || ask.call_sid, brief: p.brief || ask.brief, result: { ...ask.result, ...p.result }, answered_at: s === 'talking' ? ask.answered_at || now() : ask.answered_at, ended_at: ENDED.includes(s) ? now() : null });
      return true;
    }
    if (fn === 'phone_stop') { quiet.add(ask.solver_owner); return true; }
    if (fn === 'bridge_respond') return bridge.respond({ inv: a.p_cand, answer: a.p_answer, reason: a.p_reason });
    return rest.handle('POST', `rpc/${fn}`, {}, a).body;
  });
  return { rpc, server };
}
