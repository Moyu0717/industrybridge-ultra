// The names the helpers found reach the visitor, also when the last model forgets them.   node agents/test/left-out.test.mjs
import { namesIn, withLeftOut, withoutCodes } from "../runtime/left-out.js";
let failed = 0; const ok = (c, what, more = "") => { console.log(`${c ? "PASS" : "FAIL"} ${what}${c ? "" : `  [${JSON.stringify(more)}]`}`); if (!c) failed++; };
const match = { agent: "matchmaker", text: "## Companies\n\n| Rank | Name | Fit score |\n|---|---|---|\n| 1 | **Vision Contoh Sdn Bhd** | 90 |\n| 2 | **ABC Contoh Sdn Bhd** (Penang) | 80 |\n\nExperts\n1. Aminah Contoh – UTeM – 92\n- Lim Contoh, USM" };
const uni = { agent: "research_liaison", text: "Researchers\n- Tan Contoh, Universiti Sains Malaysia, Penang. Paper: Voids (2024).\nFirst test\n- Take fifty boards.\nStill open\n- Whether they have time, and their price: only they can say it." };
ok(namesIn(match.text).join() === "Vision Contoh Sdn Bhd,ABC Contoh Sdn Bhd,Aminah Contoh,Lim Contoh", "names from tables and lists", namesIn(match.text));
const short = withLeftOut("**Brief** PCB.", [{ agent: "scoper", text: "1. Title Of Brief" }, match, uni]);
ok(/^\*\*Brief\*\*/.test(short) && /Vision Contoh/.test(short) && /From the University Agent \(demo\)\*\*\n\nResearchers\n- Tan/.test(short) && !/Title Of/.test(short), "an answer without the names gets both lists under it, not the brief", short);
const good = "Vision Contoh Sdn Bhd 90\nAminah Contoh 92\nTan Contoh, USM";
ok(withLeftOut(good, [match, uni]) === good, "an answer that names them stays as it is");
const half = withLeftOut("Vision Contoh Sdn Bhd, Aminah Contoh", [match, uni]);
ok(/Tan Contoh/.test(half) && !/Fit score/.test(half), "only the list that is missing is added", half);
ok(withLeftOut("Nobody fits.", [{ agent: "research_liaison", text: "Nobody with a fitting paper.\nFirst test\n- Take fifty boards." }]) === "Nobody fits.", "nothing found, nothing added");
ok(withoutCodes("ABW Sdn Bhd (PT001) 95, Yi (EX034, UNIM), Lee [DP01], steel (EN10025)") === "ABW Sdn Bhd 95, Yi (UNIM), Lee, steel (EN10025)", "our codes go, a steel grade stays", withoutCodes("ABW Sdn Bhd (PT001) 95, Yi (EX034, UNIM), Lee [DP01], steel (EN10025)"));
ok(withoutCodes("Companies (real, from the matching tool)\n| # | Name (never code) | Score (0–100) |") === "Companies\n| # | Name | Score (0–100) |", "our own instructions do not stand in a heading");
console.log(failed ? `${failed} failed` : "all passed"); process.exit(failed ? 1 : 0);
