"use client";
import { useEffect, useRef, useState } from "react";
import { money } from "@/lib/filters";

export type Bin = { from: number; to: number; n: number };
type Marker = { value: number; label: string; color: string; dash?: boolean };

/** Price histogram sized to its container, with labeled vertical markers and a hover tooltip. */
export default function Histogram({ bins, markers = [], height = 220, unit = "sales" }: { bins: Bin[]; markers?: Marker[]; height?: number; unit?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [tip, setTip] = useState<{ x: number; y: number; b: Bin } | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  if (!bins.length) return <div className="muted small">Unavailable</div>;
  const ml = 38, mr = 10, mt = markers.length ? 34 : 8, mb = 26;
  const lo = Math.min(bins[0].from, ...markers.map((m) => m.value)), hi = Math.max(bins[bins.length - 1].to, ...markers.map((m) => m.value));
  const x = (v: number) => ml + ((v - lo) / Math.max(1, hi - lo)) * (w - ml - mr);
  const maxN = Math.max(1, ...bins.map((b) => b.n));
  const y = (n: number) => mt + (1 - n / maxN) * (height - mt - mb);
  const ticks = niceTicks(lo, hi, Math.max(2, Math.floor(w / 110)));
  const yt = niceTicks(0, maxN, 4).filter((t) => Number.isInteger(t));
  const aria = `Histogram of ${bins.reduce((a, b) => a + b.n, 0)} ${unit} from ${money(lo)} to ${money(hi)}${markers.map((m) => `; ${m.label} ${money(m.value, false)}`).join("")}`;
  return (
    <div className="chart" ref={ref} onMouseLeave={() => setTip(null)}>
      <svg height={height} viewBox={`0 0 ${w} ${height}`} role="img" aria-label={aria}>
        {yt.map((t) => (
          <g key={t}>
            <line x1={ml} x2={w - mr} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
            <text x={ml - 6} y={y(t)} dy="0.35em" textAnchor="end">{t}</text>
          </g>
        ))}
        {bins.map((b, i) => {
          const x0 = x(b.from) + 1, x1 = x(b.to) - 1;
          return (
            <g key={i} onMouseMove={(e) => { const r = ref.current!.getBoundingClientRect(); setTip({ x: e.clientX - r.left, y: e.clientY - r.top, b }); }}>
              <rect x={x0} width={Math.max(1, x1 - x0)} y={mt} height={height - mt - mb} fill="transparent" />
              {b.n > 0 && <path d={roundedTop(x0, y(b.n), Math.max(1, x1 - x0), height - mb - y(b.n))} fill="var(--series-1)" />}
            </g>
          );
        })}
        <line x1={ml} x2={w - mr} y1={height - mb} y2={height - mb} stroke="var(--muted)" strokeOpacity={0.5} />
        {ticks.map((t) => <text key={t} x={x(t)} y={height - mb + 16} textAnchor="middle">{money(t)}</text>)}
        {markers.map((m, i) => (
          <g key={m.label}>
            <line x1={x(m.value)} x2={x(m.value)} y1={mt - 4} y2={height - mb} stroke={m.color} strokeWidth={2} strokeDasharray={m.dash ? "4 3" : undefined} />
            <text x={x(m.value)} y={i % 2 ? 24 : 11} textAnchor={x(m.value) > w * 0.75 ? "end" : x(m.value) < w * 0.25 ? "start" : "middle"} style={{ fill: "var(--fg)", fontWeight: 600 }}>{m.label} {money(m.value, false)}</text>
          </g>
        ))}
      </svg>
      {tip && (
        <div className="tip" style={{ left: Math.min(tip.x + 12, w - 170), top: tip.y + 12 }}>
          <b>{money(Math.round(tip.b.from), false)} – {money(Math.round(tip.b.to), false)}</b>
          <span className="muted">{tip.b.n} {unit}</span>
        </div>
      )}
    </div>
  );
}

function roundedTop(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

function niceTicks(lo: number, hi: number, count: number): number[] {
  const span = hi - lo;
  if (span <= 0) return [lo];
  const step0 = span / count, mag = 10 ** Math.floor(Math.log10(step0)), f = step0 / mag;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
  const out: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi + 1e-9; t += step) out.push(Math.round(t * 1e6) / 1e6);
  return out;
}
