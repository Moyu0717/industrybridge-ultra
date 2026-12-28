// IndustryBridge addition: a name in a shortlist is a name that a search returned.
// Seen on the live site: a small model wrote "Abduye Mohammadi Nafchi" for Abdorreza Mohammadi Nafchi, and "Chen Chung
// (legend)" for nobody. A wrong name is worse than a short list. So code compares every name that leads a line under
// Companies, Experts or the University Agent with the names of the searches: a slip gets the right spelling, and a line
// with a name that no search returned goes.
import { namesIn } from "./left-out.js";

const SEARCHES = /(?:^|_)(?:search_experts|search_partners|find_researchers)$/;
const PEOPLE = /compan|partner|expert|researcher|university agent|公司|伙伴|专家|專家|研究人员|研究者|大学|syarikat|rakan|pakar|penyelidik|universiti/i;
const OTHER = /first test|still open|next step|测试|試驗|试验|ujian|langkah/i;
const plain = (s) => String(s ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[‐‑–—-]/g, " ").replace(/[^\p{L}\p{N}. ]/gu, "").replace(/\s+/g, " ").trim();
const base = (s) => String(s ?? "").replace(/\s*\([^)]*\)/g, "").replace(/^(?:(?:ir|ts|dr|prof|assoc|associate|professor|madya|mr|ms|mrs|encik|puan)\.?\s+)+/i, "").trim();
const tokens = (s) => plain(base(s)).split(" ").filter((w) => w && !/^(?:sdn|bhd|berhad|plt|ltd|bin|binti)\.?$/.test(w));

/** Keeps the names of a search result (JSON text). */
export function collectNames(names, tool, resultText) {
  if (!SEARCHES.test(tool)) return names;
  let data; try { data = JSON.parse(resultText); } catch { return names; }
  const walk = (v, depth) => {
    if (depth > 6 || names.size > 300 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    for (const [k, x] of Object.entries(v)) if (/^(?:name|company)$/.test(k) && typeof x === "string") names.add(base(x)); else walk(x, depth + 1);
  };
  walk(data, 0);
  return names;
}
function near(a, b) { // 1 is the same word, 0 has nothing in common
  if (a === b) return 1;
  const short = a.length < b.length ? a : b, long = short === a ? b : a;
  if (/^.\.?$/.test(short)) return long[0] === short[0] ? 0.8 : 0;   // an initial
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return 1 - row[b.length] / long.length;
}
function likeness(a, b) {
  const x = tokens(a), y = tokens(b); if (!x.length || !y.length) return 0;
  const best = (from, to) => from.reduce((sum, w) => sum + Math.max(...to.map((o) => near(w, o))), 0) / from.length;
  return (best(x, y) + best(y, x)) / 2;
}
/** The known name for this one: itself, the one it is a slip of, or "" when no search returned anything like it. */
export function trueName(name, names) {
  const flat = tokens(name).join(" "), has = (long, part) => ` ${long} `.includes(` ${part} `);
  if ([...names].some((n) => { const k = tokens(n).join(" "); return k && flat && (has(flat, k) || has(k, flat)); })) return name;
  const [first, second] = [...names].map((n) => [likeness(name, n), n]).sort((a, b) => b[0] - a[0]);
  return first && first[0] >= 0.68 && (!second || first[0] - second[0] > 0.08) ? first[1] : "";
}
export function trueNames(text, names) {
  if (!names?.size) return text;
  const out = [], slips = new Map(); let inside = false, gone = 0, dropping = false;
  for (const line of String(text ?? "").split("\n")) {
    const lead = namesIn(line)[0];
    if (!lead) {
      if (dropping && /^\s{2,}\S/.test(line)) continue;                 // the rest of a line that went
      dropping = false;
      if (OTHER.test(line)) inside = false;
      else if (line.trim().length < 90 && PEOPLE.test(line) && !/^\s*\|/.test(line)) { inside = true; gone = 0; }
      out.push(line); continue;
    }
    dropping = false;
    const right = inside ? trueName(lead, names) : lead;
    if (!right) { gone++; dropping = true; continue; }
    if (right !== lead) slips.set(lead, right);
    out.push(gone ? line.replace(/^(\s*\|?\s*)(\d{1,2})(?=\s*[|.)])/, (_, a, n) => a + Math.max(1, n - gone)) : line);
  }
  let done = out.join("\n");
  for (const [wrong, right] of slips) done = done.replaceAll(wrong, right);
  return done;
}
