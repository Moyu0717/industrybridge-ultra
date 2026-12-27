// The rules that listen on the screen phone when the free AI has no time.   node phone/test/rules.test.mjs
import { inFigures, understand, withRules } from '../rules.js';
let failed = 0;
const ok = (cond, name, detail = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond || detail === '' ? '' : `  [${String(detail).slice(0, 300)}]`}`); if (!cond) failed++; };
for (const [said, price, time, unit] of [['RM 38,000 in ten weeks', 38000, 10, 'weeks'], ['thirty-eight thousand, three months', 38000, 3, 'months'], ['38k', 38000, 0], ['About forty two thousand five hundred ringgit and twelve weeks', 42500, 12, 'weeks'],
  ['one hundred and twenty thousand', 120000, 0], ['between 30,000 and 45,000 in 8 weeks', 45000, 8, 'weeks'], ['Twelve weeks', 0, 12, 'weeks'], ['1.2 million', 1200000, 0], ['I can do two days a week', 0, 0], ['From February, two days a week', 0, 0], ['tiga puluh', 0, 0], ['a month', 0, 1, 'months']]) {
  const f = understand(said); ok(f.price_rm === price && f.time === time && (!time || f.time_unit === unit), `“${said}”`, JSON.stringify(f));
}
ok(understand('Which company is it?').heard === 'question' && understand('It is not for me').heard === 'declined' && understand('I am interested').heard === 'interested' && understand('From February, two days a week').heard === 'available', 'questions, a no, interest and a date');
ok(inFigures('twenty twenty').split(' ').length === 2 && inFigures('ten weeks') === '10 weeks', 'two numbers stay two numbers', inFigures('twenty twenty'));
let told = 0; const llm = withRules(async req => { if (req.fine) return { json: 'the AI' }; throw new Error('busy'); }, () => told++), req = said => ({ ctx: { agent: 'phone.caller' }, messages: [{ role: 'user', content: 'brief' }, { role: 'assistant', content: 'x' }, { role: 'user', content: said }] });
ok((await llm({ fine: true })).json === 'the AI' && !told, 'the AI answers as long as it can');
ok((await llm(req('RM 5,000'))).json.price_rm === 5000 && (await llm(req('yes'))).json.price_rm === 0 && told === 1, 'the rules take over, and the page hears it once');
ok(await llm({ ctx: { agent: 'phone.brief' } }).then(() => false, e => e.message === 'busy'), 'nobody else is replaced');
console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
