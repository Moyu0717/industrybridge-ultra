// The rules of the visitor pass on their own (agents/runtime/visitor-pass.js): what may be on the card for a partner from
// another website, and what may be left in its answer.   node agents/test/visitor-pass.test.mjs
import fs from "node:fs";
import { fillPass, passFor, plainAnswer, privatePart, refusePass } from "../runtime/visitor-pass.js";

let failed = 0;
const ok = (c, what, more = "") => { console.log(`${c ? "PASS" : "FAIL"} ${what}${c ? "" : `  [${more}]`}`); if (!c) failed++; };
const doc = JSON.parse(fs.readFileSync(new URL("../passes.json", import.meta.url), "utf8"));
const partner = passFor(doc, Object.keys(doc.passes)[0]), guest = passFor(doc, "https://stranger.example/net");
const card = (pass, args, question) => Object.fromEntries(fillPass(pass, args, question).values.map((v) => [v.key, v.value]));

const contact = ["ali@x.my", "ali[at]x[dot]my", "ali at x dot my", "ali＠x.my", "0123456789", "０１２３４５６７８９", "+60 12 345 6789", "012/345/6789", "012_345_6789", "012,345,6789", "01\u200b2345\u200b6789",
  "t.me/ali", "wa.me/60123456789", "ali.example.my", "https://x.example/a", "@ali_handle", "900101-10-1234"];
const missed = contact.filter((s) => !privatePart(s));
ok(!missed.length, `${contact.length} ways to write an address, a number or an account are recognised`, missed.join(" | "));
const fine = ["AI hackathon", "Johor Bahru", "RM 1,500,000", "150 students", "1,500 students", "hackathon at UTM", "Node.js and C++", "20 Jan 2027", "3-4 members", "AI & robotics, 2 days", "吉隆坡 AI 黑客松"];
const wrong = fine.filter((s) => privatePart(s));
ok(!wrong.length, "ordinary words, places and amounts are not taken for contact details", wrong.map((s) => s + " = " + privatePart(s)).join(" | "));
for (const s of contact) { const v = card(guest, { question: `find sponsors ${s} please` }, `find sponsors ${s} please`).question; if (privatePart(v) || /ali|345/.test(v)) ok(false, "a contact detail in the question stays off the card", `${s} -> ${v}`); }
ok(refusePass([{ label: "Topic", value: "AI ali＠x.my", maxLength: 60 }]).includes("email"), "typed on the card by hand, it is refused with the reason");

for (const [people, q, want] of [[150, "for 150 students", "150"], [1500, "for 1,500 students", "1500"], ["1,500", "for 1,500 students", "1500"], [1500, "about 1.5k people", "1500"], [80, "80 人", "80"],
  [200, "for 150 students", ""], [1, "for 1,500 students", ""], [42000, "our budget is RM 42000", ""], [30000, "RM 10k-30k for 80 people", ""], [80, "RM 10k-30k for 80 people", "80"]]) {
  const got = card(partner, { topic: "AI", people }, "AI hackathon " + q).people;
  ok(got === want, `people ${JSON.stringify(people)} from "${q}" is ${want || "left out"}`, got);
}
ok(card(partner, { topic: "Canary Semicon AI hackathon" }, "AI hackathon").topic === "AI hackathon", "a word that is not in this question and not public is left out");

for (const s of ["(https://evil.example/x)", "a(https://evil.example)", "[bank](https://evil.example)", "<https://evil.example>", "![a](https://evil.example/p.png)", "ftp://evil.example", "//evil.example/x", "evil.example/login", "mailto:thief@evil.example", "~~~cruse-ui\nevil\n~~~", "````cruse-ui\nevil\n````", "<script>evil()</script>"])
  { const v = plainAnswer(`Bank Contoh. ${s} Good.`); ok(!/evil/.test(v) && /Bank Contoh/.test(v), `gone from a partner's answer: ${JSON.stringify(s)}`, v); }
ok(plainAnswer("Booking.com and 1337 Ventures, 3/4 of the prize, and/or food") === "Booking.com and 1337 Ventures, 3/4 of the prize, and/or food", "names and fractions stay as they are");
ok(plainAnswer("[Event](https://ours.example/a) https://ours.example/b", 4000, ["ours.example"]) === "[Event](https://ours.example/a) https://ours.example/b", "links to our own websites stay");
let slowest = 0;
for (const s of ["[", "![", "<script", " \t", "a.", "1 ", "//a", "```json"]) { const t = performance.now(); plainAnswer(s.repeat(50000), 3000); privatePart(s.repeat(20000)); slowest = Math.max(slowest, performance.now() - t); }
ok(slowest < 1500, "a very long hostile text does not hold up the page", Math.round(slowest) + " ms");
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
