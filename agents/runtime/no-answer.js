// IndustryBridge addition: the answer when the only helper for a question never came in.
// A visitor may keep a partner outside or turn it off, and a failed check keeps it out as well. If no other agent
// worked on the question and nothing was searched, there is no fact to report, and a model left alone with the
// question fills the gap with names it remembers. So this answer is written by code, not by a model.
const TEXT = {
  en: {
    visitor: (l) => `You kept ${l} outside, so nothing was sent to it and I have no answer to this question. Ask it again if you want to let ${l} in.`,
    off: (l) => `${l} is turned off, so I have no answer to this question. Turn it on and ask again if you want its help.`,
    closed: (l) => `${l} could not come in, because its check did not pass. Nothing was sent to it, so I have no answer to this question.`,
  },
  ms: {
    visitor: (l) => `Anda memilih untuk tidak membenarkan ${l} masuk, jadi tiada apa-apa dihantar kepadanya dan saya tiada jawapan untuk soalan ini. Tanya sekali lagi jika anda mahu membenarkannya.`,
    off: (l) => `${l} dimatikan, jadi saya tiada jawapan untuk soalan ini. Hidupkannya dan tanya sekali lagi jika anda perlukan bantuannya.`,
    closed: (l) => `${l} tidak dapat masuk kerana semakannya tidak lulus. Tiada apa-apa dihantar kepadanya, jadi saya tiada jawapan untuk soalan ini.`,
  },
  zh: {
    visitor: (l) => `你没有让 ${l} 进来，所以没有发任何东西给它，这个问题我也没有答案。想让它帮忙的话，再问一次并让它进来就可以。`,
    off: (l) => `${l} 已经关掉了，所以这个问题我没有答案。需要它帮忙的话，把它打开再问一次。`,
    closed: (l) => `${l} 没有通过检查，不能进来。没有发任何东西给它，所以这个问题我没有答案。`,
  },
};
const MALAY = /\b(?:saya|kami|kita|siapa|siapakah|apa|apakah|yang|untuk|boleh|dengan|cari|carikan|tolong|bagaimana|di mana)\b/gi;

export function languageOf(question) {
  const q = String(question ?? "");
  if (/[\u3400-\u9fff]/.test(q)) return "zh";
  return (q.match(MALAY) || []).length >= 2 ? "ms" : "en";
}

/** Remembers why a partner did not take part: "visitor" (kept outside), "off" (turned off) or "closed" (failed check). */
export function stayedOut(composition, label, why) {
  if (composition) (composition.stayedOut ||= []).push({ label, why });
}

/** The answer to give, or null when somebody did work on the question and the model's own answer stands. */
export function noAnswer(question, composition) {
  const out = composition?.stayedOut || [];
  if (!out.length || composition.agentCalls > 1 || composition.searches?.size) return null;
  const text = TEXT[languageOf(question)], seen = new Set();
  return out.filter((o) => !seen.has(o.label) && seen.add(o.label)).map((o) => text[o.why](o.label)).join("\n\n");
}
