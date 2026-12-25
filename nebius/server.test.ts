// deno test --allow-all nebius/   (no keys, no network: every request is answered here)
import { assert, assertEquals } from "jsr:@std/assert@1";
import { keepWorking, loadAll, nameIn, NAMES, route } from "./server.ts";

const ENV: Record<string, string> = {
  SUPABASE_URL: "https://db.test", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service", WORKER_SECRET: "w",
  FUNCTIONS_URL: "https://agents.test/functions/v1", TWILIO_AUTH_TOKEN: "t",
  NEBIUS_API_KEY: "nb", NEBIUS_ONLY: "on", NEBIUS_ZDR: "on",
  GROQ_API_KEY: "g", GEMINI_API_KEY: "g", ILMU_API_KEY: "i", OPENROUTER_API_KEY: "o", CF_API_TOKEN: "c", CF_ACCOUNT_ID: "a",   // there, and never used
};
for (const [k, v] of Object.entries(ENV)) Deno.env.set(k, v);

const seen: { host: string; path: string; body: string }[] = [];
const jobs: unknown[] = [];
globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
  const u = new URL(input instanceof Request ? input.url : String(input)), body = typeof init.body === "string" ? init.body : "";
  seen.push({ host: u.host, path: u.pathname, body });
  if (u.host === "api.tokenfactory.nebius.com") return Response.json({ choices: [{ message: { role: "assistant", content: "Hello from Nebius" }, finish_reason: "stop" }], usage: { prompt_tokens: 3, completion_tokens: 3 } });
  if (u.host !== "db.test") throw new Error(`nothing may be asked at ${u.host}`);
  if (u.pathname.endsWith("/rpc/claim_jobs")) return Response.json(jobs.splice(0));
  return new Response(init.method === "HEAD" ? null : "[]", { headers: { "content-type": "application/json", "content-range": "*/0" } });
}) as typeof fetch;

const all = await loadAll(), app = route(all);
const post = (path: string, body: unknown, headers: Record<string, string> = {}) => app(new Request("https://agents.test" + path, { method: "POST", headers: { "content-type": "application/json", origin: "https://moyu0717.github.io", ...headers }, body: JSON.stringify(body) }));

Deno.test("every function is there under the address it has on Supabase", async () => {
  assertEquals([...all.keys()], NAMES);
  assertEquals(nameIn("/functions/v1/agent-llm/chat/completions"), "agent-llm");
  assertEquals([nameIn("/functions/v1/../etc"), nameIn("/agent-llm"), nameIn("/functions/v1/")], [null, null, null]);
  assertEquals((await (await app(new Request("https://agents.test/health"))).json()).functions.length, NAMES.length);
  assertEquals((await app(new Request("https://agents.test/functions/v1/llm-ping", { method: "POST" }))).status, 404);
  assert(Deno.serve.name !== "", "Deno.serve is itself again");
});

Deno.test("a visitor's question goes to Nebius and to no other company, although the other keys are there", async () => {
  seen.length = 0;
  const res = await post("/functions/v1/agent-llm/chat/completions", { messages: [{ role: "user", content: "hi" }] });
  assertEquals(res.status, 200);
  assert((await res.text()).includes("Hello from Nebius"));
  assertEquals(new Set(seen.map((s) => s.host)), new Set(["db.test", "api.tokenfactory.nebius.com"]));
});

Deno.test("the MCP servers, the photo and the worker answer as they do on Supabase", async () => {
  const mcp = await post("/functions/v1/ib-match", { jsonrpc: "2.0", id: 1, method: "tools/list" }, { accept: "application/json, text/event-stream" });
  assert((await mcp.text()).includes("search_experts"));
  assertEquals((await (await app(new Request("https://agents.test/functions/v1/photo-brief", { headers: { origin: "https://moyu0717.github.io" } }))).json()).ready, true);
  assertEquals((await post("/functions/v1/jobs-worker", {})).status, 403);
  assertEquals((await post("/functions/v1/voice", {})).status, 403);   // not signed by Twilio
});

Deno.test("waiting jobs are picked up without pg_cron, and one look ends before the next begins", async () => {
  let now = 0, most = 0, looks = 0;
  const end = new AbortController(), worker = async (req: Request) => {
    assertEquals(req.headers.get("x-worker-secret"), "w");
    most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 12)); now--;
    if (++looks === 2) throw new Error("a look that fails does not end the watch");
    if (looks === 4) end.abort();
    return Response.json({ ran: 0, results: [] });
  };
  await keepWorking(worker, "w", 1, end.signal);
  assertEquals([looks, most], [4, 1]);
  jobs.push({ id: "j1", kind: "nobody.does.this", payload: {}, attempts: 1 });
  const r = await (await post("/functions/v1/jobs-worker", {}, { "x-worker-secret": "w" })).json();
  assertEquals([r.ran, r.results[0].status], [1, "failed"]);
});

Deno.test("one function's mistake does not take the others down", async () => {
  const bad = route(new Map([["voice", () => { throw new Error("x"); }], ["ib-data", () => new Response("fine")]]));
  assertEquals((await bad(new Request("https://a.test/functions/v1/voice"))).status, 500);
  assertEquals(await (await bad(new Request("https://a.test/functions/v1/ib-data"))).text(), "fine");
});
