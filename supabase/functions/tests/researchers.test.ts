// find_researchers (University Agent): people from public records of papers. The outside services are played here.
import { assert, assertEquals, assertRejects } from "jsr:@std/assert@1";
import { byPerson, findResearchers, fitOf, forget, stateOf, topicWords, universityIn } from "../_shared/mcp/researchers.ts";
import { type ToolCtx, ToolError } from "../_shared/mcp/server.ts";

const UTEM = { display_name: "Universiti Teknikal Malaysia Melaka", country_code: "MY", type: "education" }, USM = { display_name: "Universiti Sains Malaysia", country_code: "MY", type: "education" };
const author = (id: string, name: string, at: unknown) => ({ author: { id: `https://openalex.org/${id}`, display_name: name }, institutions: [at] });
const paper = (id: string, title: string, authorships: unknown[], more = {}) => ({ id, doi: `https://doi.org/10.1000/${id}`, display_name: title, publication_year: 2024, cited_by_count: 3, primary_location: null, authorships, ...more });
const cr = (title: string, author: unknown[], more = {}) => ({ DOI: "10.1000/c", title: [title], author, issued: { "date-parts": [[2023]] }, "is-referenced-by-count": 4, ...more });
const at = (name: string) => [{ name }];

function world(play: { openalex?: unknown[] | number; crossref?: unknown[] | number }, more: Partial<ToolCtx> = {}) {
  forget(); const asked: URL[] = [];
  const f = ((u: URL) => {
    asked.push(new URL(u)); const alex = new URL(u).host === "api.openalex.org", p = alex ? play.openalex ?? 429 : play.crossref ?? 503;
    return Promise.resolve(typeof p === "number" ? new Response("no", { status: p }) : Response.json(alex ? { results: p } : { message: { items: p } }));
  }) as unknown as typeof fetch;
  return { asked, ctx: { env: () => undefined, fetch: f, rpc: () => Promise.reject(new Error("no")), ...more } as ToolCtx };
}

Deno.test("one person's papers stand together, the state that was asked for comes first", async () => {
  const w = world({ openalex: [
    paper("w1", "Solder joint inspection with X-ray", [author("A1", "Aminah Contoh", USM), author("A9", "Foreign Partner", { display_name: "MIT", country_code: "US", type: "education" }), author("A2", "Lim Contoh", USM)]),
    paper("w2", "Solder joint voids", [author("A3", "Ravi Contoh", UTEM)]), paper("w3", "X-ray of solder joints", [author("A3", "Ravi Contoh", UTEM)]),
  ] });
  const r = await findResearchers({ query: "solder joint X-ray", state: "Melaka" }, w.ctx);
  assertEquals(r.source, "OpenAlex");
  assertEquals(r.researchers.map((p) => p.name), ["Ravi Contoh", "Aminah Contoh", "Lim Contoh"]);
  assertEquals([r.researchers[0].fitting_papers, r.researchers[0].state, r.researchers[1].papers[0].role, r.researchers[2].papers[0].role], [2, "Melaka", "first author", "last author"]);
  assertEquals(w.asked[0].searchParams.get("filter")?.split(",").slice(0, 2), ["title_and_abstract.search:solder joint x-ray", "institutions.country_code:MY"]);
});

Deno.test("OpenAlex is busy: Crossref answers, and papers that share one word are left out", async () => {
  const w = world({ openalex: 429, crossref: [
    cr("Detection of <i>solder</i> joint voids", [{ given: "Siti", family: "Contoh", affiliation: at("Faculty of Engineering, Universiti Malaya, 50603 Kuala Lumpur, Malaysia. siti@um.example.my") }, { given: "John", family: "Elsewhere", affiliation: at("University of Leeds, UK") }]),
    cr("Joint pain in older adults", [{ given: "Dr", family: "Unrelated", affiliation: at("Universiti Malaya, Malaysia") }]),
  ] });
  const r = await findResearchers({ query: "solder joint voids" }, w.ctx);
  assertEquals([r.source, r.researchers.length], ["Crossref", 1]);
  assertEquals([r.researchers[0].name, r.researchers[0].university, r.researchers[0].papers[0].title, r.researchers[0].papers[0].doi], ["Siti Contoh", "Universiti Malaya", "Detection of solder joint voids", "https://doi.org/10.1000/c"]);
  assert(!JSON.stringify(r).includes("@"), "no address leaves");
});

Deno.test("somebody who took their card off IndustryBridge is not named here either", async () => {
  const play = { openalex: [paper("w1", "Solder voids", [author("A1", "Aminah Contoh", USM), author("A2", "Lim Contoh", USM), ])] };
  const names = async (gone: { name: string; openalex_id: string | null }[]) => (await findResearchers({ query: "solder voids" }, world(play, { optedOut: () => Promise.resolve(gone) }).ctx)).researchers.map((p) => p.name);
  assertEquals(await names([{ name: "Somebody Else", openalex_id: "A1" }]), ["Lim Contoh"]);
  assertEquals(await names([{ name: "LIM  contoh", openalex_id: null }]), ["Aminah Contoh"]);
  await assertRejects(() => findResearchers({ query: "solder voids" }, world(play, { optedOut: () => Promise.reject(new Error("down")) }).ctx)); // if that list cannot be read, nobody is named
});

Deno.test("both services down is said plainly; nothing found is an empty list; the same question costs one search", async () => {
  const e = await assertRejects(() => findResearchers({ query: "solder voids" }, world({}).ctx), ToolError); assert(/did not answer/.test(e.message));
  assertEquals((await findResearchers({ query: "solder voids" }, world({ openalex: [], crossref: [] }).ctx)).researchers, []);
  await assertRejects(() => findResearchers({ query: "the of and" }, world({}).ctx), ToolError);
  const w = world({ openalex: [paper("w1", "Solder voids", [author("A1", "Aminah Contoh", USM)])] });
  await findResearchers({ query: "solder voids" }, w.ctx); await findResearchers({ query: "Solder, voids" }, w.ctx); assertEquals(w.asked.length, 1);
});

Deno.test("different papers come before a second author of the same paper; a name in capitals is written normally", async () => {
  const w = world({ openalex: [paper("w1", "Solder voids and solder", [author("A1", "SITI CONTOH", USM), author("A2", "Lim Contoh", USM)]), paper("w2", "Voids", [author("A3", "Ravi Contoh", USM)], { publication_year: 2017 })] });
  assertEquals((await findResearchers({ query: "solder voids", limit: 3 }, w.ctx)).researchers.map((p) => p.name), ["Siti Contoh", "Ravi Contoh", "Lim Contoh"]);
});

Deno.test("words, universities and states", () => {
  assertEquals(topicWords("We need the PCB defects, PCB!"), ["pcb", "defects"]);
  assertEquals(fitOf(["defects", "detection"], "Defect detector for boards"), 1);
  assertEquals(fitOf(["voids", "solder"], "Avoiding noise"), 0);
  assertEquals(universityIn("Faculty X, Universiti Teknikal Malaysia Melaka (UTeM), 76100 Durian Tunggal, Melaka, Malaysia"), "Universiti Teknikal Malaysia Melaka");
  assertEquals([universityIn("Hospital Melaka, Malaysia"), universityIn("University of Leeds, UK")], [null, null]);
  assertEquals([stateOf("Universiti Sains Malaysia"), stateOf("Universiti Sains Islam Malaysia"), stateOf("Universiti Tun Hussein Onn Malaysia"), stateOf("Tunku Abdul Rahman University of Management and Technology"), stateOf("Universiti Tunku Abdul Rahman"), stateOf("Some College")], ["Penang", "Negeri Sembilan", "Johor", "Kuala Lumpur", "Perak", null]);
  assertEquals(byPerson([], {}), []);
});
