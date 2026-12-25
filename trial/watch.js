/* IndustryBridge · trial: agents that are watched while they work (supabase/migrations/20261223400200_watch_runs.sql and
 * 20261223400400_watch_jury.sql), kept in the memory of this page. The rules are the ones of the database. */
export function createWatch({ stop, now, one, set, requestJury }) {
  const runs = new Map(); let n = 0;
  const open = (run, token) => { const r = runs.get(run); return r && r.token === token ? r : null; };
  return {
    watch_jury({ p_submission }) {
      const id = requestJury({ p_submission }), job = one('jobs', id);
      const run = job.payload.watch || `trial${Date.now()}-${++n}`;
      if (!runs.has(run)) runs.set(run, { kind: 'jury', off: [], events: [], ended: false });   // a page that was opened again starts a new list of lines
      const r = runs.get(run); r.token = crypto.randomUUID();
      if (!job.payload.watch) set('jobs', id, { payload: { ...job.payload, watch: run } });
      return { job: id, run, token: r.token };
    },
    watch_add({ p_run, p_events = [] }) {
      const r = runs.get(p_run); if (!r) return [];
      for (const e of p_events) r.events.push({ ...e, seq: r.events.length + 1, at: now() });
      return [...r.off];
    },
    watch_end({ p_run }) { const r = runs.get(p_run); if (r) r.ended = true; return !!r; },
    watch_run({ p_run, p_token, p_after = 0 }) {
      const r = open(p_run, p_token); if (!r) return null;
      return { run: p_run, kind: r.kind, off: [...r.off], ended: r.ended, at: now(), events: structuredClone(r.events.filter(e => e.seq > p_after).slice(0, 200)) };
    },
    watch_off({ p_run, p_token, p_agent, p_off = true }) {
      const r = open(p_run, p_token); if (!r) stop('This link is not valid.');
      if (!r.ended) {
        const rest = r.off.filter(a => a !== p_agent);
        if (p_off && p_agent !== 'chair' && rest.filter(a => a !== 'chair').length >= 2) stop('A jury needs at least three judges. To stop it, turn the chair off.');
        r.off = p_off ? [...rest, p_agent] : rest;
      }
      return { off: [...r.off], ended: r.ended, kind: r.kind };
    },
  };
}
