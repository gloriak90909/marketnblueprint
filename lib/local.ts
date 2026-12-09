// In-browser implementation of the data API over sales.json, for the static preview.
// Mirrors lib/queries.ts (SQL) and lib/builder.ts; tests/local.test.ts checks it against the same benchmarks.
import type { Api } from "./api";
import { fromSearch, validate, priceBounds, bandCounts, DEFAULT_FILTERS, DEFAULT_BUILT_MIN, SALE_WINDOW, type Filters, type PriceOp } from "./filters";
import { evaluate, validateProposal, bounds, quantile, WORKSPACE_BUILT_MIN, type Comp, type Proposal } from "./builder";

export type Sale = Omit<Comp, "id">;
type Row = Comp;
const EPS = 1e-9;

export function makeRows(sales: Sale[]): Row[] { return sales.map((s, i) => ({ id: i, ...s })); }

export function filterRows(rows: Row[], f: Filters, extra?: { city?: string; style?: string | null }): Row[] {
  const from = f.soldFrom ?? SALE_WINDOW.from, to = f.soldTo ?? SALE_WINDOW.to;
  return rows.filter((r) =>
    r.sold >= from && r.sold <= to &&
    (extra?.city ? r.city === extra.city : !f.cities?.length || (r.city !== null && f.cities.includes(r.city))) &&
    (extra?.style !== undefined ? r.style === extra.style : !f.styles?.length || (r.style !== null && f.styles.includes(r.style))) &&
    (f.priceMin === undefined || r.price >= Math.round(f.priceMin)) && (f.priceMax === undefined || r.price <= Math.round(f.priceMax)) &&
    (f.stories === undefined || r.stories === f.stories) &&
    (f.sqftMin === undefined || r.sqft >= f.sqftMin) && (f.sqftMax === undefined || r.sqft <= f.sqftMax) &&
    (f.bathsMin === undefined || (r.baths !== null && r.baths >= f.bathsMin)) && (f.bathsMax === undefined || (r.baths !== null && r.baths <= f.bathsMax)) &&
    (f.acresMin === undefined || (r.acres !== null && r.acres >= f.acresMin - EPS)) && (f.acresMax === undefined || (r.acres !== null && r.acres <= f.acresMax + EPS)) &&
    (f.builtMin === null || f.builtMin === undefined || r.built >= f.builtMin) && (f.builtMax === undefined || r.built <= f.builtMax));
}

export function stats(rows: Row[]) {
  const prices = rows.map((r) => r.price), acres = rows.map((r) => r.acres).filter((a): a is number => a !== null);
  return {
    n: rows.length, medPrice: quantile(prices, 0.5), p25: quantile(prices, 0.25), p75: quantile(prices, 0.75),
    medSqft: quantile(rows.map((r) => r.sqft), 0.5), medAcres: quantile(acres, 0.5), nAcres: acres.length,
    medPpsf: quantile(rows.map((r) => r.price / r.sqft), 0.5), nNew: rows.filter((r) => r.built >= DEFAULT_BUILT_MIN).length,
  };
}

export function byMonth(rows: Row[]) {
  const m = new Map<string, Row[]>();
  for (const r of rows) { const k = r.sold.slice(0, 7); (m.get(k) ?? m.set(k, []).get(k)!).push(r); }
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([month, rs]) => ({ month, n: rs.length, medPrice: quantile(rs.map((r) => r.price), 0.5), medPpsf: quantile(rs.map((r) => r.price / r.sqft), 0.5) }));
}

const cmpNullLast = (a: string | null, b: string | null) => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1);

function groupBy<K extends "city" | "style">(rows: Row[], k: K) {
  const m = new Map<string | null, Row[]>();
  for (const r of rows) { const v = r[k]; (m.get(v) ?? m.set(v, []).get(v)!).push(r); }
  return [...m.entries()].sort((a, b) => b[1].length - a[1].length || cmpNullLast(a[0], b[0]));
}

export function histogram(rows: Row[], bins = 20) {
  if (!rows.length) return { bins: [], clipped: 0, clipAbove: null as number | null };
  const prices = rows.map((r) => r.price);
  const lo = Math.min(...prices), hi = Math.max(...prices), p99 = quantile(prices, 0.99)!;
  const top = hi > p99 * 3 ? p99 * 3 : hi, width = Math.max(1, (top - lo) / bins);
  const counts = new Array(bins).fill(0);
  let clipped = 0;
  for (const p of prices) { if (p > top) { clipped++; continue; } counts[Math.min(bins - 1, Math.floor((p - lo) / width))]++; }
  return { bins: counts.map((n, i) => ({ from: lo + i * width, to: lo + (i + 1) * width, n })), clipped, clipAbove: clipped ? top : null };
}

const SORTS: Record<string, (a: Row, b: Row) => number> = {
  sold_desc: (a, b) => (a.sold < b.sold ? 1 : a.sold > b.sold ? -1 : a.id - b.id),
  sold_asc: (a, b) => (a.sold < b.sold ? -1 : a.sold > b.sold ? 1 : a.id - b.id),
  price_desc: (a, b) => b.price - a.price || a.id - b.id,
  price_asc: (a, b) => a.price - b.price || a.id - b.id,
  sqft_desc: (a, b) => b.sqft - a.sqft || a.id - b.id,
};

export function comps(rows: Row[], p: Proposal): Row[] {
  const b = bounds(p);
  return rows.filter((r) => r.city === p.city && r.style === p.style && r.stories === p.stories && r.baths === p.baths &&
    r.sqft >= b.sqftMin && r.sqft <= b.sqftMax &&
    (b.acresMin === null || (r.acres !== null && r.acres >= b.acresMin - EPS && r.acres <= b.acresMax! + EPS)) &&
    r.sold >= b.soldFrom && r.sold <= b.soldTo && r.built >= WORKSPACE_BUILT_MIN)
    .sort(SORTS.sold_desc);
}

export function allowedOf(rows: Row[]) {
  const u = (k: "city" | "style") => [...new Set(rows.map((r) => r[k]).filter((x): x is string => x !== null))].sort();
  return { cities: u("city"), styles: u("style") };
}

// ---------- offline question reader (preview only; the real app uses the AI parser) ----------
const STYLE_WORDS: [RegExp, string][] = [[/town ?(house|home)s?/, "Townhouse"], [/condo(minium)?s?/, "Condo"], [/conventional|detached|single[- ]family/, "Conventional"]];
const STORY_WORDS: [RegExp, number][] = [[/\b(one|1|single)[- ]?(story|storey)/, 1], [/\b(1\.5|one and a half)[- ]?(story|storey)/, 1.5], [/\b(two|2)[- ]?(story|storey)/, 2], [/\b(three|3)[- ]?(story|storey)/, 3]];
const UNSUPPORTED: [RegExp, string][] = [[/bed(room)?s?\b|\bbr\b/, "bedrooms"], [/school/, "schools"], [/garage/, "garages"], [/pool/, "pools"], [/neighbou?rhood|subdivision/, "neighborhoods"], [/forecast|predict|next year|will (sell|rise|fall)/, "future prices"]];

function money(s: string): number {
  const m = s.match(/([\d,.]+)\s*(k|m|thousand|million)?/i)!;
  let v = Number(m[1].replace(/,/g, ""));
  const u = (m[2] ?? "").toLowerCase();
  if (u === "k" || u === "thousand") v *= 1e3;
  if (u === "m" || u === "million") v *= 1e6;
  return v;
}

export function offlineParse(question: string, prior: Filters, allowed: { cities: string[]; styles: string[] }) {
  const q = question.toLowerCase();
  if (/\b(reset|start over|clear (all|everything))\b/.test(q)) return { status: "ok", filters: { ...DEFAULT_FILTERS }, unsupported: [] };
  const f: Filters = { ...prior };
  const cities = allowed.cities.filter((c) => q.includes(c.toLowerCase())).sort((a, b) => q.indexOf(a.toLowerCase()) - q.indexOf(b.toLowerCase()));
  if (cities.length >= 2) f.cities = cities.slice(0, 2);
  else if (cities.length === 1) f.cities = /\b(add|also|and)\b/.test(q) && prior.cities?.length === 1 && prior.cities[0] !== cities[0] ? [prior.cities[0], cities[0]] : [cities[0]];
  else if (/\b(all|every|any) (cities|city)\b|county-?wide/.test(q)) delete f.cities;
  const styles = new Set<string>();
  for (const [re, s] of STYLE_WORDS) if (re.test(q)) styles.add(s);
  for (const s of allowed.styles) if (q.includes(s.toLowerCase())) styles.add(s);
  if (styles.size) f.styles = [...styles].filter((s) => allowed.styles.includes(s));
  else if (/\b(any|all) styles?\b/.test(q)) delete f.styles;
  for (const [re, n] of STORY_WORDS) if (re.test(q)) f.stories = n;
  const num = String.raw`\$?\s*[\d,.]+\s*(?:k|m|thousand|million)?`;
  const between = q.match(new RegExp(String.raw`(?:between\s+)?(${num})\s*(?:to|and|-|–)\s*(${num})`));
  const op = q.match(new RegExp(String.raw`\b(around|about|near|approximately|roughly|exactly|at|under|below|less than|over|above|more than)\s+(${num})`));
  let price: { op: PriceOp; a: number; b?: number } | null = null;
  if (between && /\$|k\b|thousand|million/.test(between[0])) price = { op: "between", a: money(between[1]), b: money(between[2]) };
  else if (op) {
    const w = op[1];
    price = { op: /under|below|less/.test(w) ? "under" : /over|above|more/.test(w) ? "over" : /exactly|^at$/.test(w) ? "exactly" : "around", a: money(op[2]) };
  } else { const bare = q.match(/\$\s*[\d,.]+\s*(k|m|thousand|million)?/); if (bare) price = { op: "around", a: money(bare[0]) }; }
  if (price && price.a < 1000) price.a *= 1000; // "$500" almost always means $500K here
  if (price) { const b = priceBounds(price.op, price.a, price.b); delete f.priceMin; delete f.priceMax; Object.assign(f, b); }
  if (/any (age|year)|older homes|include older|all ages/.test(q)) f.builtMin = null;
  else if (/new construction|newly built|new homes/.test(q)) f.builtMin = 2024;
  if (f.builtMax !== undefined && f.builtMin !== null && f.builtMin !== undefined && f.builtMin > f.builtMax) delete f.builtMax;
  const unsupported = UNSUPPORTED.filter(([re]) => re.test(q)).map(([, s]) => s);
  const problems = validate(f, allowed);
  if (problems.length) return { status: "invalid", message: "That question produced filters the app can't apply. Your current results are unchanged.", problems };
  return { status: "ok", filters: f, unsupported };
}

export function localApi(sales: Sale[]): Api {
  const rows = makeRows(sales);
  const allowed = allowedOf(rows);
  return {
    mode: "static",
    async explore(search) {
      const f = fromSearch(new URLSearchParams(search));
      const problems = validate(f, allowed);
      if (problems.length) return { ok: false, data: { error: "invalid", problems } };
      const m = filterRows(rows, f);
      return { ok: true, data: {
        filters: f, summary: stats(m),
        byCity: groupBy(m, "city").map(([city, rs]) => ({ city, ...stats(rs) })),
        byStyle: groupBy(m, "style").map(([style, rs]) => ({ style, n: rs.length })),
        compare: (f.cities ?? []).map((c) => { const cr = m.filter((r) => r.city === c); return { city: c, ...stats(cr), styles: groupBy(cr, "style").map(([style, rs]) => ({ style, n: rs.length })) }; }),
        histogram: histogram(m), byMonth: byMonth(m), bands: bandCounts(m.map((r) => r.price)),
      } };
    },
    async records(params) {
      const sp = new URLSearchParams(params), f = fromSearch(sp);
      const page = Math.max(1, Number(sp.get("page")) || 1), size = Math.max(5, Math.min(100, Number(sp.get("size")) || 25));
      const dc = sp.get("drillCity"), ds = sp.get("drillStyle");
      const extra = dc || ds ? { city: dc ?? undefined, style: ds === "__none" ? null : ds ?? undefined } : undefined;
      const m = filterRows(rows, f, extra).sort(SORTS[sp.get("sort") ?? "sold_desc"] ?? SORTS.sold_desc);
      return { total: m.length, rows: m.slice((page - 1) * size, page * size) };
    },
    async parse(question, prior) { return offlineParse(question, fromSearch(new URLSearchParams(prior)), allowed); },
    async workspace(body) {
      const v = validateProposal(body, allowed);
      if (!v.ok) return { ok: false, data: { error: "invalid", problems: v.errors } };
      const cs = comps(rows, v.proposal);
      return { ok: true, data: { proposal: v.proposal, evaluation: evaluate(cs, v.proposal), rows: cs } };
    },
    async review() { return { status: "unavailable", message: "The AI Design Reviewer runs on the server and is not part of this preview. The calculated summary is complete without it." }; },
  };
}

export const recordById = (sales: Sale[], id: number): Comp | null => (sales[id] ? { id, ...sales[id] } : null);
