// IndustryBridge · find_researchers (ib-research): who at a Malaysian university has published on this problem.
//
// The University Agent (peers/university-agent) uses it. It does not read our own list of experts: it reads public
// records of papers and puts them together by person, so every name comes with the papers it was found by.
//   OpenAlex first (OPENALEX_API_KEY: free, without it the shared budget is often used up), then Crossref (no key).
// Nobody is contacted, and no address is returned. A person who took their card off IndustryBridge is left out here too.
// No Deno or npm imports, so the Node tests load this file directly.
import { type ToolCtx, ToolError } from './server.ts';

export interface Paper { title: string; year: number | null; citations: number; venue: string | null; doi: string | null; role: string }
export interface Researcher { name: string; university: string; state: string | null; fitting_papers: number; papers: Paper[] }
interface Person { key: string; name: string; university: string }
interface Work extends Omit<Paper, 'role'> { fit: number; people: (Person & { role: string })[] }

// Where a university is. Only for "near you first": one that is not in this list, or that has large campuses in several
// states (Multimedia University, UiTM), is still found and has no state.
const STATES: [RegExp, string][] = [
  [/sungai long/i, 'Selangor'],
  [/teknikal malaysia melaka|\butem\b/i, 'Melaka'], [/teknologi malaysia|university of technology malaysia|\butm\b|tun hussein onn/i, 'Johor'],
  [/sains malaysia/i, 'Penang'], [/malaysia perlis/i, 'Perlis'], [/utara malaysia/i, 'Kedah'], [/teknologi petronas|sultan azlan shah|universiti tunku abdul rahman|pendidikan sultan idris/i, 'Perak'],
  [/malaysia pahang|al-sultan abdullah/i, 'Pahang'], [/malaysia terengganu|sultan zainal abidin/i, 'Terengganu'], [/malaysia kelantan/i, 'Kelantan'],
  [/malaysia sabah/i, 'Sabah'], [/malaysia sarawak|technology sarawak|curtin university malaysia|swinburne.*sarawak/i, 'Sarawak'], [/sains islam malaysia|\binti international/i, 'Negeri Sembilan'],
  [/universiti malaya\b|university of malaya|\bucsi\b|tunku abdul rahman university of management/i, 'Kuala Lumpur'],
  [/kebangsaan malaysia|national university of malaysia|putra malaysia|tenaga nasional|nottingham malaysia|segi university|monash university malaysia|sunway|taylor'?s|islamic university malaysia/i, 'Selangor'],
];
export const stateOf = (university: string) => STATES.find(([re]) => re.test(university))?.[1] ?? null;

const SMALL = new Set('a an and the of for in on with to from by at or our we using use based need help find who can system systems method study approach'.split(' '));
const plain = (s: unknown) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" } as Record<string, string>)[e]).replace(/\s+/g, ' ').trim();
/** The words that carry the topic, without letters that only change the ending ("defects", "defect"). */
export const topicWords = (q: string) => [...new Set((q.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}-]*/gu) ?? []).filter((w) => w.length > 1 && !SMALL.has(w)))];
const stem = (w: string) => (w.length > 5 ? w.replace(/(?:ations?|ings?|ions?|ers?|ed|es|s)$/, '') : w.replace(/s$/, ''));
/** How much of the topic is in this text, 0 to 1. */
export function fitOf(words: string[], text: string) {
  const t = topicWords(text).map(stem);
  return words.length ? words.filter((w) => { const s = stem(w); return t.some((x) => x === s || (s.length > 3 && x.startsWith(s))); }).length / words.length : 0;
}
/** "SITI CONTOH" -> "Siti Contoh": some records have names in capitals only. */
const nameOf = (s: unknown) => { const n = plain(s); return n === n.toUpperCase() ? n.toLowerCase().replace(/(?<![\p{L}\p{M}'’])\p{L}/gu, (c) => c.toUpperCase()) : n; };
const keyOf = (name: string) => name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const roleOf = (i: number, n: number) => (i === 0 ? 'first author' : i === n - 1 ? 'last author' : 'co-author');
const SCHOOL = /\b(?:universit|college|institut|polytechnic|politeknik)/i;

async function get(ctx: ToolCtx, u: URL) {
  const res = await ctx.fetch(u, { headers: { accept: 'application/json', 'user-agent': 'IndustryBridge/1.0' }, signal: AbortSignal.timeout(12_000) });
  if (!res.ok) { await res.body?.cancel(); throw new Error(`${u.host} answered ${res.status}`); }
  return await res.json();
}

// deno-lint-ignore no-explicit-any
type Any = any;
async function openAlex(ctx: ToolCtx, words: string[], from: number): Promise<Work[]> {
  const ask = async (w: string[]) => {
    const u = new URL('https://api.openalex.org/works');
    u.searchParams.set('filter', `title_and_abstract.search:${w.join(' ')},institutions.country_code:MY,from_publication_date:${from}-01-01`);
    u.searchParams.set('per-page', '25');
    u.searchParams.set('select', 'id,doi,display_name,publication_year,cited_by_count,authorships,primary_location');
    const key = ctx.env('OPENALEX_API_KEY');
    if (key) u.searchParams.set('api_key', key);
    return (await get(ctx, u)).results ?? [];
  };
  let rows: Any[] = await ask(words);
  if (rows.length < 3 && words.length > 3) rows = [...rows, ...await ask(words.slice(0, 3))]; // every word has to be there, so many words find little
  return [...new Map(rows.map((w) => [w.id, w])).values()].map((w: Any) => {
    const all = w.authorships ?? [];
    return {
      title: plain(w.display_name), year: w.publication_year ?? null, citations: w.cited_by_count ?? 0, doi: w.doi ?? null, venue: w.primary_location?.source?.display_name ?? null,
      fit: Math.max(0.5, fitOf(words, plain(w.display_name))),
      people: all.flatMap((a: Any, i: number) => {
        const at = (a.institutions ?? []).find((x: Any) => x.country_code === 'MY' && (x.type === 'education' || SCHOOL.test(x.display_name ?? '')));
        return at && a.author?.display_name ? [{ key: a.author.id ?? keyOf(a.author.display_name), name: nameOf(a.author.display_name), university: plain(at.display_name), role: roleOf(i, all.length) }] : [];
      }),
    };
  });
}

/** "Faculty of X, Universiti Y, 76100 Melaka, Malaysia" -> "Universiti Y". Only a Malaysian address counts. */
export function universityIn(address: string) {
  const a = plain(address);
  if (!/malaysia/i.test(a)) return null;
  const parts = a.split(/[,;]/).map((s) => s.replace(/\([^)]*\)/g, '').trim());
  return (parts.find((p) => /universit/i.test(p)) ?? parts.find((p) => SCHOOL.test(p)))?.slice(0, 90) ?? null;
}
async function crossref(ctx: ToolCtx, words: string[], from: number): Promise<Work[]> {
  const u = new URL('https://api.crossref.org/works');
  u.searchParams.set('query.bibliographic', words.join(' '));
  u.searchParams.set('query.affiliation', 'Malaysia');
  u.searchParams.set('filter', `from-pub-date:${from}`);
  u.searchParams.set('rows', '40');
  u.searchParams.set('select', 'DOI,title,author,issued,container-title,is-referenced-by-count,abstract');
  const items: Any[] = (await get(ctx, u)).message?.items ?? [];
  return items.map((w) => {
    const all = w.author ?? [], title = plain(w.title?.[0]);
    return {
      title, year: w.issued?.['date-parts']?.[0]?.[0] ?? null, citations: w['is-referenced-by-count'] ?? 0, venue: plain(w['container-title']?.[0]) || null,
      doi: w.DOI ? `https://doi.org/${w.DOI}` : null, fit: fitOf(words, `${title} ${plain(w.abstract)}`),
      people: all.flatMap((a: Any, i: number) => {
        const at = (a.affiliation ?? []).map((x: Any) => universityIn(x.name)).find(Boolean), name = nameOf(`${a.given ?? ''} ${a.family ?? ''}`);
        return at && name ? [{ key: keyOf(name), name, university: at, role: roleOf(i, all.length) }] : [];
      }),
    };
  }).filter((w) => w.title && w.fit >= Math.min(1, 2 / words.length)); // Crossref also answers with papers that share a single word
}

/** Papers of one person together, those with the best fit first. From one paper at most two people: the first and the last named. */
export function byPerson(works: Work[], { near = '', limit = 5, year = new Date().getUTCFullYear() } = {}): Researcher[] {
  const people = new Map<string, Person & { score: number; works: (Work & { role: string })[] }>();
  for (const w of works) {
    const named = w.people.length > 2 ? [w.people[0], w.people[w.people.length - 1]] : w.people;
    for (const p of new Map(named.map((x) => [x.key, x])).values()) {
      const one = people.get(p.key) ?? { ...p, score: 0, works: [] };
      one.works.push({ ...w, role: p.role });
      one.score += w.fit * (w.year && year - w.year <= 5 ? 1.25 : 1) + Math.min(w.citations, 100) / 500;
      people.set(p.key, one);
    }
  }
  const here = near.trim().toLowerCase(), same = (s: string | null) => !!here && !!s && (s.toLowerCase() === here || (/^(pulau pinang|penang)$/.test(here) && s === 'Penang') || (here === 'malacca' && s === 'Melaka'));
  const ranked = [...people.values()].map((p) => ({ p, state: stateOf(p.university) }))
    .map((x) => ({ ...x, score: x.p.score + (same(x.state) ? 0.75 : 0) })).sort((a, b) => b.score - a.score);
  // Different papers first: two authors of one paper are one piece of evidence.
  const first: typeof ranked = [], second: typeof ranked = [], used = new Set<string>();
  for (const x of ranked) { const fresh = x.p.works.some((w) => !used.has(w.title)); (fresh ? first : second).push(x); for (const w of x.p.works) used.add(w.title); }
  return [...first, ...second].slice(0, limit)
    .map(({ p, state }) => ({
      name: p.name, university: p.university, state, fitting_papers: p.works.length,
      papers: p.works.sort((a, b) => b.fit - a.fit || (b.year ?? 0) - (a.year ?? 0)).slice(0, 2).map(({ title, year, citations, venue, doi, role }) => ({ title: title.slice(0, 220), year, citations, venue, doi, role })),
    }));
}

const kept = new Map<string, { at: number; out: { source: string; works: Work[] } }>(); // per instance: the same question twice costs one search
export const forget = () => kept.clear();

export async function findResearchers(args: Record<string, unknown>, ctx: ToolCtx) {
  const words = topicWords(String(args.query).slice(0, 200)).slice(0, 6);
  if (!words.length) throw new ToolError('Give two to four technical words, for example "solder joint X-ray".');
  const year = new Date().getUTCFullYear(), from = year - 9, id = words.join(' ');
  let hit = kept.get(id);
  if (!hit || Date.now() - hit.at > 600_000) {
    let out: { source: string; works: Work[] } | null = null, why = '';
    for (const [source, ask] of [['OpenAlex', openAlex], ['Crossref', crossref]] as const) {
      try { const works = (await ask(ctx, words, from)).filter((w) => w.people.length); if (works.length || !out) out = { source, works }; if (works.length) break; } catch (e) { why = (e as Error).message; console.warn('find_researchers', why); }
    }
    if (!out) throw new ToolError(`The paper search did not answer (${why}). Try again in a minute.`);
    hit = { at: Date.now(), out }; if (kept.size > 200) kept.clear(); kept.set(id, hit);
  }
  const gone = await ctx.optedOut?.() ?? [], names = new Set(gone.map((g) => keyOf(g.name))), ids = new Set(gone.map((g) => g.openalex_id).filter(Boolean));
  const works = hit.out.works.map((w) => ({ ...w, people: w.people.filter((p) => !names.has(keyOf(p.name)) && !ids.has(p.key.split('/').pop()!)) }));
  const researchers = byPerson(works, { near: String(args.state ?? ''), limit: Math.min(Math.max(Number(args.limit ?? 5), 1), 8), year });
  return { source: hit.out.source, since: from, researchers, ...(researchers.length ? {} : { hint: 'Nobody for these words. Search once more with simpler words: the product and the problem, or the wider field, e.g. "food spoilage".' }) };
}
