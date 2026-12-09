// Scores AI search against eval/search-cases.json.
//   npx tsx scripts/score-search.ts --offline                  score the built-in pattern reader (no AI, $0)
//   npx tsx scripts/score-search.ts eval/runs/<model>.json     score a live run made by scripts/evaluate.ts --live
//   add --md eval/search-<name>.md to save the report
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { makeRows, allowedOf, filterRows, offlineParse, type Sale } from "../lib/local";
import { fromSearch, DEFAULT_FILTERS, DEFAULT_BUILT_MIN, type Filters } from "../lib/filters";

type Case = { id: string; prompt: string; prior: string | null; expected: Filters; expectUnsupported: boolean; tag: string };
type Pred = { status: string; filters?: Filters; unsupported?: string[] };
const cases: Case[] = JSON.parse(readFileSync("eval/search-cases.json", "utf8")).cases;
const rows = makeRows(JSON.parse(readFileSync("data/sales.json", "utf8")) as Sale[]);
const allowed = allowedOf(rows);
const prior = (c: Case): Filters => (c.prior ? fromSearch(new URLSearchParams(c.prior)) : DEFAULT_FILTERS);

const args = process.argv.slice(2);
const offline = args.includes("--offline");
const runFile = args.find((a) => a.endsWith(".json"));
let label: string, preds: Record<string, Pred>;
if (offline) {
  label = "Built-in pattern reader (no AI)";
  preds = Object.fromEntries(cases.map((c) => [c.id, offlineParse(c.prompt, prior(c), allowed) as Pred]));
} else if (runFile) {
  const run = JSON.parse(readFileSync(runFile, "utf8"));
  label = `${run.model} (live run ${run.at ?? ""})`.trim();
  preds = run.results;
} else { console.error("Pass --offline or a run file from scripts/evaluate.ts --live"); process.exit(2); }

const FIELDS = ["cities", "styles", "priceMin", "priceMax", "stories", "sqftMin", "sqftMax", "bathsMin", "bathsMax", "acresMin", "acresMax", "builtMin", "builtMax", "soldFrom", "soldTo"] as const;
const norm = (f: Filters, k: (typeof FIELDS)[number]) => {
  const v = f[k];
  if (k === "cities" || k === "styles") return JSON.stringify([...((v as string[] | undefined) ?? [])].sort());
  if (k === "builtMin") return JSON.stringify(v === undefined ? DEFAULT_BUILT_MIN : v);
  return JSON.stringify(v ?? null);
};

const field: Record<string, { right: number; total: number }> = Object.fromEntries(FIELDS.map((k) => [k, { right: 0, total: 0 }]));
const tags: Record<string, { exact: number; total: number }> = {};
let exact = 0, sameResults = 0, valid = 0, unsupTP = 0, unsupFN = 0, unsupFP = 0, unsupTN = 0;
const misses: string[] = [];
for (const c of cases) {
  const p = preds[c.id];
  const ok = p?.status === "ok" && p.filters;
  if (ok) valid++;
  const got: Filters = ok ? p.filters! : {};
  const wrong = FIELDS.filter((k) => norm(got, k) !== norm(c.expected, k));
  for (const k of FIELDS) {
    const relevant = norm(c.expected, k) !== norm({}, k) || norm(got, k) !== norm({}, k); // only fields either side uses
    if (!relevant) continue;
    field[k].total++;
    if (ok && !wrong.includes(k)) field[k].right++;
  }
  const isExact = Boolean(ok) && wrong.length === 0;
  if (isExact) exact++;
  const nExp = filterRows(rows, c.expected).length, nGot = ok ? filterRows(rows, got).length : -1;
  if (nExp === nGot) sameResults++;
  const flagged = Boolean(p?.unsupported?.length);
  if (c.expectUnsupported) { if (flagged) unsupTP++; else unsupFN++; } else { if (flagged) unsupFP++; else unsupTN++; }
  (tags[c.tag] ??= { exact: 0, total: 0 }).total++;
  if (isExact) tags[c.tag].exact++;
  if (!isExact || flagged !== c.expectUnsupported)
    misses.push(`| ${c.id} | ${c.prompt} | ${!ok ? `${p?.status ?? "missing"}` : wrong.length ? wrong.map((k) => `${k}: expected ${norm(c.expected, k)}, got ${norm(got, k)}`).join("; ") : "filters right"}${flagged !== c.expectUnsupported ? (c.expectUnsupported ? "; missed the unsupported request" : "; flagged something unsupported that wasn't") : ""} | ${nExp.toLocaleString("en-US")} / ${nGot < 0 ? "—" : nGot.toLocaleString("en-US")} |`);
}

const pc = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(0)}% (${a}/${b})` : "—");
const out: string[] = [];
const L = (s = "") => { out.push(s); console.log(s); };
L(`# AI search accuracy: ${label}`); L();
L(`| Measure | Result |`); L(`|---|---|`);
L(`| Valid answer (the app could apply it) | ${pc(valid, cases.length)} |`);
L(`| **Exact match: every filter right** | **${pc(exact, cases.length)}** |`);
L(`| Same results as the expected filters | ${pc(sameResults, cases.length)} |`);
L(`| Unsupported requests flagged (recall) | ${pc(unsupTP, unsupTP + unsupFN)} |`);
L(`| Supported requests left unflagged | ${pc(unsupTN, unsupTN + unsupFP)} |`);
L(); L(`**By field** (cases where the field is used by the expected or the given answer)`); L();
L(`| Field | Right |`); L(`|---|---|`);
for (const k of FIELDS) if (field[k].total) L(`| ${k} | ${pc(field[k].right, field[k].total)} |`);
L(); L(`**By question type** (exact match)`); L();
L(`| Type | Exact |`); L(`|---|---|`);
for (const [t, v] of Object.entries(tags)) L(`| ${t} | ${pc(v.exact, v.total)} |`);
L(); L(`**Misses** (results: expected / got)`); L();
L(`| Case | Question | What went wrong | Results |`); L(`|---|---|---|---|`);
misses.forEach((m) => L(m));
const md = args.indexOf("--md");
if (md >= 0) { mkdirSync("eval", { recursive: true }); writeFileSync(args[md + 1], out.join("\n") + "\n"); }
