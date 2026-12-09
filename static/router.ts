// Tiny in-page router for the static preview. Artifact URLs only carry a plain #name, so filters stay in memory.
export type View = "overview" | "explore" | "workspace";
type State = { view: View; query: string; n: number };
const VIEWS: Record<string, View> = { "/": "overview", "/explore": "explore", "/workspace": "workspace" };
export const PATHS: Record<View, string> = { overview: "/", explore: "/explore", workspace: "/workspace" };
const fromHash = (): View => (["explore", "workspace"].includes(location.hash.slice(1)) ? (location.hash.slice(1) as View) : "overview");
let state: State = { view: fromHash(), query: "", n: 0 };
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const getState = () => state;
export function navigate(href: string) {
  const [path, query = ""] = href.split("?");
  const view = VIEWS[path] ?? "overview";
  state = { view, query, n: state.n + 1 };
  const hash = view === "overview" ? "" : `#${view}`;
  if (location.hash !== hash) history.pushState(null, "", hash || location.pathname);
  window.scrollTo({ top: 0 });
  emit();
}
window.addEventListener("hashchange", () => { const v = fromHash(); if (v !== state.view) { state = { view: v, query: "", n: state.n + 1 }; emit(); } });
window.addEventListener("popstate", () => { const v = fromHash(); if (v !== state.view) { state = { view: v, query: "", n: state.n + 1 }; emit(); } });
