/* IndustryBridge · the front page: who are you, and what do you do here, step by step.
 *
 * Four ways through the platform, one for each kind of user. Every step names one thing that person does and opens the page
 * where it happens: a page of its own (take/, agents/, phone/, agents/talk/) or a page of the trial, as that person
 * (trial.js). Nothing here is a feature. A new page belongs on a way, at the step where its user needs it.
 */
(function () {
  const box = document.getElementById('ways'), row = document.getElementById('lp-who');
  if (!box || !row) return;
  const WAYS = {
    company: { who: 'Company', say: 'I have a problem to solve', main: ['See it all with one photo', 'take/'], open: 'Open the company side', steps: [
      ['Show the problem', 'Take a photo or write one line. AI writes the brief.', 'Start with a photo', 'take/'],
      ['Find who can solve it', 'Agents look for experts, companies and papers. You decide what another website may see.', 'Ask the agents', 'agents/'],
      ['Let an AI call them', 'It says that it is an AI, asks for time and price, and writes the answer down.', 'Hear a call', 'phone/'],
      ['Agree on a price', 'Your agent bargains and keeps your limit to itself.', 'Watch a price talk', 'agents/talk/'],
      ['Pick one and start', 'Compare the bids, accept one and follow the milestones.', 'Compare three bids', '#challenges'] ] },
    expert: { who: 'Expert', say: 'I can solve problems', open: 'Open the expert side', steps: [
      ['Get an invitation', 'It says what the company needs and why you fit.', 'See your invitations', '#bridge-inbox'],
      ['Answer on the phone', 'An AI calls you. Say your price, ask a question or say no.', 'Take a call', 'phone/'],
      ['Let your agent bargain', 'Set your lowest price once. Your agent never goes under it.', 'Watch a price talk', 'agents/talk/'],
      ['Accept the deal', 'Only a person can accept. That is you.', 'See your price talks', '#offers'] ] },
    student: { who: 'Student', say: 'I want to join an event', open: 'Open the student side', steps: [
      ['Find an event', 'Hackathons, challenges and real problems from factories.', 'Look at the events', '#discover'],
      ['Find your team', 'Meet other students in the hall and ask them to join.', 'Walk into the hall', '#hall'],
      ['Plan and build', 'Put your tasks and deadlines in one place.', 'Open the planner', '#planner'],
      ['Hand in and hear back', 'Send your entry, then read what the judges say.', 'Open your programs', '#programs'] ] },
    organiser: { who: 'Organiser', say: 'I run a hackathon', open: 'Open the organiser side', steps: [
      ['Write one line', 'AI turns it into a whole program that you can change.', 'Plan a hackathon', '#studio-plan'],
      ['Design and publish', 'Add the dates, make a poster and open it to students.', 'Design it', '#studio-design'],
      ['Find sponsors', 'Agents name companies that fit, with a reason for each.', 'Ask the agents', 'agents/'],
      ['Judge the entries', 'Five AI judges score and debate. The last word is yours.', 'Meet the jury', '#jury'] ] },
  };
  const css = `
  .lp-who{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin:18px auto 0}
  .lp-who button,.ways-tabs button{min-height:44px;padding:0 20px;border:1px solid var(--line-2);border-radius:999px;background:var(--surface);color:var(--fg);font:600 14.5px/1 var(--font-body);cursor:pointer}
  .lp-who button:hover,.ways-tabs button:hover{border-color:var(--ink)}
  .lp-who button:first-child{background:var(--ink);border-color:var(--ink);color:#fff}.lp-who button:first-child:hover{background:#2c2c28}
  .lp-who+p{margin:12px 0 0;font-size:14px;color:#55554e}
  .ways{max-width:1180px;margin:0 auto;padding:72px 24px 24px;scroll-margin-top:68px}
  .ways h2{font-size:clamp(30px,3.6vw,46px);letter-spacing:-.04em;line-height:1.05}
  .ways-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:26px 0 30px}
  .ways-tabs button{display:grid;align-content:start;gap:5px;justify-items:start;text-align:left;padding:14px 18px;border-radius:14px}
  .ways-tabs small{font:400 13.5px/1.35 var(--font-body);color:var(--muted)}
  .ways-tabs [aria-selected=true]{background:var(--ink);border-color:var(--ink);color:#fff}.ways-tabs [aria-selected=true] small{color:#c9c9c2}
  .ways ol{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr))}
  .ways li{position:relative;padding:44px 22px 0 0}
  .ways li::before{content:counter(list-item);position:absolute;z-index:1;left:0;top:0;width:30px;height:30px;border-radius:50%;background:var(--moss-deep);color:#fff;display:grid;place-items:center;font:600 14px/1 var(--font-body)}
  .ways li:not(:last-child)::after{content:"";position:absolute;left:38px;right:8px;top:14px;height:2px;background:var(--moss-pale)}
  .ways li h3{font-size:18px;line-height:1.25}
  .ways li p{margin:7px 0 10px;font-size:14.5px;line-height:1.5;color:var(--body-2)}
  .ways li a{display:inline-block;padding:6px 0;font-weight:600;font-size:14.5px;color:var(--moss-deep);text-decoration:underline;text-underline-offset:3px;text-decoration-thickness:1px}
  .ways li a:hover{text-decoration-thickness:2px}
  .ways-go{display:flex;flex-wrap:wrap;align-items:center;gap:10px 12px;margin-top:28px}
  .ways-go p{font-size:13.5px;color:var(--muted);flex-basis:100%}
  .ways-safe{display:flex;flex-wrap:wrap;gap:4px 18px;margin-top:44px;padding-top:20px;border-top:1px solid var(--line-2);font-size:14.5px;color:var(--body-2)}
  .ways-safe a,.ways-go p button{font-weight:600;color:var(--fg);text-decoration:underline;text-underline-offset:3px}
  .ways-go p button{padding:0;border:0;background:none;font-size:inherit}
  @media (max-width:900px){
    .ways{padding:44px 18px 8px}
    .ways-tabs{grid-template-columns:repeat(2,minmax(0,1fr))}
    .ways ol{grid-template-columns:minmax(0,1fr)}
    .ways li{padding:3px 0 22px 46px}
    .ways li:not(:last-child)::after{left:14px;right:auto;top:36px;bottom:6px;width:2px;height:auto}
  }`;
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;'), keys = Object.keys(WAYS);
  // a page of the trial opens as this person; the address works in a new tab too
  const href = (k, to) => (to[0] === '#' ? `index.html?trial=${k}${to}` : to);
  box.innerHTML = `<h2>What do you want to do?</h2>
    <div class="ways-tabs" role="tablist" aria-label="Who you are">${keys.map(k => `<button type="button" role="tab" id="way-${k}" data-way="${k}" aria-controls="ways-panel">${WAYS[k].who}<small>${WAYS[k].say}</small></button>`).join('')}</div>
    <div id="ways-panel" role="tabpanel"></div>
    <p class="ways-safe"><span>Agents from other websites can help, and they are checked first.</span><a href="agents/steal/">Try to steal from us</a><a href="agents/trust.html">See the trust check</a></p>`;
  const panel = box.querySelector('#ways-panel');
  function show(k) {
    const w = WAYS[k];
    box.querySelectorAll('[role=tab]').forEach(b => { const on = b.dataset.way === k; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
    panel.setAttribute('aria-labelledby', 'way-' + k);
    panel.innerHTML = `<ol style="--n:${w.steps.length}">${w.steps.map(([title, text, link, to]) => `<li><h3>${esc(title)}</h3><p>${esc(text)}</p><a href="${href(k, to)}">${esc(link)}</a></li>`).join('')}</ol>
      <div class="ways-go">${w.main ? `<a class="btn primary lg" href="${w.main[1]}">${w.main[0]}</a>` : ''}<a class="btn ${w.main ? 'ghost' : 'primary'} lg" href="index.html?trial=${k}">${w.open}</a>
      <p>Made-up people and sample data, no account needed. <button type="button">See the other sides</button></p></div>`;
    panel.querySelector('p button').onclick = () => window.IB?.trial?.choose?.();
  }
  box.querySelector('[role=tablist]').addEventListener('click', e => { const b = e.target.closest('[data-way]'); if (b) show(b.dataset.way); });
  box.querySelector('[role=tablist]').addEventListener('keydown', e => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!by) return;
    const k = keys[(keys.indexOf(e.target.dataset.way) + by + keys.length) % keys.length]; show(k); document.getElementById('way-' + k).focus(); e.preventDefault();
  });
  const to = (el, block = 'start') => el.scrollIntoView({ block, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  row.innerHTML = keys.map(k => `<button type="button" data-way="${k}">${WAYS[k].say}</button>`).join('');
  row.onclick = e => { const b = e.target.closest('[data-way]'); if (!b) return; show(b.dataset.way); to(box); document.getElementById('way-' + b.dataset.way).focus({ preventScroll: true }); };
  document.getElementById('top-signin').onclick = () => to(document.getElementById('lp-cards'), 'center');
  document.getElementById('lp-cue').onclick = () => to(box);
  show('company');
})();
