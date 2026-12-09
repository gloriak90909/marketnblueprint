// One filter state shared by Overview, Explorer (counts, charts, comparison, records) and URL.
// Safe for client and server: no database or secrets here.

export const SALE_WINDOW = { from: "2025-12-01", to: "2026-11-30" } as const;
export const DEFAULT_BUILT_MIN = 2024;

export type PriceOp = "around" | "exactly" | "under" | "over" | "between";

export type Filters = {
  cities?: string[]; // one, or two to compare
  styles?: string[];
  priceMin?: number;
  priceMax?: number;
  priceLabel?: string; // e.g. "around $500K"
  stories?: number;
  sqftMin?: number;
  sqftMax?: number;
  bathsMin?: number;
  bathsMax?: number;
  acresMin?: number;
  acresMax?: number;
  builtMin?: number | null; // null = any construction year (chip cleared)
  builtMax?: number; // latest construction year (e.g. 2023 = existing homes only)
  soldFrom?: string;
  soldTo?: string;
};

export const DEFAULT_FILTERS: Filters = { builtMin: DEFAULT_BUILT_MIN };

/** Fixed price bands for the Overview, as inclusive [min, max] whole-dollar ranges (null max = no upper limit). */
export const PRICE_BANDS: [number, number | null, string][] = [
  [0, 299999, "Under $300K"], [300000, 399999, "$300K–$400K"], [400000, 499999, "$400K–$500K"], [500000, 599999, "$500K–$600K"],
  [600000, 799999, "$600K–$800K"], [800000, 999999, "$800K–$1M"], [1000000, null, "$1M and up"],
];
export function bandCounts(prices: number[]) {
  return PRICE_BANDS.map(([min, max, label]) => ({ min, max, label, n: prices.filter((p) => p >= min && (max === null || p <= max)).length }));
}

/** Translate a price phrase into inclusive integer bounds. */
export function priceBounds(op: PriceOp, value: number, value2?: number): { priceMin?: number; priceMax?: number; priceLabel: string } {
  const v = Math.round(value);
  switch (op) {
    case "around":
      return { priceMin: Math.ceil(v * 0.95), priceMax: Math.floor(v * 1.05), priceLabel: `around ${money(v)}` };
    case "exactly":
      return { priceMin: v, priceMax: v, priceLabel: `exactly ${money(v)}` };
    case "under":
      return { priceMax: v - 1, priceLabel: `under ${money(v)}` };
    case "over":
      return { priceMin: v + 1, priceLabel: `over ${money(v)}` };
    case "between": {
      const w = Math.round(value2 ?? value);
      return { priceMin: Math.min(v, w), priceMax: Math.max(v, w), priceLabel: `${money(Math.min(v, w))}–${money(Math.max(v, w))}` };
    }
  }
}

export function money(v: number | null | undefined, short = true): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "Unavailable";
  if (short && Math.abs(v) >= 1e6) return `$${+(v / 1e6).toFixed(2)}M`;
  if (short && Math.abs(v) >= 1e3 && v % 1000 === 0) return `$${v / 1000}K`;
  return `$${Math.round(v).toLocaleString("en-US")}`;
}

export function fmtNum(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "Unavailable";
  return v.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export function pct(n: number, d: number): string {
  if (!d) return "Unavailable";
  return `${((100 * n) / d).toFixed(1)}%`;
}

export function storiesLabel(s: number): string {
  const names: Record<string, string> = { "1": "One-story", "1.5": "1½-story", "2": "Two-story", "2.5": "2½-story", "3": "Three-story" };
  return names[String(s)] ?? `${s}-story`;
}

export type Chip = { key: keyof Filters | "price" | "sqft" | "baths" | "acres" | "sold"; label: string; removable: boolean };

export function chips(f: Filters): Chip[] {
  const c: Chip[] = [];
  if (f.cities?.length) c.push({ key: "cities", label: f.cities.length > 1 ? `Compare: ${f.cities.join(" vs ")}` : `City: ${f.cities[0]}`, removable: true });
  if (f.styles?.length) c.push({ key: "styles", label: `Style: ${f.styles.join(", ")}`, removable: true });
  if (f.priceMin !== undefined || f.priceMax !== undefined) {
    const range = f.priceMin !== undefined && f.priceMax !== undefined
      ? f.priceMin === f.priceMax ? money(f.priceMin, false) : `${money(f.priceMin, false)}–${money(f.priceMax, false)}`
      : f.priceMin !== undefined ? `≥ ${money(f.priceMin, false)}` : `≤ ${money(f.priceMax, false)}`;
    c.push({ key: "price", label: `Price ${f.priceLabel ? `${f.priceLabel}: ` : ""}${range}`, removable: true });
  }
  if (f.stories !== undefined) c.push({ key: "stories", label: storiesLabel(f.stories), removable: true });
  if (f.sqftMin !== undefined || f.sqftMax !== undefined) c.push({ key: "sqft", label: `Heated ${rangeLabel(f.sqftMin, f.sqftMax)} sq ft`, removable: true });
  if (f.bathsMin !== undefined || f.bathsMax !== undefined) c.push({ key: "baths", label: `Baths ${rangeLabel(f.bathsMin, f.bathsMax)}`, removable: true });
  if (f.acresMin !== undefined || f.acresMax !== undefined) c.push({ key: "acres", label: `Lot ${rangeLabel(f.acresMin, f.acresMax)} ac`, removable: true });
  if (f.builtMin !== null && f.builtMin !== undefined) c.push({ key: "builtMin", label: `Built ${f.builtMin}+`, removable: true });
  if (f.builtMax !== undefined) c.push({ key: "builtMax", label: `Built ${f.builtMax} or earlier`, removable: true });
  if (f.soldFrom || f.soldTo) c.push({ key: "sold", label: `Sold ${f.soldFrom ?? SALE_WINDOW.from} to ${f.soldTo ?? SALE_WINDOW.to}`, removable: true });
  return c;
}

function rangeLabel(a?: number, b?: number): string {
  if (a !== undefined && b !== undefined) return a === b ? fmtNum(a, 2) : `${fmtNum(a, 2)}–${fmtNum(b, 2)}`;
  if (a !== undefined) return `≥ ${fmtNum(a, 2)}`;
  return `≤ ${fmtNum(b, 2)}`;
}

export function removeChip(f: Filters, key: Chip["key"]): Filters {
  const n = { ...f };
  const drop = (...ks: (keyof Filters)[]) => ks.forEach((k) => delete n[k]);
  if (key === "price") drop("priceMin", "priceMax", "priceLabel");
  else if (key === "sqft") drop("sqftMin", "sqftMax");
  else if (key === "baths") drop("bathsMin", "bathsMax");
  else if (key === "acres") drop("acresMin", "acresMax");
  else if (key === "sold") drop("soldFrom", "soldTo");
  else if (key === "builtMin") n.builtMin = null;
  else drop(key as keyof Filters);
  return n;
}

// ---------- URL encoding (shared state survives navigation) ----------
const NUM_KEYS = ["priceMin", "priceMax", "stories", "sqftMin", "sqftMax", "bathsMin", "bathsMax", "acresMin", "acresMax", "builtMax"] as const;

export function toSearch(f: Filters): string {
  const p = new URLSearchParams();
  f.cities?.forEach((c) => p.append("city", c));
  f.styles?.forEach((s) => p.append("style", s));
  for (const k of NUM_KEYS) if (f[k] !== undefined) p.set(k, String(f[k]));
  if (f.priceLabel) p.set("priceLabel", f.priceLabel);
  p.set("built", f.builtMin === null || f.builtMin === undefined ? "any" : String(f.builtMin));
  if (f.soldFrom) p.set("soldFrom", f.soldFrom);
  if (f.soldTo) p.set("soldTo", f.soldTo);
  return p.toString();
}

export function fromSearch(sp: URLSearchParams | Record<string, string | string[] | undefined>): Filters {
  const get = (k: string): string[] => {
    if (sp instanceof URLSearchParams) return sp.getAll(k);
    const v = sp[k];
    return v === undefined ? [] : Array.isArray(v) ? v : [v];
  };
  const f: Filters = {};
  const cities = get("city").filter(Boolean).slice(0, 2);
  if (cities.length) f.cities = cities;
  const styles = get("style").filter(Boolean);
  if (styles.length) f.styles = styles;
  for (const k of NUM_KEYS) {
    const v = get(k)[0];
    if (v !== undefined && v !== "" && Number.isFinite(Number(v))) f[k] = Number(v);
  }
  const pl = get("priceLabel")[0];
  if (pl) f.priceLabel = pl.slice(0, 60);
  const b = get("built")[0];
  f.builtMin = b === "any" ? null : b && Number.isFinite(Number(b)) ? Number(b) : DEFAULT_BUILT_MIN;
  const sf = get("soldFrom")[0], st = get("soldTo")[0];
  if (sf && /^\d{4}-\d{2}-\d{2}$/.test(sf)) f.soldFrom = sf;
  if (st && /^\d{4}-\d{2}-\d{2}$/.test(st)) f.soldTo = st;
  return f;
}

/** Validate a filter state against allowed values; returns problems (conflicts, unknown values). */
export function validate(f: Filters, allowed: { cities: string[]; styles: string[] }): string[] {
  const errs: string[] = [];
  f.cities?.forEach((c) => { if (!allowed.cities.includes(c)) errs.push(`Unknown city “${c}”`); });
  f.styles?.forEach((s) => { if (!allowed.styles.includes(s)) errs.push(`Unknown style “${s}”`); });
  const pairs: [keyof Filters, keyof Filters, string][] = [["priceMin", "priceMax", "price"], ["sqftMin", "sqftMax", "heated area"], ["bathsMin", "bathsMax", "bathrooms"], ["acresMin", "acresMax", "lot size"]];
  for (const [a, b, name] of pairs) {
    const x = f[a] as number | undefined, y = f[b] as number | undefined;
    if (x !== undefined && y !== undefined && x > y) errs.push(`The ${name} minimum is above the maximum`);
    if ((x !== undefined && x < 0) || (y !== undefined && y < 0)) errs.push(`The ${name} cannot be negative`);
  }
  if (f.builtMin !== null && f.builtMin !== undefined && f.builtMax !== undefined && f.builtMin > f.builtMax) errs.push("The construction year minimum is above the maximum");
  const from = f.soldFrom ?? SALE_WINDOW.from, to = f.soldTo ?? SALE_WINDOW.to;
  if (from < SALE_WINDOW.from || to > SALE_WINDOW.to) errs.push(`Sale dates must fall within ${SALE_WINDOW.from} to ${SALE_WINDOW.to}, the period this export covers`);
  if (from > to) errs.push("The sale start date is after the end date");
  return errs;
}
