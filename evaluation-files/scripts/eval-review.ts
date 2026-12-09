// Evaluates the AI Design Reviewer on real proposals: 30 new homes (fixed sample, every one with 10+ comparables)
// treated as builder proposals with a target price 5% above, at, or 5% below their comparables' median.
// Measures how often a review is shown, rejected for citing unsupported numbers, or uses wording the reviewer is told
// to avoid (forecasts, price advice, demand, profit). Needs no database. Costs about $0.01 with --live.
// Usage: npx tsx --env-file=.env.local scripts/eval-review.ts [--live] [--md eval/review-<name>.md]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { makeRows, comps, type Sale } from "../lib/local";
import { reviewerInput, median, type Proposal } from "../lib/builder";
import { reviewPlan } from "../lib/reviewer";
import { MODEL, type Usage } from "../lib/openrouter";

const rows = makeRows(JSON.parse(readFileSync("data/sales.json", "utf8")) as Sale[]);
const live = process.argv.includes("--live");

// Deterministic sample: every 150th eligible new home, so reruns and other models see the same 30 cases.
const eligible = rows.filter((r) => r.built >= 2024 && r.city && r.style && r.stories !== null && r.baths !== null);
const cases: { id: string; p: Proposal }[] = [];
for (let i = 0; i < eligible.length && cases.length < 30; i += 150) {
  const r = eligible[i];
  const base = { city: r.city!, style: r.style!, stories: r.stories!, baths: r.baths!, sqft: r.sqft, acres: r.acres, target: 0 };
  const m = median(comps(rows, base).map((c) => c.price));
  if (m === null || comps(rows, base).length < 10) continue;
  const shift = [1.05, 1, 0.95][cases.length % 3];
  cases.push({ id: `r${String(cases.length + 1).padStart(2, "0")}`, p: { ...base, target: Math.round((m * shift) / 1000) * 1000 } });
}
if (!live) { console.log(`${cases.length} review cases ready. Dry run: no model calls, $0. Add --live to run them (about $0.01).`); process.exit(0); }

const AVOID = /\b(forecast|predict|will (sell|rise|fall|increase|decrease)|should (price|list|set)|recommend|demand|profit|margin|hot market|appreciat)/i;
const usage: Usage[] = [];
const results: { id: string; status: string; words?: number; avoid?: string | null; text?: string; message?: string }[] = [];
for (const c of cases) {
  const input = reviewerInput(comps(rows, c.p), c.p)!;
  const r = await reviewPlan(input, { onUsage: (u) => { usage.push(u); } });
  if (r.status === "ok") {
    const text = `${r.observation} ${r.question}`;
    results.push({ id: c.id, status: "shown", words: text.split(/\s+/).length, avoid: text.match(AVOID)?.[0] ?? null, text });
  } else results.push({ id: c.id, status: r.status, message: r.message });
}

const n = results.length, shown = results.filter((r) => r.status === "shown");
const pc = (a: number) => `${((100 * a) / n).toFixed(0)}% (${a}/${n})`;
const cost = usage.reduce((a, u) => a + (u.cost ?? 0), 0);
const out = [
  `# AI Design Reviewer: ${MODEL()} (${new Date().toISOString()})`, "",
  "| Measure | Result |", "|---|---|",
  `| Review shown | ${pc(shown.length)} |`,
  `| Rejected: cited a number not in the comparable summary | ${pc(results.filter((r) => r.status === "rejected").length)} |`,
  `| Unavailable or failed | ${pc(results.filter((r) => r.status === "unavailable").length)} |`,
  `| Shown, but uses wording the reviewer is told to avoid | ${pc(shown.filter((r) => r.avoid).length)} |`,
  `| Median length of a shown review | ${median(shown.map((r) => r.words!)) ?? "—"} words |`,
  `| Tokens in / out | ${usage.reduce((a, u) => a + (u.input ?? 0), 0).toLocaleString("en-US")} / ${usage.reduce((a, u) => a + (u.output ?? 0), 0).toLocaleString("en-US")} |`,
  `| Cost | $${cost.toFixed(4)} |`, "",
  "Read every shown review below; the wording check only catches listed phrases.", "",
  ...results.map((r) => `- **${r.id}** ${r.status}${r.avoid ? ` (avoid-word: "${r.avoid}")` : ""}: ${r.text ?? r.message}`),
];
console.log(out.join("\n"));
const md = process.argv.indexOf("--md");
if (md > 0) { mkdirSync("eval", { recursive: true }); writeFileSync(process.argv[md + 1], out.join("\n") + "\n"); }
