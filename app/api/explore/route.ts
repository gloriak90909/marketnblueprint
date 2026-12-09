import { fromSearch, validate } from "@/lib/filters";
import { summary, byCity, byStyle, cityComparison, histogram, byMonth, priceBands } from "@/lib/queries";
import { allowed_, json } from "@/lib/server";

export async function GET(req: Request) {
  const f = fromSearch(new URL(req.url).searchParams);
  const allowed = await allowed_();
  const problems = validate(f, allowed);
  if (problems.length) return json({ error: "invalid", problems }, 400);
  const [s, cities, styles, hist, months, bands] = await Promise.all([summary(f), byCity(f), byStyle(f), histogram(f), byMonth(f), priceBands(f)]);
  const compare = f.cities?.length ? await Promise.all(f.cities.map((c) => cityComparison(f, c))) : [];
  return json({ filters: f, summary: s, byCity: cities, byStyle: styles, compare, histogram: hist, byMonth: months, bands });
}
