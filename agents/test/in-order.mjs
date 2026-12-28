// Is a shortlist good enough to be a saved run? Two lists with a heading each, Companies and Experts, at least two names in
// each, and every list from the highest score down. `text` is the answer as the page shows it. Returns "" or what is wrong.
const HEAD = /^\W*(?:[\w-]+ ){0,2}(compan(?:y|ies)|partners?|experts?)\b[^\d]{0,40}$/i;
const SCORE = /\b(?:score|fit)\s*[^\w\s]{0,2}\s*(\d{2,3})\b|\b(\d{2,3})\s*(?:%|\/\s*100)|[–—-]\s*(\d{2,3})\s*(?:[–—-]|$)/i;

export function whatIsWrong(text) {
  const lists = new Map(); let at = null;
  for (const line of String(text).split("\n").map((l) => l.trim()).filter(Boolean)) {
    const head = HEAD.exec(line), score = SCORE.exec(line);
    if (/^\W*From the University Agent/i.test(line)) at = null;   // no scores there: they are listed by their papers
    else if (head && !score) { at = /expert/i.test(head[1]) ? "Experts" : "Companies"; if (!lists.has(at)) lists.set(at, []); }
    else if (at && score) lists.get(at).push(Number(score[1] || score[2] || score[3]));
  }
  for (const name of ["Companies", "Experts"]) {
    const s = lists.get(name) || [];
    if (s.length < 2) return `${name}: ${s.length} with a score`;
    if (s.length > 2 && new Set(s).size === 1) return `${name}: every score is ${s[0]}`;
    if (s.some((n) => n > 100)) return `${name}: a score above 100: ${s.join(", ")}`;
    if (s.some((n, i) => i && n > s[i - 1])) return `${name} not in the order of the scores: ${s.join(", ")}`;
  }
  if (/\b(?:EX|DP)\d{3}\b/.test(text)) return "codes in the answer";
  if (/contact (?:them|any)/i.test(text)) return "tells the visitor to contact them directly";
  return "";
}
