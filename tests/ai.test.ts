// Offline tests: OpenRouter is mocked, nothing is billed.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { parseSearch, normalize } from "../lib/parser";
import { reviewPlan } from "../lib/reviewer";
import { clearCache, type Usage } from "../lib/openrouter";
import { numbersSupported, reviewerInput, evaluate, type Comp, type Proposal } from "../lib/builder";
import { DEFAULT_FILTERS, priceBounds, toSearch, fromSearch, removeChip, chips } from "../lib/filters";

const CITIES = ["Apex", "Cary", "Knightdale", "Raleigh"], STYLES = ["Condo", "Conventional", "Townhouse"];
const base = { cities: [], styles: [], price: null, stories: null, sqft_min: null, sqft_max: null, baths_min: null, baths_max: null, acres_min: null, acres_max: null, built_min: 2024, sold_from: null, sold_to: null, unsupported: [] };

function mockFetch(content: object, opts: { remaining?: number | null; status?: number; calls?: { n: number } } = {}): typeof fetch {
  return (async (url: string) => {
    if (String(url).endsWith("/key")) return new Response(JSON.stringify({ data: { limit_remaining: opts.remaining === undefined ? 150 : opts.remaining } }));
    if (opts.calls) opts.calls.n++;
    if (opts.status && opts.status !== 200) return new Response("err", { status: opts.status });
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }], usage: { prompt_tokens: 900, completion_tokens: 60, cost: 0.00042 } }));
  }) as unknown as typeof fetch;
}

beforeEach(() => { clearCache(); process.env.OPENROUTER_API_KEY = "test-not-a-real-key"; delete process.env.MB_RESERVE; });

test("demo question → two-story around $500K with built 2024+ kept", async () => {
  const usage: Usage[] = [];
  const r = await parseSearch({ question: "Show me two-story homes around $500K", prior: DEFAULT_FILTERS, cities: CITIES, styles: STYLES },
    { onUsage: (u) => { usage.push(u); }, fetchImpl: mockFetch({ ...base, stories: 2, price: { op: "around", value: 500000, value2: null } }) });
  assert.equal(r.status, "ok");
  if (r.status !== "ok") return;
  assert.deepEqual([r.filters.priceMin, r.filters.priceMax, r.filters.stories, r.filters.builtMin], [475000, 525000, 2, 2024]);
  assert.equal(usage.length, 1);
  assert.deepEqual([usage[0].input, usage[0].output, usage[0].cost, usage[0].cached], [900, 60, 0.00042, false]);
});

test("same question + same prior is served from cache with zero new tokens", async () => {
  const calls = { n: 0 }, usage: Usage[] = [];
  const f = mockFetch({ ...base, cities: ["Apex"] }, { calls });
  const args = { question: "Only in Apex", prior: DEFAULT_FILTERS, cities: CITIES, styles: STYLES };
  await parseSearch(args, { fetchImpl: f, onUsage: (u) => { usage.push(u); } });
  await parseSearch(args, { fetchImpl: f, onUsage: (u) => { usage.push(u); } });
  assert.equal(calls.n, 1);
  assert.deepEqual([usage[1].cached, usage[1].input, usage[1].output, usage[1].cost], [true, 0, 0, 0]);
});

test("price phrases map to the brief's bounds", () => {
  assert.deepEqual(priceBounds("under", 500000).priceMax, 499999);
  assert.deepEqual(priceBounds("over", 500000).priceMin, 500001);
  const ex = priceBounds("exactly", 500000);
  assert.deepEqual([ex.priceMin, ex.priceMax], [500000, 500000]);
});

test("invalid model output (unknown city, too many cities) is rejected, not applied", () => {
  const a = normalize({ ...base, cities: ["Atlantis"] } as never, DEFAULT_FILTERS, { cities: CITIES, styles: STYLES });
  assert.equal(a.status, "invalid");
  const b = normalize({ ...base, cities: ["Apex", "Cary", "Raleigh"] } as never, DEFAULT_FILTERS, { cities: CITIES, styles: STYLES });
  assert.equal(b.status, "invalid");
  const c = normalize({ ...base, sqft_min: 3000, sqft_max: 2000 } as never, DEFAULT_FILTERS, { cities: CITIES, styles: STYLES });
  assert.equal(c.status, "invalid");
});

test("unsupported constraints are reported, not guessed", async () => {
  const r = await parseSearch({ question: "4 bedrooms near good schools", prior: DEFAULT_FILTERS, cities: CITIES, styles: STYLES }, { fetchImpl: mockFetch({ ...base, unsupported: ["bedrooms", "school quality"] }) });
  assert.equal(r.status, "ok");
  if (r.status === "ok") assert.deepEqual(r.unsupported, ["bedrooms", "school quality"]);
});

test("API failure → unavailable, no retry", async () => {
  const calls = { n: 0 };
  const r = await parseSearch({ question: "Only in Apex", prior: DEFAULT_FILTERS, cities: CITIES, styles: STYLES }, { fetchImpl: mockFetch({}, { status: 500, calls }) });
  assert.equal(r.status, "unavailable");
  assert.equal(calls.n, 1);
});

test("no key → unavailable without any network call", async () => {
  delete process.env.OPENROUTER_API_KEY;
  const calls = { n: 0 };
  const r = await parseSearch({ question: "Only in Apex", prior: DEFAULT_FILTERS, cities: CITIES, styles: STYLES }, { fetchImpl: mockFetch({}, { calls }) });
  assert.equal(r.status, "unavailable");
  assert.equal(calls.n, 0);
});

test("budget reserve pauses generation below $20 remaining", async () => {
  const calls = { n: 0 };
  const r = await parseSearch({ question: "x", prior: DEFAULT_FILTERS, cities: CITIES, styles: STYLES }, { fetchImpl: mockFetch(base, { remaining: 12, calls }) });
  assert.equal(r.status, "unavailable");
  assert.equal(calls.n, 0);
});

// ---- reviewer ----
const comps: Comp[] = Array.from({ length: 12 }, (_, i) => ({ id: i, city: "Raleigh", zip: "27610", sold: `2026-0${1 + (i % 9)}-15`, price: 460000 + i * 5000, sqft: 2500, built: 2025, acres: 0.14, style: "Conventional", stories: 2, baths: 3 }));
const prop: Proposal = { city: "Raleigh", style: "Conventional", stories: 2, baths: 3, sqft: 2500, acres: 0.15, target: 500000 };

test("reviewer input carries summary only, no record-level data", () => {
  const inp = reviewerInput(comps, prop)!;
  const s = JSON.stringify(inp);
  assert.ok(!s.includes("27610"));
  assert.ok(!("rows" in inp));
  assert.equal(inp.summary.matches, 12);
});

test("reviewer output with an unsupported number is rejected", async () => {
  const inp = reviewerInput(comps, prop)!;
  const r = await reviewPlan(inp, { fetchImpl: mockFetch({ observation: "Homes like this will rise to $650,000 next year.", question: "What drives this?" }) });
  assert.equal(r.status, "rejected");
});

test("reviewer output citing input numbers is accepted", async () => {
  const inp = reviewerInput(comps, prop)!;
  const e = evaluate(comps, prop);
  const obs = `Your $500,000 target is above the median of $${e.medianPrice!.toLocaleString("en-US")} across 12 comparable sales; ${e.below} of 12 sold below it.`;
  assert.ok(numbersSupported(obs, inp).ok, numbersSupported(obs, inp).unsupported.join(","));
  const r = await reviewPlan(inp, { fetchImpl: mockFetch({ observation: obs, question: "How do lot sizes differ among the sales above the target?" }) });
  assert.equal(r.status, "ok");
});

test("filters round-trip through the URL; chips remove and Built chip clears to any", () => {
  const f = { ...DEFAULT_FILTERS, cities: ["Apex", "Knightdale"], stories: 2, ...priceBounds("around", 500000) };
  assert.deepEqual(fromSearch(new URLSearchParams(toSearch(f))), f);
  const cleared = removeChip(f, "builtMin");
  assert.equal(cleared.builtMin, null);
  assert.ok(!chips(cleared).some((c) => c.key === "builtMin"));
  assert.equal(fromSearch(new URLSearchParams(toSearch(cleared))).builtMin, null);
});
