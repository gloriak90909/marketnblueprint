import type { AnchorHTMLAttributes, ReactNode } from "react";
import { navigate } from "../router";
export default function Link({ href, children, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children?: ReactNode }) {
  const view = href.split("?")[0];
  const hash = view === "/explore" ? "#explore" : view === "/workspace" ? "#workspace" : "#";
  return <a {...rest} href={hash} onClick={(e) => { onClick?.(e); if (e.defaultPrevented || e.metaKey || e.ctrlKey) return; e.preventDefault(); navigate(href); }}>{children}</a>;
}
