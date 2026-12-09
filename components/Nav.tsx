"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Market Overview" },
  { href: "/explore", label: "Market Explorer" },
  { href: "/workspace", label: "Builder Workspace" },
];

export default function Nav() {
  const path = usePathname();
  return (
    <nav className="nav">
      <div className="wrap">
        <Link href="/" className="brand">Market<span>Blueprint</span> AI</Link>
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} className={`tab ${(t.href === "/" ? path === "/" : path.startsWith(t.href)) ? "on" : ""}`}>{t.label}</Link>
        ))}
      </div>
    </nav>
  );
}
