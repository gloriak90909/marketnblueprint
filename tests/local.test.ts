// The static preview's in-browser engine must agree with the brief's benchmarks (same as the PostgreSQL path).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { localApi, offlineParse, makeRows, allowedOf, type Sale } from "../lib/local";
import { DEFAULT_FILTERS, toSearch, priceBounds } from "../lib/filters";

const sales: Sale[] = JSON.parse(readFileSync(new URL("../data/sales.json", import.meta.url), "utf8"));
const api = localApi(sales);
const allowed = allowedOf(makeRows(sales));

test("explore benchmarks", async () => {
  assert.equal((await api.explore(toSearch(DEFAULT_FILTERS))).data.summary.n, 5364);
  assert.equal((await api.explore(toSearch({ ...DEFAULT_FILTERS, stories: 2, ...priceBounds("exactly", 500000) }))).data.summary.n, 36);
  const d = (await api.explore(toSearch({ ...DEFAULT_FILTERS, stories: 2, ...priceBounds("around", 500000), cities: ["Apex", "Knightdale"] }))).data;
  assert.equal(d.summary.n, 125);
  assert.deepEqual(d.compare.map((c: any) => [c.city, c.n, c.medSqft, c.medAcres, c.styles[0].style, c.styles[0].n]),
    [["Apex", 65, 2213, 0.06, "Townhouse", 60], ["Knightdale", 60, 2683.5, 0.18, "Conventional", 60]]);
  const r = (await api.explore(toSearch({ ...DEFAULT_FILTERS, stories: 2, ...priceBounds("around", 500000), cities: ["Raleigh"] }))).data.compare[0];
  assert.deepEqual([r.n, r.medSqft, r.medAcres, r.styles[0].n], [143, 2726, 0.14, 117]);
});

test("workspace benchmarks", async () => {
  const p = { city: "Raleigh", style: "Conventional", stories: 2, baths: 3, sqft: 2500, acres: 0.15, target: 500000 };
  const e = (await api.workspace(p)).data.evaluation;
  assert.deepEqual([e.n, e.medianPrice, e.below, e.ties, e.medianSqft, e.medianAcres, Math.round(e.medianPpsf * 100) / 100], [84, 480000, 64, 2, 2523, 0.14, 189.77]);
  assert.equal((await api.workspace({ ...p, acres: null })).data.evaluation.n, 95);
  const s = (await api.workspace({ ...p, sqft: 2000 })).data.evaluation;
  assert.deepEqual([s.n, s.smallSample], [9, true]);
});

test("demo conversation with the offline reader", () => {
  const a = offlineParse("Show me two-story homes around $500K", DEFAULT_FILTERS, allowed) as any;
  assert.deepEqual([a.filters.stories, a.filters.priceMin, a.filters.priceMax, a.filters.builtMin], [2, 475000, 525000, 2024]);
  const b = offlineParse("Compare Apex and Knightdale", a.filters, allowed) as any;
  assert.deepEqual(b.filters.cities, ["Apex", "Knightdale"]);
  const c = offlineParse("Only in Apex", b.filters, allowed) as any;
  assert.deepEqual(c.filters.cities, ["Apex"]);
  assert.equal(c.filters.stories, 2);
  const d = offlineParse("Of those, just townhouses", c.filters, allowed) as any;
  assert.deepEqual([d.filters.cities, d.filters.styles, d.filters.priceMax], [["Apex"], ["Townhouse"], 525000]);
  assert.equal(offlineParse("under $500K", DEFAULT_FILTERS, allowed).filters!.priceMax, 499999);
  assert.deepEqual((offlineParse("4 bedrooms near good schools", DEFAULT_FILTERS, allowed) as any).unsupported, ["bedrooms", "schools"]);
});

test("records: paginated, newest first", async () => {
  const p = new URLSearchParams(toSearch({ ...DEFAULT_FILTERS, stories: 2, ...priceBounds("around", 500000), cities: ["Apex"], styles: ["Townhouse"] }));
  p.set("page", "1");
  const r = await api.records(p.toString());
  assert.equal(r.total, 60);
  assert.ok(r.rows[0].sold >= r.rows[24].sold);
});

test("overview: county-wide figures, months, price ranges and scopes", async () => {
  const all = (await api.explore(toSearch({ builtMin: null }))).data;
  assert.deepEqual([all.summary.n, all.summary.medPrice, all.summary.p25, all.summary.p75, all.summary.medSqft, all.summary.nNew], [17127, 465000, 350000, 652000, 2190, 5364]);
  assert.equal(all.byMonth.length, 12);
  assert.deepEqual(all.byMonth[0], { month: "2025-12", n: 1720, medPrice: 464500, medPpsf: all.byMonth[0].medPpsf });
  assert.deepEqual(all.bands.map((b: any) => b.n), [2029, 4154, 3412, 2301, 2642, 1132, 1457]);
  assert.equal(all.bands.reduce((t: number, b: any) => t + b.n, 0), 17127);
  const ex = (await api.explore(toSearch({ builtMin: null, builtMax: 2023 }))).data.summary;
  assert.deepEqual([ex.n, ex.medPrice, ex.nNew], [11763, 485000, 0]);
  const cary = (await api.explore(toSearch({ builtMin: null, cities: ["Cary"] }))).data.summary;
  assert.deepEqual([cary.n, cary.medPrice], [1838, 585000]);
});
