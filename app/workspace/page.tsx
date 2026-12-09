import { allowed_ } from "@/lib/server";
import { recordById } from "@/lib/queries";
import Workspace from "./Workspace";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const allowed = await allowed_();
  const id = Number(sp.record);
  const record = Number.isInteger(id) && id >= 0 && sp.record !== undefined ? await recordById(id) : null;
  const target = Number(sp.target);
  const back = typeof sp.back === "string" && sp.back.startsWith("/explore") ? sp.back : null;
  return <Workspace cities={allowed.cities} styles={allowed.styles} record={record} explorerTarget={Number.isFinite(target) && target > 0 ? Math.round(target) : null} back={back} aiConfigured={Boolean(process.env.OPENROUTER_API_KEY)} />;
}
