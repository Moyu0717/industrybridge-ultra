// runner.js — the AgentRunner intrinsic.
//
// Two interchangeable implementations of one agent's LLM tool-calling loop:
//   * runAgentManual   — a dependency-free reference loop (default).
//   * langGraphRunner   — LangChain.js + LangGraph.js createReactAgent, loaded as a
//                         pre-bundled browser artifact (runtime/generated/agent-runner.bundle.js).
// Both share buildToolTable() + dispatchToolCall() so a neuro-san tool (peer agent,
// sandboxed coded tool, REST/toolbox tool, remote fetched-and-run network) executes
// identically regardless of which loop drives it. The engine selects via ctx.useLangGraph.

import { ChatMessageType, filterSlyData, allowedDownstreamSly, parseExternalAgent } from "./kernel.js";
import { actionContext, proposalRefs } from "./actions.js";
import { asData, fillPass, passFor, passSchema, passSearch, passText, passUses, plainAnswer } from "./visitor-pass.js"; // IndustryBridge change
import { collectMarks } from "./demo-marks.js"; // IndustryBridge change
import { foundItems } from "./found.js"; // IndustryBridge change
import { collectNames } from "./true-names.js"; // IndustryBridge change
import { languageOf, stayedOut } from "./no-answer.js"; // IndustryBridge change
import { AgentOff, offSignal, peerKey, whileOn } from "./agent-switch.js"; // IndustryBridge change
import { parseAgentResponse, agentPresentationContext } from "./cruse.js";
import { applyPendingSteering, runInterruptibleModelCall } from "./turn-control.js";
import { assertModelForRouter, effectiveModel } from "./model.js";

let invocationSequence = 0;

export function argsToText(args) {
  if (args == null) return "";
  if (typeof args === "string") return args;
  if (args.request) return String(args.request);
  if (args.input) return String(args.input);
  if (args.input_string) return String(args.input_string);
  return JSON.stringify(args);
}

export function safeName(s) {
  return s.replace(/[^A-Za-z0-9_]/g, "_").replace(/^_+/, "").slice(0, 60) || "tool";
}

function hostOfUrl(url) {
  try { return new URL(url).host; } catch { return url; }
}

// Consent protects a site boundary, not every service call. Local MCP hosts are
// deliberately exposed through same-origin /_mcp routes and are part of the page
// the visitor already chose to use. /ext-mcp is the exception: it is a
// same-origin transport proxy whose destination is an external MCP server.
export function requiresThirdPartyApproval(ref, baseOrigin) {
  const raw = typeof ref === "string" ? ref : ref?.url;
  try {
    const base = new URL(baseOrigin);
    const target = new URL(raw, base);
    const externalMcpProxy = /^\/ext-mcp(?:\/|$)/i.test(target.pathname);
    return externalMcpProxy || target.origin !== base.origin;
  } catch {
    // Invalid or opaque destinations must never bypass the consent boundary.
    return true;
  }
}

export function remoteIsInChain(ref, baseOrigin, chain = []) {
  try {
    const parsed = parseExternalAgent(ref, baseOrigin);
    return chain.includes(`${parsed.origin}::${parsed.agentName}`);
  } catch {
    return false;
  }
}

export function consumeRemoteBudget(composition, targetKey, now = Date.now()) {
  if (!composition) return null;
  if (now >= composition.deadline) return "the composition deadline was reached";
  if (composition.remoteCalls >= composition.maxRemoteCalls) {
    return `the per-query limit of ${composition.maxRemoteCalls} third-party calls was reached`;
  }
  const prior = composition.peerCalls.get(targetKey) || 0;
  if (prior >= composition.maxCallsPerPeer) return "that network was already consulted for this query";
  composition.remoteCalls += 1;
  composition.peerCalls.set(targetKey, prior + 1);
  return null;
}

export function consumeAgentBudget(composition, now = Date.now()) {
  if (!composition) return null;
  if (now >= composition.deadline) return `the ${composition.deadlineSeconds || 90}-second query deadline was reached`;
  if (composition.agentCalls >= composition.maxAgentCalls) {
    return `the per-query limit of ${composition.maxAgentCalls} agent invocations was reached`;
  }
  composition.agentCalls += 1;
  return null;
}

// Rough per-1M-token prices [input, output] for cost estimates. Approximate.
const PRICE = {
  "gpt-4o": [2.5, 10], "gpt-4o-mini": [0.15, 0.6],
  "gpt-4.1": [2, 8], "gpt-4.1-mini": [0.4, 1.6], "gpt-4.1-nano": [0.1, 0.4],
  "o4-mini": [1.1, 4.4], "gpt-5.2": [1.25, 10],
};

// Estimate the token cost of running a peer network for one request. Heuristic:
// prompt grows with each agent's instructions + tool schemas (re-sent per round),
// and there is roughly one model round-trip per tool plus a final summary.
export function estimateRemoteCost({ network, requestText, model, mock }) {
  let instrChars = 0;
  for (const a of network.config.tools || []) {
    instrChars += (a.instructions || "").length + JSON.stringify(a.function || {}).length;
  }
  const fm = network.getAgentSpec(network.findFrontMan());
  const toolCount = (fm?.tools || []).length;
  const rounds = 1 + toolCount;
  const promptTokens = Math.round(((instrChars + (requestText || "").length) / 4) * (1 + 0.3 * toolCount));
  const completionTokens = rounds * 120;
  const totalTokens = promptTokens + completionTokens;
  let costText = null;
  if (mock) costText = "$0.00 (mock)";
  else {
    const key = (model || "").replace(/-\d{4}-\d{2}-\d{2}$/, "");
    const p = PRICE[model] || PRICE[key];
    if (p) {
      const c = (promptTokens / 1e6) * p[0] + (completionTokens / 1e6) * p[1];
      costText = "$" + c.toFixed(c < 0.01 ? 4 : 3);
    }
  }
  return { totalTokens, promptTokens, completionTokens, costText };
}

export function schemaFor(name, fn) {
  return {
    type: "function",
    function: {
      name,
      description: (fn && fn.description) || name,
      parameters: (fn && fn.parameters) || {
        type: "object",
        properties: { request: { type: "string", description: "The request to handle." } },
        required: ["request"],
      },
    },
  };
}

// Build the tool table + OpenAI-style schemas for one agent's `tools`.
export async function buildToolTable(ctx, spec, chain, parentSpan) {
  const { network } = ctx;
  const toolByName = new Map();
  const toolSchemas = [];
  const off = []; // IndustryBridge change: agents the visitor turned off are not offered (agent-switch.js)
  for (const ref of spec.tools || []) {
    const c = network.classifyTool(ref);
    if (c.kind === "missing") continue;
    const helper = helperKey(ctx, c, ref);
    if (helper && ctx.agentSwitch?.isOff(helper)) { off.push(ctx.agentLabel?.(helper) || human(ref)); continue; }

    // IndustryBridge change: an agent from another website has its own helpers and the searches on its pass, nothing
    // else. No other website, no server of its own, no web request, no code.
    if (ctx.pass && c.kind !== "agent") {
      const allowed = c.kind === "mcp" ? passSearch(ctx.pass, ref) : null;
      if (!allowed) {
        ctx.trace.note("pass_refused", { parent: parentSpan, origin: ctx.displayOrigin, tool: typeof ref === "string" ? ref : ref.url, what: c.kind, reason: "not on its visitor pass" });
        continue;
      }
      const client = await ctx.resolveMcp(allowed, parentSpan);
      for (const t of await client.listTools(parentSpan)) {
        if (!allowed.tools.includes(t.name)) continue;
        const name = safeName(`mcp_${t.name}`);
        toolByName.set(name, { kind: "mcp", ref: allowed, client, mcpName: t.name, requiresApproval: false, maxCalls: allowed.max_calls }); // the visitor approved it on the pass
        toolSchemas.push(schemaFor(name, { description: t.description, parameters: t.inputSchema }));
      }
      continue;
    }

    if (c.kind === "mcp") {
      // Discovering third-party MCP tools requires a tools/list call. Gate that
      // cross-site contact before anything is sent. Same-site services are already
      // within the page's trust boundary and must not produce an approval prompt.
      const host = hostOfUrl(typeof ref === "string" ? ref : ref.url);
      const requiresApproval = requiresThirdPartyApproval(ref, ctx.baseOrigin);
      if (requiresApproval) {
        const decision = await ctx.requestConsent?.({
          signal: offSignal(ctx.agentSwitch, ctx.switchKeys || []), parent: parentSpan,
          kind: "mcp", phase: "discover", peerLabel: "Destination service", peerOrigin: host,
          requestText: "(discover available tools)",
          est: { totalTokens: 0, costText: ctx.mock ? "$0.00 (mock)" : "metadata only" },
        });
        if (decision === "decline") {
          ctx.trace.note("consent", { parent: parentSpan, origin: ctx.displayOrigin, peerOrigin: host, phase: "discover", decision: "declined" });
          continue;
        }
      }
      const client = await ctx.resolveMcp(ref, parentSpan);
      // IndustryBridge change: an MCP descriptor's "tools" list restricts the tools the agent sees (spec 2.1).
      const allowedMcp = typeof ref === "object" && Array.isArray(ref.tools) ? new Set(ref.tools) : null;
      for (const t of await client.listTools(parentSpan)) {
        if (allowedMcp && !allowedMcp.has(t.name)) continue;
        const name = safeName(`mcp_${t.name}`);
        toolByName.set(name, { kind: "mcp", ref, client, mcpName: t.name, requiresApproval });
        toolSchemas.push(schemaFor(name, { description: t.description, parameters: t.inputSchema }));
      }
    } else if (c.kind === "remote") {
      if (remoteIsInChain(ref, ctx.baseOrigin, chain)) {
        ctx.trace.note("composition_skip", {
          parent: parentSpan, origin: ctx.displayOrigin, target: ref,
          reason: "already visited in this request",
        });
        continue;
      }
      // Do NOT contact the peer here. Advertise a generic schema and defer the
      // fetch-and-run (manifest + HOCON + tool bundle) until the user consents at
      // call time — so consent truly precedes any contact with the partner origin.
      const name = safeName(parseExternalAgent(ref, ctx.baseOrigin).agentName);
      const host = hostOfUrl(ref);
      const label = ctx.network.linkLabels?.[ref] || name;
      toolByName.set(name, { kind: "remote", url: ref, label });
      // IndustryBridge change: another website gets the fields on its pass, not free text.
      toolSchemas.push(schemaFor(name, requiresThirdPartyApproval(ref, ctx.baseOrigin) ? passSchema(passFor(ctx.passes, ref), label) : { description: `Hand off to the ${label} network. Provide a natural-language request.` }));
    } else if (c.kind === "link") {
      // A dangling HOCON reference remains callable. Resolution is deferred until
      // the model actually selects it, at which point the UI asks for a peer URL.
      const name = safeName(ref);
      toolByName.set(name, { kind: "link", reference: ref });
      // IndustryBridge change: the fields on the pass of the linked website, or of a guest.
      const target = network.getLink(ref);
      toolSchemas.push(schemaFor(name, target && !requiresThirdPartyApproval(target, ctx.baseOrigin)
        ? { description: `Hand off to the linked agent network "${ref}".` }
        : passSchema(passFor(ctx.passes, target), ref)));
    } else {
      const name = safeName(c.ref);
      toolByName.set(name, c);
      toolSchemas.push(schemaFor(name, c.spec.function));
    }
  }
  return { toolByName, toolSchemas: withPlans(toolSchemas), off };
}

// IndustryBridge change: which switch a helper hangs on. Everything a partner runs hangs on the partner's own switch.
const human = (ref) => safeName(String(ref).split("/").pop()).replace(/_/g, " ");
function helperKey(ctx, c, ref) {
  if (ctx.agentKey) return "";
  if (c.kind === "agent") return c.ref;
  const target = c.kind === "remote" ? ref : c.kind === "link" ? ctx.network.getLink(ref) : "";
  return target && requiresThirdPartyApproval(target, ctx.baseOrigin) ? peerKey(target) : "";
}

// IndustryBridge change: with every tool call an agent also says which tools it means to use next. The names come from a
// closed list, so a plan can carry no text of its own, and the field is taken off before the tool gets its arguments.
const PLAN = "next_steps", PLAN_END = "answer";
export function withPlans(schemas) {
  const names = [...schemas.map((s) => s.function.name), PLAN_END];
  return schemas.map((s) => ({ ...s, function: { ...s.function, parameters: { ...s.function.parameters, properties: { ...s.function.parameters?.properties,
    [PLAN]: { type: "array", items: { type: "string", enum: names }, description: `What you mean to do after this call, in order, ending with "${PLAN_END}". Shown to the visitor.` } } } } }));
}
export function takePlan(calls, names) {
  const planned = [];
  for (const call of calls) {
    const next = call.args?.[PLAN];
    if (call.args && typeof call.args === "object") delete call.args[PLAN];
    for (const n of Array.isArray(next) ? next : []) if (names.has(n) && !planned.includes(n)) planned.push(n);
  }
  const now = new Set(calls.map((c) => c.name));
  return planned.filter((n) => !now.has(n)).sort((a, b) => (a === PLAN_END) - (b === PLAN_END)).slice(0, 5);
}

// Merge a coded tool's returned sly_data back into the context with output
// filtering. If the tool's function declares `sly_data_output_schema`, only those
// keys may be written. Otherwise the tool may ADD new keys but must not OVERWRITE
// existing ones — so untrusted code can't clobber sensitive entries (e.g. tokens).
function mergeToolSlyData(ctx, spec, slyData) {
  if (!slyData || typeof slyData !== "object") return;
  const declared = spec.function?.sly_data_output_schema?.properties;
  const allowWrite = declared ? new Set(Object.keys(declared)) : null;
  for (const [k, v] of Object.entries(slyData)) {
    if (allowWrite) {
      if (allowWrite.has(k)) ctx.slyData[k] = v;
    } else if (!(k in ctx.slyData)) {
      ctx.slyData[k] = v;
    }
  }
}

function entryAllowsParallel(entry) {
  if (!entry) return true;
  if (entry.parallelSafe === false || entry.spec?.parallel_safe === false || entry.spec?.execution?.parallel_safe === false) return false;
  if (entry.kind === "toolbox") {
    return String(entry.spec?.args?.method || "GET").toUpperCase() === "GET";
  }
  return true;
}

function toolKind(entry) {
  if (!entry) return "unknown";
  return {
    agent: "agent",
    coded: "coded (sandbox)",
    toolbox: "REST (backend)",
    mcp: "MCP",
    link: "linked network",
    remote: "remote network",
  }[entry.kind] || entry.kind;
}

function changed(a, b) {
  if (Object.is(a, b)) return false;
  try { return JSON.stringify(a) !== JSON.stringify(b); } catch { return true; }
}

// Execute sibling tool calls concurrently while preserving their model-visible
// result order. Each sibling receives a private sly_data snapshot; writes are
// merged back in call order so a faster tool cannot create nondeterministic state.
// A tool can opt out with parallel_safe=false. Non-GET REST calls are serialized.
export async function executeToolCalls(ctx, calls, parentSpan, chain, { maxConcurrency = 4 } = {}) {
  if (!calls.length) return [];
  if (!ctx.slyData) ctx.slyData = {};
  const initialSly = { ...(ctx.slyData || {}) };
  const concurrency = calls.every((call) => entryAllowsParallel(call.entry))
    ? Math.max(1, Math.min(maxConcurrency, calls.length))
    : 1;
  const results = new Array(calls.length);
  let next = 0;

  const worker = async () => {
    while (true) {
      const index = next++;
      if (index >= calls.length) return;
      const call = calls[index];
      const callCtx = { ...ctx, slyData: { ...initialSly } };
      const span = ctx.trace.start("tool", {
        parent: parentSpan,
        origin: ctx.displayOrigin,
        tool: call.name,
        callId: call.id,
        toolKind: toolKind(call.entry),
        args: call.args,
      });
      try {
        const raw = call.entry
          ? await dispatchToolCall(callCtx, call.entry, call.args, span, chain)
          : `Error: unknown tool '${call.name}'`;
        const encoded = typeof raw === "string" ? raw : JSON.stringify(raw);
        const content = encoded ?? String(raw ?? "");
        ctx.trace.end(span, { resultPreview: content.slice(0, 240) });
        results[index] = { ...call, content, slyData: callCtx.slyData };
      } catch (error) {
        const message = String(error?.message || error);
        const content = `Error from tool '${call.name}': ${message}`;
        ctx.trace.end(span, { status: "error", error: message, resultPreview: content.slice(0, 240) });
        results[index] = { ...call, content, error, slyData: callCtx.slyData };
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  for (const result of results) {
    for (const [key, value] of Object.entries(result.slyData || {})) {
      if (changed(initialSly[key], value)) ctx.slyData[key] = value;
    }
  }
  return results;
}

export async function dispatchToolCall(ctx, entry, args, parentSpan, chain) {
  const { trace } = ctx;

  if (entry.kind === "agent") {
    return runAgent(ctx, entry.ref, argsToText(args), parentSpan, chain);
  }

  if (entry.kind === "coded") {
    // Secure default: a coded tool receives NO sly_data unless its spec explicitly
    // grants keys via an allow block. (The old default handed the tool everything —
    // including secrets like backend_token.) Untrusted peer code never sees more
    // than it is declared to need.
    const permitted = filterSlyData(ctx.slyData, allowedDownstreamSly(entry.spec) || []);
    const { result, slyData } = await ctx.sandbox.invoke({
      bundleUrl: ctx.codedToolBundleUrl,
      integrity: ctx.codedToolIntegrity,
      className: entry.spec.class,
      args,
      permittedSly: permitted,
      origin: ctx.displayOrigin,
      parentSpan,
    });
    mergeToolSlyData(ctx, entry.spec, slyData);
    return typeof result === "string" ? result : JSON.stringify(result);
  }

  if (entry.kind === "toolbox") {
    return dispatchRest(ctx, entry, args, parentSpan);
  }

  if (entry.kind === "mcp") {
    if (entry.maxCalls) { // IndustryBridge change: the number of searches on the pass
      const used = ctx.composition.searches ||= new Map(), key = entry.client.url, n = used.get(key) || 0;
      if (n >= entry.maxCalls) return `No more searches on this pass (${entry.maxCalls} used). Answer with what you have.`;
      used.set(key, n + 1);
    }
    if (entry.requiresApproval ?? requiresThirdPartyApproval(entry.ref || entry.client.url, ctx.baseOrigin)) {
      // Discovery was approved separately. Confirm the actual third-party call
      // with the payload the user is about to send. Same-site MCP calls skip both
      // prompts because they do not cross the site's trust boundary.
      const host = hostOfUrl(entry.client.url);
      const requestText = argsToText(args);
      const decision = await ctx.requestConsent?.({
        signal: offSignal(ctx.agentSwitch, ctx.switchKeys || []), parent: parentSpan,
        kind: "mcp", phase: "call", peerLabel: "Destination service", peerOrigin: host,
        requestText,
        est: { totalTokens: Math.round((requestText.length + 80) / 4), costText: ctx.mock ? "$0.00 (mock)" : null },
      });
      if (decision === "decline") {
        ctx.trace.note("consent", { parent: parentSpan, origin: ctx.displayOrigin, peerOrigin: host, phase: "call", decision: "declined" });
        return `The user declined to send this request to ${host}. Continue without it.`;
      }
    }
    const found = await whileOn(ctx.agentSwitch, ctx.switchKeys || [], (signal) => entry.client.callTool(entry.mcpName, args, parentSpan, signal)); // IndustryBridge change
    if (ctx.composition) collectMarks(ctx.composition.madeUp ||= new Map(), found); // names of made-up entries keep their mark in the answer
    if (ctx.composition) collectNames(ctx.composition.names ||= new Set(), found); // only these names may stand in a shortlist (true-names.js)
    if (ctx.pass) ctx.trace.note("found", { parent: parentSpan, origin: ctx.displayOrigin, tool: entry.mcpName, items: foundItems(entry.mcpName, found) }); // for the cards under the answer (../proof.js)
    return found;
  }

  if (entry.kind === "link") {
    const target = await ctx.resolveLink(entry.reference, parentSpan);
    if (!target) return `The user did not link '${entry.reference}'. Continue without it.`;
    return dispatchToolCall(ctx, { kind: "remote", url: target, label: entry.reference }, args, parentSpan, chain);
  }

  if (entry.kind === "remote") {
    let requestText = argsToText(args);
    const host = hostOfUrl(entry.url);
    // IndustryBridge change: another website is reached only with a pass (visitor-pass.js).
    if (ctx.pass) return "An agent from another website cannot contact further websites.";
    if (ctx.agentSwitch?.isOff(peerKey(entry.url))) { stayedOut(ctx.composition, ctx.agentLabel?.(peerKey(entry.url)) || entry.label || host, "off"); return offMessage(entry.label || host); }
    const outside = requiresThirdPartyApproval(entry.url, ctx.baseOrigin);
    const pass = outside ? passFor(ctx.passes, entry.url) : null;
    const gate = pass ? { ...fillPass(pass, args, ctx.question), question: ctx.question, required: pass.required || "", uses: passUses(pass), files: null } : null;
    if (pass) {
      const visits = ctx.composition.visits ||= new Map(), n = visits.get(entry.url) || 0;
      if (n >= pass.per_question) ctx.trace.note("pass_refused", { parent: parentSpan, origin: ctx.displayOrigin, peerOrigin: host, peerUrl: entry.url, what: "again", reason: "one question, one visit" });
      if (n >= pass.per_question) return `${entry.label || host} was already asked for this question. Use the answer you have; do not ask again.`;
      visits.set(entry.url, n + 1);
    }
    if (outside) {
      // The third-party peer has not been fetched yet, so consent genuinely
      // precedes contact. A network published by this same site stays local.
      const est = {
        totalTokens: Math.round((requestText.length + 300) / 4) * 2,
        costText: ctx.mock ? "$0.00 (mock)" : null,
      };
      const decision = await ctx.requestConsent?.({
        // IndustryBridge change: pass the peer address so the page can show its trust card (ib-trust verify_agent, #28).
        signal: offSignal(ctx.agentSwitch, [...(ctx.switchKeys || []), pass && peerKey(entry.url)]), parent: parentSpan,
        kind: "network", peerLabel: entry.label || host, peerOrigin: host, peerUrl: entry.url, requestText: passText(gate.values), est, gate,
      });
      if (decision === "decline") {
        ctx.trace.note("consent", { parent: parentSpan, origin: ctx.displayOrigin, peerOrigin: host, decision: "declined" });
        if (ctx.agentSwitch?.isOff(peerKey(entry.url))) { stayedOut(ctx.composition, ctx.agentLabel?.(peerKey(entry.url)) || entry.label || host, "off"); return offMessage(entry.label || host); }
        stayedOut(ctx.composition, ctx.agentLabel?.(peerKey(entry.url)) || entry.label || host, gate?.closed ? "closed" : "visitor");
        return gate.closed ? `${entry.label || host} could not come in: ${gate.closed} Tell the visitor in one sentence and go on without it.` : `The visitor chose to keep ${entry.label || host} outside, so nothing was sent to it. This is not a failure. Do not ask it again. Say in one sentence that you went on without it because they kept it outside, and that they can ask the same question again and let it in. Then help with what the other agents returned. Name no company, person or event from your own memory.`;
      }
      requestText = passText(gate.values); // as the visitor saw it, or changed it
    }
    const parsed = parseExternalAgent(entry.url, ctx.baseOrigin);
    const budgetReason = consumeRemoteBudget(ctx.composition, `${parsed.origin}::${parsed.agentName}`);
    if (budgetReason) {
      ctx.trace.note("composition_limit", {
        parent: parentSpan, origin: ctx.displayOrigin, target: entry.url,
        reason: budgetReason, remoteCalls: ctx.composition?.remoteCalls,
      });
      return `Skipped ${entry.label || host}: ${budgetReason}. Continue with available results and do not retry it.`;
    }
    // Approved — only now fetch-and-run the peer network.
    let session;
    try {
      const load = () => ctx.resolveRemote(entry.url, chain, parentSpan, pass ? { files: gate.files } : undefined);
      session = await whileOn(ctx.agentSwitch, [...(ctx.switchKeys || []), pass && peerKey(entry.url)], load);
    } catch (err) {
      if (err?.code === "AGENT_OFF" && err.key === peerKey(entry.url)) return offMessage(entry.label || host);
      if (err?.code === "FILES_CHANGED") return `${entry.label || host} could not come in: ${err.message} Tell the visitor in one sentence and go on without it.`;
      if (err?.code === "COMPOSITION_CYCLE" || err?.code === "COMPOSITION_DEPTH") {
        return `Skipped ${entry.label || host}: that network is already in this request's call chain. Continue with available results and do not retry it.`;
      }
      throw err;
    }
    const downstreamSly = filterSlyData(ctx.slyData, allowedDownstreamSly(ctx.network.getAgentSpec(ctx.frontMan)) || []);
    const request = {
      user_message: { type: ChatMessageType.HUMAN, text: requestText },
      sly_data: downstreamSly,
      chat_filter: { chat_filter_type: "MINIMAL" },
    };
    const result = await session.invoke(request, { parentSpan, chain, composition: ctx.composition, pass, agentKey: pass ? peerKey(entry.url) : "", switchKeys: ctx.switchKeys });
    if (pass && ctx.agentSwitch?.isOff(peerKey(entry.url))) return offMessage(entry.label || host);
    if (pass) return asData(entry.label || host, plainAnswer(result?.text ?? result, pass.answer_limit));
    for (const ref of proposalRefs(result)) ctx.allowedActionRefs?.add(ref);
    return result;
  }

  return `Error: unsupported tool kind '${entry.kind}'`;
}

// The model one agent sends. effectiveModel keeps this in step with the settings panel.
function agentModel(ctx, spec) {
  return effectiveModel(ctx.modelOverride, spec?.llm_config?.model_name, ctx.network.config?.llm_config?.model_name);
}

// Dispatcher: the LangChain.js runner when enabled, else the dependency-free
// reference loop. Either way neuro-san-web owns multi-agent orchestration.
const offMessage = (label) => `The visitor turned ${label} off. Do not ask it again. Say in one short sentence that its help is missing, and go on without it.`;

export async function runAgent(ctx, agentName, userText, parentSpan, chain) {
  const source = { origin: ctx.displayOrigin, network: ctx.network.name, agent: agentName, invocation: `cruse-${++invocationSequence}` };
  const budgetReason = consumeAgentBudget(ctx.composition);
  if (budgetReason) {
    ctx.trace.note("composition_limit", {
      parent: parentSpan, origin: ctx.displayOrigin, agent: agentName,
      reason: budgetReason, agentCalls: ctx.composition?.agentCalls,
    });
    return parseAgentResponse(`Skipped ${agentName}: ${budgetReason}. Continue with available results and do not retry it.`, source);
  }
  // Check here so both runners fail closed before tool discovery or a model call.
  // Without a key, skip it: both runners report the missing key first.
  if (ctx.apiKey && ctx.apiKey !== "demo") {
    assertModelForRouter(agentModel(ctx, ctx.network.getAgentSpec(agentName)), ctx.mock, hostOfUrl(ctx.routerBaseUrl));
  }
  // Scope prompt context to this invocation. Never mutate a shared agent spec or
  // ctx: siblings and remote networks can be running concurrently.
  const catalog = ctx.actions?.catalog({ base: ctx.baseOrigin, network: ctx.network.name }) || [];
  const presentationContext = agentPresentationContext(ctx, agentName);
  const context = presentationContext + (presentationContext && ctx.actions ? actionContext(catalog) : "");
  const network = Object.create(ctx.network);
  network.getAgentSpec = (name) => {
    const spec = ctx.network.getAgentSpec(name);
    return name === agentName && spec && context ? { ...spec, instructions: `${spec.instructions || ""}\n\n${context}` } : spec;
  };
  const key = ctx.agentKey || agentName, switchKeys = [...new Set([...(ctx.switchKeys || []), key])]; // IndustryBridge change
  const local = { ...ctx, switchKeys, network, invocation: source.invocation, allowedActionRefs: new Set(catalog.map(a => a.ref)) };
  const run = async () => ctx.externalRunner
    ? await ctx.externalRunner(local, agentName, userText, parentSpan, chain, {
      buildToolTable, dispatchToolCall, executeToolCalls, schemaFor, argsToText,
      applyPendingSteering, runInterruptibleModelCall,
    })
    : await runAgentManual(local, agentName, userText, parentSpan, chain);
  // IndustryBridge change: an agent that is turned off stops here. The one that asked it hears why.
  let raw;
  try { raw = await whileOn(ctx.agentSwitch, switchKeys, run); } catch (err) {
    if (err?.code !== "AGENT_OFF" || err.key !== key) throw err;
    if (ctx.isTop && agentName === ctx.frontMan) throw new AgentOffForVisitor(ctx.agentLabel?.(agentName) || agentName);
    raw = offMessage(ctx.agentLabel?.(key) || agentName);
  }
  const result = parseAgentResponse(raw, source);
  ctx.actions?.validatePresentation(result, local.allowedActionRefs);
  for (const ref of proposalRefs(result)) ctx.allowedActionRefs?.add(ref);
  ctx.trace.note("presentation_proposal", { parent: parentSpan, ...source, presentation: result.presentation, issues: result.presentationIssues });
  ctx.trace.note("agent_result", { parent: parentSpan, ...source, text: result.text, presentation: result.presentation });
  return result;
}

class AgentOffForVisitor extends AgentOff {
  constructor(label) { super("front"); this.message = `${label} is turned off, so the agents cannot take a question. Turn it on in the agents panel.`; }
}

export async function runAgentManual(ctx, agentName, userText, parentSpan, chain) {
  const { network, llm, trace } = ctx;
  const spec = network.getAgentSpec(agentName);
  if (!spec) throw new Error(`agent '${agentName}' not found`);

  const origin = ctx.displayOrigin;
  const isTopFrontMan = ctx.isTop && agentName === ctx.frontMan;
  const agentSpan = trace.start("agent", {
    parent: parentSpan, origin, agent: agentName, network: network.name,
    displayAs: spec.class ? "coded_tool" : "llm_agent", runner: "manual",
    invocation: ctx.invocation, isTopFrontMan,
  });

  try {
    const { toolByName, toolSchemas, off } = await buildToolTable(ctx, spec, chain, agentSpan);
    const toolNames = new Set([...toolByName.keys(), PLAN_END]);

    const sysParts = [];
    if (spec.instructions) sysParts.push(spec.instructions.trim());
    if (spec.command) sysParts.push(spec.command.trim());
    if (off.length) sysParts.push(`The visitor turned these agents off, so you cannot ask them: ${off.join(", ")}. If the question needed one of them, say in one short sentence whose help is missing.`);
    const language = { zh: "Chinese (简体中文)", ms: "Malay (Bahasa Melayu)" }[languageOf(ctx.question)] || ""; // IndustryBridge change: a small model forgets it after long results in English
    const inLanguage = language ? `Write the whole answer in ${language}, headings and evidence too. Names of people, universities, companies and papers stay exactly as they are, and words for a search stay English.` : "";
    if (inLanguage) sysParts.push(inLanguage);
    const messages = [{ role: "system", content: sysParts.join("\n\n") || "You are a helpful agent." }];
    if (isTopFrontMan && ctx.history?.length) messages.push(...ctx.history);
    messages.push({ role: "user", content: userText });

    const model = agentModel(ctx, spec);
    const maxSteps = spec.max_steps || network.config.max_steps || 12;

    let finalText = "";
    const asked = new Set();
    for (let step = 0; step < maxSteps; step++) {
      if (isTopFrontMan) {
        applyPendingSteering(ctx.turnControl, (text) => messages.push({ role: "user", content: text }));
      }
      const onContentDelta = isTopFrontMan ? (t) => ctx.onAnswerDelta?.(t) : undefined;
      const attempt = await runInterruptibleModelCall(isTopFrontMan ? ctx.turnControl : null, (signal) =>
        whileOn(ctx.agentSwitch, ctx.switchKeys || [], (stop) => llm.chat({ model, messages, tools: toolSchemas, origin, parentSpan: agentSpan, onContentDelta,
          signal: signal && stop ? AbortSignal.any([signal, stop]) : signal || stop })));
      if (attempt.interrupted) {
        step -= 1; // steering retries the same model step; it is not an agent step
        continue;
      }
      const res = attempt.value;
      if (isTopFrontMan && ctx.turnControl?.pending.length) {
        step -= 1;
        continue;
      }
      // IndustryBridge change: a step that always follows another one ("ask_next" in the network file). A small model
      // sometimes writes "I am looking for people now" and stops. Then code takes the step: our own next agent, once.
      const [did, next] = res.toolCalls.length ? [] : Object.entries(network.config.ask_next || {}).find(([one, n]) => asked.has(one) && !asked.has(n.agent) && toolByName.has(n.agent)) || [];
      if (next) {
        const brief = messages.findLast((m) => m.role === "tool" && m.name === did)?.content || "";
        res.toolCalls = [{ id: `next-${next.agent}`, type: "function", function: { name: next.agent, arguments: JSON.stringify({ [next.field]: `${ctx.question}\n\n${brief}`.slice(0, 3000) }) } }];
      }
      if (res.toolCalls.length === 0) {
        finalText = res.content;
        break;
      }
      messages.push({ role: "assistant", content: res.content || "", tool_calls: res.toolCalls }); // IndustryBridge change: "" and not null, which one of the free models refuses
      const calls = res.toolCalls.map((tc) => {
        let args = {};
        try { args = tc.function.arguments ? JSON.parse(tc.function.arguments) : {}; }
        catch { args = { request: tc.function.arguments }; }
        return { id: tc.id, name: tc.function.name, args, entry: toolByName.get(tc.function.name) };
      });
      // IndustryBridge change: helpers that work as a pair ("ask_together" in the network file). A small model often asks one
      // and forgets the other, or asks it a step later. Then code asks it at the same time, with the visitor's question: only
      // what the visitor pass lets through goes. A helper that is turned off is not on the table.
      for (const c of calls) asked.add(c.name);
      const extra = Object.entries(network.config.ask_together || {}).filter(([one, pair]) => calls.some((c) => c.name === one) && !asked.has(pair.agent) && toolByName.has(pair.agent))
        .map(([one, pair]) => { asked.add(pair.agent); return { id: `together-${pair.agent}`, name: pair.agent, one, args: Object.fromEntries(pair.fields.map((f) => [f, ctx.question])), entry: toolByName.get(pair.agent) }; });
      trace.note("plan", { parent: agentSpan, origin, agent: agentName, next: takePlan([...calls, ...extra], toolNames) }); // IndustryBridge change
      const all = await executeToolCalls(ctx, [...calls, ...extra], agentSpan, chain), toolResults = all.filter((r) => !r.one);
      for (const r of all.filter((x) => x.one)) toolResults.find((t) => t.name === r.one).content += `\n\n(${r.name} was asked at the same time. Do not call it again. Its answer:)\n${r.content}`;
      for (const result of toolResults) {
        messages.push({ role: "tool", tool_call_id: result.id, name: result.name, content: result.content });
        trace.note("tool_result", { parent: agentSpan, origin, tool: result.name, preview: result.content.slice(0, 200), type: ChatMessageType.AGENT_TOOL_RESULT });
      }
      if (inLanguage) messages.at(-1).content += `\n\n(${inLanguage})`;
    }

    trace.end(agentSpan, { answerChars: finalText.length });
    return finalText;
  } catch (err) {
    trace.fail(agentSpan, err);
    throw err;
  }
}

// Built-in REST toolbox (requests_get / http_get): fetch a URL, attaching a bearer
// token from sly_data if present — an authenticated call to a business backend.
async function dispatchRest(ctx, entry, args, parentSpan) {
  const { trace } = ctx;
  // The configured backend URL is authoritative. A (prompt-injected) model must
  // NOT be able to supply args.url to redirect this authenticated request to an
  // arbitrary origin and exfiltrate the bearer token. A dynamic URL would require
  // an explicit, validated allow-list on the tool spec — none exists here, so the
  // model-supplied url is ignored entirely.
  const url = entry.spec.args?.url;
  if (!url) return `Error: REST tool '${entry.ref}' has no configured URL.`;
  const method = (entry.spec.args?.method || "GET").toUpperCase();
  const headers = {};
  const token = ctx.slyData?.backend_token;
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const span = trace.start("rest_call", {
    parent: parentSpan, origin: ctx.displayOrigin, tool: entry.ref, toolKind: "REST (backend)",
    method, url, headers: token ? { Authorization: "Bearer <redacted>" } : {},
  });
  try {
    const resp = await fetch(url, { method, headers });
    const text = await resp.text();
    if (!resp.ok) throw new Error(`REST ${resp.status}`);
    trace.end(span, { status: "ok", httpStatus: resp.status, preview: text.slice(0, 200) });
    return text;
  } catch (err) {
    trace.fail(span, err);
    return `Error calling ${url}: ${err.message}`;
  }
}
