// Backtest of the Builder Workspace's comparable-sales method.
// Every new home (built 2024+) sold in the window is treated as if it were a builder's proposal: its own city,
// style, stories, baths, heated area and lot. We find its comparables with the Workspace rules (never including
// the home itself) and ask how close the comparables' median came to the price the home actually sold for.
// Simpler estimates are scored on exactly the same homes for comparison.
// Usage: npx tsx scripts/backtest.ts [--md eval/backtest.md]      (no database or API key needed, $0)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { quantile, WORKSPACE_BUILT_MIN } from "../lib/builder";

type Sale = { city: string | null; sold: string; price: number; sqft: number; built: number; acres: number | null; style: string | null; stories: number | null; baths: number | null };
const all: Sale[] = JSON.parse(readFileSync(new URL("../data/sales.json", import.meta.url), "utf8"));
const homes = all.filter((s) => s.built >= WORKSPACE_BUILT_MIN && s.city && s.style && s.stories !== null && s.baths !== null);
const EPS = 1e-9;
const med = (xs: number[]) => quantile(xs, 0.5);

type Cfg = { sqftTol: number; acresTol: number | null; strict: boolean }; // acresTol null = ignore lot; strict = only earlier sales
const APP: Cfg = { sqftTol: 0.10, acresTol: 0.05, strict: false };

/** The Workspace rule (lib/builder.ts bounds + lib/local.ts comps), minus the target home itself. */
function compsFor(t: Sale, c: Cfg): Sale[] {
  const lo = Math.ceil(t.sqft * (1 - c.sqftTol) - EPS), hi = Math.floor(t.sqft * (1 + c.sqftTol) + EPS);
  const useLot = c.acresTol !== null && t.acres !== null;
  return homes.filter((r) => r !== t && r.city === t.city && r.style === t.style && r.stories === t.stories && r.baths === t.baths &&
    r.sqft >= lo && r.sqft <= hi &&
    (!useLot || (r.acres !== null && r.acres >= Math.max(0, t.acres! - c.acresTol!) - EPS && r.acres <= t.acres! + c.acresTol! + EPS)) &&
    (!c.strict || r.sold < t.sold));
}

type Pred = { actual: number; est: number | null; n: number; p25?: number | null; p75?: number | null };
function score(preds: Pred[]) {
  const ok = preds.filter((p) => p.est !== null);
  const ape = ok.map((p) => Math.abs(p.est! - p.actual) / p.actual);
  const spe = ok.map((p) => (p.est! - p.actual) / p.actual);
  const iqr = ok.filter((p) => p.p25 != null && p.p75 != null && p.n >= 4);
  return {
    homes: preds.length, covered: ok.length, coverage: ok.length / preds.length,
    mdape: med(ape), within5: ape.filter((e) => e <= 0.05).length / ok.length, within10: ape.filter((e) => e <= 0.10).length / ok.length,
    bias: med(spe), mae: med(ok.map((p) => Math.abs(p.est! - p.actual))),
    iqrCoverage: iqr.length ? iqr.filter((p) => p.actual >= p.p25! && p.actual <= p.p75!).length / iqr.length : null,
  };
}

function methods(c: Cfg) {
  const comp: Pred[] = [], county: Pred[] = [], city: Pred[] = [], cityPpsf: Pred[] = [];
  for (const t of homes) {
    const pool = homes.filter((r) => r !== t && (!c.strict || r.sold < t.sold));
    const cityPool = pool.filter((r) => r.city === t.city);
    const cs = compsFor(t, c), prices = cs.map((r) => r.price);
    comp.push({ actual: t.price, est: med(prices), n: cs.length, p25: quantile(prices, 0.25), p75: quantile(prices, 0.75) });
    county.push({ actual: t.price, est: med(pool.map((r) => r.price)), n: pool.length });
    city.push({ actual: t.price, est: med(cityPool.map((r) => r.price)), n: cityPool.length });
    const ppsf = med(cityPool.map((r) => r.price / r.sqft));
    cityPpsf.push({ actual: t.price, est: ppsf === null ? null : ppsf * t.sqft, n: cityPool.length });
  }
  return { comp, county, city, cityPpsf };
}

const pct = (x: number | null) => (x === null ? "—" : `${(100 * x).toFixed(1)}%`);
const usd = (x: number | null) => (x === null ? "—" : `$${Math.round(x).toLocaleString("en-US")}`);
const out: string[] = [];
const line = (s = "") => { out.push(s); console.log(s); };
const row = (name: string, s: ReturnType<typeof score>) =>
  line(`| ${name} | ${s.covered.toLocaleString("en-US")} of ${s.homes.toLocaleString("en-US")} (${pct(s.coverage)}) | **${pct(s.mdape)}** | ${pct(s.within5)} | ${pct(s.within10)} | ${usd(s.mae)} | ${s.bias === null ? "—" : `${s.bias > 0 ? "+" : ""}${(100 * s.bias).toFixed(1)}%`} | ${pct(s.iqrCoverage)} |`);
const HEAD = "| Method | Homes it could price | Typical error (median) | Within 5% | Within 10% | Typical error ($) | Bias | Actual price inside middle 50% |\n|---|---|---|---|---|---|---|---|";

line(`# Backtest: how well do comparable sales predict the sale price?`);
line();
line(`${homes.length.toLocaleString("en-US")} new homes (built ${WORKSPACE_BUILT_MIN}+) sold Dec 2025 – Nov 2026. Each one is priced as if it were a proposal, from other sales only.`);
for (const [title, c] of [["A. As the app works (comparables from the whole year)", APP], ["B. Strict: only sales that happened before the home sold", { ...APP, strict: true }]] as [string, Cfg][]) {
  const m = methods(c);
  line(); line(`## ${title}`); line(); line(HEAD);
  row("**Workspace comparables (median)**", score(m.comp));
  row("City median $/sq ft × the home's sq ft", score(m.cityPpsf));
  row("City median price", score(m.city));
  row("County median price", score(m.county));
  if (!c.strict) {
    line(); line(`### Does the small-sample warning point at the right homes? (method A, by number of comparables)`); line(); line(HEAD);
    for (const [lo, hi, name] of [[1, 4, "1–4 comparables"], [5, 9, "5–9 comparables (warned)"], [10, 29, "10–29 comparables"], [30, 1e9, "30+ comparables"]] as [number, number, string][]) {
      row(name, score(m.comp.filter((p) => p.n >= lo && p.n <= hi)));
    }
  }
}
line(); line(`## Sensitivity: how strict should matching be? (method A)`); line(); line(HEAD);
for (const [name, c] of [
  ["Heated area ±5%, lot ±0.05 ac", { ...APP, sqftTol: 0.05 }], ["**Heated area ±10%, lot ±0.05 ac (the brief's rule)**", APP],
  ["Heated area ±15%, lot ±0.05 ac", { ...APP, sqftTol: 0.15 }], ["Heated area ±10%, any lot", { ...APP, acresTol: null }],
] as [string, Cfg][]) row(name, score(methods(c).comp));
line();
line(`How to read this: "Typical error" is the median of |estimate − actual| / actual. "Bias" is the median signed error (positive = estimates too high). If the comparables describe the market well, about 50% of actual prices should fall inside their middle 50% (25th–75th percentile); that column counts homes with 4+ comparables.`);

const md = process.argv.indexOf("--md");
if (md > 0) { mkdirSync("eval", { recursive: true }); writeFileSync(process.argv[md + 1], out.join("\n") + "\n"); }
