import { allowed_ } from "@/lib/server";
import { fromSearch } from "@/lib/filters";
import Explorer from "./Explorer";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const allowed = await allowed_();
  const q = typeof sp.q === "string" ? sp.q.slice(0, 300) : "";
  return <Explorer initial={fromSearch(sp)} initialQuestion={q} cities={allowed.cities} styles={allowed.styles} aiConfigured={Boolean(process.env.OPENROUTER_API_KEY)} />;
}
