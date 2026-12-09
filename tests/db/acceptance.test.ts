// Grades the real query path (the same functions the API routes call) against the brief's benchmarks.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../../lib/db";
import { summary, cityComparison, records, byMonth, priceBands, histogram } from "../../lib/queries";
import { workspaceQuery, workspaceArgs, evaluate, reviewerInput, type Proposal, type Comp } from "../../lib/builder";
import { DEFAULT_FILTERS, priceBounds } from "../../lib/filters";
import { num } from "../../lib/db";

after(() => pool().end());

const rowsFor = async (p: Proposal): Promise<Comp[]> =>
  (await pool().query(workspaceQuery, workspaceArgs(p))).rows.map((x) => ({ ...x, id: Number(x.id), price: Number(x.price), sqft: Number(x.sqft), built: Number(x.built), acres: num(x.acres), stories: num(x.stories), baths: num(x.baths) }));

test("default view has 5,364 records", async () => {
  assert.equal((await summary(DEFAULT_FILTERS)).n, 5364);
});

test("two-story exactly $500,000 gives 36; around $500K gives 452", async () => {
  assert.equal((await summary({ ...DEFAULT_FILTERS, stories: 2, ...priceBounds("exactly", 500000) })).n, 36);
  const around = priceBounds("around", 500000);
  assert.deepEqual([around.priceMin, around.priceMax], [475000, 525000]);
  assert.equal((await summary({ ...DEFAULT_FILTERS, stories: 2, ...around })).n, 452);
});

test("city comparison matches the table", async () => {
  const f = { ...DEFAULT_FILTERS, stories: 2, ...priceBounds("around", 500000) };
  const exp = { Apex: [65, 2213, 0.06, "Townhouse", 60], Knightdale: [60, 2683.5, 0.18, "Conventional", 60], Raleigh: [143, 2726, 0.14, "Conventional", 117] } as const;
  for (const [city, [n, sqft, acres, style, sn]] of Object.entries(exp)) {
    const c = await cityComparison(f, city);
    assert.equal(c.n, n, city);
    assert.equal(c.medSqft, sqft, city);
    assert.equal(c.medAcres, acres, city);
    assert.deepEqual([c.styles[0].style, c.styles[0].n], [style, sn], city);
  }
});

test("records are paginated, newest sale first, and total matches the count", async () => {
  const f = { ...DEFAULT_FILTERS, stories: 2, ...priceBounds("around", 500000), cities: ["Apex"], styles: ["Townhouse"] };
  const r = await records(f, 1, 25, "sold_desc");
  assert.equal(r.total, 60);
  assert.equal(r.rows.length, 25);
  for (let i = 1; i < r.rows.length; i++) assert.ok(r.rows[i - 1].sold >= r.rows[i].sold);
});

const raleigh: Proposal = { city: "Raleigh", style: "Conventional", stories: 2, baths: 3, sqft: 2500, acres: 0.15, target: 500000 };

test("Raleigh example: 84 matches, median $480,000, 64 below, 2 ties", async () => {
  const rows = await rowsFor(raleigh);
  const e = evaluate(rows, raleigh);
  assert.equal(e.n, 84);
  assert.equal(e.medianPrice, 480000);
  assert.equal(e.below, 64);
  assert.equal(e.ties, 2);
  assert.equal(e.medianSqft, 2523);
  assert.equal(e.medianAcres, 0.14);
  assert.equal(Math.round(e.medianPpsf! * 100) / 100, 189.77);
  assert.ok(reviewerInput(rows, raleigh));
});

test("changing only the target leaves the same records", async () => {
  const a = (await rowsFor(raleigh)).map((r) => r.id);
  const b = (await rowsFor({ ...raleigh, target: 900000 })).map((r) => r.id);
  assert.deepEqual(a, b);
});

test("blank lot gives 95; 2,000 sq ft gives 9 with small-sample warning", async () => {
  assert.equal((await rowsFor({ ...raleigh, acres: null })).length, 95);
  const small = { ...raleigh, sqft: 2000 };
  const rows = await rowsFor(small);
  assert.equal(rows.length, 9);
  assert.equal(evaluate(rows, small).smallSample, true);
  assert.equal(reviewerInput(rows, small), null);
});

test("overview figures match the in-browser engine", async () => {
  const s = await summary({ builtMin: null });
  assert.deepEqual([s.n, s.medPrice, s.p25, s.p75, s.medSqft, s.nNew], [17127, 465000, 350000, 652000, 2190, 5364]);
  const m = await byMonth({ builtMin: null });
  assert.deepEqual([m.length, m[0].month, m[0].n, m[0].medPrice], [12, "2025-12", 1720, 464500]);
  assert.deepEqual((await priceBands({ builtMin: null })).map((b) => b.n), [2029, 4154, 3412, 2301, 2642, 1132, 1457]);
  assert.deepEqual([(await summary({ builtMin: null, builtMax: 2023 })).n, (await summary({ builtMin: null, builtMax: 2023 })).medPrice], [11763, 485000]);
});

test("price histogram handles fractional bin widths", async () => {
  const h = await histogram({ builtMin: null, cities: ["Cary"] });
  assert.equal(h.bins.reduce((t, b) => t + b.n, 0) + h.clipped, 1838);
});
