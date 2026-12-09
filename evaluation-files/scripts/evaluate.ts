// Runs each case in cases.json through the real parser using ONLY prompt and prior (never the expected answer),
// writes predictions.json (case id → parsed result) and eval-usage.json. Spends nothing unless --live is passed.
// Usage: npx tsx --env-file=.env.local scripts/evaluate.ts path/to/cases.json [--live]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { parseSearch } from "../lib/parser";
import { makeRows, allowedOf, type Sale } from "../lib/local";
import { fromSearch, DEFAULT_FILTERS, type Filters } from "../lib/filters";
import { MODEL, type Usage } from "../lib/openrouter";

const file = process.argv[2];
const live = process.argv.includes("--live");
if (!file) { console.error("Pass the path to cases.json"); process.exit(2); }
type Case = { id: string; prompt: string; prior?: Filters | string | null };
const raw = JSON.parse(readFileSync(file, "utf8"));
const cases: Case[] = Array.isArray(raw) ? raw : raw.cases;
if (!live) { console.log(`${cases.length} cases found. Dry run: no model calls, $0 spent. Add --live to run them (billable).`); process.exit(0); }
process.env.MB_PHASE = "testing";
const allowed = allowedOf(makeRows(JSON.parse(readFileSync("data/sales.json", "utf8")) as Sale[])); // same lists the API allows; no database needed
const usage: (Usage & { id: string })[] = [];
const predictions: Record<string, unknown> = {};
const results: Record<string, unknown> = {}; // full answers, incl. unsupported, for scripts/score-search.ts
for (const c of cases) {
  const prior = typeof c.prior === "string" ? fromSearch(new URLSearchParams(c.prior)) : (c.prior ?? DEFAULT_FILTERS);
  const r = await parseSearch({ question: c.prompt, prior, cities: allowed.cities, styles: allowed.styles }, { onUsage: (u) => { usage.push({ ...u, id: c.id }); } });
  predictions[c.id] = r.status === "ok" ? r.filters : { error: r.status, message: r.message };
  results[c.id] = r;
}
writeFileSync("predictions.json", JSON.stringify(predictions, null, 2));
writeFileSync("eval-usage.json", JSON.stringify(usage, null, 2));
mkdirSync("eval/runs", { recursive: true });
const runFile = `eval/runs/${MODEL().replace(/[^a-z0-9.-]+/gi, "_")}.json`;
writeFileSync(runFile, JSON.stringify({ model: MODEL(), at: new Date().toISOString(), usage, results }, null, 2));
const known = usage.filter((u) => u.cost !== null);
console.log({ cases: cases.length, calls: usage.filter((u) => !u.cached).length, cacheHits: usage.filter((u) => u.cached).length,
  inputTokens: usage.reduce((a, u) => a + (u.input ?? 0), 0), outputTokens: usage.reduce((a, u) => a + (u.output ?? 0), 0),
  costUSD: known.reduce((a, u) => a + (u.cost ?? 0), 0), unknownCostCalls: usage.length - known.length,
  avgMs: Math.round(usage.filter((u) => !u.cached).reduce((a, u) => a + u.ms, 0) / Math.max(1, usage.filter((u) => !u.cached).length)) });
console.log(`Wrote predictions.json, eval-usage.json and ${runFile}. Score it: npx tsx scripts/score-search.ts ${runFile}`);
