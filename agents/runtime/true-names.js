// IndustryBridge addition: a name in a shortlist is a name that a search returned.
// Seen on the live site: a small model wrote "Abduye Mohammadi Nafchi" for Abdorreza Mohammadi Nafchi, and "Chen Chung
// (legend)" for nobody. A wrong name is worse than a short list. So code compares every name that leads a line under
// Companies, Experts or the University Agent with the names of the searches: a slip gets the right spelling, and a line
// with a name that no search returned goes. The lines of the University Agent also need a paper that the search returned:
// under load a model wrote three papers that do not exist.
import { namesIn } from "./left-out.js";

const PEOPLE = /compan|partner|expert|researcher|university agent|公司|伙伴|专家|專家|研究人员|研究者|大学|syarikat|rakan|pakar|penyelidik|universiti/i;
const OTHER = /first test|still open|next step|测试|試驗|试验|ujian|langkah/i;
const plain = (s) => String(s ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[‐‑–—-]/g, " ").replace(/[^\p{L}\p{N}. ]/gu, "").replace(/\s+/g, " ").trim();
const base = (s) => String(s ?? "").replace(/\s*\([^)]*\)/g, "").replace(/^(?:(?:ir|ts|dr|prof|assoc|associate|professor|madya|mr|ms|mrs|encik|puan)\.?\s+)+/i, "").trim();
const tokens = (s) => plain(base(s)).split(" ").filter((w) => w && !/^(?:sdn|bhd|berhad|plt|ltd|bin|binti)\.?$/.test(w));

/** Keeps the names of a search result (JSON text). */
export function collectNames(names, resultText) {
  let data; try { data = JSON.parse(resultText); } catch { return names; }
  const walk = (v, depth) => {
    if (depth > 6 || names.size > 300 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    for (const [k, x] of Object.entries(v)) if (/^(?:name|company|org|organiser|organizer|host_org|sponsor)$/.test(k) && typeof x === "string") names.add(base(x)); else walk(x, depth + 1);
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
const OWN = /university agent|大学代理|大学智能体|大学\s*agent|ejen universiti/i;
const WORDS = {
  en: { none: "No researcher was found in the public records for this problem.", near: "The closest papers in the public records. Open them to see whether they fit:", paper: "Paper", empty: "The AI named nobody here that our search returned. Please ask again in a minute." },
  ms: { none: "Tiada penyelidik ditemui dalam rekod awam untuk masalah ini.", near: "Kertas kerja yang paling hampir dalam rekod awam. Buka untuk melihat sama ada sesuai:", paper: "Kertas kerja", empty: "AI tidak menamakan sesiapa yang ada dalam carian kami. Sila tanya sekali lagi sebentar nanti." },
  zh: { none: "公开记录里没有找到研究这个问题的人。", near: "公开记录里最接近的论文，合不合适请打开看：", paper: "论文", empty: "AI 在这里写的名字都不在我们的搜索结果里，所以拿掉了。请过一分钟再问一次。" },
};
const letters = (s) => plain(s).replace(/[^\p{L}\p{N}]/gu, "");
const isHead = (line) => /^\s*(?:#{1,6}\s|\*\*[^*]+\*\*:?\s*$)/.test(line);
/** The name that leads a line without a number or a dash: "Li, Somebody; University of X; A paper". */
function bareName(line) {
  const m = /^\s*(?:\*\*)?(\p{Lu}[^;|–—：]{2,60}?)(?:\*\*)?\s*(?:[;|–—]|\s-\s)/u.exec(line), name = m?.[1].replace(/\*/g, "").trim();
  return name && !PEOPLE.test(name) && !OTHER.test(name) && name.split(/\s+/).filter((w) => /^\p{Lu}/u.test(w)).length > 1 ? name : "";
}
/** The lines under "From the University Agent": the model's own line when its name and its paper are both real, else ours. */
function researchers(lines, items, lang) {
  const w = WORDS[lang] || WORDS.en, real = [], names = new Set(items.map((r) => r.name)), rows = lines.some((l) => /^\s*\|/.test(l));
  for (const line of lines) {
    const lead = namesIn(line)[0] || bareName(line), name = lead && trueName(lead, names), r = name && items.find((x) => base(x.name) === base(name) || trueName(lead, new Set([x.name])));
    if (r && !real.some((x) => x.r === r)) real.push({ r, line: !rows && r.papers.some((p) => letters(line).includes(letters(p.title).slice(0, 60))) ? line.replace(lead, name) : "" });
  }
  if (!items.length) return [w.none];
  const pick = real.length ? real : items.slice(0, 3).map((r) => ({ r }));
  return [...(real.length ? [] : [w.near, ""]), ...pick.map(({ r, line }) => line || `- **${r.name}**, ${[r.university, r.state].filter(Boolean).join(", ")}. ${w.paper}: “${r.papers[0].title}”${r.papers[0].year ? ` (${r.papers[0].year})` : ""}.`)];
}
/** `items`: what find_researchers returned for this question, or null when it was not called. */
export function trueNames(text, names, items = null, lang = "en") {
  if (!names) return text;
  const out = [], slips = new Map(), lines = String(text ?? "").split("\n"); let inside = false, gone = 0, kept = 0, dropping = false;
  const flat = [...names].map((n) => tokens(n).join(" ")).filter(Boolean);
  // The rule is "in only with a known name", whatever the line looks like: a row or a point in a shortlist whose first
  // part has none of the names goes, also when a model wrote "(demo partner)" before a name that it made up.
  const known = (line) => { const start = ` ${plain(line.trim().split("|").slice(0, 3).join(" ").slice(0, 90)).replace(/[.]/g, " ").replace(/\s+/g, " ")} `; return flat.some((n) => start.includes(` ${n.replace(/[.]/g, " ").replace(/\s+/g, " ").trim()} `)); };
  const entry = (i) => { const l = lines[i]; if (/^\s*\|/.test(l)) return !/^[\s|:-]+$/.test(l) && !/^[\s|:-]*-{2,}[\s|:-]*$/.test(lines[i + 1] || ""); return /^\s{0,1}(?:[-*•]\s+|\d{1,2}[.)]\s+)/.test(l) && !isHead(l) && !OTHER.test(l); };
  const close = () => { if (inside && gone && !kept) out.push((WORDS[lang] || WORDS.en).empty, ""); };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], lead = namesIn(line)[0] || (inside && !isHead(line) ? bareName(line) : "");
    if (inside && entry(i) && (!lead || !trueName(lead, names)) && !known(line)) { gone++; dropping = true; continue; }
    if (inside && entry(i)) kept++;
    if (!lead || (inside && known(line) && !trueName(lead, names))) {
      if (dropping && /^\s{2,}\S/.test(line)) continue;                 // the rest of a line that went
      dropping = false;
      const head = !/^\s*\|/.test(line) && line.trim().length < 90 && PEOPLE.test(line);
      if (OTHER.test(line)) { close(); inside = false; }
      else if (head) {
        close(); inside = true; gone = 0; kept = 0;
        if (items && OWN.test(line)) {                                   // to the next heading, or to the first test
          let end = i + 1; while (end < lines.length && !isHead(lines[end]) && !OTHER.test(lines[end]) && !/IndustryBridge/.test(lines[end])) end++;
          out.push(line, "", ...researchers(lines.slice(i + 1, end), items, lang), ""); inside = false; i = end - 1; continue;
        }
      }
      out.push(line); continue;
    }
    dropping = false;
    const right = inside ? trueName(lead, names) : lead;
    if (!right) { gone++; dropping = true; continue; }
    if (right !== lead) slips.set(lead, right);
    out.push(gone ? line.replace(/^(\s*\|?\s*)(\d{1,2})(?=\s*[|.)])/, (_, a, n) => a + Math.max(1, n - gone)) : line);
  }
  close();
  let done = out.join("\n");
  for (const [wrong, right] of slips) done = done.replaceAll(wrong, right);
  return done;
}
