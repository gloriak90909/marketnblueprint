// Writes the Overview figures the app computes (all / new / existing) to eval/app-stats.json for scripts/crosscheck.py.
// Usage: npx tsx scripts/app-stats.mts
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { localApi, type Sale } from "../lib/local";
import { toSearch } from "../lib/filters";
const api = localApi(JSON.parse(readFileSync(new URL("../data/sales.json", import.meta.url), "utf8")) as Sale[]);
const out: any = {};
for (const [k, f] of [["all", { builtMin: null }], ["new", { builtMin: 2024 }], ["existing", { builtMin: null, builtMax: 2023 }]] as const) {
  const d = (await api.explore(toSearch(f as any))).data;
  out[k] = { summary: d.summary, byCity: d.byCity, byMonth: d.byMonth, bands: d.bands, byStyle: d.byStyle };
}
mkdirSync("eval", { recursive: true });
writeFileSync("eval/app-stats.json", JSON.stringify(out));
