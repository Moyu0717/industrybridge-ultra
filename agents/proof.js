// proof.js · the cards under an answer: who was named, and the papers that say so.
//
//   const people = peopleIn(events, answer);        // those the search really returned AND the answer names
//   if (people.length) list.append(proofCards(people));
//
// Everything on a card comes from the search result in the trace (runtime/found.js). A name that an AI model made up has
// no card. What nobody has asked yet, free time and price, is said to be open.
import { doiLink } from "./runtime/found.js";

const flat = (s) => ` ${String(s ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** The people of this run's searches whose full name is in the answer, in the order in which the answer names them. */
export function peopleIn(events, answer) {
  const said = flat(answer), all = new Map();
  for (const e of events) if (e.kind === "found") for (const p of e.items || []) { const k = flat(p.name); if (k.trim() && !all.has(k)) all.set(k, p); }
  return [...all].map(([k, p]) => ({ p, at: said.indexOf(k) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at).map((x) => x.p);
}

export function proofCards(people, doc = document) {
  const make = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const box = make("section", "ib-proof"); box.setAttribute("aria-label", "Papers of the researchers in this answer");
  box.append(make("h3", "", "Check them yourself"));
  const row = make("div", "ib-proof-cards");
  for (const p of people) {
    const card = make("article", "ib-proof-card"), list = make("ul");
    card.append(make("h4", "", p.name), make("p", "ib-proof-at", [p.university, p.state].filter(Boolean).join(", ")));
    for (const w of p.papers) {
      const li = make("li"), link = doiLink(w.doi), title = make(link ? "a" : "span", "", w.title);
      if (link) { title.href = link; title.target = "_blank"; title.rel = "noopener noreferrer"; }
      li.append(title, make("small", "", [w.year, w.role].filter(Boolean).join(", "))); list.append(li);
    }
    const open = make("dl");
    open.append(make("dt", "", "Has time?"), make("dd", "", "Not asked yet"), make("dt", "", "Price"), make("dd", "", "They decide"));
    card.append(list, open); row.append(card);
  }
  box.append(row, make("p", "ib-proof-from", `From ${[...new Set(people.map((p) => p.source).filter(Boolean))].join(" and ") || "public records"}, public records of papers. A researcher without a card here was not found in them. Two people can share a name, so open the paper first. Nobody was contacted.`));
  return box;
}
