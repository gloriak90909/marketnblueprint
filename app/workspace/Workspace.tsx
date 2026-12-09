"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { money, fmtNum, pct, storiesLabel } from "@/lib/filters";
import type { Evaluation, Comp, Proposal } from "@/lib/builder";
import Histogram from "@/components/Histogram";

type Form = { city: string; style: string; stories: string; baths: string; sqft: string; acres: string; target: string };
const EXAMPLE: Form = { city: "Raleigh", style: "Conventional", stories: "2", baths: "3", sqft: "2500", acres: "0.15", target: "500000" };
const EMPTY: Form = { city: "", style: "", stories: "2", baths: "2.5", sqft: "", acres: "", target: "" };
type Rec = Comp;
type Result = { proposal: Proposal; evaluation: Evaluation; rows: Rec[] };
type Review = { status: string; message?: string; observation?: string; question?: string } | null;

export default function Workspace({ cities, styles, record, explorerTarget, back, aiConfigured }: { cities: string[]; styles: string[]; record: Rec | null; explorerTarget: number | null; back: string | null; aiConfigured: boolean }) {
  const fromRecord: Form | null = record && record.city && record.style && record.stories && record.baths
    ? { city: record.city, style: record.style, stories: String(record.stories), baths: String(record.baths), sqft: String(record.sqft), acres: record.acres === null ? "" : String(record.acres), target: String(explorerTarget ?? record.price) }
    : null;
  const [form, setForm] = useState<Form>(fromRecord ?? EMPTY);
  const [result, setResult] = useState<Result | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [review, setReview] = useState<Review>(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [targetFromRecorded, setTargetFromRecorded] = useState(Boolean(fromRecord && explorerTarget === null));

  const set = (k: keyof Form, v: string) => { setForm({ ...form, [k]: v }); if (result) setStale(true); setReview(null); if (k === "target") setTargetFromRecorded(false); };

  async function evaluate(f: Form = form) {
    setBusy(true); setErr(null); setReview(null);
    try {
      const r = await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(toBody(f)) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.problems?.join("; ") ?? "Evaluation failed");
      setResult(d); setStale(false); setPage(1);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  async function askReview() {
    setReviewBusy(true);
    try {
      const r = await fetch("/api/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(toBody(form)) });
      setReview(await r.json());
    } catch { setReview({ status: "unavailable", message: "AI review is unavailable right now. The calculated summary is unaffected." }); }
    finally { setReviewBusy(false); }
  }

  useEffect(() => { if (fromRecord) evaluate(fromRecord); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const e = result?.evaluation, p = result?.proposal;
  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <h1 style={{ fontSize: "1.5rem" }}>Builder Workspace</h1>
          <p className="small muted" style={{ margin: 0 }}>Compare a proposed home with recorded sales of similar new homes. The target price never decides which sales match.</p>
        </div>
        {back && <Link className="btn" href={back}>← Back to Explorer (filters kept)</Link>}
      </div>

      <section className="card stack">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Proposed home</h2>
          <button className="btn sm" onClick={() => { setForm(EXAMPLE); setTargetFromRecorded(false); evaluate(EXAMPLE); }}>Load example: Raleigh, $500,000</button>
        </div>
        {record && (
          <div className="note info small">
            Copied from recorded sale in {record.city} {record.zip ? `(${record.zip})` : ""}, sold {record.sold}. <b>Recorded sale price: {money(record.price, false)}</b> — shown for reference, not used for matching.
            {explorerTarget !== null ? ` Target price ${money(explorerTarget, false)} carried over from your Explorer price filter.` : targetFromRecorded ? " The target below starts at the recorded price; edit it to your planned price." : ""}
          </div>
        )}
        <form className="stack" style={{ gap: 12 }} onSubmit={(ev) => { ev.preventDefault(); evaluate(); }}>
          <div className="fields">
            <label className="f">City<select required value={form.city} onChange={(x) => set("city", x.target.value)}><option value="">Choose…</option>{cities.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="f">Design style<select required value={form.style} onChange={(x) => set("style", x.target.value)}><option value="">Choose…</option>{styles.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="f">Stories<select value={form.stories} onChange={(x) => set("stories", x.target.value)}>{[1, 1.5, 2, 2.5, 3].map((s) => <option key={s} value={s}>{storiesLabel(s)}</option>)}</select></label>
            <label className="f">Bathrooms<select value={form.baths} onChange={(x) => set("baths", x.target.value)}>{[1, 1.5, 2, 2.5, 3, 3.5].map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
            <label className="f">Heated sq ft<input required type="number" min={300} max={20000} value={form.sqft} onChange={(x) => set("sqft", x.target.value)} /></label>
            <label className="f">Lot acres (blank = any)<input type="number" min={0.01} step={0.01} value={form.acres} onChange={(x) => set("acres", x.target.value)} /></label>
            <label className="f">Target price $ {targetFromRecorded && <span className="badge">from recorded sale</span>}<input required type="number" min={1000} step={1000} value={form.target} onChange={(x) => set("target", x.target.value)} /></label>
          </div>
          <div className="row"><button className="btn primary" disabled={busy}>{busy ? "Evaluating…" : "Evaluate my home"}</button>{err && <span className="note bad small">{err}</span>}</div>
        </form>
      </section>

      {stale && <div className="note warn">You changed the proposal. The results below are for the previous inputs — select “Evaluate my home” to update them.</div>}

      {e && p && (
        <div className={`stack ${stale ? "stale" : ""}`}>
          <section className="card small">
            <b>Comparable sales rule.</b> Same city ({p.city}), style ({p.style}), {storiesLabel(p.stories).toLowerCase()}, {p.baths} baths; heated area {fmtNum(e.bounds.sqftMin)}–{fmtNum(e.bounds.sqftMax)} sq ft (±10%);
            {" "}{e.bounds.acresMin === null ? "any lot size" : `lot ${e.bounds.acresMin}–${e.bounds.acresMax} acres (±0.05)`}; built {e.bounds.builtMin} or later; sold {e.bounds.soldFrom} to {e.bounds.soldTo}.
            {e.soldRange && <span className="muted"> Matching sales occurred {e.soldRange.first} to {e.soldRange.last}.</span>}
          </section>

          {e.n === 0 ? (
            <section className="card stack">
              <h2>No recorded matches</h2>
              <p className="muted small" style={{ margin: 0 }}>No sale in the window fits every rule above.</p>
              {p.acres !== null && <div><button className="btn" onClick={() => { const f = { ...form, acres: "" }; setForm(f); evaluate(f); }}>Remove the lot-size filter and re-run</button></div>}
            </section>
          ) : (
            <>
              {e.smallSample && <div className="note warn">Small sample: only {e.n} comparable sales. Treat these figures as rough and inspect each record; the AI review is not available below 10 matches.</div>}
              <section className="tiles">
                <div className="tile"><div className="lbl">Target vs median</div><div className="val">{signed(e.targetMinusMedian)}</div><div className="sub">Target {money(p.target, false)} · median {money(e.medianPrice, false)}</div></div>
                <div className="tile"><div className="lbl">Sold below target</div><div className="val">{e.below} of {e.n}</div><div className="sub">{pct(e.below, e.n)} strictly below · {e.ties} exactly at target</div></div>
                <div className="tile"><div className="lbl">Middle 50% of prices</div><div className="val" style={{ fontSize: "1.2rem" }}>{money(e.p25, false)} – {money(e.p75, false)}</div><div className="sub">{e.n} comparable sales</div></div>
                <div className="tile"><div className="lbl">Median price / sq ft</div><div className="val">${e.medianPpsf!.toFixed(2)}</div><div className="sub">Your target: ${e.proposalPpsf.toFixed(2)}</div></div>
              </section>

              <div className="grid2">
                <section className="card">
                  <h2>Comparable sale prices</h2>
                  <p className="small muted">{e.n} sales; markers show your target and the median.</p>
                  <Histogram bins={e.hist} unit="sales" markers={[{ value: p.target, label: "Target", color: "var(--series-2)" }, { value: e.medianPrice!, label: "Median", color: "var(--fg)", dash: true }]} />
                </section>
                <section className="card">
                  <h2>Size and lot</h2>
                  <table style={{ marginTop: 8 }}>
                    <thead><tr><th className="l"></th><th>Your home</th><th>Comparable median</th><th>Difference</th></tr></thead>
                    <tbody>
                      <tr><td className="l">Heated sq ft</td><td>{fmtNum(p.sqft)}</td><td>{fmtNum(e.medianSqft, 1)}</td><td>{signedN(p.sqft - (e.medianSqft ?? 0), 1)}</td></tr>
                      <tr><td className="l">Lot acres</td><td>{p.acres ?? "—"}</td><td>{e.medianAcres === null ? "Unavailable" : e.medianAcres}</td><td>{p.acres !== null && e.medianAcres !== null ? signedN(+(p.acres - e.medianAcres).toFixed(3), 3) : "—"}</td></tr>
                      <tr><td className="l">Price per sq ft</td><td>${e.proposalPpsf.toFixed(2)}</td><td>${e.medianPpsf!.toFixed(2)}</td><td>{signedN(+(e.proposalPpsf - e.medianPpsf!).toFixed(2), 2, "$")}</td></tr>
                    </tbody>
                  </table>
                  <p className="small muted">Lot recorded for {e.nAcres} of {e.n} comparables.</p>
                  <p className="small" style={{ marginBottom: 0 }}>
                    <b>Calculated summary:</b> Your {money(p.target, false)} target is {e.targetMinusMedian! === 0 ? "equal to" : `${money(Math.abs(e.targetMinusMedian!), false)} ${e.targetMinusMedian! > 0 ? "above" : "below"}`} the median of {e.n} comparable sales ({money(e.medianPrice, false)}).
                    {" "}{e.below} of {e.n} ({pct(e.below, e.n)}) sold for less than the target and {e.ties} sold at exactly the target.
                  </p>
                </section>
              </div>

              <section className="card stack ai-card">
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <div><h2 style={{ margin: 0 }}>AI Design Reviewer <span className="badge ai">AI</span></h2><p className="small muted" style={{ margin: 0 }}>Sends only the summary, your proposal, the matching rules and dates — no individual records.</p></div>
                  <button className="btn" disabled={reviewBusy || stale || e.n < 10 || !aiConfigured} onClick={askReview}>{reviewBusy ? "Reviewing…" : "Review my design"}</button>
                </div>
                {!aiConfigured && <div className="note warn small">AI review is not configured on this server. The calculated summary above is complete without it.</div>}
                {e.n < 10 && <div className="note warn small">AI review is suppressed below 10 comparable sales.</div>}
                {review?.status === "ok" && (
                  <div className="stack" style={{ gap: 8 }}>
                    <p style={{ margin: 0 }}><b>Observation:</b> {review.observation}</p>
                    <p style={{ margin: 0 }}><b>Question to investigate</b> <span className="badge ai">AI-generated</span>: {review.question}</p>
                    <p className="small muted" style={{ margin: 0 }}>Every number above was checked against the comparable summary before display.</p>
                  </div>
                )}
                {review && review.status !== "ok" && <div className="note warn small">{review.message}</div>}
              </section>

              <section className="card">
                <h2>All {e.n} comparable sales</h2>
                <div className="tblwrap">
                  <table>
                    <thead><tr><th className="l">ZIP</th><th>Sold</th><th>Price</th><th>vs target</th><th>Heated sq ft</th><th>$/sq ft</th><th>Lot ac</th><th>Built</th></tr></thead>
                    <tbody>{result!.rows.slice((page - 1) * 25, page * 25).map((r) => (
                      <tr key={r.id}><td className="l">{r.zip ?? "—"}</td><td>{r.sold}</td><td>{money(r.price, false)}</td><td>{r.price < p.target ? "below" : r.price === p.target ? "equal" : "above"}</td><td>{fmtNum(r.sqft)}</td><td>${(r.price / r.sqft).toFixed(2)}</td><td>{r.acres ?? "—"}</td><td>{r.built}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
                {e.n > 25 && <div className="pager"><button className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Prev</button><span className="muted">Page {page} of {Math.ceil(e.n / 25)}</span><button className="btn sm" disabled={page * 25 >= e.n} onClick={() => setPage(page + 1)}>Next →</button></div>}
              </section>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function toBody(f: Form) {
  return { city: f.city, style: f.style, stories: Number(f.stories), baths: Number(f.baths), sqft: Number(f.sqft), acres: f.acres === "" ? null : Number(f.acres), target: Number(f.target) };
}
function signed(v: number | null) {
  if (v === null) return "Unavailable";
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${money(Math.abs(v), false)}`;
}
function signedN(v: number, d = 0, prefix = "") {
  return `${v > 0 ? "+" : v < 0 ? "−" : ""}${prefix}${fmtNum(Math.abs(v), d)}`;
}
