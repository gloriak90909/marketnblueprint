import "@/app/globals.css";
import { createRoot } from "react-dom/client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { setApi } from "@/lib/api";
import { localApi, allowedOf, makeRows, recordById, type Sale } from "@/lib/local";
import { fromSearch } from "@/lib/filters";
import Nav from "@/components/Nav";
import OverviewView from "@/components/OverviewView";
import Explorer from "@/app/explore/Explorer";
import Workspace from "@/app/workspace/Workspace";
import { subscribe, getState } from "./router";

function App({ sales }: { sales: Sale[] }) {
  const st = useSyncExternalStore(subscribe, getState);
  const [allowed] = useState(() => allowedOf(makeRows(sales)));
  const sp = new URLSearchParams(st.query);
  useEffect(() => { document.title = { overview: "MarketBlueprint AI", explore: "Market Explorer · MarketBlueprint", workspace: "Builder Workspace · MarketBlueprint" }[st.view]; }, [st.view]);
  let page;
  if (st.view === "explore") page = <Explorer key={st.n} initial={fromSearch(sp)} initialQuestion={sp.get("q") ?? ""} cities={allowed.cities} styles={allowed.styles} aiConfigured={false} />;
  else if (st.view === "workspace") {
    const id = sp.get("record"), t = Number(sp.get("target")), back = sp.get("back");
    page = <Workspace key={st.n} cities={allowed.cities} styles={allowed.styles} record={id !== null ? recordById(sales, Number(id)) : null}
      explorerTarget={Number.isFinite(t) && t > 0 ? Math.round(t) : null} back={back && back.startsWith("/explore") ? back : null} aiConfigured={false} />;
  } else page = <OverviewView key={st.n} />;
  return (
    <>
      <Nav />
      <main className="wrap">{page}</main>
      <footer className="wrap small muted foot">
        Source: Wake County REALINFO export, Dec 7, 2026: qualified single-property sales (flag A) of one-family, one-building parcels.
        Recorded sales only. No listings, inventory, demand or price forecasts. Preview build: all figures are computed in your browser from {sales.length.toLocaleString("en-US")} sales.
      </footer>
    </>
  );
}

async function boot() {
  const status = document.getElementById("boot-status")!;
  const res = await fetch("./sales.json");
  const reader = res.body!.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length;
    status.textContent = `Loading sales data… ${(got / 1e6).toFixed(1)} MB`;
  }
  const text = new TextDecoder().decode(await new Blob(chunks as BlobPart[]).arrayBuffer());
  const sales: Sale[] = JSON.parse(text);
  setApi(localApi(sales));
  document.getElementById("boot")!.remove();
  createRoot(document.getElementById("root")!).render(<App sales={sales} />);
}
boot().catch((e) => { document.getElementById("boot-status")!.textContent = `Couldn’t load the sales data (${(e as Error).message}). Reload to try again.`; });
