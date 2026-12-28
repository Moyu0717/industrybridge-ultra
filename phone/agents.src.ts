// Entry point of phone/agents.js: the phone line and its agents, the ones the server runs, bundled for a call on the
// screen (node trial/tools/build-agents.mjs). Nothing here is a copy: the page only replaces Twilio, the database and the mail.
export { ASK_AGENTS, AskRole } from "../supabase/functions/_shared/ask_call.ts";
export { answered, askRole, callNews, hangUp, resultLines, startAsk } from "../supabase/functions/_shared/phone_out.ts";
export { callToken, HOTLINE_AGENTS, twiml, VOICE, VoiceSession } from "../supabase/functions/_shared/voice.ts";
export { inFigures, understand } from "../supabase/functions/_shared/understand.js";
export { Watch } from "../supabase/functions/_shared/watch.ts";
export { createLlm } from "../supabase/functions/_shared/llm/router.ts";
export { MemoryStore } from "../supabase/functions/_shared/llm/store.ts";
import { IB_DATA, IB_MATCH } from "../supabase/functions/_shared/mcp/tools.ts";
/** Name, description and arguments of the search tools; the page asks the public MCP servers for the answers. */
export const TOOLS = [["ib-data", IB_DATA], ["ib-match", IB_MATCH]].flatMap(([server, s]: any) => s.tools.map((t: any) => ({ server, name: t.name, description: t.description, inputSchema: t.inputSchema })));
