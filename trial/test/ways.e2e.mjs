// The front page: who are you, and what do you do here (ways.js). Every step has to open the page that it names, as that person.
//   node trial/test/ways.e2e.mjs [http://127.0.0.1:8099/]   (serve the repo root first)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8099/', LIB = process.env.SUPABASE_JS || '';
const fails = [], ok = (label, cond, more = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${label}${cond ? '' : ` [${more}]`}`); if (!cond) fails.push(label); };
const browser = await chromium.launch();
async function open(url, size = [1280, 800]) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, reducedMotion: 'reduce' }), page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  if (LIB) await ctx.route(/supabase-js/, r => r.fulfill({ contentType: 'text/javascript', path: LIB }));
  await ctx.route(/\.supabase\.co\//, r => r.abort());
  await page.goto(url); return { page, errors, done: () => ctx.close() };
}
const front = await open(BASE + 'index.html'), p = front.page; await p.waitForSelector('#ways [role=tab]');
const ways = {};
for (const k of ['company', 'expert', 'student', 'organiser']) {
  await p.click(`#ways [data-way=${k}]`);
  ways[k] = await p.$$eval('#ways-panel a', l => l.map(a => a.href));
  ok(`${k}: one whole way behind one button, the parts have no numbers`, await p.locator('.ways-whole a').count() === 1 && await p.locator('.ways-parts a').count() >= 2 && await p.locator('.ways-parts li').count() === 0);
  ok(`${k}: its steps are shown, and only this one is chosen`, await p.locator('#ways-panel li').count() >= 4 && await p.locator('#ways [aria-selected=true]').count() === 1);
}
await p.evaluate(() => scrollTo(0, 0)); ok('the first screen starts the whole way', (await p.getAttribute('.lp-go a', 'href')) === 'take/'); await p.click('#lp-roles');
ok('and leads to the roles', await p.locator('#way-student').evaluate(e => { const r = e.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }));
await p.click('#way-student'); await p.keyboard.press('ArrowRight'); ok('the arrow keys move between the ways', await p.getAttribute('#way-organiser', 'aria-selected') === 'true');
await p.click('#top-signin'); ok('Sign in leads to the card', await p.locator('#signin-google').evaluate(e => { const r = e.getBoundingClientRect(); return r.top > 0 && r.bottom < innerHeight; }));
await p.click('#ways-panel p button'); ok('the other sides are one press away', await p.locator('dialog.tr-dlg [data-kind]').count() === 7);
ok('no page errors', !front.errors.length, front.errors.join()); await front.done();
const small = await open(BASE + 'index.html', [375, 740]); await small.page.waitForSelector('#ways [role=tab]'); ok('a phone: nothing is wider than the screen', await small.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await small.done();

const jobs = Object.entries(ways).flatMap(([k, urls]) => urls.map(u => [k, u]));
const one = async ([k, u]) => {
  const v = await open(u), name = `${k}: ${u.replace(BASE, '')}`, view = new URL(u).hash.slice(1), trial = u.includes('?trial=');
  if (trial) await v.page.waitForFunction(() => document.querySelector('.tr-bar') && document.body.dataset.view && document.body.dataset.view !== 'signin' && !document.documentElement.classList.contains('starting'), null, { timeout: 20000 }).catch(() => {});
  const at = await v.page.evaluate(() => ({ view: document.body.dataset.view, tag: document.querySelector('.tr-tag')?.innerText || '', nav: !!document.querySelector('.ib-bar nav [aria-current=page]') }));
  ok(name, trial ? at.tag.toLowerCase().includes(k) && (!view || at.view === view) : at.nav, JSON.stringify(at)); await v.done();
};
while (jobs.length) await Promise.all(jobs.splice(0, 4).map(one));
// the logo leads to the first page of the side you are on, and never changes your role
const HOMES = { company: ['challenges', 'client'], student: ['discover', 'student'], organiser: ['studio-plan', 'client'], expert: ['bridge-inbox', 'expert'], partner: ['bridge-inbox', 'partner'], mentor: ['mentor', 'mentor'], admin: ['bridge-admin', 'admin'] };
// a hall with a bad network: nothing but this site answers, and no copy of the library is put in its place
async function alone([k, [view, role]]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(String(e)));
  await ctx.route(u => u.origin !== new URL(BASE).origin, r => r.abort());
  await page.goto(`${BASE}index.html?trial=${k}`); await page.waitForSelector('.tr-bar', { timeout: 20000 }).catch(() => {}); await page.waitForFunction(v => document.body.dataset.view === v, view, { timeout: 15000 }).catch(() => {});
  await page.evaluate(h => { location.hash = h; }, ['expert', 'partner'].includes(k) ? 'my-agent' : 'discover'); await page.waitForTimeout(600);
  await page.click('#brand'); await page.waitForTimeout(500);
  const at = await page.evaluate(() => [document.body.dataset.view, role]);
  ok(`${k}: opens without any other website, and the logo leads home`, at[0] === view && at[1] === role && !errors.length, [...at, ...errors].join()); await ctx.close();
}
const sides = Object.entries(HOMES); while (sides.length) await Promise.all(sides.splice(0, 4).map(alone));
// the pages outside the site have one menu, in one order
const menus = await Promise.all(['take/', 'agents/', 'phone/', 'agents/talk/', 'agents/steal/', 'agents/trust.html'].map(async f => { const v = await open(BASE + f); const m = await v.page.$$eval('.ib-whole a,.ib-parts a,.ib-safe a', l => l.map(a => a.textContent + ' ' + a.href)); await v.done(); return m.join('\n'); }));
ok('one menu on every page', new Set(menus).size === 1 && menus[0].split('\n').length === 6, menus.join('\n\n'));
await browser.close(); console.log(fails.length ? `${fails.length} failed` : 'all passed'); process.exit(fails.length ? 1 : 0);
