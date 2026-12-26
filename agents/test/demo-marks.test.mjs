// Made-up entries keep their mark in an answer.   node agents/test/demo-marks.test.mjs
import { collectMarks, keepMarks } from "../runtime/demo-marks.js";

const fails = [];
const same = (got, want, what) => { const ok = got === want; console.log(`${ok ? "PASS" : "FAIL"} ${what}${ok ? "" : `\n  got  ${got}\n  want ${want}`}`); if (!ok) fails.push(what); };
const marks = new Map();
collectMarks(marks, JSON.stringify([
  { name: "Ir. Dr. Kavitha Subramaniam (demo expert)", title: "Senior Lecturer (fictional)", university: "Demo Research Lab (fictional)", top_publications: ["Demo paper (demo)"] },
  { name: "Mohd Salman Leong", university: "Universiti Teknologi Malaysia" },
]));
collectMarks(marks, JSON.stringify({ count: 1, programs: [{ name: "Agentic AI for SMEs Challenge", host_org: "Melaka Factory Futures Network (demo)" }, { company: "Lensa Automation (demo partner)" }] }));
collectMarks(marks, "MCP tool error: busy");
same([...marks].map(([k, v]) => `${k}=${v}`).join("; "), "Ir. Dr. Kavitha Subramaniam=demo expert; Demo Research Lab=fictional; Melaka Factory Futures Network=demo; Lensa Automation=demo partner", "only names of people and organisations are remembered, not titles or papers");
same(keepMarks("| Kavitha Subramaniam | Demo Research Lab | 88 |\n| Mohd Salman Leong | UTM | 80 |", marks), "| Kavitha Subramaniam (demo expert) | Demo Research Lab (fictional) | 88 |\n| Mohd Salman Leong | UTM | 80 |", "a table without marks gets them back, real people stay as they are");
same(keepMarks("**Lensa Automation** (demo partner) fits. Lensa Automation is in Melaka.", marks), "**Lensa Automation** (demo partner) fits. Lensa Automation is in Melaka.", "a mark that is there is not written twice");
same(keepMarks("Dr. Kavitha Subramaniam (Demo Research Lab)", marks), "Dr. Kavitha Subramaniam (demo expert) (Demo Research Lab (fictional))", "a lab called Demo is not a mark");
same(keepMarks("By Melaka Factory\u00a0Futures\u202fNetwork, online.", marks), "By Melaka Factory\u00a0Futures\u202fNetwork (demo), online.", "the narrow spaces that models write do not hide a name");
same(keepMarks("**Lensa Automation**, Melaka", marks), "**Lensa Automation (demo partner)**, Melaka", "bold names stay bold");
same(keepMarks("Lensa Automations and SuperLensa Automation", marks), "Lensa Automations and SuperLensa Automation", "a longer word is another name");
same(keepMarks("Nothing found.", undefined), "Nothing found.", "no search, no change");
if (fails.length) { console.log(`\n${fails.length} failed`); process.exit(1); }
console.log("\nall passed");
