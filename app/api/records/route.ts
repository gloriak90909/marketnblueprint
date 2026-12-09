import { fromSearch, validate } from "@/lib/filters";
import { records, SORTS, type SortKey } from "@/lib/queries";
import { allowed_, json } from "@/lib/server";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const f = fromSearch(sp);
  const allowed = await allowed_();
  const problems = validate(f, allowed);
  if (problems.length) return json({ error: "invalid", problems }, 400);
  const page = Math.max(1, Math.min(10_000, Number(sp.get("page")) || 1));
  const size = Math.max(5, Math.min(100, Number(sp.get("size")) || 25));
  const sort = (sp.get("sort") ?? "sold_desc") as SortKey;
  if (!(sort in SORTS)) return json({ error: "invalid sort" }, 400);
  const dc = sp.get("drillCity"), ds = sp.get("drillStyle");
  if (dc && !allowed.cities.includes(dc)) return json({ error: "invalid city" }, 400);
  if (ds && ds !== "__none" && !allowed.styles.includes(ds)) return json({ error: "invalid style" }, 400);
  const extra = dc || ds ? { city: dc ?? undefined, style: ds === "__none" ? null : ds ?? undefined } : undefined;
  return json(await records(f, page, size, sort, extra));
}
