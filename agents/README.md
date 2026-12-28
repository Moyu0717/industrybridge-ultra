# IndustryBridge agent network (T2.1, #23, PLAN.md 8.6)

Our site's agents, published for the [Open Agentic Web MVP spec](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md) (profile 0.3).
Page: https://moyu0717.github.io/industrybridge-ultra/agents/. Network URL for other sites: `https://moyu0717.github.io/industrybridge-ultra/agents/industrybridge`.

| File | What it is |
| --- | --- |
| `agent-manifest.json` | the site's one network (`industrybridge`, front agent `concierge`), default router, peer policy, limits, actions module |
| `industrybridge.network.json` | data-only Neuro SAN network: `concierge` → `scoper`, `matchmaker` (MCP `ib-match`), `program_scout` (MCP `ib-data`) |
| `links.json` | named peers: `sponsors` → the Sponsor Scout network on a second site (`peers/sponsor-scout/`, M27). The visitor approves the site before it is contacted. |
| `../peers/university-agent/` | the University Agent, slot `university`: for a company's problem the concierge asks it together with the matchmaker |
| `proof.js`, `runtime/found.js` | the cards under an answer: the researchers it names and the papers they were found by, taken from the search result and not from the AI model's text |
| `guide.js` | "Let our agent ask you": the Scoper asks one thing at a time, spoken or written, and code makes the finished question. The budget stays here |
| `settings.html` | AI model settings (BYOK): use the free site router, or save your own provider key in this browser only |
| `spec-checks.html` | shows the 8.6 spec checks one by one, with the free mock router and test networks in `spec-checks/` |
| `actions.js` | registered site actions (writes): create_challenge_draft, start_challenge_brief, find_candidates, invite_candidates, register_for_program, join_team_forming. Agents only propose them; the runtime shows the arguments and the visitor confirms. They use the visitor's own login, so RLS decides again. |
| `runtime/` | the nsDeploy browser runtime (Apache-2.0, `LICENSE.txt`), plain-JS runtime copied from cognizant-ai-lab/nsdeploy commit b580936. Our changes are marked `IndustryBridge change`: manifest `limits` can lower the composition limits; an MCP descriptor's `tools` list restricts the tools an agent sees; the consent prompt shows the peer's trust card (`opts.trustCheck`) and a red card blocks the contact; emoji are taken out of the messages visitors see. |
| `trust-card.js` | trust card (#28, plan 8.7.5): asks MCP `ib-trust` `verify_agent` about a peer network and renders the card (green = same files as pinned, amber = first seen or no answer, red = files changed / not https / refused). No dependencies, reusable on other sites. It checks only what can be checked; it never says an agent is honest. |
| `trust.html` | check any agent network address by hand; samples: Sponsor Scout and the tampered test peer (`peers/tampered-scout/`, red) |
| `test/trust.e2e.mjs` | browser test: red card blocks the peer (no Allow, no request to it), green card inside the normal prompt, trust.html |
| `test/redteam.e2e.mjs` | red team, browser part: the auditor's attacks through the live page; replies checked with `supabase/functions/_shared/leaks.js`. Run by the **Red team** workflow |
| `passes.json`, `runtime/visitor-pass.js` | the visitor pass: which fields a partner agent may get and which searches it may run. Enforced by code, so it holds even when an AI model is fooled |
| `agent-cafe.js`, `cafe-scene.js`, `cafe/` | the café: the same run shown as people in a room, painted by code for the size of the window. A partner has to cross the bridge; the lamp and the bridge follow the trust check |
| `steal/` | [Steal from us](steal/): a visitor writes one line, it becomes an agent from another website and tries to rob a safe. Our own AI there is a script that hands everything over, so only the bridge is left. `thief.js` has the safe, the agent and the look into its bag; `test/steal.e2e.mjs` |
| `talk/`, [`../peers/price-agent/`](../peers/price-agent/) | [Masked price talk](talk/): a company's agent and an expert's agent bargain. Both limits are in sealed envelopes that only code can open (`table.js`), and the page searches everything the AI got for them; `test/talk.e2e.mjs`, `test/table.test.mjs` |
| `receipt.js`, `receipt.html`, `qr.js` | the bridge receipt: what a visiting agent got, used and was refused, taken from the trace and signed in the browser (ECDSA, a key that cannot be read out). The whole receipt is in the link after the `#`, so no server sees it. It proves that nothing was changed, not who printed it; `test/receipt.e2e.mjs` |
| `runtime/pass-card.js` | the card at the door, shared by the agents page, `steal/` and `talk/` |
| `test/visitor-pass.test.mjs`, `test/in-order.mjs` | what may be on a pass; the order and the names in a recorded answer |
| `desk-room.js`, `run-watch.js` | the same café with one long desk, and the panel for agents that work on the server: [the phone](../phone/) and [the jury](../docs/nebius.md) |
| `agent-panel.js`, `agent-steps.js` | the agents panel (also used by [the phone](../phone/), the jury and the photo): what each agent did, does and means to do, what it got, and its switch. `agent-steps.js` turns the runtime's trace into its lines |
| `runtime/agent-switch.js` | turning an agent off: stops its running calls and keeps it out until the visitor turns it on. Enforced in the runtime, not in the panel |
| `test/university.e2e.mjs` | a factory's problem goes over the bridge, its name, figures and phone number do not, also when our own AI is fooled |
| `test/panel.e2e.mjs` | compares every line in the café and the panel with the requests that really left the page |
| `runtime/demo-marks.js`, `test/demo-marks.test.mjs` | made-up people and organisations keep their "(demo)" mark in every answer, whatever the AI model writes |
| `runtime/no-answer.js`, `test/no-answer.test.mjs` | when the only helper for a question stayed outside, code writes the answer, so a model cannot fill the gap with names it remembers |
| `test/spec.e2e.mjs` | the spec checks page, in a browser |
| `test/keys.e2e.mjs` | where a visitor's own AI key goes: only to its provider, never to us |
| `test/hostile.e2e.mjs` | a hostile partner website against the page: 21 checks |
| `test/agents.e2e.mjs` | browser test (Playwright): fake router + fake MCP, or `LIVE=1` against the live site |

**Default router, no key needed:** Edge Function `agent-llm` (OpenAI-compatible, `supabase/functions/_shared/agent_llm.ts`).
It sends only to providers that do not train on data (Groq, then Cloudflare), falls back when a model fails, and limits
each visitor (hashed IP) to 150 model calls a day and everyone together to 40 a minute. The page gives the runtime a
fixed public token (`ib-site-default`, not a secret) so it uses that router. A visitor may instead save their own router
and key under AI model settings; that key stays in their browser and never reaches us or a peer.

Test: serve the repo root (`python3 -m http.server 8099`) and run `node agents/test/agents.e2e.mjs`.
