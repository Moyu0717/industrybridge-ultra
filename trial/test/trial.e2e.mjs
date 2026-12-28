// The one-click trial as a visitor uses it, in a browser.
//   node trial/test/trial.e2e.mjs [http://127.0.0.1:8099/]        the models are stand-ins, no other request may leave the page
//   node trial/test/trial.e2e.mjs http://127.0.0.1:8099/ live     one new problem, answered by the real public model router
//   ONLY=start,company,photo,organiser,student,phone,talks,funding,poster,team,solvers,mentor,admin,change,certs,project   just these parts (they do not depend on each other)
// Serve the repo root first: python3 -m http.server 8099
import { createRequire } from 'node:module';
import { mockNet } from './mock-net.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8099/', LIVE = process.argv[3] === 'live', SHOTS = process.env.SHOTS || '';
const LIB = process.env.SUPABASE_JS || '';   // a local copy of supabase-js, for a machine that cannot reach the CDN
const part = n => !process.env.ONLY || process.env.ONLY.split(',').includes(n);
const fails = [];
const ok = (label, cond, more = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${label}${cond ? '' : ' ' + more}`); if (!cond) fails.push(label); };

const browser = await chromium.launch();
async function visitor(viewport = { width: 1280, height: 800 }, fail) {
  const phone = viewport.width < 500;   // a real phone: the viewport tag counts, taps instead of clicks
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: phone, hasTouch: phone }), page = await ctx.newPage(), seen = { model: 0, other: [], errors: [] }, net = mockNet({ fail });
  page.on('pageerror', e => seen.errors.push(String(e)));
  if (LIB) await ctx.route(/supabase-js/, r => r.fulfill({ contentType: 'text/javascript', path: LIB }));
  await ctx.route(/\.supabase\.co\//, async r => {
    const q = r.request(), url = q.url();
    const model = /\/functions\/v1\/(agent-llm\/chat\/completions|ib-match)$/.test(url);
    if (q.method() !== 'OPTIONS') model ? seen.model++ : seen.other.push(q.method() + ' ' + url);
    if (LIVE && model) return r.continue();
    if (!model) return r.abort();
    const a = await net.fetch(url, { body: q.postData() || '{}' });
    r.fulfill({ status: a.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'x-ib-model': 'stand-in', 'access-control-expose-headers': 'x-ib-model' }, body: await a.text() });
  });
  const shot = async n => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png` }); };
  const go = async (hash, sel) => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForSelector(sel, { timeout: 15000 }); };
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const pick = async (n, sel) => {   // the button on the first page, then the card
    await page.goto(BASE + 'index.html'); await page.click('#trial-slot button'); await page.click(typeof n === 'string' ? `dialog.tr-dlg [data-kind=${n}]` : `dialog.tr-dlg .tr-pick button:nth-child(${n})`);
    await page.waitForSelector('.tr-bar'); await page.waitForSelector(sel, { timeout: 20000 });
  };
  /** Opens every page in the menu: none may say that a button is missing, and none may have a button that only pretends. */
  const menu = async () => {
    const bad = [];
    for (const h of await page.$$eval('.mainnav a[data-nav]', l => l.filter(a => !a.closest('[hidden]')).map(a => a.dataset.nav))) {
      await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(700);
      const x = await page.evaluate(() => ({ view: document.body.dataset.view, text: document.querySelector('.view:not([hidden])').innerText, fake: [...document.querySelectorAll('[data-toast]')].filter(b => b.offsetParent).map(b => b.dataset.toast) }));
      if (x.view !== h) bad.push(`${h} opens ${x.view}`);
      if (/not part of the trial|undefined|\[object/.test(x.text)) bad.push(`${h}: ${x.text.match(/.{0,60}(not part of the trial|undefined|\[object).{0,30}/)[0]}`);
      if (x.fake.length) bad.push(`${h}: ${x.fake.join()}`);
    }
    return bad.join('\n');
  };
  return { ctx, page, seen, shot, go, wide, pick, menu, done: () => ctx.close() };
}
const post = async page => {
  await page.click('#og-ch-new');
  await page.fill('#og-p-title', 'Count returned lunch trays without a person at the counter');
  await page.fill('#og-p-text', 'Our canteen serves 900 lunches a day. Staff count returned trays by hand and miss about one in ten, so we order too much food. We want a camera at the return counter that counts trays and what is left on them.');
  await page.click('#og-p-go');
};

if (LIVE) {
  const v = await visitor();
  await v.pick(1, '[data-step=compare]');
  await post(v.page);
  await v.page.waitForSelector('text=written by AI: Scoper', { timeout: 150000 }).catch(() => {});
  await v.page.click('[data-t=log]');
  const log = await v.page.textContent('dialog.tr-dlg');
  ok('a new problem gets a live brief', /live answer from/.test(log), log.slice(0, 600));
  console.log((log.match(/Scoper[^.]*live answer from [^ ]+ in [\d.]+ s/) || [''])[0]);
  ok('nothing else left the page', !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
} else {
  let v, page;
  if (part('start')) {
  /* ---- the first seconds: the page still holds its samples, and nobody may see them ---- */
  v = await visitor(); page = v.page;
  await page.addInitScript(() => {
    const look = () => { const x = document.querySelector('main'); if (x && getComputedStyle(x).visibility === 'visible') (window.__seen = window.__seen || new Set()).add(x.innerText.slice(0, 3000)); requestAnimationFrame(look); };
    look();
  });
  await v.ctx.route(/trial\/data\.json/, async r => { await new Promise(f => setTimeout(f, 1500)); r.continue(); });   // a slow connection
  const early = re => page.evaluate(s => [...window.__seen || []].filter(t => new RegExp(s, 'i').test(t)).map(t => t.slice(0, 200)), re.source);
  await v.pick('student', '#spotlight .cf-card');
  const bad = await early(/No events match|Smart Factory Challenge|40% complete/);
  ok('start: no sample contents while the page loads', !bad.length, bad.join('\n'));
  ok('start: the pages come into sight', await page.evaluate(() => !document.documentElement.classList.contains('starting') && getComputedStyle(document.querySelector('main')).visibility === 'visible'));
  await page.reload(); await page.waitForSelector('#spotlight .cf-card');
  ok('start: nor after a refresh', !(await early(/No events match|Smart Factory Challenge|40% complete/)).length);
  ok('start: no page error', !v.seen.errors.length, v.seen.errors.join('\n'));
  await v.done();
  }
  if (part('company')) {
  /* ---- company ---- */
  v = await visitor(); page = v.page;
  await v.pick(1, '[data-step=compare]');
  ok('company: three bids wait to be compared', await page.waitForSelector('#og-ch-main >> text=/^3 in$/i', { timeout: 10000 }).then(() => true, () => false));
  await page.click('[data-step=compare]');
  await page.waitForSelector("text=The Proposal Analyst's comparison", { timeout: 30000 });
  const said = await page.textContent('#og-ch-main');
  ok('company: the comparison names the bidders', /Lensa Automation/.test(said) && !/\bB[123]\b/.test(said), said.slice(-900));
  ok('company: real people and companies are marked as not joined, demo solvers are not', await page.locator('.og-row:has-text("not joined")').count() > 0
    && !await page.locator('.og-row:has-text("demo"):has-text("not joined")').count());
  await page.click('#bell'); await page.waitForSelector('#bell-read');
  ok('company: the bell lists the three bids', (await page.textContent('#modal-body')).match(/A bid is in/g)?.length === 3);
  await page.click('#bell-read');
  ok('company: the sample story needs no model call', v.seen.model === 0, String(v.seen.model));
  await v.shot('company');
  // an invited expert asks, the company answers, the expert sees it without a refresh
  const expert = await page.evaluate(async () => { const t = (await IB.trial.ready).tables(); return t.candidates.find(k => (t.experts.find(e => e.id === k.expert_id) || {}).code === 'DX01').id; });
  const asks = await v.ctx.newPage(); asks.on('pageerror', e => v.seen.errors.push(String(e)));
  await asks.goto(`${BASE}challenge.html?inv=${expert}&k=trial`); await asks.waitForSelector('#qtext');
  await asks.fill('#qtext', 'Can we visit the line first?'); await asks.click('#qsend'); await asks.waitForSelector('#qmsg:has-text("Sent")');
  await v.go('jira', '#jb-standin'); await v.go('challenges', '#og-ch-main >> text=Questions from solvers');
  ok('company: a question from an expert is on the page of the problem', /demo expert\) asks: Can we visit the line first\?/.test(await page.textContent('#og-ch-main')));
  await page.goto(await page.locator('#og-ch-main a:has-text("Answer in the Bid Room")').evaluate(a => a.href)); await page.waitForSelector('[data-ans]');
  await page.click('[data-answer]'); await page.fill('[data-ans]', 'Yes, any weekday morning.'); await page.click('[data-answer]');
  await page.waitForSelector('#cqa >> text=all answered');
  ok('company: the expert sees the answer without a refresh', await asks.bringToFront().then(() => asks.waitForSelector('#qa >> text=Yes, any weekday morning.', { timeout: 15000 })).then(() => true, () => false));
  await asks.close();
  await page.goto(BASE + 'challenge.html?ch=CH001');
  await page.locator('[data-accept]').first().click(); await page.locator('[data-accept]').first().click();   // asks for a second tap
  await page.waitForSelector('.tr-bar >> text=has the milestones and', { timeout: 30000 });
  await page.goto(BASE + 'live.html?ch=CH001'); await page.waitForSelector('text=/^Week \\d+/', { timeout: 20000 }).catch(() => {});
  ok('company: the live view shows the selected solver', /Week \d+/i.test(await page.textContent('body')), (await page.innerText('body')).slice(0, 700));
  await page.goto(BASE + 'index.html#jira'); await page.waitForSelector('#jb-standin');
  ok('jira bridge: the page says that Jira is a stand-in', /No Jira site is connected/.test(await page.textContent('#jb-standin')));
  await page.click('[data-item="FAC-15"]'); await page.click('#jb-label');
  await page.waitForSelector('#jb-standin >> text=IndustryBridge expert shortlist', { timeout: 40000 });
  const tab = await v.ctx.newPage(); tab.on('pageerror', e => v.seen.errors.push(String(e)));
  await tab.goto(await page.locator('#jb-standin .jb-text a').first().getAttribute('href'));
  await tab.waitForSelector('#jpick', { timeout: 15000 });
  await tab.locator('[data-jk]:not([disabled])').first().check(); await tab.click('#jinvite');
  ok('jira bridge: whom to invite is ticked on the page behind the comment', await tab.waitForSelector('.pill:has-text("Invited")', { timeout: 40000 }).then(() => true, () => false));
  await tab.close();
  ok('jira bridge: the invitation is a new comment', await page.waitForSelector('#jb-standin >> text=/IndustryBridge invitations/', { timeout: 15000 }).then(() => true, () => false));
  await v.shot('jira');
  await page.goto(BASE + 'index.html#challenges'); await page.waitForSelector('#og-ch-new');
  await post(page);
  await page.waitForSelector('text=written by AI: Scoper', { timeout: 40000 });
  ok('company: a new problem is answered by the model router', v.seen.model > 0);
  let bad = await v.menu(); ok('company: every page in the menu works', !bad, bad);
  ok('company: nothing else left the page', !v.seen.other.length, v.seen.other.join('\n'));
  ok('company: no page error', !v.seen.errors.length, v.seen.errors.join('\n'));
  await page.click('[data-t=leave]'); await page.click('dialog.tr-dlg [data-a=stay]');
  ok('leaving asks first', await page.locator('.tr-bar').count() === 1 && !await page.locator('dialog.tr-dlg[open]').count());
  await page.click('[data-t=leave]'); await page.click('dialog.tr-dlg [data-a=go]'); await page.waitForSelector('#trial-slot button');
  const kept = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('ib-trial')));
  ok('leaving clears the trial', !kept.length && !await page.locator('.tr-bar').count(), kept.join());
  await v.done();
  // the models stop answering while solvers are searched: the page says so and offers the step again
  v = await visitor(undefined, (url, body) => /You are the Matchmaker/.test(JSON.stringify(body))); page = v.page;
  await v.pick(1, '[data-step=compare]'); await post(page); await page.waitForSelector('text=written by AI: Scoper', { timeout: 40000 });
  await page.click('#og-next-go');
  ok('company: when the AI is busy the page says so and the button is still there', await page.waitForSelector('.og-next >> text=AI is busy, try again', { timeout: 60000 }).then(() => page.locator('#og-next-go:enabled:has-text("Find solvers")').count(), () => 0) === 1);
  await v.done();

  }

  if (part('organiser')) {
  /* ---- organiser ---- */
  v = await visitor(); page = v.page;
  await v.pick(3, '[data-plan]');
  await page.click('.tr-next a'); ok('organiser: the bar goes to the line to write', await page.waitForFunction(() => document.activeElement.matches('#view-studio-plan input'), null, { timeout: 6000 }).then(() => true, () => false));
  await page.locator('[data-plan]').first().click(); await page.click('#og-plan-create', { timeout: 15000 });
  await page.waitForSelector('text=Your draft is created', { timeout: 15000 });
  ok('organiser: the saved plan becomes a draft program', true);
  const fits = page.locator('#og-sponsors .sp-item');
  ok('organiser: the plan names sponsors that backed events like it', await fits.first().waitFor({ timeout: 8000 }).then(() => fits.count(), () => 0) >= 2 && await fits.first().locator('[data-sp-intro]').count() === 1, await page.locator('#og-sponsors').innerText());
  await v.shot('plan-sponsors'); await fits.first().locator('[data-sp-why]').click(); ok('organiser: and says why', await fits.first().locator('.sp-why').isVisible());
  await v.go('sponsors', '#sp-note a'); await page.waitForFunction(() => HACKATHON_ARCHIVE.some(a => a.id === 'ar-H003'));   // the rows of the database are in
  const past = await page.evaluate(() => HACKATHON_ARCHIVE.filter(a => !a.src || a.year < 2024 || /demo/i.test(a.title)).map(a => a.title));
  ok('organiser: the sponsor numbers count only real events from 2024 on', !past.length, past.join());
  ok('organiser: all of the known events and sponsors are there', await page.evaluate(() => HACKATHON_ARCHIVE.length > 120 && spAll('All').length > 150), await page.innerText('#sp-note'));
  await page.click('#view-sponsors [data-sp-open=maybank]'); await page.click('#modal-body [data-sp-intro]'); await page.waitForSelector('#sp-msg');
  const letter = await page.inputValue('#sp-msg');
  ok('organiser: the letter to a sponsor names the program and the organiser', letter.includes('Campus Canteen Zero Waste Hack') && !/undefined|Green Logistics/.test(letter), letter);
  await page.fill('#sp-contact', 'the inbox they gave us'); await page.click('#sp-send');
  await page.click('[data-tabs=sponsors] [data-tab=outreach]');
  ok('organiser: a sponsor from the list is kept on the outreach board', await page.waitForSelector('[data-panel="sponsors:outreach"] >> text=Maybank', { timeout: 8000 }).then(() => true, () => false), await page.textContent('#toast'));
  const title = 'Campus Canteen Zero Waste Hack';
  await v.go('studio-design', `#details >> text=${title}`);
  await page.click('#publish-btn');
  ok('organiser: a program without dates is not published', /dates first/.test(await page.textContent('#toast')) && await page.locator('#modal').isHidden());
  const inDays = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  await page.fill('#d-deadline_registration', inDays(40)); await page.fill('#d-deadline_submission', inDays(70)); await page.fill('#d-prize_pool_rm', '5000'); await page.fill('#d-venue', 'UTeM, Melaka');
  await page.click('#publish-btn'); await page.click('#og-publish');
  await page.waitForSelector(`#ev-hero >> text=${title}`, { timeout: 15000 });
  ok('organiser: publishing opens the public page of the program', /UTeM, Melaka/.test(await page.textContent('#ev-hero')));
  await page.click('#ev-xp [data-manage]'); ok('organiser: and from there back to managing it', await page.waitForSelector(`#mg-db h1:has-text("${title}")`, { timeout: 8000 }).then(() => true, () => false));
  await v.go('studio-manage', `#mg-db h1:has-text("${title}")`);
  ok('organiser: Manage programs shows it as open', /open/i.test(await page.textContent('#mg-db .title-tags')));
  await page.click('[data-mg-tab=learning]'); await page.click('[data-learn=res]'); await page.fill('#ln-title', 'Canteen waste numbers'); await page.fill('#ln-url', 'javascript:alert(1)'); await page.click('#ln-form [type=submit]');
  ok('organiser: a resource needs a real link', /https/.test(await page.textContent('#ln-bad')));
  await page.fill('#ln-url', 'https://example.org/waste.csv'); await page.click('#ln-form [type=submit]'); await page.waitForSelector('#mg-db .st-row:has-text("Canteen waste numbers")');
  await page.click('[data-learn=module]'); await page.fill('#ln-title', 'Weigh one day of leftovers'); await page.fill('#ln-min', '30'); await page.click('#ln-form [type=submit]'); await page.waitForSelector('#mg-db .st-row:has-text("Weigh one day")');
  const mod = page.locator('#mg-db .st-row', { hasText: 'Weigh one day' }), at = () => page.$$eval('#mg-db .st-row b', l => l.findIndex(b => /Weigh one day/.test(b.textContent))), was = await at();
  await mod.locator('[data-learn-up]').click(); await page.waitForFunction(n => [...document.querySelectorAll('#mg-db .st-row b')].findIndex(b => /Weigh one day/.test(b.textContent)) === n - 1, was, { timeout: 6000 }).catch(() => {});
  ok('organiser: a module can be added and moved up', was > 0 && await at() === was - 1, `${was} → ${await at()}`);
  await v.shot('learning'); await mod.locator('[data-learn]').click(); await page.click('#ln-del'); await page.click('#ln-del'); await mod.waitFor({ state: 'detached', timeout: 6000 }).catch(() => {});
  ok('organiser: and deleted, after a second press', await mod.count() === 0);
  await page.evaluate(() => { location.hash = 'sponsors'; }); await page.click('[data-tabs=sponsors] [data-tab=insights]'); await page.click('#sp-note a');
  ok('organiser: "see all events" opens the past hackathons', await page.waitForSelector('#archive .arch-row', { timeout: 6000 }).then(() => true, () => false));
  await v.go('jury', '#og-ask');
  await page.locator('[data-sub]', { hasNotText: /AI \d/ }).first().click();
  await page.waitForSelector('#og-ask:has-text("Ask the AI jury"):not(:has-text("again"))');
  await page.click('#og-ask'); await page.waitForSelector('.jr .ap-row');
  ok('organiser: the jury is seen at work, five judges and a chair', await page.locator('.jr .ap-row').count() === 6 && await page.locator('.jr .tr-who').count() === 6);
  ok('organiser: a judge holds up its score', await page.waitForSelector('.jr .tr-card:not([hidden])', { timeout: 30000 }).then(async e => Number(await e.textContent()) <= 30, () => false));
  ok('organiser: five judges and a chair read an entry', await page.waitForSelector('h3:has-text("Consensus")', { timeout: 90000 }).then(async () => await page.locator('.og-tbl tr:has(td)').count() >= 5, () => false));
  ok('organiser: the panel folds away under the verdict, and opens again', await page.locator('.jr .ap-row').first().isHidden() && (await page.click('.jr .rw-more'), await page.locator('.jr .ap-row').first().isVisible()) && await page.locator('.jr .ap-sw').first().isHidden());
  await page.locator('[data-sub]', { hasNotText: /AI \d/ }).first().click(); await page.waitForSelector('#og-ask:has-text("Ask the AI jury"):not(:has-text("again"))');
  await page.click('#og-ask'); await page.waitForSelector('.jr:not(.over) .ap-row');
  const sw = who => page.locator(`.jr:not(.over) .ap-row[data-agent=${who}] .ap-sw`), msg = re => page.waitForFunction(s => new RegExp(s).test(document.querySelector('.jr:not(.over) .jr-msg')?.textContent), re.source, { timeout: 8000 }).then(() => true, () => false);
  await sw('local_relevance').click(); ok('organiser: a judge can be turned off', await msg(/does not count/));
  await sw('social_impact').click(); await page.waitForTimeout(300); await sw('ux').click();
  ok('organiser: the third one stays on, a jury needs three', await msg(/at least three judges/) && await sw('ux').getAttribute('aria-checked') === 'true');
  await page.click('.jr:not(.over) .ap-all');
  ok('organiser: turn all off stops the jury without a verdict', await page.waitForSelector('.jr.over >> text=There is no verdict').then(() => true, () => false) && await page.waitForSelector('#og-ask:has-text("Ask the AI jury"):not([disabled]):not(:has-text("again"))').then(() => true, () => false) && await page.locator('h3:has-text("Consensus")').count() === 0);
  ok('organiser: the sample story needs no model call', v.seen.model === 0, String(v.seen.model));
  const bad = await v.menu(); ok('organiser: every page in the menu works', !bad, bad);
  await v.go('jira', '#jb-company'); await page.click('#jb-company');
  ok('organiser: the Jira bridge leads to the company side', await page.waitForSelector('#jb-standin', { timeout: 20000 }).then(() => true, () => false));
  ok('organiser: nothing left the page, no page error', !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
  await v.shot('organiser'); await v.done();

  }

  if (part('student')) {
  /* ---- student ---- */
  v = await visitor(); page = v.page;
  await v.pick(2, 'text=Find your next event');
  await page.click('.tr-next a'); ok('student: the bar opens the hackathon itself', await page.waitForSelector('#ev-hero >> text=Halal Supply Chain Hack', { timeout: 6000 }).then(() => true, () => false));
  for (const [hash, text] of [['programs', 'Melaka Smart Factory AI Sprint'], ['leaderboard', 'Aina Sofea'], ['planner', 'Next submission']]) await v.go(hash, `text=${text} >> visible=true`);
  await v.go('programs', '[data-ws-open] >> visible=true'); await page.locator('[data-ws-open]:visible').first().click(); await page.waitForSelector('#ws-sub-few', { state: 'attached' }); ok('student: a team that is too small is told so', /at least 3 people. Your team has 1/.test(await page.textContent('#ws-sub-few')));
  await v.go('hall', 'text=Lobby >> visible=true');
  ok('student: programs, leaderboard, planner and Meetup Hall open', true);
  await page.click('.hud-br [data-room-board]'); await page.click('[data-room-open] >> nth=0');   // the buttons must not sit under the trial bar
  ok('student: a room in the hall belongs to a program that is open', await page.waitForSelector('#room-view >> text=/Sprint|Datathon|Hack|Challenge/', { timeout: 8000 }).then(() => true, () => false));
  await v.go('planner', '#st-pdue:has-text("in ")');
  ok('student: a dialog closes with its page', await page.locator('#modal').isHidden());
  const bad = await v.menu(); ok('student: every page in the menu works', !bad, bad);
  await page.click('#linkedin-btn');
  ok('student: sharing opens LinkedIn with the address of this site', await page.getAttribute('#confirm-li', 'href') === 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(BASE));
  await page.click('#modal [data-close] >> visible=true');
  ok('student: no public problem yet, so no Industry projects in the menu', await page.locator('a[data-nav=bridge-opps]').isHidden());
  await v.go('bridge-opps', '#st-open >> text=No company has opened a problem');
  // Remind me: the promise is the bell, not an email, and on the day it is a new notice again
  await v.go('p-p002', '[data-remind]'); await page.click('[data-remind]');
  ok('student: Remind me says where the reminder shows', await page.waitForSelector('text=/see the bell on .* No email is sent/', { timeout: 5000 }).then(() => true, () => false));
  await page.click('#bell'); await page.click('#bell-read');
  await page.evaluate(() => Object.values(IB.student.reminders).forEach(r => r.remind_on = '2026-01-01'));
  await page.click('#bell'); await page.waitForSelector('#bell-read');
  ok('student: a reminder that is due is new in the bell', /new\s*Your reminder: registration closes/.test(await page.textContent('#modal-body')), await page.textContent('#modal-body'));
  await page.click('#bell-read');
  ok('student: nothing left the page, no page error', !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
  await v.done();
  // a company posts a problem as public: students see its brief
  v = await visitor(); page = v.page;
  await v.ctx.route('**/trial/data.json', async route => {
    const d = await (await route.fetch()).json(), id = '00000000-0000-4000-8000-0000000000aa';
    Object.assign(d.people.student.tables, { challenges: [{ id, code: 'CH900', title: 'Count returned trays', problem_text: 'By hand today.', confidentiality: 'public', status: 'briefed', location_state: 'Melaka', program_id: d.common.programs.find(p => p.code === 'P001').id, created_at: '2026-12-20T00:00:00Z' }],
      challenge_briefs: [{ challenge_id: id, brief_summary: 'A camera counts the trays <b>and</b> what is left.', success_kpi: '98% counted', skills: ['Python'] }] });
    await route.fulfill({ json: d });
  });
  await v.pick(2, 'a[data-nav=bridge-opps] >> visible=true'); await v.go('bridge-opps', '#st-open >> text=CH900');
  ok('student: a public problem shows its brief and leads to its hackathon', /<b>and<\/b> what is left[\s\S]*98% counted[\s\S]*Python/.test(await page.textContent('#st-open')) && await page.locator('#st-open a[href="#p-p001"]').count() === 1 && !v.seen.errors.length, await page.textContent('#st-open'));
  await v.done();

  }

  if (part('photo')) {
  /* ---- company: a photo becomes the first draft of a problem ---- */
  v = await visitor(); page = v.page;
  await v.pick('company', '[data-step=compare]');
  await page.click('#og-ch-new'); await page.click('#og-photo-go'); await page.click('[data-pb=sample]'); await page.waitForSelector('.pb-look img[src^=data]'); await page.click('[data-pb=go]');
  ok('photo: three agents are seen at work', await page.waitForSelector('.pb .ap-st.on').then(async () => await page.locator('.pb .ap-row').count() === 3, () => false));
  const over = () => page.waitForSelector('.pb .rw-more.over', { timeout: 30000 }), note = () => page.textContent('.pb-msg'), again = () => page.click('[data-pb=go]'), sw = who => page.click(`.pb .ap-row[data-agent=${who}] .ap-sw`);
  await over();
  const title = await page.inputValue('#og-p-title'), text = await page.inputValue('#og-p-text');
  ok('photo: the draft of the sample is in the form, with the sentence the company said', /solder/i.test(title) && /final test/i.test(text) && /draft is in the form/.test(await note()), `${title} | ${text}`);
  ok('photo: the sample needs no model call', v.seen.model === 0, String(v.seen.model));
  await page.fill('#og-p-text', 'My own words about the line.'); await again(); await over();
  ok('photo: what a person typed stays, the draft comes after it', (await page.inputValue('#og-p-text')).startsWith('My own words about the line.\n\n') && (await page.inputValue('#og-p-text')).endsWith(text));
  await page.click('.pb .rw-more'); ok('photo: the panel opens again, with the switches for the next time', await page.locator('.pb .ap-sw').first().isVisible());
  // a photo of the visitor's own: smaller, without what the phone wrote into it, and only to the model router
  const shot = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 3000; c.height = 2000; const g = c.getContext('2d'); for (let i = 0; i < 6000; i++) { g.fillStyle = `hsl(${i * 7 % 360} 60% ${20 + i % 60}%)`; g.fillRect(Math.random() * 3000, Math.random() * 2000, 90, 60); } return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  const sent = []; page.on('request', r => { if (r.method() === 'POST' && /agent-llm/.test(r.url())) sent.push(r.postData()); });
  await page.setInputFiles('#pb-file', { name: 'line.png', mimeType: 'image/png', buffer: shot }); await page.waitForFunction(() => /^data:image\/jpeg/.test(document.querySelector('.pb-look img').src) && document.querySelector('.pb-look img').naturalWidth > 1);
  await page.fill('.pb-look textarea', 'It stops twice a day.'); await page.fill('#og-p-title', ''); await page.fill('#og-p-text', ''); await again(); await over();
  const pics = sent.filter(b => /image_url/.test(b));
  ok('photo: the Looker and the Checker get the photo, small enough for the router, the Writer does not', sent.length === 3 && pics.length === 2 && pics.every(b => b.length < 120000 && /data:image\/jpeg;base64,\/9j/.test(b)) && sent.every(b => /It stops twice a day/.test(b)), sent.map(b => b.length).join());
  ok('photo: the draft and the questions are there', !!(await page.inputValue('#og-p-title')) && !!(await page.inputValue('#og-p-text')) && await page.locator('#og-p-more input').count() >= 2);
  // a short clip: four moments of it in one picture, in their order; the clip and its sound stay in the browser
  const clip = Buffer.from(await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 200; const g = c.getContext('2d'), colours = ['#c00', '#0a0', '#00c', '#cc0'], t0 = performance.now(), chunks = [];
    const draw = () => { g.fillStyle = colours[Math.min(3, Math.floor((performance.now() - t0) / 700))]; g.fillRect(0, 0, 320, 200); }; draw();
    const rec = new MediaRecorder(c.captureStream(25), { mimeType: 'video/webm' }), tick = setInterval(draw, 30); rec.ondataavailable = e => chunks.push(e.data); rec.start(100);
    await new Promise(r => setTimeout(r, 2800)); await new Promise(r => { rec.onstop = r; rec.stop(); }); clearInterval(tick);
    const b = new Uint8Array(await new Blob(chunks).arrayBuffer()); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s);
  }), 'base64');
  sent.length = 0; await page.setInputFiles('#pb-file', { name: 'belt.webm', mimeType: 'video/webm', buffer: clip });
  await page.waitForFunction(() => document.querySelector('.pb-look img').alt === 'Four moments of your clip' && document.querySelector('.pb-look img').naturalWidth === 646, null, { timeout: 20000 });
  const cells = await page.evaluate(() => { const i = document.querySelector('.pb-look img'), c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
    return [[160, 150], [486, 150], [160, 356], [486, 356]].map(([x, y]) => { const [r, b, l] = g.getImageData(x, y, 1, 1).data; return r > 150 && b > 150 ? 'yellow' : r > 120 ? 'red' : b > 120 ? 'green' : l > 120 ? 'blue' : `${r},${b},${l}`; }).join(); });
  ok('photo: a clip becomes four moments in their order', cells === 'red,green,blue,yellow', cells);
  await page.fill('#og-p-title', ''); await page.fill('#og-p-text', ''); await again(); await over();
  ok('photo: the agents that see are told that it is a clip', sent.length === 3 && sent.filter(b => /four moments of a short clip/.test(b) && /image_url/.test(b)).length === 2 && !sent.some(b => /video/.test(b)) && !!(await page.inputValue('#og-p-text')), sent.map(b => b.length).join());
  await page.setInputFiles('#pb-file', { name: 'x.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a clip') }); ok('photo: a clip that cannot be opened is said in words', await page.waitForSelector('.pb-msg.bad >> text=cannot be opened here').then(() => true, () => false));
  // the switches: without the Checker, without the Writer, without the Looker
  await page.click('[data-pb=sample]'); await page.waitForFunction(() => /^Solder/.test(document.querySelector('.pb-look textarea').value)); await page.fill('#og-p-title', ''); await page.fill('#og-p-text', '');
  await again(); await sw('checker'); await over();
  ok('photo: without the Checker the draft is marked', /Nobody compared it with the photo/.test(await note()) && (await page.inputValue('#og-p-text')).length > 40, await note());
  await page.fill('#og-p-title', ''); await page.fill('#og-p-text', ''); await again(); await sw('writer'); await over();
  ok('photo: without the Writer the notes of the Looker come', /notes of the Looker/.test(await note()) && (await page.inputValue('#og-p-text')).length > 40 && !await page.locator('#og-p-more input').count(), await note());
  await page.fill('#og-p-text', ''); await again(); await sw('looker'); await over();
  ok('photo: without the Looker nothing happens', /was not used/.test(await note()) && !await page.inputValue('#og-p-text'), await note());
  await again(); ok('photo: and it says so when it is asked again', /Looker is turned off/.test(await note()));
  // posted, with an answer the photo could not give
  for (const who of ['looker', 'writer', 'checker']) await sw(who);
  await page.fill('#og-p-title', ''); await page.fill('#og-p-text', ''); await again(); await over();
  const q = await page.locator('#og-p-more label').first().innerText(); await page.locator('#og-p-more input').first().fill('Every second shift'); await page.click('#og-p-go');
  const posted = () => page.evaluate(async () => (await IB.trial.ready).tables().challenges.filter(c => c.code !== 'CH001').map(c => c.problem_text)[0]);
  let row; for (let i = 0; i < 40 && !(row = await posted()); i++) await page.waitForTimeout(250);
  ok('photo: the problem is posted with the answer', !!row && row.endsWith(`${q.trim()} Every second shift`), String(row));
  ok('photo: nothing else left the page, no page error', !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n')); await v.shot('photo');
  /* the website itself: the agents run on the server, and the button waits for a model that may see photos */
  const site = await v.ctx.newPage(); let ready = false, got = null;
  await site.route(BASE + 'fake.html', r => r.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><main id="box"></main>' }));
  const door = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, two = [{ lines: [{ step: 'agent', agent: 'looker', kind: 'agent', state: 'doing' }] }, { seen: { seen: ['A pump'], unsure: [], private_things: false } }, { draft: { title: 'T', sentences: ['One.', 'Two.'], questions: [] } }];
  let end = { result: { title: 'T', sentences: ['One.'], questions: ['How often?'], checked: true, removed: 1, private_things: true, models: [] } };
  await v.ctx.route(/photo-brief$/, r => r.request().method() === 'GET' ? r.fulfill({ headers: door, json: { ready } }) : r.request().method() === 'POST' ? (got = r.request().postDataJSON(), end === 429 ? r.fulfill({ status: 429, headers: door, json: { error: 'You have used today\'s free photos.' } }) : r.fulfill({ headers: door, contentType: 'application/x-ndjson', body: [...two, end].map(x => JSON.stringify(x)).join('\n') + '\n' })) : r.fulfill({ status: 204, headers: door }));
  const onSite = async () => { await site.goto(BASE + 'fake.html'); return site.evaluate(async () => { const m = await import('./photo-brief.js'), cfg = { url: 'https://test.supabase.co', key: 'k' }; window.got = []; m.mountPhoto(document.getElementById('box'), { read: m.readOnServer(cfg), onDraft: d => got.push(d) }); return m.serverReady(cfg); }); };
  ok('photo: no button while the server has no such model', await onSite() === false);
  ready = true; ok('photo: and one when it has', await onSite() === true);
  await site.click('[data-pb=sample]'); await site.waitForSelector('.pb-look img[src^=data]'); await site.click('[data-pb=go]'); await site.waitForSelector('.pb .rw-more.over');
  ok('photo: the lines of the server are read one by one', (await site.evaluate(() => got.map(d => d.sentences.length))).join() === '2,1' && /struck out one line.*person, a name or a label/.test(await site.textContent('.pb-msg')) && got.image.startsWith('data:image/jpeg'));
  end = 429; await site.click('[data-pb=go]'); ok('photo: a limit is said in words', await site.waitForSelector('.pb-msg.bad >> text=free photos').then(() => true, () => false));
  await v.done();
  }

  if (part('talks')) {
  /* ---- company: the agents talk price ---- */
  v = await visitor(); page = v.page;
  await v.pick('company', '#pt-card');
  await page.click('#pt-form [type=submit]');
  await page.waitForSelector('#of-body .thread >> text=It stays: already', { timeout: 40000 });
  ok('price talks: nobody waits for a real person or company', !await page.locator('#of-body .thread:has-text("Universiti")').count() && await page.locator('#of-body .thread').count() >= 3);
  await page.waitForSelector('.tr-bar >> text=Only you can accept one', { timeout: 30000 });
  ok('price talks: a low bid stays, a high one goes down, and the page says why', /It stays: already/.test(await page.innerText('#of-body')) && /asking for RM/.test(await page.innerText('#of-body')) && !/raised to RM/.test(await page.innerText('#of-body')));
  // the agents are done: offers wait, or a solver (a person too) has said yes
  if (!await page.locator('.pill.accepted').count()) { page.once('dialog', d => d.accept()); await page.locator('#of-body [data-accept]').first().click(); }
  ok('price talks: a person accepts, no agent does', await page.waitForSelector('.pill.accepted', { timeout: 30000 }).then(() => true, () => false));
  const agreed = ((await page.locator('.pill.accepted').allInnerTexts()).join(' ').match(/RM ([\d,]+)/) || [])[1];
  await page.goto(BASE + 'challenge.html?ch=CH001'); await page.waitForSelector('[data-accept]');
  ok('price talks: the agreed price is the price in the Bid Room', !!agreed && (await page.innerText('body')).includes(agreed), String(agreed));
  ok('price talks: the sample story needs no model call', v.seen.model === 0, String(v.seen.model));
  ok('price talks: nothing left the page, no page error', !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
  await v.done();
  }

  if (part('funding')) for (const phone of [false, true]) {
  /* ---- company: which government money can pay a part, before and after the choice ---- */
  const at = phone ? 'funding on a phone' : 'funding';
  v = await visitor(phone ? { width: 390, height: 844 } : undefined); page = v.page;
  await v.pick('company', '#fd-card');
  const card = page.locator('#fd-card'), row = id => card.locator(`[data-fd="${id}"]`), says = () => card.innerText();
  ok(`${at}: three bids, each with what a scheme could pay`, await card.locator('[data-pick]').count() === 3 && /up to RM 24,000\s+PPRN 2\.0, when it opens again/.test(await says()), (await says()).slice(0, 900));
  ok(`${at}: an expert opens the university schemes`, await row('pprn').isVisible() && await row('dtd').isVisible() && !await row('smart_tech_up').count());
  await card.locator('[data-pick]:has-text("Lensa")').click();
  ok(`${at}: a solution company opens other ones, and the page says why PPRN is gone`, await row('smart_tech_up').isVisible() && !await row('pprn').count() && /PPRN 2\.0: It pays university researchers/.test(await card.locator('[data-fd=no]').textContent()));
  await card.locator('[data-pick]:has-text("Lim")').click(); await row('pprn').locator('summary').click(); await v.shot(phone ? 'funding-phone' : 'funding');
  await row('pprn').locator('[data-draft]').click();
  const draft = card.locator('[data-fd^="d-"]');
  ok(`${at}: the draft comes, with the money from the bid and the rules`, await draft.waitFor({ timeout: 30000 }).then(() => true, () => false) && /RM 48,000 in all\. From the scheme: RM 24,000\. From the company: RM 24,000\. 16 weeks\./.test(await draft.innerText()), await says());
  await v.shot(phone ? 'funding-draft-phone' : 'funding-draft');
  ok(`${at}: no page wider than the screen`, await v.wide() <= 0, String(await v.wide()));
  await page.click('#fd-edit'); await page.uncheck('#fd-malaysian'); await page.click('#fd-form [type=submit]'); await page.waitForSelector('#fd-edit');
  ok(`${at}: other answers change the result at once`, /PPRN 2\.0: Your company must be at least 51% Malaysian/.test(await card.locator('[data-fd=no]').textContent()), await says());
  await page.click('#fd-edit'); await page.fill('#fd-staff', ''); await page.click('#fd-form [type=submit]');
  ok(`${at}: a missing answer is asked for`, /answer all five/.test(await page.textContent('#fd-form-msg')));
  await page.fill('#fd-staff', '180'); await page.check('#fd-malaysian'); await page.click('#fd-form [type=submit]'); await page.waitForSelector('#fd-edit');
  if (!phone) {
    await page.goto(BASE + 'challenge.html?ch=CH001'); await page.click('text=Check it in My challenges >> a'); await page.waitForSelector('#fd-card');
    await page.goto(BASE + 'challenge.html?ch=CH001'); await page.click('.bidrow:has-text("Dr. Lim") [data-accept]'); await page.click('.bidrow:has-text("Dr. Lim") [data-accept]'); await page.waitForSelector('text=Selected');
    await page.waitForSelector('.tr-bar >> text=the government funding that could pay a part', { timeout: 30000 }).catch(() => {});
    await page.goto(BASE + 'index.html#challenges'); await page.waitForSelector('#fd-card');
    ok('funding: after the choice only the selected solver is left', !await card.locator('[data-pick]').count() && /Dr\. Lim Shu Fen \(demo expert\), RM 48,000, 16 weeks/.test(await says()), (await says()).slice(0, 700));
    await v.go('jira', '.view:not([hidden]) >> text=FAC-12'); const told = await page.evaluate(() => JSON.parse(localStorage.getItem('ib-trial-db-company')).tables.trial_jira.find(i => i.key === 'FAC-12').comments.map(c => c.text).join('\n'));
    ok('funding: the work item has the comment about the draft and the reminder before signing', /IndustryBridge funding\nA first draft of an application for PPRN 2\.0/.test(told) && /Before you sign: a government scheme may pay a part/.test(told), told.slice(-700));
  }
  ok(`${at}: the sample story needs no model call`, v.seen.model === 0, String(v.seen.model));
  ok(`${at}: nothing left the page, no page error`, !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
  await v.done();
  }

  if (part('poster')) {
  /* ---- organiser: a poster ---- */
  v = await visitor(); page = v.page;
  await v.pick('organiser', '[data-plan]');
  await v.go('studio-manage', '#mg-prog'); await page.selectOption('#mg-prog', { label: 'Melaka Smart Factory AI Sprint 2027 · P001' });
  await page.waitForSelector('#mg-db h1:has-text("Smart Factory")'); await page.click('#mg-poster'); await page.click('#mg-poster-box [type=submit]');
  await page.click('#mg-poster-box >> text=Choose and approve', { timeout: 40000 });
  await page.waitForSelector('#bgs [data-i="1"]', { timeout: 20000 }); await page.click('#bgs [data-i="1"]'); await page.click('#grid [data-t=songket]');
  await page.click('#choose'); await page.waitForSelector('#msg:has-text("Saved")'); await v.shot('poster'); await page.click('#approve:not([disabled])');
  ok('poster: chosen and approved', await page.waitForSelector('#msg:has-text("now public")', { timeout: 10000 }).then(() => true, () => false), await page.innerText('body'));
  await page.goto(BASE + 'index.html#p-p001');
  ok('poster: it is on the page of the competition', await page.waitForSelector('#ev-poster .ibp', { timeout: 15000 }).then(() => true, () => false));
  ok('poster: the sample story needs no model call', v.seen.model === 0, String(v.seen.model));
  ok('poster: nothing left the page, no page error', !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
  await v.done();
  }

  if (part('team')) {
  /* ---- student: a team from the agents, time with a mentor ---- */
  v = await visitor(); page = v.page;
  await v.pick('student', 'text=Find your next event');
  await page.waitForFunction(() => window.IB?.openWorkspace && ALL.some(p => p.id === 'p001' && p.enrolled));
  await page.evaluate(() => { IB.openWorkspace('p001'); setTab('programs', 'discussions'); });
  await page.click('#th-in'); await page.click('#th-ask:not([disabled])');
  await page.click('[data-answer=accepted]', { timeout: 40000 });
  await page.waitForSelector('text=is your team now', { timeout: 40000 });
  await page.click('text=See my team');
  ok('team: four people who registered alone are one team', await page.waitForSelector('#ws-discussions >> text=/You are in (?!Aina)/', { timeout: 15000 }).then(() => true, () => false), (await page.innerText('#ws-discussions')).slice(0, 400));
  await page.click('[data-book] >> nth=0'); await page.fill('#bk-topic', 'Which camera should we borrow first?'); await page.click('#bk-form [type=submit]');
  ok('mentor time: the team books an hour and can give it back', await page.waitForSelector('[data-unbook]', { timeout: 10000 }).then(() => true, () => false));
  ok('team: the sample story needs no model call', v.seen.model === 0, String(v.seen.model));
  ok('team: nothing left the page, no page error', !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
  await v.done();
  }

  if (part('solvers')) for (const kind of ['expert', 'partner']) {
  /* ---- the invited expert and the invited company ---- */
  v = await visitor(); page = v.page;
  await v.pick(kind, '.inv');
  ok(`${kind}: a counter-offer and a new invitation wait`, await page.locator('.inv').count() === 2 && /Counter-offer to answer/i.test(await page.locator('.inv').first().innerText()));
  await page.locator('.inv a.btn').first().click(); await page.click('#cAccept');
  ok(`${kind}: accepting it ends in a project`, await page.waitForSelector("text=You've been selected", { timeout: 40000 }).then(() => true, () => false));
  await page.goto(BASE + 'index.html#bridge-inbox'); await page.click('.inv a.btn.primary');
  if (await page.locator('#ndaok').count()) { await page.check('#ndaok'); await page.click('#ndaAccept'); }
  await page.waitForSelector('.why');
  ok(`${kind}: a match score is shown only when there is one`, await page.locator('.why .score').count() === (kind === 'expert' ? 1 : 0));
  await page.fill('#qtext', 'Can we see ten of the images first?'); await page.click('#qsend');
  ok(`${kind}: the company answers a question`, await page.waitForSelector('#qa >> text=Good question', { timeout: 20000 }).then(() => true, () => false));
  await page.click('#yes');
  await page.fill('#approach', 'A small reader on the line that says when it is not sure.'); await page.fill('#cost', '90000'); await page.fill('#weeks', '12');
  await page.selectOption('#ip', { index: 1 }); await page.fill('#team', '1 lead, 2 engineers'); await page.click('#send');
  ok(`${kind}: a sealed bid gets a counter-offer`, await page.waitForSelector('#cAccept >> text=81,000', { timeout: 40000 }).then(() => true, () => false));
  await page.goto(BASE + 'index.html#offers'); await page.waitForSelector('#of-body .thread');
  const talk = await page.innerText('#of-body');
  ok(`${kind}: the agents already talked price, one counter was refused`, /Refused by the server: this counter is under your lowest price/.test(talk) && await page.locator('[data-accept]').count() === 1, talk.slice(0, 900));
  await page.fill('[data-price]', '99000'); await page.click('[data-send]');
  ok(`${kind}: the company answers an offer made by hand`, await page.waitForSelector('.pill.accepted, .pill.declined', { timeout: 20000 }).then(() => true, () => false));
  await v.go('my-agent', '#ofr-floor'); await page.fill('#ofr-floor', '70000'); await page.click('#ofr-floor-save');
  ok(`${kind}: the lowest price is kept`, await page.waitForSelector('#ofr-floor-msg:has-text("Saved")').then(() => true, () => false));
  const bad = await v.menu(); ok(`${kind}: every page in the menu works`, !bad, bad);
  ok(`${kind}: nothing left the page, no page error`, !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
  await v.shot(kind); await v.done();
  }

  if (part('mentor')) {
  /* ---- mentor ---- */
  v = await visitor(); page = v.page;
  await v.pick('mentor', '[data-md-inv]');
  await page.click('.tr-next a'); ok('mentor: the bar brings the button into view', await page.waitForFunction(() => document.activeElement.matches('[data-md-inv][data-to=accepted]'), null, { timeout: 6000 }).then(() => true, () => false));
  await page.click('[data-md-inv][data-to=accepted]'); await page.waitForSelector('[data-md-inv]', { state: 'detached' });
  await page.click('[data-md-review] >> text=Give feedback'); await page.fill('#fb-text', 'Try it for one week with a real kopitiam before you add features.'); await page.click('#fb-form [type=submit]');
  await page.waitForSelector('#fb-form', { state: 'hidden' });
  ok('mentor: an entry has feedback', await page.waitForFunction(() => document.querySelectorAll('#md-body [data-md-review]').length === 3 && /1\s+waiting for your feedback/i.test(document.querySelector('#md-body').innerText), null, { timeout: 10000 }).then(() => true, () => false));
  await page.fill('#ms-day', new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10)); await page.click('#md-slot [type=submit]');
  await page.waitForSelector('.tr-bar >> text=booked your free time', { timeout: 20000 });
  await v.go('discover', '#spotlight'); await v.go('mentor', '#md-body >> text=scratch a crack');
  ok('mentor: a team books the new free time', true);
  const bad = await v.menu(); ok('mentor: every page in the menu works', !bad, bad);
  ok('mentor: nothing left the page, no page error', !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
  await v.shot('mentor'); await v.done();
  }

  if (part('change')) {
  /* ---- company: edit, delete, a later last day, close ---- */
  v = await visitor(); page = v.page;
  await v.pick(1, '[data-step=compare]');
  const row = t => page.locator('.og-list .og-row', { hasText: t }), closable = () => page.waitForSelector('#og-close', { timeout: 60000 });
  await closable();
  ok('change: with bids in, a problem can only be closed', !await page.locator('#og-edit, #og-del, #og-extend').count());
  const live = v.seen.model;
  await post(page); await page.waitForSelector('#og-edit', { timeout: 60000 });
  await page.click('#og-edit');
  ok('change: the form holds what was written', /returned lunch trays/.test(await page.inputValue('#og-p-title')) && /900 lunches/.test(await page.inputValue('#og-p-text')));
  await page.fill('#og-p-title', 'Count returned trays with a camera'); await page.fill('#og-p-deadline', '2097-01-31'); await page.click('#og-p-go');
  await page.waitForSelector('#og-ch-main h3:has-text("Count returned trays with a camera")'); await page.waitForSelector('#og-edit', { timeout: 60000 });
  ok('change: saved, one problem only, and the brief was written again', await row('Count returned').count() === 1 && v.seen.model >= live + 2 && /31 Jan 2097/.test(await page.textContent('#og-ch-main')), String(v.seen.model - live));
  await page.click('[data-step=scout]'); await page.waitForSelector('[data-step=invite]', { timeout: 60000 });
  ok('change: still open to edits before the first invitation', await page.locator('#og-edit').count() === 1);
  const pick = page.locator('#og-short input[type=checkbox]:not(:disabled)').first(); if (!await pick.isChecked()) await pick.check();
  await page.locator('[data-step=invite]').first().click(); await page.waitForSelector('#og-extend', { timeout: 60000 });
  ok('change: after an invitation, only the last day and closing', !await page.locator('#og-edit, #og-del').count() && await page.locator('#og-close').count() === 1);
  await page.click('#og-extend'); await page.fill('#og-ext-day', '2020-01-01'); await page.click('#og-ext-yes');
  ok('change: the last day cannot be in the past', /or later/.test(await page.textContent('#og-ext-msg')));
  await page.fill('#og-ext-day', '2097-01-15'); await page.click('#og-ext-yes'); await page.waitForSelector('#toast:has-text("15 Jan 2097")');
  await page.waitForSelector('#modal', { state: 'hidden' });
  await page.click('#og-close'); await v.shot('close'); await page.click('#og-close-yes');
  ok('change: closed, and nothing more to press', await page.waitForSelector('text=You closed this problem', { timeout: 10000 }).then(async () => !await page.locator('#og-close, #og-edit, #og-extend, .og-bar').count(), () => false));
  await v.shot('closed');
  await post(page); await page.waitForSelector('#og-del', { timeout: 60000 }); await v.shot('edit');
  await page.click('#og-del'); await page.click('#og-del-yes'); await page.waitForSelector('#toast:has-text("Problem deleted")');
  ok('change: deleted', await row('returned lunch trays').waitFor({ state: 'detached', timeout: 10000 }).then(() => true, () => false));
  ok('change: nothing left the page, no page error', !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
  await v.done();
  }

  if (part('certs')) {
  /* ---- certificates: the organiser issues them, the student gets one ---- */
  v = await visitor(); page = v.page;
  await v.pick(3, '[data-plan]');
  await v.go('studio-manage', '#mg-prog');
  const done = await page.$$eval('#mg-prog option', l => (l.find(o => /P005/.test(o.textContent)) || {}).value), open = await page.$$eval('#mg-prog option', l => (l.find(o => /P001/.test(o.textContent)) || {}).value);
  await page.selectOption('#mg-prog', open); await page.click('[data-mg-tab=certificates]'); await page.waitForSelector('#mg-certs, #mg-db .st-soon, #mg-db .muted');
  ok('certificates: not while the program runs', !await page.locator('#mg-certs:not([disabled])').count());
  await page.selectOption('#mg-prog', done); await page.click('[data-mg-tab=certificates]'); await page.waitForSelector('#mg-certs:not([disabled])', { timeout: 15000 });
  const people = await page.locator('[data-mg-cert]').count();
  await page.locator('[data-mg-cert]').first().click(); await page.waitForSelector('#modal .cert-view img'); await v.shot('cert-preview');
  ok('certificates: a preview with the name on it', /^Certificate for /.test(await page.getAttribute('#modal .cert-view img', 'alt')));
  await page.click('#modal [data-close] >> nth=-1'); await page.click('#mg-certs');
  ok('certificates: everybody who handed something in gets one', await page.waitForSelector('#mg-certs:has-text("All issued")', { timeout: 15000 }).then(async () => people > 0 && await page.locator('[data-mg-uncert]').count() === people, () => false));
  await v.shot('certs-issued');
  await page.locator('[data-mg-uncert]').first().click(); await page.waitForSelector('#mg-certs:has-text("Issue 1 certificate")');
  await page.click('#mg-certs'); await page.waitForSelector('#mg-certs:has-text("All issued")');
  ok('certificates: one can be taken back and issued again', await page.locator('[data-mg-uncert]').count() === people);
  ok('certificates: organiser: no page error', !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
  await v.done();
  v = await visitor(); page = v.page;
  await v.pick(2, 'text=Find your next event');
  await page.click('#bell'); await page.waitForSelector('#bell-read'); const bell = await page.textContent('body');
  ok('certificates: the student hears about it', /Your certificate is ready/.test(bell)); await page.keyboard.press('Escape');
  await page.evaluate(() => { location.hash = 'programs'; }); await page.waitForTimeout(500);
  await page.evaluate(() => { showMP('home'); setTab('mph', 'completed'); });
  await page.locator('[data-cert]').first().click(); await page.waitForSelector('#modal .cert-view img'); await v.shot('cert-student');
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.locator('#modal [data-cert-dl]').click()]);
  ok('certificates: the student sees it and saves the picture', /Aina Sofea/.test(await page.getAttribute('#modal .cert-view img', 'alt')) && /CERT-7K2M9Q/.test(await page.textContent('#modal')) && /\.png$/.test(file.suggestedFilename()), file.suggestedFilename());
  ok('certificates: student: no page error', !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
  await v.done();
  }

  if (part('project')) {
  /* ---- after a bid was chosen: both sides, to the stars ---- */
  v = await visitor(); page = v.page;
  await v.pick(1, '[data-step=compare]');
  await page.goto(BASE + 'challenge.html?ch=CH001');
  await page.locator('[data-accept]').first().click(); await page.locator('[data-accept]').first().click();
  await page.waitForSelector('#project [data-pj=done]', { timeout: 40000 });
  ok('project: the Bid Room shows the plan with its steps', await page.locator('#project .pj-list li').count() >= 3);
  await page.goto(BASE + 'index.html#challenges'); await page.waitForSelector('.og-next >> text=1 milestone delivered');
  await page.click('#bell'); await page.waitForSelector('#bell-read');
  ok('project: the bell says what was delivered', /delivered “/.test(await page.textContent('#modal-body'))); await page.click('#bell-read'); await page.keyboard.press('Escape');
  const accept = page.locator('#og-project [data-pj=done]');
  await page.locator('#og-eng').scrollIntoViewIfNeeded(); await v.shot('project-company');
  await page.click('#og-project [data-pj=pending]'); await accept.waitFor({ timeout: 25000 });
  ok('project: sent back, then delivered again', true);
  for (let i = 0; i < 8 && !await page.locator('#og-project [data-pj=end]').count(); i++) { await accept.click({ timeout: 25000 }); await page.waitForFunction(n => [...document.querySelectorAll('#og-project .pj-tag')].filter(x => x.textContent === 'Accepted').length === n, i + 1); }
  ok('project: the box on top follows', /Every milestone is accepted/.test(await page.textContent('.og-next')));
  await page.click('#og-project [data-pj=end]'); await page.waitForSelector('#og-project >> text=Finished on');
  await page.click('#og-project [data-star="4"]');
  ok('project: ended and rated by the company', await page.waitForSelector('#og-project >> text=Your rating').then(() => page.locator('#og-project .pj-stars .on').count()) === 4);
  ok('project: company, nothing left the page, no page error', !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
  await v.done();
  v = await visitor({ width: 390, height: 800 }); page = v.page;
  await v.pick('expert', '.inv');
  await page.locator('.inv a.btn').first().click(); await page.click('#cAccept'); await page.waitForSelector('#project [data-pj=delivered]', { timeout: 40000 });
  await page.locator('#project').scrollIntoViewIfNeeded(); await v.shot('project-solver');
  ok('project: fits a phone', await v.wide() <= 0, String(await v.wide()));
  const parts = await page.locator('#project .pj-list li').count();
  for (let i = 0; i < parts; i++) { await page.locator('#project [data-pj=delivered]:enabled').first().click(); await page.waitForFunction(n => [...document.querySelectorAll('#project .pj-tag')].filter(x => x.textContent === 'Accepted').length === n && !document.querySelector('#project button:disabled'), i + 1, { timeout: 25000 }); }
  await page.waitForSelector('#project [data-star]', { timeout: 15000 });
  await v.shot('project-solver-end');
  await page.click('#project [data-star="5"]');
  ok('project: the solver delivers all of it, the company ends it, the solver rates', await page.waitForSelector('#project >> text=Your rating').then(() => page.locator('#project .pj-stars .on').count()) === 5);
  ok('project: solver, nothing left the page, no page error', !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
  await v.done();
  }

  if (part('admin')) {
  /* ---- admin ---- */
  v = await visitor(); page = v.page;
  await v.pick('admin', '#ba-body >> text=Kenanga');
  await v.go('admin-review', '#rq-scout'); await page.click('#rq-scout');
  ok('admin: Event Scout finds competitions, from its recorded run', await page.waitForSelector('#rq-scout-say:has-text("new competitions found")', { timeout: 60000 }).then(async () => await page.locator('.st-row:has-text("Event Scout ·")').count() >= 2 && v.seen.model === 0, () => false), await page.textContent('#rq-body'));
  await v.shot('scout');
  const find = page.locator('.st-row', { hasText: 'Event Scout ·' }).first(), called = await find.locator('b').textContent(), left = await page.locator('.st-row:has-text("Event Scout ·")').count();
  await find.locator('[data-to=approved]').click(); await page.waitForFunction(n => [...document.querySelectorAll('.st-row')].filter(r => /Event Scout ·/.test(r.textContent)).length === n - 1, left);
  ok('admin: a published find is a public program', await page.evaluate(async n => !!(await IB.api.client().from('programs').select('id').eq('name', n).eq('review_status', 'approved')).data.length, called));
  const bad = await v.menu(); ok('admin: every page in the menu works', !bad, bad);
  ok('admin: nothing left the page, no page error', !v.seen.other.length && !v.seen.errors.length, [...v.seen.other, ...v.seen.errors].join('\n'));
  await v.shot('admin'); await v.done();
  }

  if (part('phone')) {
  /* ---- phone ---- */
  v = await visitor({ width: 390, height: 844 }); page = v.page;
  await v.pick(1, '[data-step=compare]');
  ok('phone: the page is laid out for the phone', await page.evaluate(() => innerWidth) === 390);
  const widths = [await v.wide()];
  await v.go('jira', '#jb-standin'); widths.push(await v.wide()); await page.click('#jb-setup'); await page.waitForSelector('.jb-rule'); widths.push(await v.wide());
  await page.goto(BASE + 'challenge.html?ch=CH001'); await page.waitForSelector('[data-counter]'); widths.push(await v.wide());
  ok('phone: no page is wider than the screen', widths.every(w => w <= 0), widths.join());
  await v.shot('phone'); await v.done();
  }
}
await browser.close();
console.log(fails.length ? `${fails.length} FAILED` : 'all passed');
process.exit(fails.length ? 1 : 0);
