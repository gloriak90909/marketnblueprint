import { reviewerInput } from "@/lib/builder";
import { reviewPlan } from "@/lib/reviewer";
import { json, rateLimit, recordUsage } from "@/lib/server";
import { loadComps } from "@/lib/comps";

export async function POST(req: Request) {
  if (!rateLimit(req, "review", 6)) return json({ status: "unavailable", message: "Too many review requests in a minute." }, 429);
  // Recompute comparables server-side; never trust client-sent rows.
  const c = await loadComps(await req.json().catch(() => null));
  if ("error" in c) return json({ error: "invalid", problems: c.error }, 400);
  const input = reviewerInput(c.rows, c.proposal);
  if (!input) return json({ status: "suppressed", message: `Only ${c.rows.length} comparable sale${c.rows.length === 1 ? "" : "s"}, fewer than 10, so the AI review is not run. Use the calculated summary and inspect the records directly.` });
  return json(await reviewPlan(input, { onUsage: recordUsage }));
}
