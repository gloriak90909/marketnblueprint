"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { DEFAULT_BUILT_MIN, SALE_WINDOW, priceBounds, toSearch, money, fmtNum, pct, type Filters } from "@/lib/filters";
import BarList from "@/components/BarList";

type Stats = { n: number; medPrice: number | null; p25: number | null; p75: number | null; medSqft: number | null; medPpsf: number | null; nNew: number };
type Month = { month: string; n: number; medPrice: number | null; medPpsf: number | null };
type Band = { min: number; max: number | null; label: string; n: number };
type Data = { summary: Stats; byCity: (Stats & { city: string | null })[]; byStyle: { style: string | null; n: number }[]; byMonth: Month[]; bands: Band[] };
type Scope = "all" | "new" | "existing";
type SortKey = "n" | "medPrice" | "medPpsf" | "newShare" | "city";

const SCOPES: [Scope, string][] = [["all", "All homes"], ["new", `New (${DEFAULT_BUILT_MIN}+)`], ["existing", "Existing"]];
const scopeFilters = (s: Scope): Filters =>
  s === "new" ? { builtMin: DEFAULT_BUILT_MIN } : s === "existing" ? { builtMin: null, builtMax: DEFAULT_BUILT_MIN - 1 } : { builtMin: null };
const SMALL = 10; // below this many sales a median is shown but flagged

const fmtDate = (s: string) => new Date(s + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const short = (v: number | null) => (v === null ? "—" : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : `$${Math.round(v / 1000)}K`);
const monthName = (m: string, withYear: boolean) => {
  const d = new Date(m + "-01T00:00:00Z");
  return d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }) + (withYear ? ` ’${String(d.getUTCFullYear()).slice(2)}` : "");
};
const monthRange = (m: string) => {
  const [y, mo] = m.split("-").map(Number);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { soldFrom: `${m}-01`, soldTo: `${m}-${String(last).padStart(2, "0")}` };
};
const explore = (f: Filters) => `/explore?${toSearch(f)}`;

/** Market Overview: a general picture of Wake County home sales, with scope and city controls. */
export default function OverviewView() {
  const [scope, setScope] = useState<Scope>("all");
  const [city, setCity] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "n", desc: true });
  const [d, setD] = useState<Data | null>(null);
  const [county, setCounty] = useState<Data | null>(null); // same scope, every city (for the table)
  const [allN, setAllN] = useState<Stats | null>(null); // every build year, for the new-construction share
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState(false);

  const base: Filters = { ...scopeFilters(scope), ...(city ? { cities: [city] } : {}) };
  useEffect(() => {
    let live = true;
    setBusy(true);
    const f: Filters = { ...scopeFilters(scope), ...(city ? { cities: [city] } : {}) };
    Promise.all([
      api().explore(toSearch(f)),
      city ? api().explore(toSearch(scopeFilters(scope))) : null,
      api().explore(toSearch({ builtMin: null, ...(city ? { cities: [city] } : {}) })),
    ]).then(([a, b, c]) => {
      if (!live) return;
      if (a.ok) setD(a.data);
      setCounty(b ? (b.ok ? b.data : null) : a.ok ? a.data : null);
      if (c.ok) setAllN(c.data.summary);
      setErr(!a.ok);
      setBusy(false);
    }).catch(() => { if (live) { setErr(true); setBusy(false); } });
    return () => { live = false; };
  }, [scope, city]);

  if (!d || !county) return err ? <div className="note bad">Couldn’t load the sales figures. Reload the page to try again.</div> : <div className="card muted" aria-busy>Loading sales…</div>;
  const s = d.summary;
  const place = city || "Wake County";
  const scopeWord = scope === "new" ? "new-construction " : scope === "existing" ? "existing-home " : "";

  // ----- cities table -----
  const cities = county.byCity.filter((c) => c.city);
  const noCity = county.byCity.find((c) => !c.city)?.n ?? 0;
  const val = (c: Stats & { city: string | null }, k: SortKey): number | string => (k === "city" ? c.city! : k === "newShare" ? (c.n ? c.nNew / c.n : 0) : (c[k] ?? -1));
  const rows = [...cities].sort((a, b) => {
    const x = val(a, sort.key), y = val(b, sort.key);
    const r = typeof x === "string" ? x.localeCompare(y as string) : (x as number) - (y as number);
    return (sort.desc ? -r : r) || b.n - a.n;
  });
  const th = (k: SortKey, label: string, left = false) => (
    <th className={left ? "l" : undefined} aria-sort={sort.key === k ? (sort.desc ? "descending" : "ascending") : "none"}>
      <button className="sortbtn" onClick={() => setSort((o) => ({ key: k, desc: o.key === k ? !o.desc : k !== "city" }))}>
        {label}{sort.key === k ? (sort.desc ? " ↓" : " ↑") : ""}
      </button>
    </th>
  );

  // ----- months -----
  const maxN = Math.max(1, ...d.byMonth.map((m) => m.n));
  const lastMonth = d.byMonth[d.byMonth.length - 1];

  const newShare = allN ? pct(allN.nNew, allN.n) : "—";
  return (
    <div className={`stack${busy ? " stale" : ""}`}>
      <section className="ov-head">
        <div>
          <h1>{place} home sales</h1>
          <p className="muted" style={{ margin: 0 }}>Qualified sales of one-family homes, {fmtDate(SALE_WINDOW.from)} – {fmtDate(SALE_WINDOW.to)}</p>
        </div>
        <div className="row">
          <div className="seg" role="group" aria-label="Which homes">
            {SCOPES.map(([k, l]) => <button key={k} aria-pressed={scope === k} onClick={() => setScope(k)}>{l}</button>)}
          </div>
          <select aria-label="City" value={city} onChange={(e) => setCity(e.target.value)} style={{ minHeight: 38 }}>
            <option value="">All cities</option>
            {[...county.byCity].filter((c) => c.city).sort((a, b) => a.city!.localeCompare(b.city!)).map((c) => <option key={c.city} value={c.city!}>{c.city}</option>)}
          </select>
        </div>
      </section>

      {err && <div className="note bad">Couldn’t update the figures for this selection. The numbers below are from your previous selection.</div>}
      <section className="tiles ov-tiles" aria-label="Key figures">
        <div className="tile"><div className="lbl">Sales</div><div className="val">{fmtNum(s.n)}</div><div className="sub">{scopeWord ? `${scopeWord}sales` : "in 12 months"}</div></div>
        <div className="tile slab"><div className="lbl">Median sale price</div><div className="val">{money(s.medPrice, false)}</div><div className="sub">Middle 50%: {short(s.p25)} – {short(s.p75)}</div></div>
        <div className="tile"><div className="lbl">Median heated area</div><div className="val">{fmtNum(s.medSqft)} <small>sq ft</small></div><div className="sub">per home</div></div>
        <div className="tile"><div className="lbl">Median price per sq ft</div><div className="val">{s.medPpsf === null ? "—" : `$${s.medPpsf.toFixed(2)}`}</div><div className="sub">heated area</div></div>
        <div className="tile"><div className="lbl">New construction</div><div className="val">{newShare}</div><div className="sub">{allN ? `${fmtNum(allN.nNew)} of ${fmtNum(allN.n)} built ${DEFAULT_BUILT_MIN}+` : ""}</div></div>
      </section>

      <section className="card">
        <h2>Sales and median price by month</h2>
        <p className="small muted">Bars show the number of sales; the figure under each month is its median price. Click a month to see its sales in Explorer.
          {lastMonth?.month === SALE_WINDOW.to.slice(0, 7) && <> {monthName(lastMonth.month, true)} may be incomplete: the export is dated Dec 7, 2026 and recent sales can take weeks to record.</>}</p>
        <div className="months-scroll">
          <ol className="months" aria-label="Sales by month">
            {d.byMonth.map((m, i) => (
              <li key={m.month}>
                <Link href={explore({ ...base, ...monthRange(m.month) })} title={`${monthName(m.month, true)}: ${fmtNum(m.n)} sales, median ${money(m.medPrice, false)}. Open in Explorer`}>
                  <span className="mcol"><span className="mn">{fmtNum(m.n)}</span><span className="mbar" style={{ height: `${(86 * m.n) / maxN}%` }} /></span>
                  <span className="ml">{monthName(m.month, i === 0 || m.month.endsWith("-01"))}</span>
                  <span className="mp">{short(m.medPrice)}</span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="card">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
          <h2>Cities</h2>
          <span className="small muted">Click a heading to sort, or a city to open it in Explorer.</span>
        </div>
        <div className="tblwrap">
          <table className="ov-cities">
            <thead><tr>{th("city", "City", true)}{th("n", "Sales")}{th("medPrice", "Median price")}<th>Middle 50%</th>{th("medPpsf", "$/sq ft")}{th("newShare", `Built ${DEFAULT_BUILT_MIN}+`)}</tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.city} className={c.city === city ? "on" : undefined}>
                  <td className="l"><Link href={explore({ ...scopeFilters(scope), cities: [c.city!] })}>{c.city}</Link>{c.n < SMALL && <span className="badge" style={{ marginLeft: 6 }}>few sales</span>}</td>
                  <td>{fmtNum(c.n)}</td>
                  <td>{money(c.medPrice, false)}</td>
                  <td className="muted">{short(c.p25)} – {short(c.p75)}</td>
                  <td>{c.medPpsf === null ? "—" : `$${c.medPpsf.toFixed(0)}`}</td>
                  <td>{pct(c.nNew, c.n)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {noCity > 0 && <p className="small muted" style={{ margin: "8px 0 0" }}>{fmtNum(noCity)} {noCity === 1 ? "sale has" : "sales have"} no city recorded and {noCity === 1 ? "is" : "are"} counted in the county totals only.</p>}
      </section>

      <section className="grid2">
        <div className="card">
          <h2>Price ranges</h2>
          <p className="small muted">Share of {fmtNum(s.n)} {scopeWord}sales{city ? ` in ${city}` : ""}. Click a range to explore it.</p>
          <BarList ariaLabel="Sales by price range" items={d.bands.map((b) => ({
            key: b.label, label: b.label, value: b.n, valueLabel: `${fmtNum(b.n)} · ${pct(b.n, s.n)}`,
            href: explore({ ...base, ...(b.min > 0 ? { priceMin: b.min } : {}), ...(b.max !== null ? { priceMax: b.max } : {}), priceLabel: b.label }),
          }))} />
        </div>
        <div className="card">
          <h2>What sold</h2>
          <p className="small muted">County-recorded design style. Click a style to explore it.</p>
          <BarList ariaLabel="Sales by design style" items={d.byStyle.slice(0, 8).map((x) => ({
            key: x.style ?? "none", label: x.style ?? "Not recorded", value: x.n, valueLabel: `${fmtNum(x.n)} · ${pct(x.n, s.n)}`,
            href: x.style ? explore({ ...base, styles: [x.style] }) : undefined,
          }))} />
        </div>
      </section>

      <section className="row">
        <Link className="btn primary" href={explore(base)}>Explore these {fmtNum(s.n)} sales →</Link>
        <Link className="btn" href={`${explore({ builtMin: DEFAULT_BUILT_MIN, stories: 2, ...priceBounds("around", 500000) })}&q=${encodeURIComponent("Show me two-story homes around $500K")}`}>Try “two-story homes around $500K”</Link>
        <Link className="btn" href="/workspace">Evaluate a home I plan to build</Link>
      </section>
    </div>
  );
}
