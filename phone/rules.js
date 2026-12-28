/* IndustryBridge · when the free AI has no time during a call on the screen, simple rules understand the plain answers: a price,
 * a time, a yes or no, a question. The rules of the call stay the ones of the server (_shared/ask_call.ts): every price is
 * read back and needs a yes.
 *
 *   createLine({ ..., llm: withRules(publicLlm(net), () => phone.note('...')) })     // the second argument is called once
 */
import { inFigures, understand } from './agents.js';
export { inFigures, understand };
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
