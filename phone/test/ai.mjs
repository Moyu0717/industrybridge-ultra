// The four agents of a call, played by rules: they answer in the shape the server's agents ask for. Used by phone.e2e.mjs and site.e2e.mjs.
export const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "x-ib-model" };
export const whoAsks = (body) => (body.messages.filter((m) => m.role === "system").map((m) => m.content).join("\n").match(/You are the (Brief writer|Caller|Checker|Note writer)/) || [, "Hotline"])[1];
export function answerOf(body) {
  const who = whoAsks(body), last = String(body.messages.at(-1).content), none = { price_rm: 0, time: 0, time_unit: "weeks", from_brief: "" };
  const o = who === "Brief writer" ? { spoken: "An inspection machine in Melaka flags good solder joints. The company wants fewer false calls." }
    : who === "Checker" ? { said_price: true, agreed: true } : who === "Note writer" ? { note: "They have done this before. They first said thirty eight thousand ringgit." }
    : /thirty eight/.test(last) ? { ...none, heard: "price", say: "", price_rm: 38000, time: 10, time_unit: "weeks" } : /48/.test(last) ? { ...none, heard: "price", say: "", price_rm: 48000, time: 12, time_unit: "weeks" }
    : /data/.test(last) ? { ...none, heard: "question", from_brief: "250,000 labelled JPEG images", say: "There are 250,000 labelled images." } : { ...none, heard: "other", say: "What would you like to know?" };
  return { choices: [{ message: { role: "assistant", content: JSON.stringify(o) }, finish_reason: "stop" }], usage: {} };
}
