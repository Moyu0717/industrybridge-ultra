// IndustryBridge · simple rules for a phone call when no AI model has time: a price, a time, a yes or no, a question, a colleague.
// The rules of the call stay in ask_call.ts: every price is read back and needs a yes. Used by the server and by the phone on the screen.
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
  const s = inFigures(said), form = { heard: 'other', from_brief: '', say: '', price_rm: 0, time: 0, time_unit: 'weeks', available: '', question: '', reason: '', referral_field: '' };
  const time = /(\d+(?:\.\d+)?) (day|week|month|year)s?\b(?! (?:a|per|every|each) )/.exec(s.replace(/\b(\d+) (day|hour|time)s? (?:a|1|per|every|each) (?:week|month)\b/g, ' '));
  if (time) { form.time = Number(time[1]); form.time_unit = time[2] + 's'; }
  const amounts = [...s.replace(time?.[0] ?? '\0', ' ').matchAll(/\d+(?:\.\d+)?/g)].map(m => Number(m[0])).filter(n => n >= 100);
  if (amounts.length) form.price_rm = Math.max(...amounts);
  if (form.price_rm || form.time) form.heard = 'price';
  else if (/\?|^(?:what|which|who|how|when|where|why|do|does|is|are|can|could)\b/i.test(said.trim())) { form.heard = 'question'; form.question = said.trim(); form.say = 'I will pass that question on to the company. Would you like to tell me your price?'; }
  else if (/\b(?:my|a|our|another) (?:colleague|co-?worker|friend|team ?mate|partner|supervisor|student)\b/i.test(said) && /\b(?:but|instead|overseas|away|busy|ask|specialis|specializ|expert|better|works? (?:on|in|with)|can(?:not|'t)?|could|might)/i.test(said)) {
    form.heard = 'referral'; form.referral_field = (/\b(?:speciali[sz]es? in|works? (?:on|in|with)|expert (?:in|on)|knows? (?:about )?)\s+([^.,;!?]{3,60})/i.exec(said) || [])[1]?.trim() || '';
    const away = /\b(?:overseas|away|abroad|travelling|traveling|on leave|busy)\b[^.,;!?]{0,40}/i.exec(said); if (away) form.available = away[0].trim();
  }
  else if (/\b(?:not interested|not for me|no thanks|cannot do|can't do)\b/i.test(said)) form.heard = 'declined';
  else if (/\binterested\b/i.test(said)) form.heard = 'interested';
  else if (/\b(?:from|starting|after|before) (?:january|february|march|april|may|june|july|august|september|october|november|december|next|monday)\b/i.test(said)) { form.heard = 'available'; form.available = said.trim(); form.say = 'Thank you, I wrote that down. What would your price be?'; }
  return form;
}
