import { recordById } from "@/lib/queries";
import { json } from "@/lib/server";

export async function GET(req: Request) {
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id < 0) return json({ error: "invalid id" }, 400);
  const r = await recordById(id);
  return r ? json(r) : json({ error: "not found" }, 404);
}
