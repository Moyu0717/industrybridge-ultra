/* IndustryBridge · when the free AI has no time during a call on the screen, simple rules understand the plain answers: a price,
 * a time, a yes or no, a question. The rules of the call stay the ones of the server (_shared/ask_call.ts): every price is
 * read back and needs a yes.
 *
 *   createLine({ ..., llm: withRules(publicLlm(net), () => phone.note('...')) })     // the second argument is called once
 */
const ONES = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
/** "thirty-eight thousand five hundred" and "38k" as figures: "38500", "38000". */
export function inFigures(text) {
  const out = []; let n = 0, all = 0, open = false;
  const close = () => { if (open) out.push(String(all + n)); n = all = 0; open = false; };
  for (const w of String(text).toLowerCase().replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/(\d)\s*k\b/g, '$1 thousand').match(/\d+(?:\.\d+)?|[\p{L}']+|[^\s\p{L}\d]/gu) || []) {
    if (w === '-' && open) continue;
    if (/^\d/.test(w)) { if (open) close(); n = Number(w); open = true; }
    else if (Object.hasOwn(TENS, w)) { if (open && n % 100) close(); n += TENS[w]; open = true; }
    else if (Object.hasOwn(ONES, w) && !(w === 'a' && open)) { if (open && (n % 10 || n % 100 === 10)) close(); n += ONES[w]; open = true; }
    else if (/^(?:hundred|ratus)$/.test(w) && open) n *= 100;
    else if (/^(?:thousand|grand|ribu)$/.test(w) && open) { all += n * 1000; n = 0; }
    else if (/^(?:million|juta)$/.test(w) && open) { all += n * 1e6; n = 0; }
    else if (w === 'and' && open && (all || n >= 100)) continue;
    else { close(); out.push(w); }
  }
  close();
  return out.join(' ');
}
/** The form that the AI model would fill in (turnSchema in ask_call.ts), for the last thing somebody said. */
export function understand(said) {
  const s = inFigures(said), form = { heard: 'other', from_brief: '', say: '', price_rm: 0, time: 0, time_unit: 'weeks', available: '', question: '', reason: '' };
  const time = /(\d+(?:\.\d+)?) (day|week|month|year)s?\b(?! (?:a|per|every|each) )/.exec(s.replace(/\b(\d+) (day|hour|time)s? (?:a|1|per|every|each) (?:week|month)\b/g, ' '));
  if (time) { form.time = Number(time[1]); form.time_unit = time[2] + 's'; }
  const amounts = [...s.replace(time?.[0] ?? '\0', ' ').matchAll(/\d+(?:\.\d+)?/g)].map(m => Number(m[0])).filter(n => n >= 100);
  if (amounts.length) form.price_rm = Math.max(...amounts);
  if (form.price_rm || form.time) form.heard = 'price';
  else if (/\?|^(?:what|which|who|how|when|where|why|do|does|is|are|can|could)\b/i.test(said.trim())) { form.heard = 'question'; form.question = said.trim(); form.say = 'I will pass that question on to the company. Would you like to tell me your price?'; }
  else if (/\b(?:not interested|not for me|no thanks|cannot do|can't do)\b/i.test(said)) form.heard = 'declined';
  else if (/\binterested\b/i.test(said)) form.heard = 'interested';
  else if (/\b(?:from|starting|after|before) (?:january|february|march|april|may|june|july|august|september|october|november|december|next|monday)\b/i.test(said)) { form.heard = 'available'; form.available = said.trim(); form.say = 'Thank you, I wrote that down. What would your price be?'; }
  return form;
}
export function withRules(llm, onRules = () => {}) {
  let told = false;
  return async req => {
    try { return await llm(req); } catch (e) {
      if (req.ctx?.agent !== 'phone.caller') throw e;       // the others have a plain text of their own for this
      const said = req.messages.findLast(m => m.role === 'user')?.content || '';
      if (!told) { told = true; onRules(); }
      return { text: '', json: understand(said), provider: 'rules', model: 'simple rules', fallback: true, attempts: [] };
    }
  };
}
