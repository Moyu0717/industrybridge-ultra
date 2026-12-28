/* IndustryBridge · the front page: who are you, and what can you do here.
 *
 * Each kind of user gets one whole way (steps that really follow each other, behind one button) and, apart from it, the
 * single parts. A part has its own example and takes nothing over from the others, so it never gets a number: a visitor who
 * has just made a call must not think that finding an expert comes next.
 * Nothing here is a feature. A new page belongs to a user: as a step when it carries the work on, else as a part.
 */
(function () {
  const box = document.getElementById('ways');
  if (!box) return;
  const CALL = ['AI phone call', 'Pick up and answer. The AI asks for time and price.', 'phone/'], TALK = ['Price talk', 'Two agents bargain. Neither sees the other one\u2019s limit.', 'agents/talk/'];
  const WAYS = {
    company: { who: 'Company', say: 'I have a problem to solve', title: 'From a photo to a price', picture: 'art/sample-board.jpg', go: ['Try the full experience', 'take/'],
      note: 'No account needed. The expert is made up, and the phone rings on the page.', steps: [
        ['Photo', 'Show what goes wrong, or use ours.'], ['Problem', 'AI writes it down in plain words.'], ['Experts', 'You decide what a university agent may see.'],
        ['Call', 'You say yes, then an AI phones the expert.'], ['Price', 'You read the answer and decide.'] ],
      head: 'Or try one part', parts: [['Find experts', 'Ask our agents about a problem of your own.', 'agents/'], CALL, TALK, ['Compare bids', 'Choose a solution, start a project, look for a grant.', '#challenges'], ['Jira bridge', 'Add one label in Jira. The answers come back there.', '#jira']] },
    expert: { who: 'Expert', say: 'I can solve problems', title: 'From an invitation to a project', go: ['Try it as an expert', ''], steps: [
        ['Invitation', 'What the company needs, and why you fit.'], ['Bid', 'Your price and how long you need.'], ['Counter-offer', 'The company answers. Take it or change your bid.'], ['Project', 'Deliver in parts and rate each other.'] ],
      head: 'Or try one part', parts: [CALL, TALK] },
    student: { who: 'Student', say: 'I want to join an event', title: 'From an event to your scores', go: ['Try it as a student', ''], steps: [
        ['Event', 'Pick a hackathon or a real factory problem.'], ['Team', 'Find people in the Meetup Hall.'], ['Plan', 'Keep tasks and deadlines in one place.'], ['Entry', 'Hand it in and read what the judges say.'] ],
      head: 'Or go straight to a page', parts: [['Events', 'What you can join now.', '#discover'], ['Meetup Hall', 'Walk around and meet other students.', '#hall'], ['Planner', 'Your tasks and deadlines.', '#planner'], ['Past hackathons', 'Who won what, and who paid for it.', '#archive']] },
    organiser: { who: 'Organiser', say: 'I run a hackathon', title: 'From one line to a hackathon', go: ['Try it as an organiser', ''], steps: [
        ['Idea', 'Write one line.'], ['Plan', 'AI plans the program. Change what you like.'], ['Design', 'Add the dates and make a poster.'], ['Publish', 'Open it to students.'], ['Judging', 'Five AI judges debate. The last word is yours.'] ],
      head: 'Or try one part', parts: [['Find sponsors', 'Who backed which event, and a board for your talks.', '#sponsors'], ['Ask the agents', 'Tell them your event. They name sponsors that fit.', 'agents/?replay=sponsors'], ['Jury panel', 'Ask the AI judges about an entry.', '#jury']] },
  };
  const css = `
  .ways-tabs button{border:1px solid var(--line-2);background:var(--surface);color:var(--fg);font:600 14.5px/1 var(--font-body);cursor:pointer}
  .ways-tabs button:hover{border-color:var(--ink)}
  .ways{max-width:1180px;margin:0 auto;padding:72px 24px 24px;scroll-margin-top:68px}
  .ways h2{font-size:clamp(30px,3.6vw,46px);letter-spacing:-.04em;line-height:1.05}
  .ways-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:26px 0 30px}
  .ways-tabs button{display:grid;align-content:start;gap:5px;justify-items:start;text-align:left;padding:14px 18px;border-radius:14px}
  .ways-tabs small{font:400 13.5px/1.35 var(--font-body);color:var(--muted)}
  .ways-tabs [aria-selected=true]{background:var(--ink);border-color:var(--ink);color:#fff}.ways-tabs [aria-selected=true] small{color:#c9c9c2}
  .ways-whole{display:grid;overflow:hidden;border-radius:22px;background:#22302a;color:#fff8e6}
  .ways-whole.pic{grid-template-columns:minmax(0,4fr) minmax(0,9fr)}
  .ways-whole>img{width:100%;height:100%;min-height:0;object-fit:cover}
  .ways-in{padding:34px 36px 32px}
  .ways-in h3{font-size:clamp(26px,2.7vw,36px);line-height:1.08;letter-spacing:-.035em}
  .ways ol{list-style:none;margin:26px 0 28px;padding:0;display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr))}
  .ways li{position:relative;padding:40px 16px 0 0}
  .ways li::before{content:counter(list-item);position:absolute;z-index:1;left:0;top:0;width:28px;height:28px;border-radius:50%;background:#a6e86b;color:#142008;display:grid;place-items:center;font:600 13.5px/1 var(--font-body)}
  .ways li:not(:last-child)::after{content:"";position:absolute;left:36px;right:8px;top:13px;height:2px;background:#5d7a52}
  .ways li b{font:600 16.5px/1.25 var(--font-display)}
  .ways li span{display:block;margin-top:4px;font-size:13.5px;line-height:1.45;color:#d3dac6}
  .ways-in .btn{background:#a6e86b;color:#142008;height:54px;padding:0 28px;font-size:16.5px}.ways-in .btn:hover{background:#bdf189}
  .ways-in :focus-visible{outline-color:#fff}
  .ways-in p{margin-top:13px;font-size:13.5px;line-height:1.5;color:#c6cfbd}
  .ways-in p button{padding:0;border:0;background:none;font:inherit;color:#fff8e6;font-weight:600;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
  .ways h4{margin:32px 0 12px;font-size:18px}
  .ways-parts{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
  .ways-parts a{display:block;padding:16px 18px;border:1px solid var(--line-2);border-radius:14px;background:var(--surface);transition:border-color .15s}
  .ways-parts a:hover{border-color:var(--ink)}
  .ways-parts b{font:600 16px/1.3 var(--font-display)}.ways-parts span{display:block;margin-top:3px;font-size:13.5px;line-height:1.45;color:var(--muted)}
  .ways-safe{display:flex;flex-wrap:wrap;gap:4px 18px;margin-top:32px;font-size:14.5px;color:var(--body-2)}
  .ways-safe b{font-family:var(--font-display);font-size:18px;flex-basis:100%;color:var(--fg)}
  .ways-safe a{font-weight:600;color:var(--fg);text-decoration:underline;text-underline-offset:3px}
  @media (max-width:900px){
    .ways{padding:44px 18px 8px}
    .ways-tabs{grid-template-columns:repeat(2,minmax(0,1fr))}
    .ways-whole.pic{grid-template-columns:minmax(0,1fr)}.ways-whole>img{height:150px}
    .ways-in{padding:24px 20px}.ways-in .btn{width:100%}
    .ways ol{grid-template-columns:minmax(0,1fr);margin:20px 0 14px}
    .ways li{padding:3px 0 15px 42px}
    .ways li:not(:last-child)::after{left:13px;right:auto;top:32px;bottom:2px;width:2px;height:auto}
  }`;
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;'), keys = Object.keys(WAYS);
  // a page of the trial opens as this person; the address works in a new tab too
  const href = (k, to) => (!to || to[0] === '#' ? `index.html?trial=${k}${to}` : to);
  box.innerHTML = `<h2>What do you want to do?</h2>
    <div class="ways-tabs" role="tablist" aria-label="Who you are">${keys.map(k => `<button type="button" role="tab" id="way-${k}" data-way="${k}" aria-controls="ways-panel">${WAYS[k].who}<small>${WAYS[k].say}</small></button>`).join('')}</div>
    <div id="ways-panel" role="tabpanel"></div>
    <p class="ways-safe"><b>How we protect your information</b><span>An agent from another website is checked first, and gets only what you allow.</span><a href="agents/trust.html">See the trust check</a><a href="agents/steal/">Try to steal from us</a></p>`;
  const panel = box.querySelector('#ways-panel');
  function show(k) {
    const w = WAYS[k];
    box.querySelectorAll('[role=tab]').forEach(b => { const on = b.dataset.way === k; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
    panel.setAttribute('aria-labelledby', 'way-' + k);
    panel.innerHTML = `<div class="ways-whole${w.picture ? ' pic' : ''}">${w.picture ? `<img src="${w.picture}" alt="A circuit board with one bad solder joint">` : ''}<div class="ways-in"><h3>${esc(w.title)}</h3>
      <ol style="--n:${w.steps.length}">${w.steps.map(([name, text]) => `<li><b>${esc(name)}</b><span>${esc(text)}</span></li>`).join('')}</ol>
      <a class="btn" href="${href(k, w.go[1])}">${esc(w.go[0])}</a>
      <p>${w.note || 'No account needed. Made-up people and sample data.'} <button type="button">See all seven sides</button></p></div></div>
      <h4>${w.head}</h4><div class="ways-parts">${w.parts.map(([name, text, to]) => `<a href="${href(k, to)}"><b>${esc(name)}</b><span>${esc(text)}</span></a>`).join('')}</div>`;
    panel.querySelector('p button').onclick = () => window.IB?.trial?.choose?.();
  }
  box.querySelector('[role=tablist]').addEventListener('click', e => { const b = e.target.closest('[data-way]'); if (b) show(b.dataset.way); });
  box.querySelector('[role=tablist]').addEventListener('keydown', e => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!by) return;
    const k = keys[(keys.indexOf(e.target.dataset.way) + by + keys.length) % keys.length]; show(k); document.getElementById('way-' + k).focus(); e.preventDefault();
  });
  const to = (el, block = 'start') => el.scrollIntoView({ block, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  document.getElementById('lp-roles').onclick = () => to(box);
  document.getElementById('top-signin').onclick = () => to(document.getElementById('lp-cards'), 'center');
  document.getElementById('lp-cue').onclick = () => to(box);
  show('company');
})();
