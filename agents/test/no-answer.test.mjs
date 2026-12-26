// The answer when the only helper for a question stayed outside: node agents/test/no-answer.test.mjs
import { languageOf, noAnswer, stayedOut } from "../runtime/no-answer.js";
const fails = [];
const ok = (yes, what) => { console.log(`${yes ? "PASS" : "FAIL"} ${what}`); if (!yes) fails.push(what); };
const Q = "Who could sponsor an AI hackathon in Johor Bahru for 150 students?";
const alone = (why, more = {}) => { const c = { agentCalls: 1, ...more }; stayedOut(c, "Sponsor Scout", why); return c; };
ok(/^You kept Sponsor Scout outside, so nothing was sent to it/.test(noAnswer(Q, alone("visitor"))), "kept outside: it says so, and that there is no answer");
ok(/turned off/.test(noAnswer(Q, alone("off"))) && /check did not pass/.test(noAnswer(Q, alone("closed"))), "turned off, or a failed check: each has its own reason");
ok(noAnswer(Q, alone("visitor", { agentCalls: 2 })) === null, "another agent worked on it: the answer of the model stands");
ok(noAnswer(Q, alone("visitor", { searches: new Map([["ib-data", 1]]) })) === null, "something was searched: the answer of the model stands");
ok(noAnswer(Q, { agentCalls: 1 }) === null && noAnswer(Q, undefined) === null, "nobody stayed outside: nothing changes");
const twice = alone("visitor"); stayedOut(twice, "Sponsor Scout", "visitor");
ok(noAnswer(Q, twice).split("Ask it again").length === 2, "asked twice, said once");
ok(languageOf("谁可以赞助？") === "zh" && languageOf("Siapa yang boleh menaja hackathon di Johor?") === "ms" && languageOf(Q) === "en", "the language of the question");
if (fails.length) { console.log(`\n${fails.length} failed`); process.exit(1); }
console.log("\nall passed");
