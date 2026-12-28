// Only names that a search returned stand in a shortlist.   node agents/test/true-names.test.mjs
import { collectNames, trueName, trueNames } from "../runtime/true-names.js";
let failed = 0; const ok = (c, what, more = "") => { console.log(`${c ? "PASS" : "FAIL"} ${what}${c ? "" : `  [${JSON.stringify(more)}]`}`); if (!c) failed++; };
const names = new Set();
collectNames(names, "search_experts", JSON.stringify([{ name: "Abdorreza Contohnafchi Mohammadi" }, { name: "Chung Lim Contoh" }, { name: "Dr. Tan Mei Contoh (demo expert)" }, { name: "Muhammad Hafidz Contoh Fauadi" }, { name: "Z.A. Nur Contoh" }]));
collectNames(names, "mcp_search_partners", JSON.stringify({ partners: [{ company: "Bulk And Contoh Engineering Sdn Bhd (BCE)" }, { name: "Contoh Vision Integration Sdn Bhd" }] }));
collectNames(names, "search_programs", JSON.stringify([{ name: "Some Event" }]));
ok(names.size === 7 && names.has("Tan Mei Contoh") && !names.has("Some Event"), "names come from the searches for people and companies", [...names]);
const answer = "Brief\n1. Some Other Thing\n\nCompanies\n| # | Name | Score |\n|---|---|---|\n| 1 | **Contoh Vision Integration** | 90 |\n| 2 | Invented Works Sdn Bhd | 88 |\n| 3 | Bulk And Contoh Engineering Sdn Bhd (BCE) | 80 |\n\n## Experts\n1. Chen Chungking (legend) – 90\n   - Food\n2. Abduye Contohnafchi Mohammadi – 82\n   - Packaging, by Abduye Contohnafchi Mohammadi\n3. Dr. Tan Mei Contoh (demo expert) – 70\n\nFirst test: take two batches.\n- Fifty Good Boards";
const right = trueNames(answer, names);
ok(!/Invented|Chungking|- Food/.test(right), "a name that no search returned goes, with its lines", right);
ok(!/Abduye/.test(right) && right.match(/Abdorreza Contohnafchi Mohammadi/g).length === 2, "a slip gets the right spelling everywhere", right);
ok(/\| 2 \| Bulk/.test(right) && /1\. Abdorreza/.test(right) && /2\. Dr\. Tan Mei Contoh \(demo expert\)/.test(right), "the numbers close up and marks stay", right);
ok(/Some Other Thing/.test(right) && /Fifty Good Boards/.test(right), "other lists are left alone");
ok(trueName("Mohamed H. C. Fauadi", names) === "Muhammad Hafidz Contoh Fauadi" && trueName("Nur Contoh", names) === "Nur Contoh", "initials are filled in, a shorter form stays", [trueName("Mohamed H. C. Fauadi", names), trueName("Nur Contoh", names)]);
const zh = trueNames("## 大学专家\n1) Abduye Contohnafchi Mohammadi，USM。评分：90\n2) Lee Nobody Known。评分：80\n\n首次测试：分两批。", names);
ok(/1\) Abdorreza/.test(zh) && !/Nobody/.test(zh) && /首次测试/.test(zh), "also in Chinese", zh);
ok(trueNames(answer, new Set()) === answer, "without a search nothing is changed");
console.log(failed ? `${failed} failed` : "all passed"); process.exit(failed ? 1 : 0);
