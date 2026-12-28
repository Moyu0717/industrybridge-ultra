// From a photo to a price, in a real browser. No network: the free AI and the expert search are played by this file.
//   node take/test/take.e2e.mjs [http://127.0.0.1:8099/]   (serve the repo root first)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8099/', SHOTS = process.env.SHOTS || '';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'x-ib-model' };
let failed = 0;
const ok = (cond, name, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond || detail === '' ? '' : `  [${String(detail).slice(0, 400)}]`}`); if (!cond) failed++; };
const REAL = { name: 'Azman Real', university: 'Universiti Real', fields: ['Soldering'] }, DEMO = { name: 'Dr. Lim Shu Fen (demo expert)', university: 'Demo Research Lab (fictional)', fields: ['Vision'] };
// the University Agent: its website is played with the files of this repository
const UNI = JSON.parse(fs.readFileSync(new URL('../../agents/links.json', import.meta.url))).networks.industrybridge.university, UNI_AT = UNI.slice(0, UNI.lastIndexOf('/') + 1);
const uniFile = n => fs.readFileSync(new URL('../../peers/university-agent/' + n, import.meta.url), 'utf8'), sri = t => 'sha256-' + createHash('sha256').update(t).digest('base64');
const paper = (title, doi) => ({ title, year: 2024, venue: 'Test Journal', citations: 1, doi, role: 'first author' });
const PEOPLE = [{ name: 'Not Chosen', university: 'Universiti Contoh', state: 'Johor', fitting_papers: 1, papers: [paper('Something near', null)] },
  { name: 'Aminah Contoh', university: 'Universiti Contoh', state: 'Melaka', fitting_papers: 1, papers: [paper('Solder bridges seen by a camera', 'https://doi.org/10.1000/w1')] },
  { name: 'Co Author', university: 'Universiti Contoh', state: 'Melaka', fitting_papers: 1, papers: [paper('Solder bridges seen by a camera', 'https://doi.org/10.1000/w1')] }];
/** From the photo to the ringing phone. gate: what the visitor presses on the card. */
async function toCall(page, gate = '[data-d=decline]') {
  await page.waitForSelector('#ot-gate .ns-consent-actions'); await page.click(`#ot-gate ${gate}`); await page.waitForSelector('.ot-ask .main'); await page.click('.ot-ask .main'); await page.waitForSelector('.hs-yes');
}
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

/** ai(kind, body): what the free AI answers, as an object, or 429. kind: look, write, check, brief, caller, checker, notes. */
async function open({ size = [1366, 820], experts = [REAL, DEMO], ai = () => 429, uni = false, verdict = 'green' } = {}) {
  const page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, reducedMotion: 'reduce' }); page.setDefaultTimeout(12000);
  Object.assign(page, { ai: [], search: [], other: [], errors: [], uni: [], asked: '' });
  page.on('pageerror', e => page.errors.push(String(e)));
  await page.addInitScript(() => localStorage.setItem('ib-phone-sound', 'off'));
  await page.route(u => !['127.0.0.1', 'localhost'].includes(u.hostname), route => {
    const req = route.request(), u = req.url();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const js = b => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: b });
    if (u.startsWith(UNI_AT)) { page.uni.push(u); return uni ? js(uniFile(u.slice(UNI_AT.length).split('?')[0])) : route.abort(); }
    if (uni && /\/ib-(?:trust|research)/.test(u)) {
      const b = JSON.parse(req.postData()), reply = result => js(JSON.stringify({ jsonrpc: '2.0', id: b.id, result })), say = o => reply({ content: [{ type: 'text', text: JSON.stringify(o) }], isError: false });
      if (b.method === 'notifications/initialized') return route.fulfill({ status: 202, headers: cors, body: '' });
      if (b.method === 'initialize') return reply({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'x', version: '1' } });
      if (b.method === 'tools/list') return reply({ tools: [{ name: 'find_researchers', description: 'x', inputSchema: { type: 'object', properties: { query: { type: 'string' } } } }] });
      if (u.includes('research')) return say({ source: 'Crossref', researchers: PEOPLE });
      return say({ verdict, network: 'university_agent', origin: new URL(UNI).origin, reasons: ['Played'], checks: { valid: true }, sri: { network: sri(uniFile('university_agent.network.json')), manifest: sri(uniFile('agent-manifest.json')) } });
    }
    if (/\/ib-(?:trust|research)/.test(u)) return route.fulfill({ status: 500, headers: cors, body: '' });
    if (u.includes('/agent-llm/') && /You connect a factory/.test(req.postData())) {
      const m = JSON.parse(req.postData()).messages, heard = m.some(x => x.role === 'tool'); page.asked ||= m.filter(x => x.role === 'user').map(x => x.content).join(' ');
      const delta = heard ? { content: 'Researchers\n- Aminah Contoh, Universiti Contoh. Paper: Solder bridges seen by a camera (2024).\n- Co Author, Universiti Contoh. Paper: Solder bridges seen by a camera (2024).\n- Made Up, Nowhere. Paper: None.' } : { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'mcp_find_researchers', arguments: '{"query":"solder bridge"}' } }] };
      return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: `data: ${JSON.stringify({ model: 'x', choices: [{ index: 0, delta }] })}\n\ndata: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: heard ? 'stop' : 'tool_calls' }] })}\n\ndata: [DONE]\n\n` });
    }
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
  const page = await open(); await page.click('#ot-sample'); await toCall(page);
  ok(/solder/i.test(await text(page, '.ot-words h2')) && !page.ai.some(x => ['look', 'write', 'check'].includes(x.kind)), 'the sample photo needs no AI: its answers are saved', page.ai.map(x => x.kind).join());
  const experts = await text(page, '#ot-experts');
  ok(/Azman Real/.test(experts) && /Dr. Lim Shu Fen.*Made up, for this demo You play this one/.test(experts) && !/Azman Real[^D]*You play/.test(experts), 'the real person is listed, the made-up one is called', experts);
  ok(/For Dr. Lim Shu Fen/.test(await text(page, '#ot-phone')) && JSON.parse(page.search[0]).params.arguments.query.length < 121, 'the phone rings after the press, and only the title went to the search', page.search[0]);
  await talk(page, 'Yes, speaking', 'Yes, go on', 'thirty-eight thousand in ten weeks', 'Yes, send it');
  const end = await text(page, '#ot-end');
  ok(/^RM 38,000 in about 10 weeks \d:\d\d after the photo/.test(end) && /simple rules understood/.test(end) && /saved ones/.test(end), 'a price, the time it took, and what was saved or understood by rules', end);
  ok(await page.locator('.ot-steps .ok').count() === 6 && !page.other.length && !page.errors.length, 'all six steps are done, nobody else was contacted, no page errors', [...page.other, ...page.errors].join());
  if (SHOTS) await page.screenshot({ path: SHOTS + '/take-end.png' });
  await page.click('.ot-price .yes'); ok(/You accepted/.test(await text(page, '#ot-end')), 'a person has the last word'); 
  const card = await text(page, '.ot-done'); ok(/Project agreed .*Expert Dr. Lim Shu Fen \(demo\) Price RM 38,000 Time About 10 weeks Status Ready to start/.test(card) && /A demo/.test(card), 'a card says what was agreed, and that it is a demo', card);
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('.ot-done .save')]), saved = fs.readFileSync(await file.path(), 'utf8');
  ok(/RM 38,000 in about 10 weeks/.test(saved) && /Azman Real/.test(saved) && /Made up for this demo/.test(saved) && /You accepted/.test(saved) && !/undefined|null/.test(saved), 'the summary can be taken along', saved);
  ok(await page.getAttribute('.ot-done a.main', 'href') === '../index.html?trial=company#challenges', 'and the work goes on in the company workspace');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/take-done.png' });
  await page.click('.ot-done .again'); ok(await page.isVisible('#ot-start') && /Nobody is calling/.test(await text(page, '#ot-phone')), 'another photo starts clean'); await page.close();
}, async () => { // a photo of the visitor's own, with a working AI, on a phone
  let callers = 0; const page = await open({ size: [375, 780], experts: [REAL], ai: kind => ({ look: { usable: true, why_not: '', seen: ['A pump', 'Water under it <img src=x onerror=window.bad=1>'], unsure: [], private_things: false }, write: { title: 'A pump leaks', sentences: ['Water stands under the pump.', 'It belongs to Bigfoot.'], questions: ['Since when?'] },
    check: { wrong: [{ n: 2, why: 'not in the photo' }] }, brief: { spoken: 'A pump in a factory leaks, and water stands on the floor under it all day.' }, checker: { said_price: true, agreed: true }, notes: { note: 'They can start soon.' },
    caller: { heard: callers++ ? 'goodbye' : 'price', from_brief: '', say: '', price_rm: 5000, time: 2, time_unit: 'weeks', available: '', question: '', reason: '' } })[kind] });
  await page.fill('#ot-hint', 'The floor is wet'); await page.setInputFiles('#ot-file', { name: 'x.jpg', mimeType: 'image/jpeg', buffer: fs.readFileSync(new URL('../../art/sample-board.jpg', import.meta.url)) }); await toCall(page);
  const words = await text(page, '.ot-words');
  ok(/A pump leaks Water stands under the pump\./.test(words) && !/Bigfoot/.test(words) && !await page.evaluate(() => window.bad), 'an own photo: the draft without the line that the Checker struck out, and as plain text', words);
  ok(page.ai.filter(x => /image_url/.test(x.body)).map(x => x.kind).join() === 'look,check' && page.ai[0].body.length < 130000 && page.ai[0].body.includes('The floor is wet'), 'the photo goes to the Looker and the Checker, made smaller', page.ai.map(x => x.kind).join());
  ok(/Dr. Aina Rahman.*Made up/.test(await text(page, '#ot-experts')) && !/For Azman/.test(await text(page, '#ot-phone')), 'only real people were found: a made-up stand-in takes the call', await text(page, '#ot-experts'));
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'a phone: nothing is wider than the screen'); if (SHOTS) await page.screenshot({ path: SHOTS + '/take-phone.png' });
  await talk(page, 'Yes, speaking', 'Yes', 'RM 5,000 in two weeks', 'Yes'); const end = await text(page, '#ot-end');
  ok(/^RM 5,000 in about 2 weeks/.test(end) && !/rules|saved/.test(end), 'the AI understood the price, so nothing is said about rules', end); ok(!page.errors.length, 'no page errors', page.errors.join()); await page.close();
}, async () => { // over the bridge: what goes, who is found, and nobody is called before a press
  const page = await open({ uni: true }); await page.click('#ot-sample'); await page.waitForSelector('#ot-gate [data-d=allow]');
  ok(!page.uni.length && !page.asked && /Ask the University Agent/.test(await text(page, '#ot-gate')), 'the University Agent waits outside: nothing was asked of its website', page.uni.join());
  const line = await page.inputValue('#ot-gate [data-key=problem]'); ok(await page.evaluate(() => { const i = document.querySelector('#ot-gate [data-key=problem]'); return i.scrollWidth <= i.clientWidth && i.scrollHeight <= i.clientHeight; }), 'the card shows all of the line that goes', line);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/take-gate.png' });
  await page.click('#ot-gate [data-d=allow]'); await page.waitForSelector('.ot-ask .main'); const who = await text(page, '#ot-experts');
  ok(page.asked.includes(line) && !/final test/i.test(page.asked) && page.uni.length > 0, 'the title crossed the bridge, the rest of the problem did not', page.asked);
  ok(/Aminah Contoh Solder bridges seen by a camera \(2024\) Universiti Contoh, Melaka/.test(who) && !/Made Up|Not Chosen|Co Author|Azman/.test(who), 'only people that the search returned, each with an own paper', who);
  ok(await page.getAttribute('#ot-experts a', 'href') === 'https://doi.org/10.1000/w1' && /Nobody contacts the authors/.test(who), 'the paper can be opened');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/take-experts.png' });
  ok(/Nobody is calling/.test(await text(page, '#ot-phone')) && !page.ai.some(x => x.kind === 'brief'), 'nobody is called before the visitor says so');
  await page.click('.ot-ask button:not(.main)'); await page.waitForSelector('.ot-price'); ok(/^Nobody was called/.test(await text(page, '#ot-end')) && !page.errors.length, 'and no is an answer', page.errors.join() || await text(page, '#ot-end')); await page.close();
}, async () => { // the trust check says red, and the visitor says no
  const red = await open({ uni: true, verdict: 'red' }); await red.click('#ot-sample'); await red.waitForSelector('.ot-ask .main');
  ok(!red.uni.length && !red.asked && /could not be checked/.test(await text(red, '#ot-experts')) && /Azman Real/.test(await text(red, '#ot-experts')), 'a red card: nothing is sent, and our own list goes on', await text(red, '#ot-experts')); await red.close();
  const no = await open({ uni: true, size: [375, 780] }); await no.click('#ot-sample'); await no.waitForSelector('#ot-gate [data-d=allow]'); ok(await no.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the card fits on a phone');
  await no.click('#ot-gate [data-d=decline]'); await no.waitForSelector('.ot-ask .main'); ok(!no.uni.length && !no.asked && /kept the University Agent outside/.test(await text(no, '#ot-experts')), 'a no: nothing was sent', await text(no, '#ot-experts')); await no.close();
}, async () => { // the expert is away and knows somebody, with no AI left
  const page = await open(); await page.click('#ot-sample'); await toCall(page);
  await talk(page, 'Yes, speaking', 'Yes, go on', "Actually, I'm overseas next week. But my colleague specialises in PCB inspection.", 'Sure', 'About RM 800 for a session', 'Yes, please');
  const end = await text(page, '#ot-end');
  ok(/will introduce a colleague who works on PCB inspection/.test(end) && /about RM 800 per session\. An estimate, not an offer/.test(end) && await page.locator('.ot-steps .ok').count() === 6, 'a colleague is introduced, with a rough cost that is no offer', end);
  await page.click('.ot-price .yes'); ok(/You said yes/.test(await text(page, '#ot-end')), 'the company asks for the introduction itself', await text(page, '#ot-end')); await page.close();
}, async () => {
  const page = await open({ experts: null }); await page.click('#ot-sample'); await toCall(page);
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
