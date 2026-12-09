import { pool, num, SALES_TABLE } from "./db";
import { Filters, SALE_WINDOW, DEFAULT_BUILT_MIN, bandCounts } from "./filters";

export type SaleRecord = { id: number; city: string | null; zip: string | null; sold: string; price: number; sqft: number; built: number; acres: number | null; style: string | null; stories: number | null; baths: number | null };

/** Parameterized WHERE clause from allowlisted fields only. */
export function where(f: Filters, extra?: { city?: string; style?: string | null }): { sql: string; args: unknown[] } {
  const c: string[] = [];
  const a: unknown[] = [];
  const p = (v: unknown) => { a.push(v); return `$${a.length}`; };
  c.push(`sold BETWEEN ${p(f.soldFrom ?? SALE_WINDOW.from)}::date AND ${p(f.soldTo ?? SALE_WINDOW.to)}::date`);
  if (extra?.city) c.push(`city = ${p(extra.city)}`);
  else if (f.cities?.length) c.push(`city = ANY(${p(f.cities)}::text[])`);
  if (extra?.style !== undefined) c.push(extra.style === null ? "style IS NULL" : `style = ${p(extra.style)}`);
  else if (f.styles?.length) c.push(`style = ANY(${p(f.styles)}::text[])`);
  if (f.priceMin !== undefined) c.push(`price >= ${p(Math.round(f.priceMin))}`);
  if (f.priceMax !== undefined) c.push(`price <= ${p(Math.round(f.priceMax))}`);
  if (f.stories !== undefined) c.push(`stories = ${p(f.stories)}`);
  if (f.sqftMin !== undefined) c.push(`sqft >= ${p(f.sqftMin)}`);
  if (f.sqftMax !== undefined) c.push(`sqft <= ${p(f.sqftMax)}`);
  if (f.bathsMin !== undefined) c.push(`baths >= ${p(f.bathsMin)}`);
  if (f.bathsMax !== undefined) c.push(`baths <= ${p(f.bathsMax)}`);
  if (f.acresMin !== undefined) c.push(`acres >= ${p(String(f.acresMin))}::numeric`);
  if (f.acresMax !== undefined) c.push(`acres <= ${p(String(f.acresMax))}::numeric`);
  if (f.builtMin !== null && f.builtMin !== undefined) c.push(`built >= ${p(f.builtMin)}`);
  if (f.builtMax !== undefined) c.push(`built <= ${p(f.builtMax)}`);
  return { sql: c.join(" AND "), args: a };
}

const STATS = `count(*)::int AS n,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY price) AS med_price,
  percentile_cont(0.25) WITHIN GROUP (ORDER BY price) AS p25,
  percentile_cont(0.75) WITHIN GROUP (ORDER BY price) AS p75,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY sqft) AS med_sqft,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY acres) AS med_acres,
  count(acres)::int AS n_acres,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY price::numeric / sqft) AS med_ppsf,
  (count(*) FILTER (WHERE built >= ${DEFAULT_BUILT_MIN}))::int AS n_new`;

export type Stats = { n: number; medPrice: number | null; p25: number | null; p75: number | null; medSqft: number | null; medAcres: number | null; nAcres: number; medPpsf: number | null; nNew: number };
const toStats = (r: Record<string, unknown>): Stats => ({ n: Number(r.n), medPrice: num(r.med_price), p25: num(r.p25), p75: num(r.p75), medSqft: num(r.med_sqft), medAcres: num(r.med_acres), nAcres: Number(r.n_acres), medPpsf: num(r.med_ppsf), nNew: Number(r.n_new) });

export async function allowedValues(): Promise<{ cities: string[]; styles: string[] }> {
  const db = pool();
  const [c, s] = await Promise.all([
    db.query(`SELECT DISTINCT city FROM ${SALES_TABLE} WHERE city IS NOT NULL ORDER BY city`),
    db.query(`SELECT DISTINCT style FROM ${SALES_TABLE} WHERE style IS NOT NULL ORDER BY style`),
  ]);
  return { cities: c.rows.map((r) => r.city), styles: s.rows.map((r) => r.style) };
}

export async function summary(f: Filters): Promise<Stats> {
  const w = where(f);
  return toStats((await pool().query(`SELECT ${STATS} FROM ${SALES_TABLE} WHERE ${w.sql}`, w.args)).rows[0]);
}

export async function byCity(f: Filters): Promise<(Stats & { city: string | null })[]> {
  const w = where(f);
  const r = await pool().query(`SELECT city, ${STATS} FROM ${SALES_TABLE} WHERE ${w.sql} GROUP BY city ORDER BY n DESC, city`, w.args);
  return r.rows.map((x) => ({ city: x.city, ...toStats(x) }));
}

export async function byStyle(f: Filters, city?: string): Promise<{ style: string | null; n: number }[]> {
  const w = where(f, city ? { city } : undefined);
  const r = await pool().query(`SELECT style, count(*)::int AS n FROM ${SALES_TABLE} WHERE ${w.sql} GROUP BY style ORDER BY n DESC, style`, w.args);
  return r.rows.map((x) => ({ style: x.style, n: Number(x.n) }));
}

export async function cityComparison(f: Filters, city: string) {
  const w = where(f, { city });
  const s = toStats((await pool().query(`SELECT ${STATS} FROM ${SALES_TABLE} WHERE ${w.sql}`, w.args)).rows[0]);
  return { city, ...s, styles: await byStyle(f, city) };
}

/** Price histogram. The bin range excludes extreme values (above 3× the 99th percentile) so one outlier cannot flatten the chart; those are reported as `clipped`. */
export async function histogram(f: Filters, bins = 20) {
  const w = where(f);
  const db = pool();
  const q = (await db.query(`SELECT min(price) lo, percentile_cont(0.99) WITHIN GROUP (ORDER BY price) p99, max(price) hi FROM ${SALES_TABLE} WHERE ${w.sql}`, w.args)).rows[0];
  const lo = num(q.lo), p99 = num(q.p99), hi = num(q.hi);
  if (lo === null || hi === null || p99 === null) return { bins: [], clipped: 0, clipAbove: null as number | null };
  const top = hi > p99 * 3 ? p99 * 3 : hi;
  const width = Math.max(1, (top - lo) / bins);
  // Bin edges are fractional, so every parameter is cast to numeric (price is an integer column).
  const n = w.args.length;
  const r = await db.query(`SELECT LEAST(floor((price - $${n + 1}::numeric) / $${n + 2}::numeric)::int, ${bins - 1}) b, count(*)::int n
     FROM ${SALES_TABLE} WHERE ${w.sql} AND price <= $${n + 3}::numeric GROUP BY 1 ORDER BY 1`, [...w.args, String(lo), String(width), String(top)]);
  const clipped = Number((await db.query(`SELECT count(*)::int n FROM ${SALES_TABLE} WHERE ${w.sql} AND price > $${n + 1}::numeric`, [...w.args, String(top)])).rows[0].n);
  const counts = new Map(r.rows.map((x) => [Number(x.b), Number(x.n)]));
  return {
    bins: Array.from({ length: bins }, (_, i) => ({ from: lo + i * width, to: lo + (i + 1) * width, n: counts.get(i) ?? 0 })),
    clipped,
    clipAbove: clipped ? top : null,
  };
}

/** Sales, median price and median $/sq ft for each calendar month of the sale window. */
export async function byMonth(f: Filters): Promise<{ month: string; n: number; medPrice: number | null; medPpsf: number | null }[]> {
  const w = where(f);
  const r = await pool().query(`SELECT to_char(sold, 'YYYY-MM') AS month, count(*)::int AS n,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY price) AS med_price,
      percentile_cont(0.5) WITHIN GROUP (ORDER BY price::numeric / sqft) AS med_ppsf
    FROM ${SALES_TABLE} WHERE ${w.sql} GROUP BY 1 ORDER BY 1`, w.args);
  return r.rows.map((x) => ({ month: x.month, n: Number(x.n), medPrice: num(x.med_price), medPpsf: num(x.med_ppsf) }));
}

/** Sales in each fixed price band (PRICE_BANDS), including empty bands. */
export async function priceBands(f: Filters): Promise<ReturnType<typeof bandCounts>> {
  const w = where(f);
  const r = await pool().query(`SELECT price FROM ${SALES_TABLE} WHERE ${w.sql}`, w.args);
  return bandCounts(r.rows.map((x) => Number(x.price)));
}

export const SORTS = { sold_desc: "sold DESC, source_row", sold_asc: "sold ASC, source_row", price_desc: "price DESC, source_row", price_asc: "price ASC, source_row", sqft_desc: "sqft DESC, source_row" } as const;
export type SortKey = keyof typeof SORTS;

export async function records(f: Filters, page: number, pageSize: number, sort: SortKey, extra?: { city?: string; style?: string | null }) {
  const w = where(f, extra);
  const order = SORTS[sort] ?? SORTS.sold_desc;
  const r = await pool().query(
    `SELECT source_row, city, zip, to_char(sold, 'YYYY-MM-DD') sold, price, sqft, built, acres, style, stories, baths, count(*) OVER()::int total
     FROM ${SALES_TABLE} WHERE ${w.sql} ORDER BY ${order} LIMIT $${w.args.length + 1} OFFSET $${w.args.length + 2}`,
    [...w.args, pageSize, (page - 1) * pageSize]);
  return {
    total: r.rows[0] ? Number(r.rows[0].total) : 0,
    rows: r.rows.map((x): SaleRecord => ({ id: Number(x.source_row), city: x.city, zip: x.zip, sold: x.sold, price: Number(x.price), sqft: Number(x.sqft), built: Number(x.built), acres: num(x.acres), style: x.style, stories: num(x.stories), baths: num(x.baths) })),
  };
}

export async function recordById(id: number): Promise<SaleRecord | null> {
  const r = await pool().query(`SELECT source_row, city, zip, to_char(sold, 'YYYY-MM-DD') sold, price, sqft, built, acres, style, stories, baths FROM ${SALES_TABLE} WHERE source_row = $1`, [id]);
  const x = r.rows[0];
  return x ? { id: Number(x.source_row), city: x.city, zip: x.zip, sold: x.sold, price: Number(x.price), sqft: Number(x.sqft), built: Number(x.built), acres: num(x.acres), style: x.style, stories: num(x.stories), baths: num(x.baths) } : null;
}
