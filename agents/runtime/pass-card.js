// pass-card.js — IndustryBridge addition: the card at the door for an agent from another website.
//
// It asks the trust check first (ib-trust verify_agent, #28). A red card blocks the contact and has no Allow button, and
// without the files that were checked the gate stays shut. Otherwise the visitor sees the fields of the visitor pass, may
// change them, and lets the agent in once. What the card shows is exactly what is sent.
import { refusePass, whatLeaves } from "./visitor-pass.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// A long line gets a box of several rows, so that the visitor sees all of what is sent.
const field = (v) => { const same = `data-key="${esc(v.key)}" maxlength="${v.maxLength}" autocomplete="off"`; return v.maxLength >= 80
  ? `<label class="long"><span>${esc(v.label)}</span><textarea ${same} rows="${v.maxLength > 80 ? 3 : 2}">${esc(v.value)}</textarea></label>`
  : `<label><span>${esc(v.label)}</span><input ${same} value="${esc(v.value)}"${v.type === "integer" ? ' inputmode="numeric"' : ""} /></label>`; };

/**
 * info is what the engine asks (engine.js, requestConsent); mount(el) puts the card on the page and may be called again.
 * Resolves to "allow" or "decline".
 */
export const askAtDoor = (info, { trustCheck, mount, status = () => {} }) => new Promise((resolve) => {
  const gate = info.gate || { values: [], uses: [] };
  const el = document.createElement("div");
  el.className = "ns-msg bot ns-consent ns-pass";
  const show = (html) => { el.innerHTML = html; mount(el); };
  let answered = false;
  const finish = (decision, text) => {
    if (answered) return; answered = true;
    el.querySelector(".ns-consent-actions")?.remove(); el.querySelectorAll("[data-key]").forEach((i) => { i.disabled = true; });
    const done = document.createElement("div"); done.className = "ns-consent-done"; done.textContent = text; el.append(done);
    status(decision === "allow" ? `Contacting ${info.peerLabel}…` : "Skipping that partner…", true);
    resolve(decision);
  };
  info.signal?.addEventListener("abort", () => finish("decline", "✕ You turned it off"), { once: true });
  const check = async () => {
    if (typeof trustCheck !== "function") return { verdict: "none" };
    try { return await trustCheck(info); } catch { return { verdict: "none" }; }
  };
  const ask = async () => {
    const trust = await check();
    if (answered) return;
    info.onTrust?.({ verdict: trust.verdict, files: !!(trust.card?.sri?.network && trust.card?.sri?.manifest), firstVisit: !!trust.card?.checks?.first_seen, reason: trust.card?.reasons?.[0] || "" });
    if (trust.verdict === "red") {
      gate.closed = "the trust check refused it.";
      show(`<div class="ns-consent-title">Not contacting <b>${esc(info.peerLabel)}</b></div><div class="ns-consent-sub">${esc(info.peerOrigin)}</div>${trust.html || ""}`);
      return finish("decline", "✕ Blocked by the trust check");
    }
    // No check, or a check that did not see the files: the gate stays shut. The visitor may only check again.
    if (!trust.card?.sri?.network || !trust.card?.sri?.manifest) {
      gate.closed = "its files could not be checked.";
      show(`<div class="ns-consent-title">${esc(info.peerLabel)} has to wait outside</div>` +
        `<div class="ns-consent-why">Its files could not be checked just now, so nothing was sent.</div>${trust.html || ""}` +
        `<div class="ns-consent-actions"><button data-d="retry" class="main">Check again</button><button data-d="decline" class="ghost">Go on without it</button></div>`);
      el.querySelector("[data-d=retry]").onclick = (e) => { e.target.disabled = true; e.target.textContent = "Checking…"; ask(); };
      el.querySelector("[data-d=decline]").onclick = () => finish("decline", "✕ Went on without it");
      return;
    }
    gate.closed = ""; gate.files = trust.card.sri;
    status(`Waiting for your OK to contact ${info.peerLabel}…`);
    show(`<div class="ns-consent-title">${esc(info.title || `Let ${info.peerLabel} in?`)}</div>` +
      `<div class="ns-consent-sub">${esc(info.peerOrigin)}</div>` + (info.about ? `<div class="ns-consent-why">${esc(info.about)}</div>` : "") +
      `<dl class="ns-pass-rows"><dt>It will get</dt><dd>${gate.values.map(field).join("")}` +
      `${gate.left ? `<small>Words that are not in your question were left out. You can change these lines.</small>` : ""}<small class="ns-pass-why" role="alert"></small></dd>` +
      (gate.question ? `<dt>Your question</dt><dd><p class="ns-pass-q"></p><small>Only the green words go out. The rest stays here.</small></dd>` : "") +
      `<dt>It may use</dt><dd>${gate.uses.length ? gate.uses.map(esc).join("<br>") : "Nothing else"}</dd>` +
      `<dt>It never gets</dt><dd>Your login, your contact details, this chat</dd></dl>` + (trust.html || "") +
      `<div class="ns-consent-actions"><button data-d="allow" class="main">Let it in once</button><button data-d="decline" class="ghost">Not now</button></div>`);
    const now = () => gate.values.map((v) => ({ ...v, value: el.querySelector(`[data-key="${CSS.escape(v.key)}"]`).value.replace(/\s+/g, " ").trim() }));
    const q = el.querySelector(".ns-pass-q"); // follows what the visitor types on the card
    const paint = () => { if (q) q.innerHTML = whatLeaves(gate.question, now()).map((p) => (p.goes ? esc(p.text).replace(/^(\s*)([\s\S]*?)(\s*)$/, "$1<mark>$2</mark>$3") : esc(p.text))).join(""); };
    paint(); el.querySelectorAll("[data-key]").forEach((i) => i.addEventListener("input", paint));
    el.querySelector("[data-d=allow]").onclick = () => {
      const values = now();
      const why = refusePass(values, gate.required);
      if (why) { el.querySelector(".ns-pass-why").textContent = why; return; }
      gate.values = values;
      finish("allow", "✓ Let in once");
    };
    el.querySelector("[data-d=decline]").onclick = () => finish("decline", "✕ Declined");
  };
  status(`Checking ${info.peerLabel} before asking you…`);
  ask();
});
