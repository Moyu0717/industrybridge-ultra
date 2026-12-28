// receipt.js · the bridge receipt: what an agent from another website got, used and was refused during one visit.
//
//   const receipt = receiptFrom(trace.events, { name: "Sponsor Scout" });   // null when nobody came in
//   const link = await sign(receipt, new URL("receipt.html", base));         // the whole receipt is in the link, after the #
//   paint(element, receipt, { link });
//   const { receipt, changed, mine, signer } = await read(link);             // receipt.html does this
//
// Everything on it comes from the trace of the browser runtime, so an agent cannot write a line of it. It is signed in the
// visitor's browser (ECDSA P-256) with a key that cannot leave that browser. Nothing is sent anywhere: the part of a link
// after the # never reaches a server. The signature proves that the receipt was not changed after it was printed, and
// that two receipts come from the same browser. It does not prove who sat in front of it, and the page says so.
import { qrSvg } from "./qr.js";
import { manifestAddress } from "./trust-card.js";
import { sri } from "./runtime/visitor-pass.js";

const VERDICTS = { green: "same files as before", amber: "first visit, or not sure", none: "not checked" };
const REFUSED = { mcp: "a server of its own", remote: "another website", coded: "running its own code", toolbox: "a web request", again: "a second visit", link: "a new link" };
const clip = (s, n) => String(s ?? "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, n);

// --- from the trace ----------------------------------------------------------
/** Every visit in these events, in order: one question may bring in more than one agent. `nameOf(url)` gives its name. */
export const receiptsFrom = (events, { nameOf = () => "", from = 0 } = {}) => events.slice(from).filter((e) => e.kind === "remote_call" && e.phase === "end")
  .map((e) => receiptFrom(events, { name: nameOf(e.url), from, visit: e.id })).filter(Boolean);
/** The latest visit in these events, or the one with this id; null when nobody came in. `from` skips the events of earlier questions. */
export function receiptFrom(events, { name = "", from = 0, visit = "" } = {}) {
  const list = events.slice(from), spans = new Map(list.filter((e) => e.phase === "start").map((e) => [e.id, e]));
  const call = list.filter((e) => e.kind === "remote_call" && e.phase === "end" && (!visit || e.id === visit)).pop();
  // two agents may live on one website, so the address counts and not only the website
  const its = (e) => e.peerOrigin === call.peerOrigin && (!call.url || !(e.peerUrl || e.url) || (e.peerUrl || e.url) === call.url);
  const start = call && spans.get(call.id), files = list.filter((e) => e.kind === "remote_fetch" && e.phase === "end" && e.files && its(e)).pop();
  if (!start || !files) return null;
  const inside = (id) => { for (let i = 0; id && i < 60; i++) { if (id === call.id) return true; id = spans.get(id)?.parent; } return false; };
  const uses = new Map();
  for (const e of list) {
    if (e.kind !== "mcp_call" || e.phase !== "start" || e.method !== "tools/call" || !inside(e.parent)) continue;
    let tool = ""; try { tool = (typeof e.args === "string" ? JSON.parse(e.args) : e.args)?.name || ""; } catch { /* not JSON */ }
    uses.set(tool, (uses.get(tool) || 0) + 1);
  }
  const refused = list.filter((e) => e.kind === "pass_refused" && (e.what === "again" ? its(e) : inside(e.parent))).map((e) => e.what);
  const checked = list.filter((e) => e.kind === "gate" && e.target === "network" && e.state === "checked" && its(e)).pop();
  const said = list.filter((e) => e.kind === "agent_result" && inside(e.parent)).pop();
  return {
    name: clip(name || call.brand || call.network, 60), address: clip(files.url, 300), at: Math.round((start.wall || Date.now()) / 1000), seconds: Math.round((call.durationMs || 0) / 100) / 10,
    verdict: checked?.verdict in VERDICTS ? checked.verdict : "none", manifest: files.files.manifest, network: files.files.network,
    got: String(start.requestPayload?.user_message?.text || "").split("\n").filter(Boolean).slice(0, 8).map((l) => { const [, k, v] = /^([^:]{1,40}): ([\s\S]*)$/.exec(l) || [, "Text", l]; return [clip(k, 40), clip(v, 200)]; }),
    uses: [...uses].slice(0, 6).map(([t, n]) => [clip(t, 40), n]), refused: [...new Set(refused)].filter((w) => w in REFUSED), said: String(said?.text || "").length, finished: call.status !== "error",
  };
}

// --- short, for the link and the QR code ----------------------------------------
const pack = (r) => JSON.stringify([1, r.at, r.name, r.address, r.verdict, r.manifest.replace("sha256-", ""), r.network.replace("sha256-", ""), r.got, r.uses, r.refused, r.said, r.seconds, r.finished ? 1 : 0]);
function unpack(text) {
  const a = JSON.parse(text), str = (v, n) => { if (typeof v !== "string" || v.length > n) throw new Error("not a receipt"); return clip(v, n); }, num = (v) => { if (!Number.isFinite(v) || v < 0) throw new Error("not a receipt"); return v; };
  if (!Array.isArray(a) || a[0] !== 1 || a.length !== 13 || a[7].length > 8 || a[8].length > 6 || a[9].length > 8) throw new Error("not a receipt");
  const hash = (v) => { if (!/^[A-Za-z0-9+/]{43}=$/.test(v)) throw new Error("not a receipt"); return "sha256-" + v; };
  return { at: num(a[1]), name: str(a[2], 60), address: str(a[3], 300), verdict: a[4] in VERDICTS ? a[4] : "none", manifest: hash(a[5]), network: hash(a[6]),
    got: a[7].map(([k, v]) => [str(k, 40), str(v, 200)]), uses: a[8].map(([t, n]) => [str(t, 40), num(n)]), refused: a[9].filter((w) => Object.hasOwn(REFUSED, w)), said: num(a[10]), seconds: num(a[11]), finished: a[12] === 1 };
}
const to64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const from64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const hex = async (bytes) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
const short = (h) => `${h.slice(0, 4)}-${h.slice(4, 8)}`;

// --- the key of this browser ------------------------------------------------------
const ALG = { name: "ECDSA", namedCurve: "P-256" }, SIGN = { name: "ECDSA", hash: "SHA-256" };
const store = (mode, run) => new Promise((resolve, reject) => {
  const open = indexedDB.open("ib-receipts", 1);
  open.onupgradeneeded = () => open.result.createObjectStore("keys");
  open.onerror = () => reject(open.error);
  open.onsuccess = () => { const t = open.result.transaction("keys", mode), q = run(t.objectStore("keys")); t.oncomplete = () => { open.result.close(); resolve(q.result); }; t.onerror = () => reject(t.error); };
});
let ready = null;
/** Made once and kept: the private half is not extractable, so not even this page can read it. */
const browserKey = () => ready ??= (async () => {
  const kept = await store("readonly", (s) => s.get("mine")).catch(() => null);
  if (kept) return kept;
  const pair = await crypto.subtle.generateKey(ALG, false, ["sign", "verify"]);
  await store("readwrite", (s) => s.put(pair, "mine")).catch(() => {});   // a private window: the key lasts until the page closes
  return pair;
})();
const publicPart = async (pair) => new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));

/** The link that carries the signed receipt. Also fills in receipt.no and receipt.signer. */
export async function sign(receipt, page) {
  const pair = await browserKey(), body = new TextEncoder().encode(pack(receipt)), key = await publicPart(pair);
  receipt.no = short(await hex(body)); receipt.signer = short(await hex(key));
  const link = new URL(page); link.hash = [to64(body), to64(key), to64(await crypto.subtle.sign(SIGN, pair.privateKey, body))].join(".");
  return link.href;
}

/** Reads a link, or only its part after the #. Throws when it is not a receipt at all. */
export async function read(link) {
  const parts = String(link).trim().replace(/^[^#]*#/, "").split(".");
  if (parts.length !== 3 || String(link).length > 8000) throw new Error("This is not a receipt.");
  let body, key, signature, receipt;
  try { [body, key, signature] = parts.map(from64); receipt = unpack(new TextDecoder().decode(body)); } catch { throw new Error("This is not a receipt, or a part of it is missing."); }
  const good = await crypto.subtle.importKey("raw", key, ALG, true, ["verify"]).then((k) => crypto.subtle.verify(SIGN, k, signature, body)).catch(() => false);
  const kept = await store("readonly", (s) => s.get("mine")).catch(() => null);
  receipt.no = short(await hex(body)); receipt.signer = short(await hex(key));
  return { receipt, changed: !good, mine: good && !!kept && to64(await publicPart(kept)) === parts[1] };
}

/** Loads the agent's files from its website and compares them with the receipt. "same", "changed", or "gone" with a reason. */
export async function compareNow(receipt, { fetchImpl = fetch } = {}) {
  const url = new URL(receipt.address);
  if (url.hostname.endsWith(".invalid")) return { state: "none", why: "This agent was written in a browser tab. It has no website." };
  if (!/^https?:$/.test(url.protocol)) return { state: "gone", why: "Its address is not a website." };
  try {
    const [at, name] = manifestAddress(receipt.address).split("#"), manifestUrl = name ? at : new URL("agent-manifest.json", new URL("./", url)).href, get = async (u) => { const r = await fetchImpl(u, { cache: "no-store", credentials: "omit" }); if (!r.ok) throw new Error(`it answered ${r.status}`); return r.text(); };
    const manifest = await get(manifestUrl), entry = JSON.parse(manifest).networks?.find((n) => n.name === (name || url.pathname.split("/").filter(Boolean).pop()));
    if (!entry) throw new Error("this agent is no longer there");
    const print = (t) => sri(new TextEncoder().encode(t)), network = await get(new URL(entry.hocon, manifestUrl).href);
    return await print(manifest) === receipt.manifest && await print(network) === receipt.network ? { state: "same" } : { state: "changed" };
  } catch (e) { return { state: "gone", why: `Its files could not be loaded: ${e.message}.` }; }
}

// --- on paper ----------------------------------------------------------------------
const CSS = `
.rc{position:relative;width:min(340px,100%);margin:0 auto;padding:26px 22px 24px;background:#fffef9;color:#24221c;font:13px/1.5 ui-monospace,"Cascadia Mono",Consolas,Menlo,monospace;filter:drop-shadow(0 1px 1px rgba(40,30,10,.22)) drop-shadow(0 10px 18px rgba(40,30,10,.16));
  clip-path:polygon(0 6px,2.5% 0,5% 6px,7.5% 0,10% 6px,12.5% 0,15% 6px,17.5% 0,20% 6px,22.5% 0,25% 6px,27.5% 0,30% 6px,32.5% 0,35% 6px,37.5% 0,40% 6px,42.5% 0,45% 6px,47.5% 0,50% 6px,52.5% 0,55% 6px,57.5% 0,60% 6px,62.5% 0,65% 6px,67.5% 0,70% 6px,72.5% 0,75% 6px,77.5% 0,80% 6px,82.5% 0,85% 6px,87.5% 0,90% 6px,92.5% 0,95% 6px,97.5% 0,100% 6px,100% 100%,0 100%)}
.rc h3{font:500 23px/1.1 var(--font-pixel,ui-monospace,monospace);text-align:center;margin:0 0 4px}
.rc .rc-when{text-align:center;margin:0 0 12px;color:#6a675c}
.rc dl{margin:0;padding:10px 0;border-top:1px dashed #9b978a;display:grid;grid-template-columns:86px minmax(0,1fr);gap:3px 10px}
.rc dt{color:#6a675c}.rc dd{margin:0;overflow-wrap:anywhere}
.rc h4{grid-column:1/-1;margin:0 0 2px;font:600 13px/1.4 inherit;font-family:inherit}
.rc .rc-none{grid-column:1/-1;color:#6a675c}
.rc-qr{border-top:1px dashed #9b978a;padding-top:14px;text-align:center}
.rc-qr svg{display:block;width:calc(var(--squares) * 3px);max-width:100%;margin:0 auto 8px} /* whole pixels for each square: at 2.4 px a camera could not read it */
.rc-qr p{margin:0;color:#6a675c}
@media (prefers-reduced-motion:no-preference){.rc-print{overflow:hidden;animation:rc-out 1.5s steps(26) both}@keyframes rc-out{from{max-height:0}to{max-height:1100px}}}
`;
export function paint(el, r, { link = "", printing = false } = {}) {
  const doc = el.ownerDocument, make = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  if (!doc.getElementById("receipt-css")) { const s = doc.createElement("style"); s.id = "receipt-css"; s.textContent = CSS; doc.head.append(s); }
  const paper = make("article", "rc"); paper.setAttribute("aria-label", `Bridge receipt ${r.no || ""}`);
  const rows = (title, list, none) => { const dl = make("dl"); dl.append(make("h4", "", title)); if (!list.length) dl.append(make("div", "rc-none", none)); for (const [k, v] of list) dl.append(make("dt", "", k), make("dd", "", v)); paper.append(dl); };
  let host = r.address; try { host = new URL(r.address).host; } catch { /* shown as it is */ }
  const tail = (h) => h.replace("sha256-", "").slice(0, 12);
  paper.append(make("h3", "", "Bridge receipt"), make("p", "rc-when", `${new Date(r.at * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })} · No. ${r.no || ""}`));
  rows("Who came in", [["Agent", r.name], ["From", host], ["Check", VERDICTS[r.verdict]], ["Its files", `${tail(r.manifest)}\n${tail(r.network)}`]]);
  rows("What it got", r.got, "Nothing");
  rows("What it used", r.uses.map(([t, n]) => [`${n} ×`, t.replace(/_/g, " ")]), "Nothing but its own files");
  rows("What it was refused", r.refused.map((w) => ["✕", REFUSED[w]]), "It asked for nothing else");
  rows("What it left behind", [["Answer", r.finished ? `${r.said.toLocaleString("en-GB")} characters, after ${r.seconds} s` : "none, it could not finish"], ["Signed", `with key ${r.signer || ""}`]]);
  const code = link ? qrSvg(link, { label: "QR code of this receipt" }) : "";
  if (code) { const q = make("div", "rc-qr"); q.innerHTML = code; q.append(make("p", "", "Scan to check it")); paper.append(q); }
  const roll = make("div", printing ? "rc-print" : ""); roll.append(paper); el.replaceChildren(roll);
  return paper;
}

const BOX = `
.rc-box{border:0;padding:0;width:min(420px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;background:none;color:inherit;scrollbar-width:thin}
.rc-box::backdrop{background:rgba(24,20,12,.62)}
.rc-box .rc-in{padding:14px 14px 18px}
.rc-does{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;padding:14px 0 4px}
.rc-does :is(a,button){min-height:44px;display:inline-flex;align-items:center;padding:0 16px;border:0;border-radius:999px;background:#fff;color:#121210;font:600 14px/1 var(--font-body,system-ui,sans-serif);text-decoration:none;cursor:pointer;box-shadow:0 3px 12px rgba(0,0,0,.25)}
.rc-does .main{background:#a6e86b;color:#142008}
@media (max-width:859px){.rc-side{position:sticky;bottom:0}}
@media (min-width:860px){.rc-box.two{width:min(840px,calc(100vw - 24px))}.two .rc-in{display:grid;grid-template-columns:340px minmax(0,1fr);gap:26px;align-items:start}.two .rc-side{position:sticky;top:14px}.two .rc-qr{border:0;padding:14px 14px 12px;background:#fffef9;color:#24221c;font:13px/1.5 ui-monospace,Consolas,monospace}.two .rc-qr svg{width:calc(var(--squares) * 4px)}}
.rc-does :focus-visible{outline:3px solid #fff;outline-offset:2px}
`;
/** Signs the receipt and shows it in a window over the page. `page` is the address of receipt.html. */
export async function showReceipt(receipt, page) {
  const link = await sign(receipt, page), d = document.createElement("dialog");
  if (!document.getElementById("receipt-box-css")) { const s = document.createElement("style"); s.id = "receipt-box-css"; s.textContent = BOX; document.head.append(s); }
  d.className = "rc-box"; d.setAttribute("aria-label", "Bridge receipt");
  d.innerHTML = `<div class="rc-in"><div class="rc-here"></div><div class="rc-side"><div class="rc-does"><a class="main" target="_blank" rel="noopener">Check it</a><button type="button" class="rc-copy">Copy the link</button><button type="button" class="rc-close">Close</button></div></div></div>`;
  document.body.append(d); paint(d.querySelector(".rc-here"), receipt, { link, printing: true });
  const code = d.querySelector(".rc-qr");
  if (code && matchMedia("(min-width:860px)").matches) { d.classList.add("two"); d.querySelector(".rc-side").prepend(code); } // beside the paper, so that it can be scanned without scrolling
  d.querySelector("a").href = link;
  d.querySelector(".rc-close").onclick = () => d.close();
  d.querySelector(".rc-copy").onclick = async (e) => { const b = e.target, ok = await navigator.clipboard.writeText(link).then(() => true, () => false); b.textContent = ok ? "Copied" : "Copy it from “Check it”"; setTimeout(() => { b.textContent = "Copy the link"; }, 2200); };
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  d.addEventListener("close", () => d.remove());
  d.showModal(); d.querySelector("a").focus({ preventScroll: true }); d.scrollTop = 0;
  return link;
}
