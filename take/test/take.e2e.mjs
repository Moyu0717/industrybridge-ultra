// From a photo to a price, in a real browser. No network: the free AI and the expert search are played by this file.
//   node take/test/take.e2e.mjs [http://127.0.0.1:8099/]   (serve the repo root first)
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8099/', SHOTS = process.env.SHOTS || '';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'x-ib-model' };
let failed = 0;
const ok = (cond, name, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond || detail === '' ? '' : `  [${String(detail).slice(0, 400)}]`}`); if (!cond) failed++; };
const REAL = { name: 'Azman Real', university: 'Universiti Real', fields: ['Soldering'] }, DEMO = { name: 'Dr. Lim Shu Fen (demo expert)', university: 'Demo Research Lab (fictional)', fields: ['Vision'] };
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

/** ai(kind, body): what the free AI answers, as an object, or 429. kind: look, write, check, brief, caller, checker, notes. */
async function open({ size = [1366, 820], experts = [REAL, DEMO], ai = () => 429 } = {}) {
  const page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, reducedMotion: 'reduce' }); page.setDefaultTimeout(12000);
  Object.assign(page, { ai: [], search: [], other: [], errors: [] });
  page.on('pageerror', e => page.errors.push(String(e)));
  await page.addInitScript(() => localStorage.setItem('ib-phone-sound', 'off'));
  await page.route(u => !['127.0.0.1', 'localhost'].includes(u.hostname), route => {
    const req = route.request(), u = req.url();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (u.includes('/agent-llm/')) {
      const body = req.postData(), kind = /You look at one photo/.test(body) ? 'look' : /write the first draft/.test(body) ? 'write' : /compare a draft/.test(body) ? 'check' : /You are the Brief writer/.test(body) ? 'brief' : /You are the Caller/.test(body) ? 'caller' : /You are the Checker/.test(body) ? 'checker' : 'notes';
      page.ai.push({ kind, body }); const out = ai(kind, body);
      return typeof out === 'number' ? route.fulfill({ status: out, headers: { ...cors, 'content-type': 'application/json' }, body: '{"error":{"message":"used up"}}' })
        : route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ model: 'stand-in', choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify(out) }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1 } }) });
    }
    if (u.includes('/ib-match')) { page.search.push(req.postData()); return experts ? route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [], structuredContent: { result: experts } } }) }) : route.fulfill({ status: 500, headers: cors, body: '' }); }
    page.other.push(u); return route.abort();
  });
  await page.goto(BASE + 'take/'); await page.waitForSelector('.ot[data-ready=yes]'); return page;
}
const text = async (page, sel) => (await page.innerText(sel)).replace(/\s+/g, ' ');
async function talk(page, ...lines) {
  await page.click('.hs-yes'); await page.waitForSelector('.hs-log .is-ai');
  for (const l of lines) { const n = await page.locator('.hs-log .is-ai').count(); await page.fill('.hs-say input', l); await page.keyboard.press('Enter'); await page.waitForFunction(k => document.querySelectorAll('.hs-log .is-ai').length > k && !document.querySelector('.hs-log .is-wait'), n); }
  if (await page.locator('.hs-off').count()) await page.click('.hs-off');
  await page.waitForSelector('.ot-price', { timeout: 30000 });
}

const scenes = [async () => { // the sample, with the free AI used up
  const page = await open(); await page.click('#ot-sample'); await page.waitForSelector('.hs-yes');
  ok(/solder/i.test(await text(page, '.ot-words h2')) && !page.ai.some(x => ['look', 'write', 'check'].includes(x.kind)), 'the sample photo needs no AI: its answers are saved', page.ai.map(x => x.kind).join());
  const experts = await text(page, '#ot-experts');
  ok(/Azman Real/.test(experts) && /Dr. Lim Shu Fen.*Made up, for this demo You play this one/.test(experts) && !/Azman Real[^D]*You play/.test(experts), 'the real person is listed, the made-up one is called', experts);
  ok(/For Dr. Lim Shu Fen/.test(await text(page, '#ot-phone')) && JSON.parse(page.search[0]).params.arguments.query.length < 121, 'the phone rings by itself, and only the title went to the search', page.search[0]);
  await talk(page, 'Yes, speaking', 'Yes, go on', 'thirty-eight thousand in ten weeks', 'Yes, send it');
  const end = await text(page, '#ot-end');
  ok(/^RM 38,000 in about 10 weeks \d:\d\d after the photo/.test(end) && /simple rules understood/.test(end) && /saved ones/.test(end), 'a price, the time it took, and what was saved or understood by rules', end);
  ok(await page.locator('.ot-steps .ok').count() === 5 && !page.other.length && !page.errors.length, 'all five steps are done, nobody else was contacted, no page errors', [...page.other, ...page.errors].join());
  if (SHOTS) await page.screenshot({ path: SHOTS + '/take-end.png' });
  await page.click('.ot-price .yes'); ok(/You accepted/.test(await text(page, '#ot-end')), 'a person has the last word'); await page.click('.ot-price .main'); ok(await page.isVisible('#ot-start') && /Nobody is calling/.test(await text(page, '#ot-phone')), 'another photo starts clean'); await page.close();
}, async () => { // a photo of the visitor's own, with a working AI, on a phone
  let callers = 0; const page = await open({ size: [375, 780], experts: [REAL], ai: kind => ({ look: { usable: true, why_not: '', seen: ['A pump', 'Water under it <img src=x onerror=window.bad=1>'], unsure: [], private_things: false }, write: { title: 'A pump leaks', sentences: ['Water stands under the pump.', 'It belongs to Bigfoot.'], questions: ['Since when?'] },
    check: { wrong: [{ n: 2, why: 'not in the photo' }] }, brief: { spoken: 'A pump in a factory leaks, and water stands on the floor under it all day.' }, checker: { said_price: true, agreed: true }, notes: { note: 'They can start soon.' },
    caller: { heard: callers++ ? 'goodbye' : 'price', from_brief: '', say: '', price_rm: 5000, time: 2, time_unit: 'weeks', available: '', question: '', reason: '' } })[kind] });
  await page.fill('#ot-hint', 'The floor is wet'); await page.setInputFiles('#ot-file', { name: 'x.jpg', mimeType: 'image/jpeg', buffer: fs.readFileSync(new URL('../../art/sample-board.jpg', import.meta.url)) }); await page.waitForSelector('.hs-yes');
  const words = await text(page, '.ot-words');
  ok(/A pump leaks Water stands under the pump\./.test(words) && !/Bigfoot/.test(words) && !await page.evaluate(() => window.bad), 'an own photo: the draft without the line that the Checker struck out, and as plain text', words);
  ok(page.ai.filter(x => /image_url/.test(x.body)).map(x => x.kind).join() === 'look,check' && page.ai[0].body.length < 130000 && page.ai[0].body.includes('The floor is wet'), 'the photo goes to the Looker and the Checker, made smaller', page.ai.map(x => x.kind).join());
  ok(/Dr. Aina Rahman.*Made up/.test(await text(page, '#ot-experts')) && !/For Azman/.test(await text(page, '#ot-phone')), 'only real people were found: a made-up stand-in takes the call', await text(page, '#ot-experts'));
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'a phone: nothing is wider than the screen'); if (SHOTS) await page.screenshot({ path: SHOTS + '/take-phone.png' });
  await talk(page, 'Yes, speaking', 'Yes', 'RM 5,000 in two weeks', 'Yes'); const end = await text(page, '#ot-end');
  ok(/^RM 5,000 in about 2 weeks/.test(end) && !/rules|saved/.test(end), 'the AI understood the price, so nothing is said about rules', end); ok(!page.errors.length, 'no page errors', page.errors.join()); await page.close();
}, async () => { // the expert is away and knows somebody, with no AI left
  const page = await open(); await page.click('#ot-sample'); await page.waitForSelector('.hs-yes');
  await talk(page, 'Yes, speaking', 'Yes, go on', "Actually, I'm overseas next week. But my colleague specialises in PCB inspection.", 'Sure', 'About RM 800 for a session', 'Yes, please');
  const end = await text(page, '#ot-end');
  ok(/will introduce a colleague who works on PCB inspection/.test(end) && /about RM 800 per session\. An estimate, not an offer/.test(end) && await page.locator('.ot-steps .ok').count() === 5, 'a colleague is introduced, with a rough cost that is no offer', end);
  await page.click('.ot-price .yes'); ok(/You said yes/.test(await text(page, '#ot-end')), 'the company asks for the introduction itself', await text(page, '#ot-end')); await page.close();
}, async () => {
  const page = await open({ experts: null }); await page.click('#ot-sample'); await page.waitForSelector('.hs-no');
  ok(/did not answer, so a made-up expert/.test(await text(page, '#ot-experts')), 'the search is down: it says so and goes on'); await page.click('.hs-no'); await page.waitForSelector('.ot-price', { timeout: 30000 });
  ok(/^Nobody picked up|^The call/.test(await text(page, '#ot-end')) && !await page.locator('.ot-steps .on').count(), 'declined: no price, and no step stays open', await text(page, '#ot-end')); await page.close();
}, async () => {
  const page = await open(); await page.setInputFiles('#ot-file', { name: 'x.jpg', mimeType: 'image/jpeg', buffer: fs.readFileSync(new URL('../../art/sample-board.jpg', import.meta.url)) }); await page.waitForSelector('.ot-price');
  ok(/It stopped here.*used up for today/.test(await text(page, '#ot-end')) && !page.search.length, 'an own photo with no AI left: said in words, and nobody is called', await text(page, '#ot-end')); await page.click('.ot-price button');
  await page.setInputFiles('#ot-file', { name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no picture') }); ok(await page.waitForSelector('.ot-note.bad').then(async n => /cannot be opened/.test(await n.innerText()), () => false), 'a broken file is said in words'); await page.close();
}];
while (scenes.length) await Promise.all(scenes.splice(0, 2).map(s => s().catch(e => ok(false, 'the scenario runs to its end', e.message))));
await browser.close();
console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
