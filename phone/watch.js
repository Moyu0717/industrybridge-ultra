/* IndustryBridge · the agents of a phone call on the agent panel (agents/run-watch.js). */
import { runPanel } from '../agents/run-watch.js';
export { follow } from '../agents/run-watch.js';

const CAST = {
  phone_line: { name: 'Phone line', img: 'dj', site: 'Talks to the caller', about: 'Answers the phone, looks things up and says the answer.', facts: { may: 'Search programs, past hackathons, experts and companies' }, never: 'The caller’s phone number', stop: 'Hang up now' },
  caller: { name: 'Caller', img: 'dj', site: 'Talks on the phone', about: 'Says that it is an AI, asks for the person, answers from the brief and reads every price back.', facts: { may: 'Send a price after a clear yes, write down questions' }, never: 'The company’s name, your budget, the lowest price of the person', stop: 'Hang up now' },
  brief_writer: { name: 'Brief writer', img: 'painter', site: 'Works before the call', about: 'Puts the problem into two or three spoken sentences. Without it the Caller reads the title.', facts: { may: 'Read the brief' }, never: 'The company’s name, the lowest price' },
  checker: { name: 'Checker', img: 'clockbot', site: 'Works before a price is sent', about: 'A second AI reads the last lines again: did the person say this price, and yes? Without it no price is sent.', facts: { may: 'Read the last lines of the call' }, never: 'The brief, the lowest price' },
  note_writer: { name: 'Note writer', img: 'redpanda', site: 'Works after the call', about: 'Writes a short note for the company. Without it the company only gets the facts.', facts: { may: 'Read the call once, then the words are deleted' }, never: 'The lowest price, a phone number' },
};
const ROWS = { phone_in: ['phone_line'], phone_out: ['caller', 'brief_writer', 'checker', 'note_writer'] };

/** kind: phone_in (somebody calls us) or phone_out (we call). onSwitch(agent, off) turns an agent off or on. */
export function callPanel(el, { kind, title = 'Agents on this call', onSwitch, onClose = null, onChange = null }) {
  const p = runPanel(el, { title, agents: ROWS[kind].map(key => ({ key, ...CAST[key] })), onClose, onChange,
    onSwitch: (keys, off) => { for (const k of keys) { p.panel.switched(k, off); onSwitch(k, off); } } });
  p.panel.open(ROWS[kind][0]);
  return p;
}
