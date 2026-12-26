// IndustryBridge addition: made-up people and organisations stay marked.
// Our lists hold real public records next to made-up demo entries, and the data says which is which in the name:
// "Demo Research Lab (fictional)", "Dr. Kavitha Subramaniam (demo expert)". A model tends to drop these words when it
// writes a table. So the marks are collected from the search results, and put back where the answer left them out.
const MARK = /^(.{3,90}?)\s*\(((?:demo|fictional)\b[^)]{0,30})\)$/i;
const NAMES = /^(name|company|org|organisation|organization|organiser|host_org|university|faculty|sponsor|sponsors)$/;
const TITLES = /^(?:(?:ir|ts|dr|prof|assoc|associate|professor|madya|mr|ms|mrs|encik|puan)\.?\s+)+/i;

/** Remembers every marked name in a search result (JSON text). Anything else is ignored. */
export function collectMarks(marks, resultText) {
  let data;
  try { data = JSON.parse(resultText); } catch { return marks; }
  const walk = (v, key, depth) => {
    if (depth > 8 || marks.size > 200) return;
    if (typeof v === "string") {
      const m = NAMES.test(key) && MARK.exec(v.trim());
      if (m) marks.set(m[1].trim(), m[2].trim());
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, key, depth + 1));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k, depth + 1);
  };
  walk(data, "", 0);
  return marks;
}

/** Puts "(demo expert)" behind the first mention of a marked name when the answer has the name without any mark. */
export function keepMarks(text, marks) {
  let out = String(text ?? "");
  for (const [name, mark] of [...(marks || [])].sort((a, b) => b[0].length - a[0].length)) {
    const short = name.replace(TITLES, "");
    const words = (short.includes(" ") ? short : name).split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[-‐‑]/g, "[-‐‑]"));
    const found = new RegExp(`(?<![\\p{L}\\p{N}])${words.join("[\\s\\u00a0\\u202f]+")}(?![\\p{L}\\p{N}])`, "iu").exec(out);
    if (!found) continue;
    const end = found.index + found[0].length;
    if (new RegExp(`${words.join("[\\s\\u00a0\\u202f]+")}[\\s\\u00a0\\u202f*_]*\\((?:demo|fictional)(?:\\s+(?:expert|partner|mentor|company|organiser|entry|example))?\\s*[)–—,;-]`, "iu").test(out)) continue;
    out = `${out.slice(0, end)} (${mark})${out.slice(end)}`;
  }
  return out;
}
