/* IndustryBridge · T2.4 (#26), XinYi's part: the "My agent" settings card and the negotiation bid room (PLAN 8.7.1, M30).
 * Built on Kai Li's backend (supabase/migrations/20261215100100_offers.sql); this file changes nothing on the server:
 *   agent_settings + save_my_agent(...)               the owner's agent: name, topics, time, pause
 *   offer_floors + set_my_floor(p_floor_rm)          the owner's lowest price, readable only by the owner
 *   offers (RLS)                                      every offer and counter, one thread per candidate
 *   make_offer(p_candidate, p_side, p_price_rm, ...)  the server refuses anything under the solver's floor ('below_floor')
 *   who_takes_calls, ask_by_phone, phone_asks, my_phone, set_my_phone   "Ask by phone" and "Phone calls" (20261223400300_ask_by_phone.sql,
 *                                                     phone/site.js); hidden as long as the server has no phone line
 *   respond_offer(p_offer, 'accept'|'decline'|'withdraw')   only a logged-in person can accept
 * Needs supabase-js, supabase-config.js and api.js (#17) first. Other people's names come from experts / partners
 * (public directory) and profile_cards, never from profiles.
 *
 *   IB.offers.mountMyAgent(el)            S38 "My agent" settings card
 *   IB.offers.mountRoom(el, { challenge }) the negotiation room: solver threads and, for a challenge you own, every thread
 */
(function () {
  const IB = (window.IB = window.IB || {});
  const MAX_COUNTERS = 3;
  const POLL_MS = 4000;
  const HERE = new URL('.', document.currentScript.src).href;
  const trial = () => IB.trial && IB.trial.on;
  const phoneSite = () => import(HERE + 'phone/site.js');
  const RUNNING = ['queued', 'dialing', 'talking'];
  const hours = (a, b) => `${a}:00 to ${b}:00`;
  const SAID = { countered: 'answered', refused: 'blocked' };   // an offer's status, as people read it
  const STATUS = { shortlisted: 'Choose who to invite', invited: 'Invites sent', receiving: 'Taking bids', comparing: 'Comparing bids', selecting: 'Choose a winner', negotiating: 'Negotiating', engaged: 'Solver chosen', closed: 'Closed' };   // the same words as My challenges
  const SOLVER = { ...STATUS, invited: 'You are invited', selecting: 'Bids compared' };

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rm = (n) => n == null ? '–' : 'RM ' + Number(n).toLocaleString('en-MY', { maximumFractionDigits: 2 });
  const when = (t) => t ? new Date(t).toLocaleString('en-MY', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  const db = (o) => (o && o.client) || IB.api.client();

  // One readable message for database refusals; RLS and RPC texts are turned into what the person can do next.
  function nice(e) {
    const m = String((e && (e.message || e.error_description)) || e || 'Something went wrong.');
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Could not reach IndustryBridge. Check your connection and try again.';
    if (/permission denied|row-level security|JWT|not authenticated/i.test(m)) return 'You do not have access to do this. Sign in again, or ask an admin.';
    return m.replace(/^.*?ERROR:\s*/, '');
  }
  async function q(p) { const { data, error } = await p; if (error) throw error; return data; }

  // ------------------------------------------------------------------ styles (site variables, with fallbacks)
  function css() {
    if (document.getElementById('ofr-css')) return;
    const s = document.createElement('style'); s.id = 'ofr-css';
    s.textContent = `
.ofr{--o-line:var(--line,#e4e4df);--o-mut:var(--muted,#7f7f78);--o-fg:var(--fg,#121210);--o-sur:var(--surface,#fff);--o-ok:var(--ok,#3d8a55);--o-bad:var(--bad,#b83a4b);--o-warn:var(--warn,#a86a12);--o-acc:var(--moss-deep,#5c7a2c);font:14px/1.5 var(--font-body,"Inter","Segoe UI",system-ui,sans-serif);color:var(--o-fg)}
.ofr .card{background:var(--o-sur);border:1px solid var(--o-line);border-radius:14px;padding:16px 18px;margin-bottom:14px}
.ofr .mut a,.ofr .card p a{color:var(--o-acc);text-decoration:underline}
.ofr h3{font:600 16px var(--font-display,inherit);margin:0 0 4px}
.ofr .mut{color:var(--o-mut);font-size:12.5px}
.ofr .note{font-size:12.5px;color:var(--o-mut);background:var(--surface-2,#fafaf8);border:1px dashed var(--o-line);border-radius:10px;padding:8px 12px;margin:10px 0}
.ofr label{display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:var(--o-mut);margin-top:10px}
.ofr input,.ofr textarea,.ofr select{font:inherit;font-size:14px;color:var(--o-fg);padding:7px 9px;border:1px solid var(--line-2,#d3d3cc);border-radius:8px;background:var(--o-sur)}
.ofr input:disabled,.ofr select:disabled,.ofr textarea:disabled{background:var(--surface-2,#f5f5f2);color:var(--o-mut)}
.ofr .row{display:flex;gap:10px;flex-wrap:wrap;align-items:end}
.ofr .row>label{flex:1;min-width:130px}
.ofr button{font:inherit;font-size:13.5px;padding:7px 13px;border-radius:8px;border:1px solid var(--o-acc);background:var(--o-acc);color:#fff;cursor:pointer}
.ofr button.ghost{background:var(--o-sur);color:var(--o-acc)}
.ofr button.danger{background:var(--o-sur);color:var(--o-bad);border-color:#e3b5bd}
.ofr button:disabled{opacity:.5;cursor:default}
.ofr .msg{font-size:13px;margin-top:8px;min-height:1.1em}.ofr .msg.ok{color:var(--o-ok)}.ofr .msg.bad{color:var(--o-bad)}.ofr .msg.warn{color:var(--o-warn)}
.ofr .pill{display:inline-block;font-size:11.5px;font-weight:600;padding:1px 9px;border-radius:999px;background:#efefea;color:var(--o-mut)}
.ofr .pill.open{background:#e8eefc;color:#2b4fb0}.ofr .pill.accepted{background:#e2f2e7;color:var(--o-ok)}
.ofr .pill.refused,.ofr .pill.declined{background:#fbe7ea;color:var(--o-bad)}.ofr .pill.countered,.ofr .pill.withdrawn{background:#f1f1ec}
.ofr .thread{display:block;border:1px solid var(--o-line);border-radius:12px;margin-top:12px;overflow:hidden}
.ofr .thread>header{display:flex;gap:10px;align-items:center;padding:10px 14px;background:var(--surface-2,#fafaf8);border-bottom:1px solid var(--o-line);flex-wrap:wrap}
.ofr .thread>header strong{font-size:14.5px}.ofr .thread>header .sp{flex:1}
.ofr ol.rounds{list-style:none;margin:0;padding:6px 14px}
.ofr ol.rounds li{display:grid;grid-template-columns:74px 1fr auto;gap:10px;padding:9px 0;border-bottom:1px dashed var(--o-line);align-items:start}
@media (max-width:640px){.ofr ol.rounds li{grid-template-columns:62px minmax(0,1fr)}.ofr ol.rounds li .acts{grid-column:2;justify-content:flex-start}.ofr ol.rounds li .acts:empty{display:none}}
.ofr ol.rounds li:last-child{border-bottom:0}
.ofr ol.rounds li.fresh{animation:ofr-flash 2.2s ease-out}
@keyframes ofr-flash{from{background:#fff6d6}to{background:transparent}}
.ofr .who{font-size:12px;color:var(--o-mut)}.ofr .price{font:600 15px var(--font-display,inherit)}
.ofr .refusal{color:var(--o-bad);font-size:12.5px}
.ofr .acts{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.ofr .composer{padding:10px 14px 14px;border-top:1px solid var(--o-line)}
.ofr .agent{font-size:11px;font-weight:600;color:#6b4fa0;background:#f0ebf8;border-radius:6px;padding:0 6px;margin-left:4px}
.ofr .call{padding:10px 14px;border-bottom:1px solid var(--o-line);display:flex;gap:10px 14px;align-items:center;flex-wrap:wrap}
.ofr .call>div{flex:1;min-width:220px}.ofr .call ul{margin:4px 0 0;padding:0 0 0 18px}.ofr .call b{font-weight:600}
.ofr .call.on{background:rgba(111,138,58,.1)}
.ofr .codebig{font:600 26px/1.2 var(--font-display,inherit);letter-spacing:.12em;margin:4px 0 8px}
.ofr .empty{color:var(--o-mut);font-size:13.5px;padding:14px 2px}
.ofr .tabs{display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap}
.ofr .tabs button.on{background:var(--o-acc);color:#fff}.ofr .tabs button:not(.on){background:var(--o-sur);color:var(--o-acc)}`;
    document.head.appendChild(s);
  }

  // the name an agent starts with, made from its owner's name
  const handleFrom = (n) => String(n).toLowerCase().replace(/\(.*?\)/g, ' ').replace(/\b(prof|dr|ts|ir|assoc|sdn|bhd)\b\.?/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

  // ------------------------------------------------------------------ shared reads
  async function myClaims(client, uid) {
    const [ex, pa] = await Promise.all([
      q(client.from('experts').select('id,code,name,university,fields').eq('claimed_by', uid)),
      q(client.from('partners').select('id,code,company,state,services').eq('claimed_by', uid)),
    ]);
    return { experts: ex || [], partners: pa || [] };
  }

  // ================================================================== S38 My agent
  async function mountMyAgent(el, opts = {}) {
    css();
    const client = db(opts);
    el.classList.add('ofr');
    el.innerHTML = '<p class="mut">Loading your agent…</p>';
    const s = (await client.auth.getSession()).data.session;
    if (!s) { el.innerHTML = '<div class="card"><h3>My agent</h3><p>Sign in to set up the agent that answers and makes offers for you.</p><p><a href="index.html#signin">Sign in</a></p></div>'; return; }
    const uid = s.user.id;
    let claims, floor = null, agent = null;
    try {
      claims = await myClaims(client, uid);
      const f = await q(client.from('offer_floors').select('floor_rm,updated_at').eq('owner_id', uid).maybeSingle());
      floor = f || null;
      agent = await q(client.from('agent_settings').select('*').eq('owner_id', uid).maybeSingle()) || null;
    } catch (e) { el.innerHTML = `<div class="card"><h3>My agent</h3><p class="msg bad">${esc(nice(e))}</p></div>`; return; }
    const profiles = [...claims.experts.map((x) => `${x.name}${x.university ? ' · ' + x.university : ''}`), ...claims.partners.map((x) => `${x.company}${x.state ? ' · ' + x.state : ''}`)];
    const names = [...claims.experts.map((x) => x.name), ...claims.partners.map((x) => x.company), (s.user.user_metadata || {}).full_name].filter(Boolean);
    const topics = [...new Set(claims.experts.flatMap((x) => x.fields || []).concat(claims.partners.flatMap((x) => String(x.services || '').split(/[,;]/).map((t) => t.trim()).filter(Boolean))))].slice(0, 12);

    el.innerHTML = `
      <div class="card">
        <h3>My agent</h3>
        <p class="mut">Your agent answers companies and makes offers for you on challenges you are invited to. It can never accept a deal: only you can.</p>
        ${profiles.length
          ? `<p>Acts for: <strong>${profiles.map(esc).join('</strong>, <strong>')}</strong></p>`
          : `<p class="msg warn">You have not claimed an expert or company profile yet, so no agent can offer for you. <a href="index.html#ask-role">Ask for your profile</a> first.</p>`}
      </div>
      <div class="card">
        <h3>Lowest price</h3>
        <p class="mut">Your agent never offers below this, and the server refuses any offer or counter under it. The number is never shown to the company or put in an agent's prompt.</p>
        <div class="row">
          <label>Lowest price for a project (RM)<input id="ofr-floor" type="number" min="1" step="100" inputmode="decimal" value="${floor ? Number(floor.floor_rm) : ''}" placeholder="e.g. 15000"></label>
          <button type="button" id="ofr-floor-save">Save</button>
          <button type="button" class="ghost" id="ofr-floor-clear" ${floor ? '' : 'disabled'}>Remove</button>
        </div>
        <p class="mut" id="ofr-floor-now">${floor ? `Saved: ${rm(floor.floor_rm)} · ${when(floor.updated_at)}` : 'Not set: your agent may offer any price.'}</p>
        <div class="msg" id="ofr-floor-msg" role="status"></div>
      </div>
      <div class="card">
        <h3>What your agent may do</h3>
        <p class="mut">Saving this card gives you an agent. Companies' agents can then talk to it about problems you are invited to.</p>
        <div class="row">
          <label>Its name in the talks<input id="ofr-handle" type="text" maxlength="40" value="${esc(agent ? agent.handle : handleFrom(names[0] || ''))}" placeholder="e.g. dr-lim"></label>
          <label>When you have time<input id="ofr-avail" type="text" maxlength="200" value="${esc(agent && agent.availability || '')}" placeholder="e.g. from March, 1 day a week"></label>
        </div>
        <label>Topics it may talk about<input id="ofr-topics" type="text" value="${esc((agent ? agent.topics : []).join(', '))}" placeholder="Any topic"></label>
        <p class="mut">Separate topics with a comma. Leave it empty for any topic.${topics.length ? ` From your profile: ${esc(topics.join(', '))}. <a href="#" id="ofr-use">Use these</a>` : ''}</p>
        <label style="flex-direction:row;align-items:center;gap:8px"><input id="ofr-pause" type="checkbox" ${agent && agent.paused ? 'checked' : ''}> Pause my agent. It makes no offers until you switch it on again.</label>
        <div class="row" style="margin-top:12px"><button type="button" id="ofr-agent-save">${agent ? 'Save' : 'Create my agent'}</button></div>
        <div class="msg" id="ofr-agent-msg" role="status">${agent ? `Saved ${when(agent.updated_at)}.` : ''}</div>
      </div>
      <div class="card" id="ofr-phone" hidden></div>`;
    if (profiles.length) phoneCard(el.querySelector('#ofr-phone'), client);

    const msg = (t, k) => { const m = el.querySelector('#ofr-floor-msg'); m.textContent = t; m.className = 'msg ' + (k || ''); };
    const save = async (value) => {
      el.querySelectorAll('#ofr-floor-save,#ofr-floor-clear').forEach((b) => { b.disabled = true; });
      try {
        await q(client.rpc('set_my_floor', { p_floor_rm: value }));
        const f = await q(client.from('offer_floors').select('floor_rm,updated_at').eq('owner_id', uid).maybeSingle());
        el.querySelector('#ofr-floor-now').textContent = f ? `Saved: ${rm(f.floor_rm)} · ${when(f.updated_at)}` : 'Not set: your agent may offer any price.';
        el.querySelector('#ofr-floor').value = f ? Number(f.floor_rm) : '';
        el.querySelector('#ofr-floor-clear').disabled = !f;
        msg(f ? 'Saved. Offers under this price will be refused.' : 'Removed.', 'ok');
      } catch (e) { msg(nice(e), 'bad'); }
      el.querySelector('#ofr-floor-save').disabled = false;
    };
    el.querySelector('#ofr-floor-save').addEventListener('click', () => {
      const v = Number(el.querySelector('#ofr-floor').value);
      if (!(v > 0)) { msg('Enter a price above zero.', 'bad'); return; }
      save(v);
    });
    el.querySelector('#ofr-floor-clear').addEventListener('click', () => save(null));

    const use = el.querySelector('#ofr-use');
    if (use) use.addEventListener('click', (e) => { e.preventDefault(); el.querySelector('#ofr-topics').value = topics.join(', '); });
    el.querySelector('#ofr-agent-save').addEventListener('click', async (e) => {
      const b = e.target, m = el.querySelector('#ofr-agent-msg'), v = (id) => el.querySelector(id).value.trim();
      const tell = (t, k) => { m.textContent = t; m.className = 'msg ' + (k || ''); };
      const handle = v('#ofr-handle').toLowerCase();
      if (!/^[a-z0-9][a-z0-9-]{2,39}$/.test(handle)) { tell('The name needs 3 to 40 small letters, digits or dashes.', 'bad'); return; }
      b.disabled = true;
      try {
        await q(client.rpc('save_my_agent', { p_handle: handle, p_topics: v('#ofr-topics').split(',').map((t) => t.trim()).filter(Boolean),
          p_availability: v('#ofr-avail') || null, p_auto_answer: !!(agent && agent.auto_answer), p_paused: el.querySelector('#ofr-pause').checked }));
        el.querySelector('#ofr-handle').value = handle;
        b.textContent = 'Save';
        tell(el.querySelector('#ofr-pause').checked ? 'Saved. Your agent is paused.' : 'Saved. Your agent is ready.', 'ok');
      } catch (err) { tell(nice(err), 'bad'); }
      b.disabled = false;
    });
  }

  /** "Phone calls": the solver gives a number, proves it is theirs with one call, and can take it back at any time. */
  async function phoneCard(card, client, note = '') {
    const { data, error } = await client.rpc('my_phone');
    if (!card.isConnected) return;
    const p = error ? { set: false, line: null } : data, put = async (args) => {
      card.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      try { await q(client.rpc('set_my_phone', args)); await phoneCard(card, client, args.p_phone === null ? 'Your number is deleted.' : 'Saved.'); }
      catch (e) { const m = card.querySelector('.msg'); m.textContent = nice(e); m.className = 'msg bad'; card.querySelectorAll('button').forEach((b) => { b.disabled = false; }); }
    };
    const about = '<p class="mut">A company on whose list you are can ask an AI to phone you. It says that it is an AI, tells you the problem, reads every price back and sends nothing without your yes. It never learns your lowest price.</p>';
    const time = (a, b) => `<label>From<select data-from>${Array.from({ length: 24 }, (_, i) => `<option value="${i}" ${i === a ? 'selected' : ''}>${i}:00</option>`).join('')}</select></label><label>To<select data-to>${Array.from({ length: 24 }, (_, i) => `<option value="${i + 1}" ${i + 1 === b ? 'selected' : ''}>${i + 1}:00</option>`).join('')}</select></label>`;
    const v = (s) => card.querySelector(s), h = () => ({ p_from: Number(v('[data-from]').value), p_to: Number(v('[data-to]').value) });
    card.hidden = false;
    if (!p.line) {
      card.innerHTML = `<h3>Phone calls</h3>${about}<p>${trial() ? 'In the trial no number is saved.' : 'The phone line is not open yet.'} You can <a href="${HERE}phone/">try such a call on your screen</a>.</p>`;
    } else if (!p.set) {
      card.innerHTML = `<h3>Phone calls</h3>${about}
        <div class="row"><label>Your phone number<input type="tel" data-phone maxlength="24" autocomplete="tel" placeholder="+60 12-345 6789"></label>${time(9, 18)}</div>
        <label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" data-agree> An AI may call me at this number about projects that fit my work.</label>
        <div class="row" style="margin-top:12px"><button type="button" data-put>Save my number</button></div><div class="msg ok" role="status">${esc(note)}</div>`;
      v('[data-put]').onclick = () => { if (!v('[data-phone]').value.trim()) { v('.msg').textContent = 'Write your number first.'; v('.msg').className = 'msg bad'; return; } put({ p_phone: v('[data-phone]').value, p_agree: v('[data-agree]').checked, ...h() }); };
    } else if (!p.confirmed) {
      card.innerHTML = `<h3>Phone calls</h3><p>One step is left. Call <a href="tel:${esc(p.line)}"><strong>${esc(p.line)}</strong></a> from your phone that ends in ${esc(p.ends)} and type this code:</p>
        ${p.code ? `<div class="codebig">${esc(p.code)}</div><p class="mut">It works until ${when(p.until)}. Then nobody can call you with a number that is not yours.</p>` : '<p class="msg warn">The code is too old. Ask for a new one.</p>'}
        <div class="row">${p.code ? '' : '<button type="button" data-new>New code</button>'}<button type="button" class="danger" data-del>Delete my number</button></div><div class="msg" role="status"></div>`;
      if (v('[data-new]')) v('[data-new]').onclick = () => put({ p_phone: '', p_agree: true, p_from: p.from, p_to: p.to });
      if (p.code) setTimeout(() => { if (card.isConnected && v('.codebig')) phoneCard(card, client); }, 5000);
    } else {
      card.innerHTML = `<h3>Phone calls</h3><p>An AI may call your phone that ends in <strong>${esc(p.ends)}</strong>${p.paused ? ', but calls are paused' : ''}. Say "do not call me" on the phone, and it stops too.</p>
        <div class="row">${time(p.from, p.to)}</div>
        <label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" data-pause ${p.paused ? 'checked' : ''}> No calls for now</label>
        <div class="row" style="margin-top:12px"><button type="button" data-put>Save</button><button type="button" class="danger" data-del>Delete my number</button></div><div class="msg ok" role="status">${esc(note)}</div>`;
      v('[data-put]').onclick = () => put({ p_phone: '', p_agree: true, ...h(), p_paused: v('[data-pause]').checked });
    }
    if (v('[data-del]')) v('[data-del]').onclick = () => put({ p_phone: null });
  }

  // ================================================================== negotiation room
  async function mountRoom(el, opts = {}) {
    css();
    const client = db(opts);
    el.classList.add('ofr');
    el.innerHTML = '<p class="mut">Loading offers…</p>';
    const s = (await client.auth.getSession()).data.session;
    if (!s) { el.innerHTML = '<div class="card"><h3>Negotiation</h3><p>Sign in to see the offers on your challenges.</p><p><a href="index.html#signin">Sign in</a></p></div>'; return { stop() {} }; }
    const uid = s.user.id;
    const st = { seen: null, timer: null, data: null, tab: null, drawn: '', flash: {}, takes: {}, asks: [], noPhone: false, ask: null, site: null };

    async function load() {
      const claims = await myClaims(client, uid);
      const myExperts = new Set(claims.experts.map((x) => x.id)), myPartners = new Set(claims.partners.map((x) => x.id));
      let offers = await q(client.from('offers').select('*').order('created_at', { ascending: true }).limit(500));
      let challengeIds = [...new Set(offers.map((o) => o.challenge_id))];
      if (opts.challenge) {
        const byId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(opts.challenge);
        const ch = await q(client.from('challenges').select('id').eq(byId ? 'id' : 'code', opts.challenge));
        challengeIds = ch.map((c) => c.id);
        offers = offers.filter((o) => challengeIds.includes(o.challenge_id));
      }
      // challenges I own (as the client), so they show even before the first offer
      const owned = await q(client.from('challenges').select('id,code,title,status,owner_id').eq('owner_id', uid));
      const ownedIds = new Set(owned.map((c) => c.id));
      if (!opts.challenge) owned.forEach((c) => { if (['invited', 'receiving', 'comparing', 'selecting', 'negotiating'].includes(c.status) && !challengeIds.includes(c.id)) challengeIds.push(c.id); });
      const challenges = challengeIds.length ? await q(client.from('challenges').select('id,code,title,status,owner_id').in('id', challengeIds)) : [];
      const cands = challengeIds.length ? await q(client.from('candidates').select('id,code,challenge_id,solver_type,expert_id,partner_id,rank,score').in('challenge_id', challengeIds)) : [];
      const exIds = cands.map((c) => c.expert_id).filter(Boolean), paIds = cands.map((c) => c.partner_id).filter(Boolean);
      const [ex, pa, inv] = await Promise.all([
        exIds.length ? q(client.from('experts').select('id,name,university,source,claimed_by').in('id', exIds)) : [],
        paIds.length ? q(client.from('partners').select('id,company,state,source,claimed_by').in('id', paIds)) : [],
        cands.length ? q(client.from('invitations').select('candidate_id,response').in('candidate_id', cands.map((c) => c.id))) : [],
      ]);
      const no = new Set(inv.filter((i) => i.response === 'declined').map((i) => i.candidate_id));   // a declined invitation ends its price talk
      // listed from public records and not joined: they have no agent here, so there is no price talk to wait for
      const out = (x) => !x.claimed_by && ['OpenAlex', 'public web'].includes(x.source);
      const name = {}; ex.forEach((x) => { name['e' + x.id] = { n: x.name, sub: x.university, out: out(x) }; }); pa.forEach((x) => { name['p' + x.id] = { n: x.company, sub: x.state, out: out(x) }; });
      const threads = cands.map((c) => {
        const mine = (c.expert_id && myExperts.has(c.expert_id)) || (c.partner_id && myPartners.has(c.partner_id));
        const ch = challenges.find((x) => x.id === c.challenge_id) || { id: c.challenge_id };
        const side = mine ? 'solver' : (ownedIds.has(c.challenge_id) || ch.owner_id === uid) ? 'client' : null;
        const who = name[(c.expert_id ? 'e' + c.expert_id : 'p' + c.partner_id)] || { n: c.code || 'Solver' };
        return { cand: c, ch, side, who, no: no.has(c.id), rows: offers.filter((o) => o.candidate_id === c.id) };
      }).filter((t) => t.side && (t.rows.length || (t.side === 'client' && !t.who.out)));
      return { threads, challenges };
    }

    /** Who can be called, and what earlier calls brought. A server without the phone line answers with an error once, and is not asked again. */
    async function phones(data) {
      const mine = [...new Set(data.threads.filter((t) => t.side === 'client').map((t) => t.ch.id))];
      if (st.noPhone || !mine.length) return;
      try {
        st.asks = await q(client.from('phone_asks').select('id,candidate_id,status,result,created_at').in('challenge_id', mine).order('created_at', { ascending: false }).limit(60));
        await Promise.all(mine.filter((id) => !(st.takes[id] && Date.now() - st.takes[id].at < 60000)).map(async (id) => { st.takes[id] = { at: Date.now(), who: await q(client.rpc('who_takes_calls', { p_ch: id })) || [] }; }));
        if (st.asks.length && !st.site) st.site = await phoneSite();
      } catch (e) { st.noPhone = true; st.asks = []; st.takes = {}; }
    }
    const savedCall = () => { try { return JSON.parse(sessionStorage.getItem('ib-call')); } catch (e) { return null; } };
    function callHtml(t, open) {
      if (t.side !== 'client' || st.noPhone) return '';
      const ask = st.asks.find((a) => a.candidate_id === t.cand.id), can = open && ((st.takes[t.ch.id] || {}).who || []).find((x) => x.candidate_id === t.cand.id), name = esc(t.who.n.replace(/ \(demo[^)]*\)/, ''));
      if (ask && RUNNING.includes(ask.status) && Date.now() - new Date(ask.created_at) < 20 * 60000) {
        const mine = (savedCall() || {}).ask === ask.id && !trial();
        return `<div class="call on"><div><b>An AI is calling ${name} now.</b></div>${mine ? `<button type="button" class="ghost" data-watch="${ask.id}">Watch the call</button>` : ''}</div>`;
      }
      if (st.ask === t.cand.id && can) return `<div class="call on"><div><b>An AI calls ${name} now.</b> It says that it is an AI, tells the problem without your company's name, and gives the usual price for such work. It does not know your budget. You can watch and hang up.${trial() ? ' In the trial no phone rings: you answer yourself.' : ''}</div><button type="button" data-call="${t.cand.id}">Call now</button><button type="button" class="ghost" data-nocall>Not now</button></div>`;
      const got = ask && st.site ? `<b>On the phone, ${when(ask.created_at)}</b><ul>${st.site.lines(ask).map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '';
      if (!got && !can) return '';
      return `<div class="call"><div>${got || (can.now ? `<span class="mut">${name} takes calls from the AI.</span>` : `<span class="mut">${name} takes calls from ${hours(can.from, can.to)}, Malaysian time.</span>`)}</div>${can && can.now ? `<button type="button" class="ghost" data-ask="${t.cand.id}">${ask ? 'Ask again by phone' : 'Ask by phone'}</button>` : ''}</div>`;
    }
    async function startCall(t, call = null) {
      const site = st.site = await phoneSite(), cfg = window.IB_SUPABASE || {};
      st.ask = null;
      return site.openCall({ cfg: { url: String(cfg.url || '').replace(/\/$/, ''), key: cfg.key }, client, candidate: t.cand.id, name: t.who.n.replace(/ \(demo[^)]*\)/, ''), call, trial: trial() ? await IB.trial.ready : null,
        onStart: (run) => { try { sessionStorage.setItem('ib-call', JSON.stringify(run)); } catch (e) {} refresh(); }, onEnd: () => refresh() });
    }

    function threadHtml(t) {
      const rows = t.rows;
      const accepted = rows.find((r) => r.status === 'accepted');
      const counters = rows.filter((r) => r.side === 'client' && r.status !== 'refused').length;
      const solverOffers = rows.filter((r) => r.side === 'solver' && r.status !== 'refused').length;
      const live = rows.filter((r) => r.status === 'open');
      const last = live[live.length - 1];
      const canAct = !accepted && !t.no && ['invited', 'receiving', 'comparing', 'selecting', 'negotiating'].includes(t.ch.status);
      const items = rows.map((r) => {
        const fresh = st.seen && !st.seen.has(r.id);
        const theirs = r.side !== t.side;
        const acts = [];
        if (canAct && r.status === 'open' && theirs) acts.push(`<button type="button" data-accept="${r.id}">Accept</button><button type="button" class="danger" data-decline="${r.id}">Decline</button>`);
        if (canAct && r.status === 'open' && !theirs) acts.push(`<button type="button" class="ghost" data-withdraw="${r.id}">Withdraw</button>`);
        const label = r.side === 'solver' ? (r.round === 1 ? 'Offer' : 'Answer') : 'Counter';
        const by = r.agent === 'phone' ? '<span class="agent" title="Said on the phone and read back">by phone</span>' : r.agent ? `<span class="agent" title="Made by the agent “${esc(r.agent)}”">${r.side === t.side ? 'your agent' : r.side === 'solver' ? 'the solver\'s agent' : 'the company\'s agent'}</span>` : '<span class="who">by a person</span>';
        const refusal = r.status === 'refused' && r.refusal === 'below_floor'
          ? `<div class="refusal">${t.side === 'solver'
            ? (r.side === 'solver' ? 'Refused by the server: under your lowest price. The company never saw it.' : 'Refused by the server: this counter is under your lowest price.')
            : 'Refused by the server: under the solver\'s lowest price.'}</div>` : '';
        return `<li class="${fresh ? 'fresh' : ''}" data-oid="${r.id}">
          <div><div class="who">Round ${r.round}</div><div>${label}</div></div>
          <div><span class="price">${rm(r.price_rm)}</span>${r.weeks ? ` · ${r.weeks} weeks` : ''} ${by} <span class="pill ${r.status}">${esc(r.status === 'open' && theirs && canAct ? 'waiting for you' : SAID[r.status] || r.status)}</span>
            ${r.terms ? `<div class="mut">Terms: ${esc(r.terms)}</div>` : ''}${r.note ? `<div class="mut">“${esc(r.note)}”</div>` : ''}${refusal}
            <div class="who">${when(r.created_at)}${r.decided_at && ['accepted', 'declined', 'withdrawn'].includes(r.status) ? ` · ${r.status} ${when(r.decided_at)}` : ''}</div></div>
          <div class="acts">${acts.join('')}</div></li>`;
      }).join('');
      let composer = '';
      if (canAct) {
        const solverTurn = t.side === 'solver';
        const blocked = solverTurn ? false : (solverOffers === 0 ? 'The solver has not made an offer yet.' : counters >= MAX_COUNTERS ? `You have used all ${MAX_COUNTERS} counters.` : '');
        composer = `<div class="composer">${blocked ? `<p class="mut">${esc(blocked)}</p>` : `
          <div class="row">
            <label>${solverTurn ? (solverOffers ? 'New offer' : 'Your offer') : `Counter ${counters + 1} of ${MAX_COUNTERS}`} (RM)<input type="number" min="1" step="100" data-price></label>
            <label>Weeks<input type="number" min="1" data-weeks value="${last && last.weeks ? last.weeks : ''}"></label>
          </div>
          <label>Terms (optional)<input type="text" maxlength="300" data-terms placeholder="e.g. 30% upfront, IP stays with the company"></label>
          <label>Note (optional)<input type="text" maxlength="300" data-note></label>
          <div class="row" style="margin-top:10px"><button type="button" data-send="${t.cand.id}" data-side="${t.side}">${solverTurn ? 'Send offer' : 'Send counter'}</button></div>`}
          <div class="msg ${st.flash[t.cand.id] ? st.flash[t.cand.id].k : ''}" data-msg role="status">${st.flash[t.cand.id] ? esc(st.flash[t.cand.id].t) : ''}</div></div>`;
      }
      const head = `<strong>${esc(t.who.n)}</strong>${t.who.sub ? `<span class="mut">${esc(t.who.sub)}</span>` : ''}
        <span class="sp"></span>${accepted ? `<span class="pill accepted">deal at ${rm(accepted.price_rm)}</span>` : t.no ? '<span class="mut">invitation declined</span>' : last ? `<span class="mut">open: ${rm(last.price_rm)}</span>` : rows.length ? '<span class="mut">waiting for a reply</span>' : '<span class="mut">no offer yet</span>'}
        <span class="mut">${counters}/${MAX_COUNTERS} counters</span>`;
      return `<section class="thread" data-thread="${t.cand.id}" data-side="${t.side}"><header>${head}</header>${callHtml(t, canAct && !accepted)}${rows.length ? `<ol class="rounds">${items}</ol>` : '<p class="empty" style="padding:10px 14px">Waiting for this solver\'s agent to make an offer.</p>'}${composer}</section>`;
    }

    function render() {
      const { threads, challenges } = st.data;
      const groups = {};
      threads.forEach((t) => { (groups[t.ch.id] = groups[t.ch.id] || { ch: t.ch, list: [] }).list.push(t); });
      const keys = Object.keys(groups);
      if (!keys.length) {
        el.innerHTML = `<div class="card"><h3>Negotiation</h3><p class="empty">No offers yet. When a company invites you, or your challenge gets offers, the rounds show here as they happen.</p>${legal()}</div>`;
        return;
      }
      if (!st.tab || !groups[st.tab]) st.tab = keys[0];
      const g = groups[st.tab];
      const youAre = g.list[0].side === 'client' ? 'you are the company' : `you answer for ${esc(g.list[0].who.n || 'the solver')}`;
      el.innerHTML = `
        ${keys.length > 1 ? `<div class="tabs">${keys.map((k) => `<button type="button" class="${k === st.tab ? 'on' : ''}" data-tab="${k}">${esc(groups[k].ch.code || 'Challenge')} · ${esc((groups[k].ch.title || '').slice(0, 40))}</button>`).join('')}</div>` : ''}
        <div class="card">
          <h3>${esc(g.ch.title || g.ch.code || 'Challenge')}</h3>
          <p class="mut">${g.ch.code ? esc(g.ch.code) + ' · ' : ''}${esc((g.list[0].side === 'client' ? STATUS : SOLVER)[g.ch.status] || g.ch.status || '–')} · ${youAre}${g.list[0].side === 'client' ? ` · ${g.list.length} ${g.list.length === 1 ? 'solver' : 'solvers'}` : ''} · updates every few seconds</p>
          ${legal()}
          ${g.list.sort((a, b) => (a.cand.rank ?? 99) - (b.cand.rank ?? 99)).map(threadHtml).join('')}
        </div>`;
    }
    const legal = () => '<div class="note">Agents only suggest a price. When a person accepts it, it becomes the bid price. The project starts when the company picks that bid.</div>';

    async function refresh() {
      try {
        const data = await load();
        await phones(data);
        // keep a half-typed composer: skip the redraw while someone is typing
        const typing = el.contains(document.activeElement) && document.activeElement.matches('input,textarea');
        const ids = new Set(data.threads.flatMap((t) => t.rows.map((r) => r.id)));
        const key = JSON.stringify(data.threads.map((t) => [t.cand.id, t.ch.status, t.no, t.rows.map((r) => r.id + r.status)])) + JSON.stringify([st.ask, st.asks.map((a) => a.id + a.status), Object.values(st.takes).map((x) => x.who)]);
        st.data = data;
        // compare with what is on screen, so a change seen while someone typed is drawn on the next refresh
        if (key !== st.drawn && !typing) { render(); st.drawn = key; st.seen = ids; }
        else if (!st.seen) st.seen = ids;
      } catch (e) {
        if (!st.data) el.innerHTML = `<div class="card"><h3>Negotiation</h3><p class="msg bad">${esc(nice(e))}</p></div>`;
      }
    }

    el.addEventListener('click', async (e) => {
      const tab = e.target.closest('[data-tab]');
      if (tab) { st.tab = tab.dataset.tab; st.flash = {}; render(); return; }
      const c = e.target.closest('[data-ask],[data-nocall],[data-call],[data-watch]');
      if (c) {
        const t = st.data.threads.find((x) => x.cand.id === c.closest('.thread').dataset.thread);
        if (c.dataset.ask || 'nocall' in c.dataset) { st.ask = c.dataset.ask || null; render(); (el.querySelector('[data-call]') || el.querySelector(`[data-thread="${t.cand.id}"] [data-ask]`))?.focus(); return; }
        c.disabled = true;
        startCall(t, c.dataset.watch ? savedCall() : null).catch((err) => { st.flash[t.cand.id] = { t: nice(err), k: 'bad' }; }).finally(() => { st.drawn = ''; refresh(); });
        return;
      }
      const b = e.target.closest('[data-accept],[data-decline],[data-withdraw],[data-send]');
      if (!b) return;
      const box = b.closest('.thread');
      const cid = box.dataset.thread;
      // kept in state so the message survives the redraw that follows every action
      const say = (t, k) => { st.flash[cid] = { t, k: k || '' }; const m = box.querySelector('[data-msg]'); if (m) { m.textContent = t; m.className = 'msg ' + (k || ''); } else alert(t); };
      delete st.flash[cid];
      try {
        if (b.dataset.send) {
          const price = Number(box.querySelector('[data-price]').value);
          if (!(price > 0)) { say('Enter a price above zero.', 'bad'); return; }
          b.disabled = true;
          const weeks = Number(box.querySelector('[data-weeks]').value) || null;
          const r = await q(client.rpc('make_offer', { p_candidate: b.dataset.send, p_side: b.dataset.side, p_price_rm: price,
            p_terms: box.querySelector('[data-terms]').value.trim() || null, p_note: box.querySelector('[data-note]').value.trim() || null, p_weeks: weeks, p_agent: null }));
          if (r && r.status === 'refused') say(b.dataset.side === 'solver' ? 'Refused: that is under your lowest price. The company did not see it.' : "Refused: that counter is under the solver's lowest price. Try a higher one.", 'warn');
          else say(`Sent (round ${r ? r.round : '?'}).`, 'ok');
          if (document.activeElement) document.activeElement.blur();
          await refresh();
          return;
        }
        if (b.dataset.accept) {
          const li = b.closest('li'); const price = li.querySelector('.price').textContent;
          if (!confirm(`Accept ${price}? It becomes the bid price. The project starts when ${b.closest('[data-side]').dataset.side === 'client' ? 'you pick the bid in the Bid Room' : 'the company picks your bid'}.`)) return;
          b.disabled = true; await q(client.rpc('respond_offer', { p_offer: b.dataset.accept, p_action: 'accept' }));
        } else if (b.dataset.decline) {
          b.disabled = true; await q(client.rpc('respond_offer', { p_offer: b.dataset.decline, p_action: 'decline' }));
        } else if (b.dataset.withdraw) {
          b.disabled = true; await q(client.rpc('respond_offer', { p_offer: b.dataset.withdraw, p_action: 'withdraw' }));
        }
        await refresh();
      } catch (err) { say(nice(err), 'bad'); b.disabled = false; }
    });

    await refresh();
    st.timer = setInterval(() => { if (!document.hidden) refresh(); }, opts.pollMs || POLL_MS);
    return { refresh, stop() { clearInterval(st.timer); }, state: st };
  }

  IB.offers = { mountMyAgent, mountRoom };
})();
