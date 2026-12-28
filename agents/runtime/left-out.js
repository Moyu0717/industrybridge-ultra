// IndustryBridge addition: the helpers found people and the last model did not pass them on.
// The free models change under load. The weakest one sometimes gets a full shortlist and answers with one sentence. The
// names are the reason somebody asks, so code looks for them: a list whose names are (almost) all missing from the
// answer is put under it, in the helper's own words. An answer that names them is never changed.
const HEADS = { matchmaker: "Companies and experts", research_liaison: "From the University Agent (demo)" };
const flat = (s) => String(s ?? "").normalize("NFKC").toLowerCase().replace(/[‐‑–—]/g, "-").replace(/\s+/g, " ");

/** The names that lead the lines of a list or the rows of a table. */
export function namesIn(text) {
  const names = [];
  for (const line of String(text ?? "").split("\n")) {
    const m = /^\s*(?:[-*•]\s+|\d{1,2}[.)]\s+|\|\s*(?:\d{1,2}\s*\|)?)\s*(.+)$/.exec(line);
    const name = m?.[1].replace(/[*_]/g, "").split(/\s*(?:[|,(:，：（。；]|\s[–—-]\s)/)[0].trim();
    if (name && /^\p{Lu}[^\s]*(?:\s+[^\s]+){1,7}$/u.test(name) && name.split(/\s+/).filter((w) => /^\p{Lu}/u.test(w)).length > 1 && !/^(?:first test|fit score|whether they|name\b|rank\b)/i.test(name)) names.push(name);
  }
  return [...new Set(names)];
}
/** "(EX001)" behind a name is our own code for it and means nothing to a visitor. */
export const withoutCodes = (text) => String(text ?? "").replace(/\s*[([](?:EX|DP|PT)\d{2,4}[)\]]/g, "").replace(/\((?:EX|DP|PT)\d{2,4},\s*/g, "(")
  .replace(/\s*\([^()\n]*(?:never (?:the |a )?codes?|from the matching tool)[^()\n]*\)/gi, ""); // a small model copies our instructions into its headings
/** `results`: the trace's agent_result events of this question. Returns the answer, with the lists that it left out. */
export function withLeftOut(answer, results) {
  const said = flat(answer), missing = [];
  for (const [agent, head] of Object.entries(HEADS)) {
    const text = results.filter((e) => e.agent === agent).at(-1)?.text, names = namesIn(text);
    if (names.length && names.filter((n) => said.includes(flat(n))).length * 4 < names.length) missing.push(`**${head}**\n\n${text.trim()}`);
  }
  return missing.length ? [String(answer).trim(), ...missing].join("\n\n") : answer;
}
