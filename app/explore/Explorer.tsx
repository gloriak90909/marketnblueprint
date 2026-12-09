"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { chips, removeChip, toSearch, DEFAULT_FILTERS, SALE_WINDOW, money, fmtNum, pct, storiesLabel, type Filters, type Chip } from "@/lib/filters";
import BarList from "@/components/BarList";
import { api } from "@/lib/api";
import Histogram, { type Bin } from "@/components/Histogram";

type Stats = { n: number; medPrice: number | null; p25: number | null; p75: number | null; medSqft: number | null; medAcres: number | null; nAcres: number; medPpsf: number | null };
type Cmp = Stats & { city: string; styles: { style: string | null; n: number }[] };
type ExploreData = { summary: Stats; byCity: (Stats & { city: string | null })[]; byStyle: { style: string | null; n: number }[]; compare: Cmp[]; histogram: { bins: Bin[]; clipped: number; clipAbove: number | null } };
type Rec = { id: number; city: string | null; zip: string | null; sold: string; price: number; sqft: number; built: number; acres: number | null; style: string | null; stories: number | null; baths: number | null };
type Drill = { city?: string; style?: string | null; label: string; n: number } | null;

const REVIEW_FLAG = 10_000_000; // recorded prices at or above this are flagged for review, never deleted
const SMALL = 10;

export default function Explorer({ initial, initialQuestion, cities, styles, aiConfigured }: { initial: Filters; initialQuestion: string; cities: string[]; styles: string[]; aiConfigured: boolean }) {
  const [filters, setFilters] = useState<Filters>(initial);
  const [question, setQuestion] = useState(initialQuestion);
  const [askedOnce, setAskedOnce] = useState(false);
  const [ai, setAi] = useState<{ busy: boolean; msg?: string; kind?: "warn" | "bad" | "info"; unsupported?: string[]; lastQ?: string }>({ busy: false });
  const [data, setData] = useState<ExploreData | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [drill, setDrill] = useState<Drill>(null);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("sold_desc");
  const [recs, setRecs] = useState<{ total: number; rows: Rec[] } | null>(null);
  const [cmpPick, setCmpPick] = useState<string>("");
  const recRef = useRef<HTMLDivElement>(null);
  const search = useMemo(() => toSearch(filters), [filters]);

  // Keep the URL in sync so Back/Workspace can restore this exact view.
  useEffect(() => {
    const q = question ? `&q=${encodeURIComponent(question)}` : "";
    if (api().mode === "server") window.history.replaceState(null, "", `/explore?${search}${q}`);
  }, [search, question]);

  const load = useCallback(async () => {
    setLoading(true); setLoadErr(null);
    try {
      const { ok, data: d } = await api().explore(search);
      if (!ok) throw new Error(d.problems?.join("; ") ?? "Request failed");
      setData(d);
    } catch (e) { setLoadErr((e as Error).message); } finally { setLoading(false); }
  }, [search]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const p = new URLSearchParams(search);
    p.set("page", String(page)); p.set("sort", sort);
    if (drill?.city) p.set("drillCity", drill.city);
    if (drill && drill.style !== undefined) p.set("drillStyle", drill.style ?? "__none");
    let live = true;
    api().records(p.toString()).then((d) => { if (live && d.rows) setRecs(d); }).catch(() => {});
    return () => { live = false; };
  }, [search, page, sort, drill]);

  const apply = (f: Filters) => { setFilters(f); setPage(1); setDrill(null); };

  async function ask(qText = question) {
    const q = qText.trim();
    if (!q) return;
    setAi({ busy: true });
    try {
      const d = await api().parse(q, search);
      if (d.status === "ok") {
        apply(d.filters);
        setAi({ busy: false, kind: d.unsupported?.length ? "warn" : undefined, unsupported: d.unsupported, lastQ: q, msg: d.unsupported?.length ? `Not applied (the data can't filter on this): ${d.unsupported.join("; ")}.` : undefined });
      } else if (d.status === "invalid") {
        setAi({ busy: false, kind: "bad", msg: `${d.message} ${d.problems?.join("; ") ?? ""}` });
      } else {
        setAi({ busy: false, kind: "warn", msg: d.message ?? "AI search is unavailable. Manual filters still work." });
      }
    } catch {
      setAi({ busy: false, kind: "warn", msg: "AI search is unavailable right now. Your results are unchanged; manual filters still work." });
    }
  }

  // Ask the prefilled example once when arriving from the Overview one-click link — the filters are already applied
  // from the URL, so this only records the question; no model call is needed.
  useEffect(() => { if (initialQuestion && !askedOnce) { setAskedOnce(true); setAi({ busy: false, lastQ: initialQuestion, kind: "info", msg: "Example applied from the Overview link (no AI call)." }); } }, [initialQuestion, askedOnce]);

  const s = data?.summary;
  const chipList = chips(filters);
  const showRecords = (d: Drill) => { setDrill(d); setPage(1); setTimeout(() => recRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); };
  const targetFromFilters = filters.priceMin !== undefined && filters.priceMax !== undefined ? Math.round((filters.priceMin + filters.priceMax) / 2) : undefined;

  return (
    <div className="stack">
      <section className="card stack" style={{ gap: 12 }}>
        <div>
          <h1 style={{ fontSize: "1.5rem" }}>Market Explorer</h1>
          <p className="small muted" style={{ margin: 0 }}>Ask in plain English, then adjust the filters. Sales {SALE_WINDOW.from} to {SALE_WINDOW.to}.</p>
        </div>
        <form className="ask" onSubmit={(e) => { e.preventDefault(); ask(); }}>
          <input aria-label="Question" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder='e.g. "Show me two-story homes around $500K", then "Only in Apex"' maxLength={300} />
          <button className="btn primary" disabled={ai.busy || !question.trim()}>{ai.busy ? "Reading…" : "Ask"}</button>
        </form>
        {api().mode === "static" ? <div className="note info small">Preview build: questions are read by a simple offline pattern matcher, not the AI model. It handles the demo phrases (cities, styles, stories, price). Filters and charts work fully.</div> : !aiConfigured && <div className="note warn small">AI search is not configured on this server (no OpenRouter key). Manual filters and chart clicks work normally.</div>}
        {ai.msg && <div className={`note ${ai.kind ?? "info"} small`}>{ai.msg}</div>}
        <div className="chips" aria-label="Active filters">
          <span className="small muted">Filters:</span>
          {chipList.length === 0 && <span className="small muted">none — all sales in the window</span>}
          {chipList.map((c: Chip) => (
            <span className="chip" key={c.key}>{c.label}<button aria-label={`Remove ${c.label}`} onClick={() => apply(removeChip(filters, c.key))}>×</button></span>
          ))}
          <button className="btn sm" onClick={() => { apply(DEFAULT_FILTERS); setQuestion(""); setAi({ busy: false }); }}>Reset</button>
        </div>
        <ManualFilters filters={filters} cities={cities} styles={styles} onApply={apply} />
      </section>

      {loadErr && <div className="note bad">Couldn’t load results: {loadErr} <button className="link" onClick={load}>Retry</button></div>}

      {s && (
        <div className={loading ? "stale" : ""} aria-busy={loading}>
          {s.n === 0 ? (
            <section className="card stack">
              <h2>No recorded matches</h2>
              <p className="muted small" style={{ margin: 0 }}>Nothing in the sale window fits every filter. Remove one filter to widen the search — nothing is broadened automatically.</p>
              <div className="row">{chipList.map((c) => <button key={c.key} className="btn sm" onClick={() => apply(removeChip(filters, c.key))}>Remove “{c.label}”</button>)}</div>
            </section>
          ) : (
            <div className="stack">
              {s.n < SMALL && <div className="note warn">Small sample: only {s.n} recorded sales match. Treat medians as rough and inspect the records.</div>}
              <section className="tiles" aria-label="Summary of matching sales">
                <div className="tile"><div className="lbl">Matching sales</div><div className="val">{fmtNum(s.n)}</div><div className="sub"><button className="link" onClick={() => showRecords(null)}>Inspect records</button></div></div>
                <div className="tile"><div className="lbl">Median sale price</div><div className="val">{money(s.medPrice, false)}</div><div className="sub">Middle 50%: {money(s.p25, false)}–{money(s.p75, false)}</div></div>
                <div className="tile"><div className="lbl">Median heated area</div><div className="val">{fmtNum(s.medSqft)} sq ft</div></div>
                <div className="tile"><div className="lbl">Median price / sq ft</div><div className="val">{s.medPpsf === null ? "Unavailable" : `$${s.medPpsf.toFixed(2)}`}</div></div>
                <div className="tile"><div className="lbl">Median lot</div><div className="val">{s.medAcres === null ? "Unavailable" : `${s.medAcres} ac`}</div><div className="sub">{fmtNum(s.nAcres)} of {fmtNum(s.n)} have a recorded lot</div></div>
              </section>

              {data!.compare.length > 0 ? (
                <Comparison data={data!.compare} onInspect={showRecords} />
              ) : (
                <div className="grid2">
                  <section className="card">
                    <h2>By city</h2>
                    <p className="small muted">Click a city to filter. To compare two, pick one below.</p>
                    <BarList ariaLabel="Matches by city" items={data!.byCity.filter((c) => c.city).map((c) => ({ key: c.city!, label: c.city!, value: c.n, valueLabel: `${fmtNum(c.n)} · ${money(c.medPrice, false)}`, onClick: () => apply({ ...filters, cities: [c.city!] }), title: `Filter to ${c.city}` }))} />
                  </section>
                  <section className="card">
                    <h2>By design style</h2>
                    <p className="small muted">Click a style to inspect its records.</p>
                    <BarList ariaLabel="Matches by style" items={data!.byStyle.map((x) => ({ key: x.style ?? "none", label: x.style ?? "Not recorded", value: x.n, valueLabel: `${fmtNum(x.n)} (${pct(x.n, s.n)})`, onClick: () => showRecords({ style: x.style, label: x.style ?? "Style not recorded", n: x.n }), title: `Inspect ${x.style ?? "unrecorded"} records` }))} />
                  </section>
                </div>
              )}
              <div className="row small">
                <span className="muted">Compare cities:</span>
                <select aria-label="City to compare" value={cmpPick} onChange={(e) => setCmpPick(e.target.value)}>
                  <option value="">Choose a city…</option>
                  {cities.filter((c) => !filters.cities?.includes(c)).map((c) => <option key={c}>{c}</option>)}
                </select>
                <button className="btn sm" disabled={!cmpPick} onClick={() => { apply({ ...filters, cities: [...(filters.cities ?? []).slice(0, 1), cmpPick] }); setCmpPick(""); }}>{filters.cities?.length ? `Compare with ${filters.cities[0]}` : "Add city"}</button>
              </div>

              <section className="card">
                <h2>Sale prices</h2>
                <p className="small muted">All {fmtNum(s.n)} matching sales.</p>
                <Histogram bins={data!.histogram.bins} markers={s.medPrice ? [{ value: s.medPrice, label: "Median", color: "var(--fg)", dash: true }] : []} />
                {data!.histogram.clipped > 0 && <p className="small note warn">{data!.histogram.clipped} sale{data!.histogram.clipped > 1 ? "s" : ""} above {money(data!.histogram.clipAbove, false)} {data!.histogram.clipped > 1 ? "are" : "is"} left off this chart so the scale stays readable. They are still counted in every statistic and listed in the records (flagged for review).</p>}
              </section>

              <section className="card" ref={recRef} id="records">
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <h2 style={{ margin: 0 }}>Recorded sales</h2>
                  <label className="small muted row" style={{ gap: 6 }}>Sort
                    <select value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}>
                      <option value="sold_desc">Sale date, newest</option><option value="sold_asc">Sale date, oldest</option>
                      <option value="price_desc">Price, high to low</option><option value="price_asc">Price, low to high</option><option value="sqft_desc">Heated area, largest</option>
                    </select>
                  </label>
                </div>
                {drill && <div className="note info small" style={{ margin: "10px 0" }}>Inspecting {drill.label}: {fmtNum(drill.n)} of {fmtNum(s.n)} matches. <button className="link" onClick={() => showRecords(null)}>Show all matches</button></div>}
                <RecordsTable recs={recs} back={`/explore?${search}${question ? `&q=${encodeURIComponent(question)}` : ""}`} target={targetFromFilters} />
                {recs && recs.total > 25 && (
                  <div className="pager">
                    <button className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Prev</button>
                    <span className="muted">Page {page} of {Math.ceil(recs.total / 25)} · {fmtNum(recs.total)} records</span>
                    <button className="btn sm" disabled={page * 25 >= recs.total} onClick={() => setPage(page + 1)}>Next →</button>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      )}
      {!s && !loadErr && <div className="card muted">Loading…</div>}
    </div>
  );
}

function Comparison({ data, onInspect }: { data: Cmp[]; onInspect: (d: Drill) => void }) {
  const sentence = data.map((c) => {
    if (!c.n) return `${c.city} has no recorded matches.`;
    const lead = c.styles[0];
    return `${c.city}: ${fmtNum(c.n)} matches; leading style ${lead.style ?? "not recorded"} (${fmtNum(lead.n)} of ${fmtNum(c.n)}, ${pct(lead.n, c.n)}).`;
  }).join(" ");
  return (
    <section className="card stack">
      <div>
        <h2>{data.length > 1 ? `${data[0].city} vs ${data[1].city}` : data[0].city}</h2>
        <p className="small muted" style={{ margin: 0 }}>{sentence} <span className="badge" style={{ background: "var(--sunk)", color: "var(--muted)" }}>Calculated</span></p>
      </div>
      <div className="cmp">
        {data.map((c) => (
          <div key={c.city} className="card" style={{ background: "var(--sunk)" }}>
            <h3>{c.city}</h3>
            {c.n > 0 && c.n < SMALL && <div className="note warn small">Small sample ({c.n})</div>}
            <dl className="kv">
              <dt>Sample size</dt><dd>{fmtNum(c.n)} <button className="link small" onClick={() => onInspect({ city: c.city, label: c.city, n: c.n })}>inspect</button></dd>
              <dt>Median heated area</dt><dd>{fmtNum(c.medSqft, 1)} sq ft</dd>
              <dt>Median lot</dt><dd>{c.medAcres === null ? "Unavailable" : `${c.medAcres} ac`} <span className="muted small">({fmtNum(c.nAcres)} recorded)</span></dd>
              <dt>Middle 50% of prices</dt><dd>{c.n ? `${money(c.p25, false)} – ${money(c.p75, false)}` : "Unavailable"}</dd>
              <dt>Median price</dt><dd>{money(c.medPrice, false)}</dd>
            </dl>
            <h3 style={{ marginTop: 14 }}>Design style split</h3>
            <BarList ariaLabel={`${c.city} styles`} items={c.styles.map((x) => ({ key: x.style ?? "none", label: x.style ?? "Not recorded", value: x.n, valueLabel: `${fmtNum(x.n)} (${pct(x.n, c.n)})`, onClick: () => onInspect({ city: c.city, style: x.style, label: `${c.city} · ${x.style ?? "style not recorded"}`, n: x.n }), title: `Inspect ${c.city} ${x.style ?? ""} records` }))} />
          </div>
        ))}
      </div>
    </section>
  );
}

function RecordsTable({ recs, back, target }: { recs: { total: number; rows: Rec[] } | null; back: string; target?: number }) {
  if (!recs) return <div className="muted small">Loading records…</div>;
  if (!recs.rows.length) return <div className="muted small">No records.</div>;
  return (
    <div className="tblwrap">
      <table>
        <thead><tr><th className="l">City</th><th className="l">ZIP</th><th>Sold</th><th>Price</th><th>Heated sq ft</th><th className="l">Style</th><th>Stories</th><th>Baths</th><th>Lot ac</th><th>Built</th><th></th></tr></thead>
        <tbody>
          {recs.rows.map((r) => (
            <tr key={r.id}>
              <td className="l">{r.city ?? "—"}</td><td className="l">{r.zip ?? "—"}</td><td>{r.sold}</td>
              <td>{money(r.price, false)} {r.price >= REVIEW_FLAG && <span className="badge" title="Unusually high recorded price; kept in the data but flagged for review">Flagged for review</span>}</td>
              <td>{fmtNum(r.sqft)}</td><td className="l">{r.style ?? "—"}</td><td>{r.stories ?? "—"}</td><td>{r.baths ?? "—"}</td><td>{r.acres ?? "—"}</td><td>{r.built}</td>
              <td>{r.style && r.stories && r.baths && r.city ? <Link className="small" href={`/workspace?record=${r.id}${target ? `&target=${target}` : ""}&back=${encodeURIComponent(back)}`}>Use as my proposed home</Link> : <span className="small muted" title="Missing style, stories or baths">—</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ManualFilters({ filters, cities, styles, onApply }: { filters: Filters; cities: string[]; styles: string[]; onApply: (f: Filters) => void }) {
  const [d, setD] = useState<Filters>(filters);
  useEffect(() => setD(filters), [filters]);
  const n = (v: string) => (v === "" ? undefined : Number(v));
  const field = (k: keyof Filters, label: string, step = "1") => (
    <label className="f">{label}<input type="number" step={step} min={0} value={(d[k] as number | undefined) ?? ""} onChange={(e) => setD({ ...d, [k]: n(e.target.value), ...(k === "priceMin" || k === "priceMax" ? { priceLabel: undefined } : {}) })} /></label>
  );
  return (
    <details>
      <summary className="small">Edit filters manually</summary>
      <form className="stack" style={{ marginTop: 12, gap: 12 }} onSubmit={(e) => { e.preventDefault(); onApply(d); }}>
        <div className="fields">
          <label className="f">City
            <select value={d.cities?.[0] ?? ""} onChange={(e) => setD({ ...d, cities: e.target.value ? [e.target.value, ...(d.cities?.slice(1) ?? [])] : d.cities?.slice(1).length ? d.cities.slice(1) : undefined })}>
              <option value="">All cities</option>{cities.map((c) => <option key={c}>{c}</option>)}
            </select></label>
          <label className="f">Compare with
            <select value={d.cities?.[1] ?? ""} disabled={!d.cities?.[0]} onChange={(e) => setD({ ...d, cities: e.target.value ? [d.cities![0], e.target.value] : [d.cities![0]] })}>
              <option value="">—</option>{cities.filter((c) => c !== d.cities?.[0]).map((c) => <option key={c}>{c}</option>)}
            </select></label>
          <label className="f">Design style
            <select value={d.styles?.[0] ?? ""} onChange={(e) => setD({ ...d, styles: e.target.value ? [e.target.value] : undefined })}>
              <option value="">All styles</option>{styles.map((c) => <option key={c}>{c}</option>)}
            </select></label>
          <label className="f">Stories
            <select value={d.stories ?? ""} onChange={(e) => setD({ ...d, stories: n(e.target.value) })}>
              <option value="">Any</option>{[1, 1.5, 2, 2.5, 3].map((x) => <option key={x} value={x}>{storiesLabel(x)}</option>)}
            </select></label>
          {field("priceMin", "Min price $", "1000")}{field("priceMax", "Max price $", "1000")}
          {field("sqftMin", "Min heated sq ft", "50")}{field("sqftMax", "Max heated sq ft", "50")}
          {field("bathsMin", "Min baths", "0.5")}{field("bathsMax", "Max baths", "0.5")}
          {field("acresMin", "Min lot acres", "0.01")}{field("acresMax", "Max lot acres", "0.01")}
          <label className="f">Built in or after
            <input type="number" min={1700} max={2026} placeholder="Any year" value={d.builtMin ?? ""} onChange={(e) => setD({ ...d, builtMin: e.target.value === "" ? null : Number(e.target.value) })} /></label>
          <label className="f">Built in or before
            <input type="number" min={1700} max={2026} placeholder="Any year" value={d.builtMax ?? ""} onChange={(e) => setD({ ...d, builtMax: e.target.value === "" ? undefined : Number(e.target.value) })} /></label>
          <label className="f">Sold from<input type="date" min={SALE_WINDOW.from} max={SALE_WINDOW.to} value={d.soldFrom ?? SALE_WINDOW.from} onChange={(e) => setD({ ...d, soldFrom: e.target.value === SALE_WINDOW.from ? undefined : e.target.value })} /></label>
          <label className="f">Sold to<input type="date" min={SALE_WINDOW.from} max={SALE_WINDOW.to} value={d.soldTo ?? SALE_WINDOW.to} onChange={(e) => setD({ ...d, soldTo: e.target.value === SALE_WINDOW.to ? undefined : e.target.value })} /></label>
        </div>
        <div className="row"><button className="btn primary sm">Apply filters</button><span className="small muted">Manual changes never call the AI.</span></div>
      </form>
    </details>
  );
}
