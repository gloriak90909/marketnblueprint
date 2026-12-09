import Link from "next/link";
import { summary, byCity, byStyle } from "@/lib/queries";
import { DEFAULT_FILTERS, SALE_WINDOW, priceBounds, toSearch, money, fmtNum, pct, type Filters } from "@/lib/filters";
import BarList from "@/components/BarList";

export const dynamic = "force-dynamic";

const fmtDate = (s: string) => new Date(s + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export default async function Overview() {
  const base: Filters = { ...DEFAULT_FILTERS, ...priceBounds("around", 500000) };
  const [s, cities, styles, all] = await Promise.all([summary(base), byCity(base), byStyle(base), summary(DEFAULT_FILTERS)]);
  const example = `/explore?${toSearch({ ...base, stories: 2 })}&q=${encodeURIComponent("Show me two-story homes around $500K")}`;
  const cityItems = cities.filter((c) => c.city).map((c) => ({
    key: c.city!, label: c.city!, value: c.n,
    valueLabel: `${fmtNum(c.n)} · ${money(c.medPrice, false)} med · ${fmtNum(c.medSqft)} sq ft`,
    href: `/explore?${toSearch({ ...base, cities: [c.city!] })}`,
    title: `Open ${c.city} in Explorer`,
  }));
  const styleItems = styles.map((x) => ({ key: x.style ?? "none", label: x.style ?? "Not recorded", value: x.n, valueLabel: `${fmtNum(x.n)} (${pct(x.n, s.n)})`, href: x.style ? `/explore?${toSearch({ ...base, styles: [x.style] })}` : undefined }));

  return (
    <div className="stack">
      <section className="hero">
        <h1>What does $500K buy across Wake County?</h1>
        <p className="muted">
          Recorded sales between {money(base.priceMin!, false)} and {money(base.priceMax!, false)} (around $500K, ±5%).
        </p>
        <div className="row small" style={{ marginBottom: 12 }}>
          <span className="badge" style={{ background: "var(--accent-soft)", color: "#13427a" }}>Sale window: {fmtDate(SALE_WINDOW.from)} – {fmtDate(SALE_WINDOW.to)}</span>
          <span className="badge" style={{ background: "var(--accent-soft)", color: "#13427a" }}>Build years: 2024 or later</span>
        </div>
        <div className="row">
          <Link className="btn primary" href={example}>Try it: “Show me two-story homes around $500K” →</Link>
          <Link className="btn" href={`/explore?${toSearch(base)}`}>Explore the market</Link>
          <Link className="btn" href="/workspace">Evaluate my home</Link>
        </div>
      </section>

      <section className="tiles" aria-label="Around $500K, built 2024 or later">
        <div className="tile"><div className="lbl">Sample size</div><div className="val">{fmtNum(s.n)}</div><div className="sub">of {fmtNum(all.n)} sales built 2024+ ({pct(s.n, all.n)})</div></div>
        <div className="tile"><div className="lbl">Median sale price</div><div className="val">{money(s.medPrice, false)}</div><div className="sub">Middle 50%: {money(s.p25, false)}–{money(s.p75, false)}</div></div>
        <div className="tile"><div className="lbl">Median heated area</div><div className="val">{fmtNum(s.medSqft)} sq ft</div><div className="sub">Per home</div></div>
        <div className="tile"><div className="lbl">Median price per heated sq ft</div><div className="val">{s.medPpsf === null ? "Unavailable" : `$${s.medPpsf.toFixed(2)}`}</div><div className="sub">Median of each home's price ÷ heated area</div></div>
      </section>

      <div className="grid2">
        <section className="card">
          <h2>Cities ranked by number of sales</h2>
          <p className="small muted">Around $500K, built 2024+. Click a city to open its sales in Explorer.</p>
          <BarList items={cityItems} ariaLabel="Sales by city" />
        </section>
        <section className="card">
          <h2>Home styles</h2>
          <p className="small muted">Design style recorded by the county, same sales ({fmtNum(s.n)}).</p>
          <BarList items={styleItems} ariaLabel="Sales by design style" />
        </section>
      </div>
    </div>
  );
}
