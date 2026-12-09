"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { DEFAULT_FILTERS, SALE_WINDOW, priceBounds, toSearch, money, fmtNum, pct, type Filters } from "@/lib/filters";
import BarList from "@/components/BarList";

type Stats = { n: number; medPrice: number | null; p25: number | null; p75: number | null; medSqft: number | null; medAcres: number | null; nAcres: number; medPpsf: number | null };
type Data = { summary: Stats; byCity: (Stats & { city: string | null })[]; byStyle: { style: string | null; n: number }[] };
type Rank = "n" | "sqft" | "ppsf";

const fmtDate = (s: string) => new Date(s + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const base: Filters = { ...DEFAULT_FILTERS, ...priceBounds("around", 500000) };

/** Client-side Market Overview (used by the static preview; the server app renders app/page.tsx). */
export default function OverviewView() {
  const [d, setD] = useState<Data | null>(null);
  const [all, setAll] = useState<number | null>(null);
  const [rank, setRank] = useState<Rank>("n");
  useEffect(() => {
    api().explore(toSearch(base)).then((r) => r.ok && setD(r.data));
    api().explore(toSearch(DEFAULT_FILTERS)).then((r) => r.ok && setAll(r.data.summary.n));
  }, []);
  const example = `/explore?${toSearch({ ...base, stories: 2 })}&q=${encodeURIComponent("Show me two-story homes around $500K")}`;
  if (!d) return <div className="card muted" aria-busy>Loading sales…</div>;
  const s = d.summary;
  const cities = d.byCity.filter((c) => c.city);
  const lead = cities[0];
  const metric = (c: Stats) => (rank === "n" ? c.n : rank === "sqft" ? c.medSqft ?? 0 : c.medPpsf ?? 0);
  const ranked = [...cities].sort((a, b) => metric(b) - metric(a));
  const cityItems = ranked.map((c) => ({
    key: c.city!, label: c.city!, value: metric(c),
    valueLabel: rank === "n" ? `${fmtNum(c.n)} sale${c.n === 1 ? "" : "s"}` : rank === "sqft" ? `${fmtNum(c.medSqft)} sq ft${c.n < 10 ? ` · only ${c.n}` : ""}` : `$${c.medPpsf!.toFixed(0)}/sq ft${c.n < 10 ? ` · only ${c.n}` : ""}`,
    href: `/explore?${toSearch({ ...base, cities: [c.city!] })}`,
    title: `${c.city}: ${fmtNum(c.n)} sales, median ${money(c.medPrice, false)}, ${fmtNum(c.medSqft)} sq ft. Open in Explorer`,
  }));
  return (
    <div className="stack">
      <section className="hero">
        <h1>What does $500K buy across Wake County?</h1>
        <p className="lede">
          A new home that sold for around $500K typically had <b>{fmtNum(s.medSqft)} sq ft</b> of heated space, or <b>${s.medPpsf!.toFixed(2)}</b> per sq ft.
          {lead && <> {lead.city} recorded the most of these sales: {fmtNum(lead.n)} of {fmtNum(s.n)}.</>}
        </p>
        <div className="row small">
          <span className="tag">Sold {fmtDate(SALE_WINDOW.from)} – {fmtDate(SALE_WINDOW.to)}</span>
          <span className="tag">Built 2024 or later</span>
          <span className="tag">Price {money(base.priceMin!, false)}–{money(base.priceMax!, false)} (±5%)</span>
        </div>
      </section>

      <section className="lead-grid">
        <div className="keyfig">
          <div className="kf-lbl">Median heated area for around $500K</div>
          <div className="kf-val">{fmtNum(s.medSqft)}<span> sq ft</span></div>
          <dl className="kf-list">
            <dt>Sales</dt><dd>{fmtNum(s.n)}{all ? <span className="muted"> of {fmtNum(all)} new-home sales ({pct(s.n, all)})</span> : null}</dd>
            <dt>Median price</dt><dd>{money(s.medPrice, false)}</dd>
            <dt>Middle 50%</dt><dd>{money(s.p25, false)} – {money(s.p75, false)}</dd>
            <dt>Price per sq ft</dt><dd>${s.medPpsf!.toFixed(2)} <span className="muted">median</span></dd>
          </dl>
          <div className="stack" style={{ gap: 8, marginTop: 18 }}>
            <Link className="btn primary" href={example}>Try “two-story homes around $500K” →</Link>
            <div className="row" style={{ gap: 8 }}>
              <Link className="btn" href={`/explore?${toSearch(base)}`}>Explore the market</Link>
              <Link className="btn" href="/workspace">Evaluate my home</Link>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
            <h2>Cities, ranked</h2>
            <div className="seg" role="group" aria-label="Rank cities by">
              {([["n", "Sales"], ["sqft", "Size"], ["ppsf", "$/sq ft"]] as [Rank, string][]).map(([k, l]) => (
                <button key={k} aria-pressed={rank === k} onClick={() => setRank(k)}>{l}</button>
              ))}
            </div>
          </div>
          <p className="small muted">{rank === "n" ? "Number of sales around $500K." : rank === "sqft" ? "Median heated area your $500K bought." : "Median price per heated sq ft."} Click a city to open it in Explorer.</p>
          <BarList items={cityItems} ariaLabel="Cities ranked" />
        </div>
      </section>

      <section className="card">
        <h2>Home styles at this price</h2>
        <p className="small muted">County-recorded design style for the same {fmtNum(s.n)} sales. Click a style to explore it.</p>
        <BarList ariaLabel="Sales by design style" items={d.byStyle.map((x) => ({ key: x.style ?? "none", label: x.style ?? "Not recorded", value: x.n, valueLabel: `${fmtNum(x.n)} (${pct(x.n, s.n)})`, href: x.style ? `/explore?${toSearch({ ...base, styles: [x.style] })}` : undefined }))} />
      </section>
    </div>
  );
}
