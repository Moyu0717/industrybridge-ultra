// found.js — IndustryBridge addition: what a search on a visitor pass really returned, kept in the trace.
//
// The cards under an answer (../proof.js) are made from this and not from the answer of an AI model, so a model cannot
// add a paper or a link to them. The text comes from public records: it is cut to size, and only a DOI becomes a link.
const text = (v, n) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");
const whole = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : null);
export const doiLink = (v) => (typeof v === "string" && /^https:\/\/doi\.org\/10\.\d{4,9}\/[^\s"'<>\\]{1,180}$/.test(v) ? v : "");

/** The researchers in the result of find_researchers, or [] for any other search or a result that is not one. */
export function foundItems(tool, resultText) {
  if (tool !== "find_researchers") return [];
  let data; try { data = JSON.parse(resultText); } catch { return []; }
  const source = text(data?.source, 20);
  return (Array.isArray(data?.researchers) ? data.researchers : []).slice(0, 8).map((r) => ({
    name: text(r?.name, 80), university: text(r?.university, 90), state: text(r?.state, 30), count: whole(r?.fitting_papers) || 0, source,
    papers: (Array.isArray(r?.papers) ? r.papers : []).slice(0, 2).map((p) => ({ title: text(p?.title, 220), year: whole(p?.year), venue: text(p?.venue, 90), role: text(p?.role, 20), doi: doiLink(p?.doi) })).filter((p) => p.title),
  })).filter((r) => r.name && r.university && r.papers.length);
}
