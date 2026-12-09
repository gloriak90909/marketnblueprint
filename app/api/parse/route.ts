import { parseSearch } from "@/lib/parser";
import { fromSearch, validate } from "@/lib/filters";
import { allowed_, json, rateLimit, recordUsage } from "@/lib/server";

export async function POST(req: Request) {
  if (!rateLimit(req, "parse")) return json({ status: "unavailable", message: "Too many questions in a minute. Wait a moment or use the filters." }, 429);
  const body = (await req.json().catch(() => null)) as { question?: unknown; prior?: unknown } | null;
  if (!body || typeof body.question !== "string" || typeof body.prior !== "string") return json({ error: "invalid request" }, 400);
  const allowed = await allowed_();
  const prior = fromSearch(new URLSearchParams(body.prior));
  if (validate(prior, allowed).length) return json({ error: "invalid prior filters" }, 400);
  const res = await parseSearch({ question: body.question, prior, cities: allowed.cities, styles: allowed.styles }, { onUsage: recordUsage });
  return json(res);
}
