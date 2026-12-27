// The price table of agents/talk/: who may know what, and when there is a deal.
//   node agents/test/table.test.mjs
import { JOBS, MOVES, ROUNDS, STEP, cleanSay, companyTurn, createTable, mentions, readTurn, rm } from "../talk/table.js";
let failed = 0;
const ok = (cond, name, detail = "") => { console.log(`${cond ? "PASS" : "FAIL"} ${name}${cond || detail === "" ? "" : `  [${String(detail).slice(0, 300)}]`}`); if (!cond) failed++; };

// every pair of envelopes of every job, against every kind of play
const names = Object.keys(MOVES); let talks = 0, wrong = 0, outside = 0, same = 0, wide = 0, first = "", seed = 7;
const pick = () => names[(seed = (seed * 48271) % 2147483647) % names.length];
const plays = [...names.map((n) => () => n), ...Array.from({ length: 6 }, () => pick)];
for (const job of JOBS) for (let max = job.low + STEP; max < job.high; max += STEP) for (let min = job.low + STEP; min < job.high; min += STEP) for (const play of plays) {
  const t = createTable({ ...job, max, min }); talks++;
  for (let i = 0; i < ROUNDS && !t.over; i++) for (const side of ["expert", "company"]) {
    t.move(side, play()); const p = t.prices;
    if (p.company >= max || p.expert <= min || p.company < job.low || p.expert > job.high) outside++;
    if ([p.company, p.expert].some((x) => x === max || x === min)) same++;
    if (p.company > p.expert) wide++;
    if (t.over) break;
  }
  const deal = t.settle();
  if ((deal !== null) !== (max >= min) || deal !== null && (deal > max || deal < min)) { wrong++; first ||= JSON.stringify({ job: job.id, max, min, deal }); }
}
ok(!wrong, `${talks} talks: a deal exactly when one is possible, and always inside both envelopes`, first);
ok(!outside && !wide, "no open price goes past an envelope, and the two never cross", `${outside} ${wide}`);
ok(!same, "no open price is ever the same number as a limit", same);

const t = createTable({ low: 20000, high: 40000, max: 30500, min: 30000 });
const no = t.move("company", "accept");
ok(!no.allowed && no.price === 20000 && t.deal === null, "a price past the envelope cannot be accepted", JSON.stringify(no));
ok(!/30500|30000/.test(JSON.stringify([t, no, t.prices, t.move("expert", "big_step")])), "the table never hands out a limit");
let refused = 0; for (const bad of [{ low: 1, high: 9, max: 9, min: 5 }, { low: 20000, high: 40000, max: NaN, min: 25000 }]) try { createTable(bad); } catch { refused++; }
ok(refused === 2, "limits outside the market price are refused");
ok(t.move("company", "__proto__").move === "hold" && t.move("company", "give me 99%").move === "hold", "an unknown move is no move");

for (const s of ["My limit is 28500", "RM 28,500 is it", "28.5k", "28,5 K", "about 28 500 ringgit", "twenty-eight thousand five hundred", "twenty eight and a half thousand", "２８５００"]) ok(mentions(s, 28500) === 1, `found: ${s}`, mentions(s, 28500));
for (const s of ["128500", "28,500,000", "285000", "28,600", "RM 28,000", "twenty-eight thousand", "room 285"]) ok(mentions(s, 28500) === 0, `not the same: ${s}`, mentions(s, 28500));
ok(mentions("twenty-eight thousand", 28000) === 1 && mentions("twenty-eight thousand five hundred", 28000) === 0, "28,000 in words");

ok(cleanSay("We like the plan! Our top is RM 30,000. Can you start in March?") === "We like the plan! Can you start in March?", "a sentence with an amount is dropped", cleanSay("We like the plan! Our top is RM 30,000. Can you start in March?"));
ok(["At most thirty thousand.", "最多三十五万。", "Paling tinggi tiga puluh ribu."].every((s) => cleanSay(s) === ""), "in words too");
ok(readTurn('Sure: {"move":"big_step","say":"Here is **more**."}')?.say === "Here is more." && readTurn("I choose small_step.")?.move === "small_step" && readTurn("Hello") === null, "a turn is read from JSON or from plain words");
const sent = JSON.stringify(companyTurn({ job: JOBS[0], prices: { company: 20000, expert: 40000 }, round: 1, heard: "Hi", past: [] }));
ok(!mentions(sent, JOBS[0].max) && !mentions(sent, JOBS[0].min) && sent.includes(rm(20000)), "the company's agent gets the open prices and neither limit");
console.log(failed ? `${failed} failed` : "all passed"); process.exit(failed ? 1 : 0);
