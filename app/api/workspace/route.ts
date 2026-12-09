import { evaluate } from "@/lib/builder";
import { loadComps } from "@/lib/comps";
import { json } from "@/lib/server";

export async function POST(req: Request) {
  const c = await loadComps(await req.json().catch(() => null));
  if ("error" in c) return json({ error: "invalid", problems: c.error }, 400);
  return json({ proposal: c.proposal, evaluation: evaluate(c.rows, c.proposal), rows: c.rows });
}
