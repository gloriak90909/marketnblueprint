"use client";
import Link from "next/link";

export type BarItem = { key: string; label: string; value: number; valueLabel: string; href?: string; onClick?: () => void; title?: string };

/** Ranked horizontal bars. Every row is labeled with its value, so color never carries meaning alone. */
export default function BarList({ items, ariaLabel }: { items: BarItem[]; ariaLabel: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const vw = Math.max(4, ...items.map((i) => i.valueLabel.length)) * 0.58; // one value column width for every row, so bars share an end
  return (
    <div role="list" aria-label={ariaLabel} style={{ ["--vw" as string]: `${vw}em` }}>
      {items.map((i) => {
        const inner = (
          <>
            <span className="name" title={i.label}>{i.label}</span>
            <span className="track"><span className="bar" style={{ display: "block", width: `${(100 * i.value) / max}%` }} /></span>
            <span className="v">{i.valueLabel}</span>
          </>
        );
        if (i.href) return <Link role="listitem" key={i.key} href={i.href} className="barrow click" style={{ textDecoration: "none", color: "inherit" }} title={i.title}>{inner}</Link>;
        if (i.onClick) return <div role="listitem" key={i.key} className="barrow click" title={i.title}><button className="rowbtn" onClick={i.onClick} aria-label={i.title ?? i.label}>{inner}</button></div>;
        return <div role="listitem" key={i.key} className="barrow">{inner}</div>;
      })}
    </div>
  );
}
