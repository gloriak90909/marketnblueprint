import { pool, num } from "./db";
import { validateProposal, workspaceArgs, workspaceQuery, type Comp } from "./builder";
import { allowed_ } from "./server";

export async function loadComps(body: unknown) {
  const v = validateProposal(body, await allowed_());
  if (!v.ok) return { error: v.errors } as const;
  const r = await pool().query(workspaceQuery, workspaceArgs(v.proposal));
  const rows: Comp[] = r.rows.map((x) => ({ id: Number(x.id), city: x.city, zip: x.zip, sold: x.sold, price: Number(x.price), sqft: Number(x.sqft), built: Number(x.built), acres: num(x.acres), style: x.style, stories: num(x.stories), baths: num(x.baths) }));
  return { proposal: v.proposal, rows } as const;
}
