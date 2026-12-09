// Opt-in seed: creates mb_wake_20261207 (never drops), imports data/sales.json,
// checks counts and the Raleigh benchmark inside one transaction before committing.
import { readFileSync } from "node:fs";
import pg from "pg";

type Row = { city: string | null; zip: string | null; sold: string; price: number; sqft: number; built: number; acres: number | null; style: string | null; stories: number | null; baths: number | null };

const rows: Row[] = JSON.parse(readFileSync(new URL("../data/sales.json", import.meta.url), "utf8"));
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query("BEGIN");
  await client.query(`CREATE TABLE IF NOT EXISTS mb_wake_20261207 (
    source_row INTEGER PRIMARY KEY,
    city TEXT, zip TEXT, sold DATE NOT NULL, price BIGINT NOT NULL, sqft INTEGER NOT NULL,
    built INTEGER NOT NULL, acres NUMERIC(10,4), style TEXT, stories NUMERIC(4,2), baths NUMERIC(3,1))`);
  await client.query(`CREATE INDEX IF NOT EXISTS mb_wake_city_idx ON mb_wake_20261207 (city, style, stories, baths)`);
  await client.query(`CREATE TABLE IF NOT EXISTS mb_usage (
    id BIGSERIAL PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT now(), phase TEXT NOT NULL, feature TEXT NOT NULL,
    model TEXT, input_tokens INTEGER, output_tokens INTEGER, cost NUMERIC(12,6), ms INTEGER, cached BOOLEAN NOT NULL, ok BOOLEAN NOT NULL DEFAULT true)`);
  let inserted = 0;
  for (let i = 0; i < rows.length; i += 1000) {
    const chunk = rows.slice(i, i + 1000);
    const vals: unknown[] = [];
    const ph = chunk.map((r, j) => {
      const b = j * 11;
      vals.push(i + j, r.city, r.zip, r.sold, r.price, r.sqft, r.built, r.acres, r.style, r.stories, r.baths);
      return `(${Array.from({ length: 11 }, (_, k) => `$${b + k + 1}`).join(",")})`;
    });
    const res = await client.query(`INSERT INTO mb_wake_20261207 (source_row,city,zip,sold,price,sqft,built,acres,style,stories,baths) VALUES ${ph.join(",")} ON CONFLICT (source_row) DO NOTHING`, vals);
    inserted += res.rowCount ?? 0;
  }
  const total = Number((await client.query("SELECT count(*) FROM mb_wake_20261207")).rows[0].count);
  const recent = Number((await client.query("SELECT count(*) FROM mb_wake_20261207 WHERE built >= 2024")).rows[0].count);
  const bench = (await client.query(`SELECT count(*) n, percentile_cont(0.5) WITHIN GROUP (ORDER BY price) med FROM mb_wake_20261207
    WHERE city='Raleigh' AND style='Conventional' AND stories=2 AND baths=3 AND sqft BETWEEN 2250 AND 2750 AND acres BETWEEN 0.10 AND 0.20 AND built>=2024`)).rows[0];
  console.log({ inserted, total, recent, raleigh: { n: Number(bench.n), median: Number(bench.med) } });
  if (total !== rows.length || recent !== 5364 || Number(bench.n) !== 84 || Number(bench.med) !== 480000) throw new Error("Seed verification failed; rolling back");
  await client.query("COMMIT");
  console.log("Seed committed.");
} catch (e) {
  await client.query("ROLLBACK");
  console.error(e);
  process.exitCode = 1;
} finally {
  await client.end();
}
