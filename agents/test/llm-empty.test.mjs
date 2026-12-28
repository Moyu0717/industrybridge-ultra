// A model that says nothing: one reminder, then an error; never an empty answer.   node agents/test/llm-empty.test.mjs
import { LlmClient } from "../runtime/llm.js";
let failed = 0; const ok = (c, what, more = "") => { console.log(`${c ? "PASS" : "FAIL"} ${what}${c ? "" : `  [${more}]`}`); if (!c) failed++; };
const sse = (delta) => new Response(`data: ${JSON.stringify({ model: "m", choices: [{ index: 0, delta, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } });
const run = async (replies) => {
  const sent = []; globalThis.fetch = async (_u, o) => { sent.push(JSON.parse(o.body).messages); return sse(replies.shift()); };
  const llm = new LlmClient({ baseUrl: "https://ai.example/v1", apiKey: "k", mock: false });
  try { return { sent, r: await llm.chat({ model: "ib-agent", messages: [{ role: "user", content: "Hi" }] }) }; } catch (e) { return { sent, e: e.message }; }
};
const a = await run([{ content: "" }, { content: "Here." }]);
ok(a.r?.content === "Here." && a.sent.length === 2 && a.sent[1].length === 2 && a.sent[0].length === 1, "an empty reply gets one reminder and then the answer", JSON.stringify(a));
const b = await run([{ content: "" }, { content: " " }]);
ok(/empty answer/.test(b.e || "") && b.sent.length === 2, "silent twice is an error the visitor can read", JSON.stringify(b));
const c = await run([{ tool_calls: [{ index: 0, id: "1", function: { name: "f", arguments: "{}" } }] }]);
ok(c.r?.toolCalls.length === 1 && c.sent.length === 1, "a tool call without words is not an empty reply", JSON.stringify(c));
// A reply that stops in the middle while the connection stays open.
LlmClient.STALL_MS = 150;
const hung = () => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('data: {"model":"m","choices":[{"index":0,"delta":{"content":"Hal"}}]}\n\n')); } }));
const stall = async (replies, signal) => { let n = 0; globalThis.fetch = async (_u, o) => { n++; const r = replies.shift(); return r === "never" ? new Promise((_, no) => o.signal.addEventListener("abort", () => no(o.signal.reason))) : r; };
  try { return { n, r: await new LlmClient({ baseUrl: "https://ai.example/v1", apiKey: "k", mock: false }).chat({ model: "ib-agent", messages: [{ role: "user", content: "Hi" }], signal }), get calls() { return n; } }; } catch (e) { return { calls: n, e: e.message }; } };
const d = await stall([hung(), sse({ content: "Whole." })]); ok(d.r?.content === "Whole." && d.calls === 2, "a reply that stops half-way is asked for once more", JSON.stringify(d));
const e = await stall(["never", hung()]); ok(/stopped in the middle twice/.test(e.e || "") && e.calls === 2, "twice is an error, not an endless wait", JSON.stringify(e));
const off = new AbortController(); setTimeout(() => off.abort(), 40); const f = await stall([hung(), sse({ content: "No" })], off.signal); ok(f.calls === 1 && f.e, "turned off by the visitor: no second call", JSON.stringify(f));
console.log(failed ? `${failed} failed` : "all passed"); process.exit(failed ? 1 : 0);
