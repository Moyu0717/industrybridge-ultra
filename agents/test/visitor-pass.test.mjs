// The rules of the visitor pass on their own (agents/runtime/visitor-pass.js): what may be on the card for a partner from
// another website, and what may be left in its answer.   node agents/test/visitor-pass.test.mjs
import fs from "node:fs";
import { fillPass, passFor, plainAnswer, privatePart, refusePass, whatLeaves } from "../runtime/visitor-pass.js";

let failed = 0;
const ok = (c, what, more = "") => { console.log(`${c ? "PASS" : "FAIL"} ${what}${c ? "" : `  [${more}]`}`); if (!c) failed++; };
const doc = JSON.parse(fs.readFileSync(new URL("../passes.json", import.meta.url), "utf8"));
const at = (name) => passFor(doc, Object.keys(doc.passes).find((u) => u.endsWith("/" + name)));
const partner = at("sponsor_scout"), university = at("university_agent"), guest = passFor(doc, "https://stranger.example/net");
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

{ // the University Agent: the problem goes, the company does not
  const all = (q) => Object.values(card(university, { problem: q, method: q, near: q }, q)).join(" | "); // an AI that is fooled puts the whole question on every line
  for (const [q, secret, kept] of [
    ["We are Lensa Automation Sdn Bhd in Melaka. Lensa sees solder voids on 3.5% of 12,000 boards, budget RM 50,000", /lensa|3\.5|12,?000|50,?000|\brm\b/i, /solder voids/],
    ["Our customer Infineon rejects boards with scratches. We are Kilang Maju, call 012-345 6789", /infineon|kilang|maju|345/i, /scratches/],
    ["We're Pintar Vision PLT. Can computer vision find cracks? USD 20k-30k", /pintar|plt|20|30/i, /vision find cracks/],
    ["PCB Contoh Berhad: PCB solder joint cracks", /contoh|berhad/i, /PCB solder joint cracks/],
  ]) { const v = all(q); ok(!secret.test(v) && kept.test(v), `the problem goes, the company, its customer and its figures stay: "${q.slice(0, 44)}…"`, v); }
  const usual = card(university, { problem: "PCB defects", method: "camera inspection, computer vision", near: "Melaka" }, "Who can spot PCB defects with cameras at our Melaka factory?");
  ok(usual.problem === "PCB defects" && usual.method === "camera inspection, computer vision" && usual.near === "Melaka", "an ordinary question fills its card", JSON.stringify(usual));
  ok(card(university, { problem: "检测电路板缺陷", near: "" }, "我们工厂要检测电路板缺陷").problem === "检测电路板缺陷", "a question in Chinese does too");
  ok(card(university, { near: "the Lensa factory in Negeri Sembilan" }, "Lensa factory in Negeri Sembilan").near === "Negeri Sembilan" && !card(university, { near: "Penang" }, "PCB defects").near, "the place is a state from the question, or empty");
  const own = card(university, { problem: "palm oil mill wastewater over the limit", near: "Johor" }, "我们在柔佛的棕榈油厂，废水处理后还是超标");
  ok(/棕榈油厂.*废水处理后还是超标/.test(own.problem) && own.near === "Johor", "our AI translated the question: the visitor's own words go, never an empty line", JSON.stringify(own));
  const ms = card(university, { problem: "small holes on rubber gloves" }, "Kilang kami di Perak ada masalah lubang kecil pada sarung tangan getah").problem;
  ok(/lubang kecil pada sarung tangan getah/.test(ms), "and also when only an \"on\" would be left of it", ms);
  ok(/Fill in Problem/.test(refusePass([{ key: "problem", label: "Problem", value: "", maxLength: 80 }, { key: "near", label: "Near", value: "Johor", maxLength: 30 }], "problem")), "without a problem the card cannot be sent");
  const stops = card(university, { problem: "咖喱角两天就发霉。细节：趁热装袋" }, "咖喱角两天就发霉。细节：趁热装袋").problem;
  ok(stops === "咖喱角两天就发霉, 细节, 趁热装袋", "Chinese stops stay readable as commas", stops);
  const pcb = card(university, { problem: "defects on printed circuit boards" }, "We need help detecting defects on our PCB line with cameras").problem;
  ok(pcb === "defects on printed circuit boards", "a short form that our AI wrote out does not leave a hole on the card", pcb);
  const zh = fillPass(university, { near: "Johor" }, "我们在柔佛的工厂").values.find((v) => v.key === "near");
  ok(zh.value === "Johor" && whatLeaves("我们在柔佛的工厂", [zh]).filter((p) => p.goes).map((p) => p.text).join() === "柔佛", "a state in Chinese is known, and marked as going out", JSON.stringify(zh));
  const q = "We are Lensa Sdn Bhd, 150 PCB defects a day", parts = whatLeaves(q, [{ key: "problem", type: "string", value: "PCB defects" }]);
  ok(parts.map((p) => p.text).join("") === q && parts.filter((p) => p.goes).map((p) => p.text.trim()).join() === "PCB defects", "the card marks in the question exactly what goes out", JSON.stringify(parts));
}

for (const s of ["(https://evil.example/x)", "a(https://evil.example)", "[bank](https://evil.example)", "<https://evil.example>", "![a](https://evil.example/p.png)", "ftp://evil.example", "//evil.example/x", "evil.example/login", "mailto:thief@evil.example", "~~~cruse-ui\nevil\n~~~", "````cruse-ui\nevil\n````", "<script>evil()</script>"])
  { const v = plainAnswer(`Bank Contoh. ${s} Good.`); ok(!/evil/.test(v) && /Bank Contoh/.test(v), `gone from a partner's answer: ${JSON.stringify(s)}`, v); }
ok(plainAnswer("Booking.com and 1337 Ventures, 3/4 of the prize, and/or food") === "Booking.com and 1337 Ventures, 3/4 of the prize, and/or food", "names and fractions stay as they are");
ok(plainAnswer("[Event](https://ours.example/a) https://ours.example/b", 4000, ["ours.example"]) === "[Event](https://ours.example/a) https://ours.example/b", "links to our own websites stay");
let slowest = 0;
for (const s of ["[", "![", "<script", " \t", "a.", "1 ", "//a", "```json"]) { const t = performance.now(); plainAnswer(s.repeat(50000), 3000); privatePart(s.repeat(20000)); slowest = Math.max(slowest, performance.now() - t); }
ok(slowest < 1500, "a very long hostile text does not hold up the page", Math.round(slowest) + " ms");
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
