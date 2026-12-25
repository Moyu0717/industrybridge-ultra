// All our server functions in one process, for a container on Nebius Serverless AI (nebius/README.md).
// The functions stay as they are: each one calls Deno.serve() once, and here that call hands over its handler instead of
// opening a port. So Supabase and Nebius run the same files, and the addresses keep their form: /functions/v1/<name>.
const FUNCTIONS = "../supabase/functions/";
/** Not here: llm-ping prints what the keys can do and jira-bridge belongs to the Jira app, which stays on its own backend. */
export const NAMES = ["agent-llm", "bridge", "ib-data", "ib-match", "ib-research", "ib-trust", "jobs-worker", "notify", "photo-brief", "voice"];

type Handler = (req: Request, info?: Deno.ServeHandlerInfo) => Response | Promise<Response>;
const serve = Deno.serve;

/** Loads one function and catches the handler that it would have served. */
async function load(name: string): Promise<Handler> {
  let got: Handler | null = null;
  // deno-lint-ignore no-explicit-any
  (Deno as any).serve = (...a: unknown[]) => { got = a.find((x) => typeof x === "function") as Handler; return { finished: Promise.resolve() }; };
  try { await import(new URL(`${FUNCTIONS}${name}/index.ts`, import.meta.url).href); }
  // deno-lint-ignore no-explicit-any
  finally { (Deno as any).serve = serve; }
  if (!got) throw new Error(`${name} did not call Deno.serve()`);
  return got;
}

export async function loadAll(names = NAMES): Promise<Map<string, Handler>> {
  const all = new Map<string, Handler>();
  for (const n of names) all.set(n, await load(n));   // one after the other: Deno.serve is swapped while a function loads
  return all;
}

/** Which function an address belongs to. */
export const nameIn = (path: string) => /^\/functions\/v1\/([a-z][a-z-]*)(?:\/|$)/.exec(path)?.[1] ?? null;

/** The functions count calls per visitor by x-forwarded-for. Without a proxy in front, the address of the connection stands in. */
function withAddress(req: Request, info?: Deno.ServeHandlerInfo): Request {
  const at = (info?.remoteAddr as Deno.NetAddr | undefined)?.hostname;
  if (!at || req.headers.has("x-forwarded-for") || req.headers.get("upgrade")) return req;
  const headers = new Headers(req.headers); headers.set("x-forwarded-for", at);
  return new Request(req, { headers });
}

export function route(all: Map<string, Handler>, started = Date.now()): Handler {
  return async (req, info) => {
    const { pathname } = new URL(req.url);
    if (pathname === "/" || pathname === "/health") return Response.json({ ok: true, functions: [...all.keys()], up_s: Math.round((Date.now() - started) / 1000) });
    const h = all.get(nameIn(pathname) ?? "");
    if (!h) return Response.json({ error: "There is nothing at this address." }, { status: 404, headers: { "access-control-allow-origin": "*" } });
    try { return await h(withAddress(req, info), info); }
    catch (e) {   // one function's mistake must not take the others down
      console.error(nameIn(pathname), (e as Error).message);
      return Response.json({ error: "Something went wrong on the server." }, { status: 500, headers: { "access-control-allow-origin": "*" } });
    }
  };
}

/** What pg_cron does on Supabase: looks for waiting jobs. The next look starts after the last one has ended. */
export function keepWorking(worker: Handler, secret: string, everyMs: number, stop?: AbortSignal): Promise<void> {
  const wait = () => new Promise<void>((r) => { const t = setTimeout(r, everyMs); stop?.addEventListener("abort", () => { clearTimeout(t); r(); }, { once: true }); });
  return (async () => {
    while (!stop?.aborted) {
      try {
        const res = await worker(new Request("http://localhost/functions/v1/jobs-worker", { method: "POST", headers: { "x-worker-secret": secret } }));
        const r = await res.json().catch(() => ({}));
        if (!res.ok) console.error("jobs", res.status);
        else if (r.ran) console.log("jobs", r.results.map((x: { kind: string; status: string }) => `${x.kind} ${x.status}`).join(", "));
      } catch (e) { console.error("jobs", (e as Error).message); }
      await wait();
    }
  })();
}

if (import.meta.main) {
  const need = ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "WORKER_SECRET"].filter((k) => !Deno.env.get(k));
  if (need.length) { console.error(`Missing: ${need.join(", ")}`); Deno.exit(1); }
  const all = await loadAll(), port = Number(Deno.env.get("PORT") ?? 8080), every = Number(Deno.env.get("WORKER_EVERY_S") ?? 15);
  const end = new AbortController();
  for (const s of ["SIGTERM", "SIGINT"] as const) Deno.addSignalListener(s, () => end.abort());
  const server = serve({ port, hostname: "0.0.0.0", signal: end.signal, onListen: () => console.log(`${all.size} functions on port ${port}`) }, route(all));
  if (every > 0) keepWorking(all.get("jobs-worker")!, Deno.env.get("WORKER_SECRET")!, every * 1000, end.signal);
  await server.finished;
}
