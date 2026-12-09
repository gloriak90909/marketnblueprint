// Runs each case in cases.json through the real parser using ONLY prompt and prior (never the expected answer),
// writes predictions.json (case id → parsed result) and eval-usage.json. Spends nothing unless --live is passed.
// Usage: npx tsx --env-file=.env.local scripts/evaluate.ts path/to/cases.json [--live]
import { readFileSync, writeFileSync } from "node:fs";
import { parseSearch } from "../lib/parser";
import { allowedValues } from "../lib/queries";
import { pool } from "../lib/db";
import { fromSearch, DEFAULT_FILTERS, type Filters } from "../lib/filters";
import type { Usage } from "../lib/openrouter";

const file = process.argv[2];
const live = process.argv.includes("--live");
if (!file) { console.error("Pass the path to cases.json"); process.exit(2); }
type Case = { id: string; prompt: string; prior?: Filters | string | null };
const raw = JSON.parse(readFileSync(file, "utf8"));
const cases: Case[] = Array.isArray(raw) ? raw : raw.cases;
if (!live) { console.log(`${cases.length} cases found. Dry run: no model calls, $0 spent. Add --live to run them (billable).`); process.exit(0); }
process.env.MB_PHASE = "testing";
const allowed = await allowedValues();
const usage: (Usage & { id: string })[] = [];
const predictions: Record<string, unknown> = {};
for (const c of cases) {
  const prior = typeof c.prior === "string" ? fromSearch(new URLSearchParams(c.prior)) : (c.prior ?? DEFAULT_FILTERS);
  const r = await parseSearch({ question: c.prompt, prior, cities: allowed.cities, styles: allowed.styles }, { onUsage: (u) => { usage.push({ ...u, id: c.id }); } });
  predictions[c.id] = r.status === "ok" ? r.filters : { error: r.status, message: r.message };
}
writeFileSync("predictions.json", JSON.stringify(predictions, null, 2));
writeFileSync("eval-usage.json", JSON.stringify(usage, null, 2));
const known = usage.filter((u) => u.cost !== null);
console.log({ cases: cases.length, calls: usage.filter((u) => !u.cached).length, cacheHits: usage.filter((u) => u.cached).length,
  inputTokens: usage.reduce((a, u) => a + (u.input ?? 0), 0), outputTokens: usage.reduce((a, u) => a + (u.output ?? 0), 0),
  costUSD: known.reduce((a, u) => a + (u.cost ?? 0), 0), unknownCostCalls: usage.length - known.length,
  avgMs: Math.round(usage.filter((u) => !u.cached).reduce((a, u) => a + u.ms, 0) / Math.max(1, usage.filter((u) => !u.cached).length)) });
console.log("Wrote predictions.json and eval-usage.json. Next: node check.mjs predictions.json (from the kit).");
await pool().end();
