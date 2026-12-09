// Builder Workspace logic: comparable selection and summaries. Pure functions plus the SQL text,
// so it can be unit-tested without a database. The proposed price never filters or ranks matches.
import { SALE_WINDOW } from "./filters";

export type Proposal = {
  city: string;
  style: string;
  stories: number;
  baths: number;
  sqft: number;
  acres: number | null; // null = no lot constraint
  target: number; // editable target price
};

export type Comp = { id: number; city: string | null; zip: string | null; sold: string; price: number; sqft: number; built: number; acres: number | null; style: string | null; stories: number | null; baths: number | null };

export const WORKSPACE_BUILT_MIN = 2024;
export const SQFT_TOL = 0.1;
export const ACRES_TOL = 0.05;
export const SMALL_SAMPLE = 10;

export function bounds(p: Pick<Proposal, "sqft" | "acres">) {
  return {
    sqftMin: Math.ceil(p.sqft * (1 - SQFT_TOL) - 1e-9),
    sqftMax: Math.floor(p.sqft * (1 + SQFT_TOL) + 1e-9),
    acresMin: p.acres === null ? null : round4(Math.max(0, p.acres - ACRES_TOL)),
    acresMax: p.acres === null ? null : round4(p.acres + ACRES_TOL),
    soldFrom: SALE_WINDOW.from,
    soldTo: SALE_WINDOW.to,
    builtMin: WORKSPACE_BUILT_MIN,
  };
}
const round4 = (x: number) => Math.round(x * 10000) / 10000;

// Note: no price parameter. Acres compared as NUMERIC strings to keep ±0.05 inclusive exact.
export const workspaceQuery = `SELECT source_row AS id, city, zip, to_char(sold,'YYYY-MM-DD') AS sold, price, sqft, built, acres, style, stories, baths
FROM mb_wake_20261207
WHERE city = $1 AND style = $2 AND stories = $3 AND baths = $4
  AND sqft BETWEEN $5 AND $6
  AND ($7::numeric IS NULL OR acres BETWEEN $7::numeric AND $8::numeric)
  AND sold BETWEEN $9::date AND $10::date AND built >= $11
ORDER BY sold DESC, source_row`;

export function workspaceArgs(p: Proposal): unknown[] {
  const b = bounds(p);
  return [p.city, p.style, p.stories, p.baths, b.sqftMin, b.sqftMax, b.acresMin === null ? null : String(b.acresMin), b.acresMax === null ? null : String(b.acresMax), b.soldFrom, b.soldTo, b.builtMin];
}

export function validateProposal(x: unknown, allowed: { cities: string[]; styles: string[] }): { ok: true; proposal: Proposal } | { ok: false; errors: string[] } {
  const o = (x ?? {}) as Record<string, unknown>;
  const errors: string[] = [];
  const n = (k: string, min: number, max: number): number => {
    const v = Number(o[k]);
    if (!Number.isFinite(v) || v < min || v > max) errors.push(`${k} must be between ${min} and ${max}`);
    return v;
  };
  const city = String(o.city ?? ""), style = String(o.style ?? "");
  if (!allowed.cities.includes(city)) errors.push("Choose a city from the list");
  if (!allowed.styles.includes(style)) errors.push("Choose a design style from the list");
  const stories = n("stories", 1, 4), baths = n("baths", 1, 6), sqft = n("sqft", 300, 20000), target = n("target", 1000, 50_000_000);
  let acres: number | null = null;
  if (o.acres !== null && o.acres !== undefined && o.acres !== "") acres = n("acres", 0.01, 500);
  if (errors.length) return { ok: false, errors };
  return { ok: true, proposal: { city, style, stories, baths, sqft: Math.round(sqft), acres, target: Math.round(target) } };
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
/** Linear-interpolated quantile, same as PostgreSQL percentile_cont. */
export function quantile(xs: number[], q: number): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), pos = (s.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

export type Evaluation = ReturnType<typeof evaluate>;

export function evaluate(rows: Comp[], p: Proposal, histBins = 12) {
  const prices = rows.map((r) => r.price);
  const n = rows.length;
  const med = median(prices);
  const below = prices.filter((x) => x < p.target).length;
  const ties = prices.filter((x) => x === p.target).length;
  const acres = rows.map((r) => r.acres).filter((a): a is number => a !== null);
  const lo = n ? Math.min(...prices, p.target) : p.target, hi = n ? Math.max(...prices, p.target) : p.target;
  const width = Math.max(1, (hi - lo) / histBins);
  const hist = Array.from({ length: histBins }, (_, i) => ({ from: lo + i * width, to: lo + (i + 1) * width, n: 0 }));
  for (const x of prices) hist[Math.min(histBins - 1, Math.floor((x - lo) / width))].n++;
  return {
    n,
    smallSample: n > 0 && n < SMALL_SAMPLE,
    bounds: bounds(p),
    medianPrice: med,
    targetMinusMedian: med === null ? null : p.target - med,
    below,
    belowShare: n ? below / n : null,
    ties,
    p25: quantile(prices, 0.25),
    p75: quantile(prices, 0.75),
    minPrice: n ? Math.min(...prices) : null,
    maxPrice: n ? Math.max(...prices) : null,
    medianSqft: median(rows.map((r) => r.sqft)),
    medianAcres: median(acres),
    nAcres: acres.length,
    medianPpsf: median(rows.map((r) => r.price / r.sqft)),
    proposalPpsf: p.target / p.sqft,
    hist,
    soldRange: n ? { first: rows.reduce((a, r) => (r.sold < a ? r.sold : a), rows[0].sold), last: rows.reduce((a, r) => (r.sold > a ? r.sold : a), rows[0].sold) } : null,
  };
}

/** The only data the AI Design Reviewer sees: summary, proposal, bounds and dates. No records. Null below the small-sample threshold. */
export function reviewerInput(rows: Comp[], p: Proposal) {
  const e = evaluate(rows, p);
  if (e.n < SMALL_SAMPLE) return null;
  const r2 = (x: number | null) => (x === null ? null : Math.round(x * 100) / 100);
  return {
    proposal: { city: p.city, style: p.style, stories: p.stories, baths: p.baths, heated_sqft: p.sqft, lot_acres: p.acres, target_price: p.target, target_price_per_sqft: r2(e.proposalPpsf) },
    comparable_rules: { same: ["city", "style", "stories", "baths"], heated_sqft_range: [e.bounds.sqftMin, e.bounds.sqftMax], lot_acres_range: e.bounds.acresMin === null ? "no lot constraint" : [e.bounds.acresMin, e.bounds.acresMax], built_min_year: e.bounds.builtMin, sale_window: [e.bounds.soldFrom, e.bounds.soldTo] },
    summary: {
      matches: e.n, median_price: e.medianPrice, target_minus_median: e.targetMinusMedian, sold_below_target: e.below,
      share_below_target_pct: e.belowShare === null ? null : r2(e.belowShare * 100), exact_ties: e.ties,
      price_p25: e.p25, price_p75: e.p75, min_price: e.minPrice, max_price: e.maxPrice,
      median_heated_sqft: e.medianSqft, median_lot_acres: e.medianAcres, lots_recorded: e.nAcres, median_price_per_sqft: r2(e.medianPpsf),
      first_sale: e.soldRange?.first, last_sale: e.soldRange?.last,
    },
  };
}
export type ReviewerInput = NonNullable<ReturnType<typeof reviewerInput>>;

/** Every number the reviewer writes must appear in its input (after simple unit normalization). */
export function numbersSupported(text: string, input: ReviewerInput): { ok: boolean; unsupported: string[] } {
  const allowed = new Set<number>();
  const walk = (v: unknown) => {
    if (typeof v === "number") {
      allowed.add(v); allowed.add(Math.round(v)); allowed.add(Math.round(v * 10) / 10); allowed.add(Math.round(v * 100) / 100);
      allowed.add(Math.abs(v)); allowed.add(Math.round(Math.abs(v)));
      if (Math.abs(v) >= 1000) { allowed.add(Math.round(v / 1000)); allowed.add(Math.round(Math.abs(v) / 1000)); allowed.add(Math.round(v / 100) / 10); allowed.add(Math.round(Math.abs(v) / 100) / 10); }
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
    else if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) v.split("-").forEach((x) => allowed.add(Number(x)));
  };
  walk(input);
  [0, 1, 2, 3, 4, 50, 25, 75, 100].forEach((x) => allowed.add(x)); // ordinal words / quartile names
  const unsupported: string[] = [];
  for (const m of text.matchAll(/\$?\d[\d,]*(?:\.\d+)?\s*[kKmM]?%?/g)) {
    const raw = m[0].trim();
    let v = Number(raw.replace(/[$,%\s]/g, "").replace(/[kKmM]$/, ""));
    if (/[kK]$/.test(raw)) v *= 1000;
    if (/[mM]$/.test(raw)) v *= 1e6;
    const ok = [v, Math.round(v), Math.round(v * 10) / 10, Math.round(v * 100) / 100, v / 1000, Math.round(v / 1000)].some((c) => allowed.has(c));
    if (!ok) unsupported.push(raw);
  }
  return { ok: unsupported.length === 0, unsupported };
}
