// Client data layer. The Next.js app talks to its API routes; the static build swaps in an in-browser
// implementation (lib/local.ts) that runs the same filters and statistics over sales.json.
export type Mode = "server" | "static";

export interface Api {
  mode: Mode;
  explore(search: string): Promise<{ ok: boolean; data: any }>;
  records(params: string): Promise<any>;
  parse(question: string, prior: string): Promise<any>;
  workspace(body: object): Promise<{ ok: boolean; data: any }>;
  review(body: object): Promise<any>;
}

const post = (url: string, body: object) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const serverApi: Api = {
  mode: "server",
  async explore(search) { const r = await fetch(`/api/explore?${search}`); return { ok: r.ok, data: await r.json() }; },
  async records(params) { return (await fetch(`/api/records?${params}`)).json(); },
  async parse(question, prior) { return (await post("/api/parse", { question, prior })).json(); },
  async workspace(body) { const r = await post("/api/workspace", body); return { ok: r.ok, data: await r.json() }; },
  async review(body) { return (await post("/api/review", body)).json(); },
};

let current: Api = serverApi;
export const api = (): Api => current;
export const setApi = (a: Api) => { current = a; };
