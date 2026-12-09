// Server-only OpenRouter client. Key comes from OPENROUTER_API_KEY in .env.local; never sent to the browser.
import { createHash } from "node:crypto";

export type Usage = { phase: string; feature: string; model: string; input: number | null; output: number | null; cost: number | null; ms: number; cached: boolean; ok: boolean };
export type OnUsage = (u: Usage) => void | Promise<void>;
type FetchLike = typeof fetch;

const BASE = "https://openrouter.ai/api/v1";
export const MODEL = () => process.env.OPENROUTER_MODEL || "openai/gpt-4.1-mini";
export const PHASE = () => (process.env.MB_PHASE === "demo" ? "demo" : "testing");
export const configured = () => Boolean(process.env.OPENROUTER_API_KEY);

export class AIUnavailable extends Error {}
export class BudgetPause extends Error {}

// ---- bounded per-process cache (128 entries, cleared on restart) ----
const cache = new Map<string, unknown>();
function cacheGet(k: string) {
  if (!cache.has(k)) return undefined;
  const v = cache.get(k);
  cache.delete(k); cache.set(k, v); // LRU refresh
  return v;
}
function cacheSet(k: string, v: unknown) {
  cache.set(k, v);
  while (cache.size > 128) cache.delete(cache.keys().next().value as string);
}
export function clearCache() { cache.clear(); keyInfo = null; spentSinceCheck = 0; }

// ---- key headroom: advisory; organizer-side caps are authoritative ----
let keyInfo: { at: number; remaining: number | null } | null = null;
let spentSinceCheck = 0; // spend this process made since the last key check (others may spend too)
export async function keyHeadroom(fetchImpl: FetchLike = fetch): Promise<{ remaining: number | null }> {
  if (keyInfo && Date.now() - keyInfo.at < 60_000) return { remaining: keyInfo.remaining === null ? null : keyInfo.remaining - spentSinceCheck };
  spentSinceCheck = 0;
  const r = await fetchImpl(`${BASE}/key`, { headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` } });
  if (!r.ok) throw new AIUnavailable(`Key check failed (${r.status})`);
  const d = ((await r.json()) as { data?: { limit_remaining?: number | null } }).data;
  keyInfo = { at: Date.now(), remaining: typeof d?.limit_remaining === "number" ? d.limit_remaining : null };
  return keyInfo;
}

/** Reserve is fixed server-side (MB_RESERVE, default $20). A browser request can never set it. */
function reserve(): number {
  const v = Number(process.env.MB_RESERVE);
  return Number.isFinite(v) && v >= 0 ? v : 20;
}

export async function chatJSON<T>(
  req: { feature: string; system: string; user: string; schemaName: string; schema: object },
  opts: { onUsage?: OnUsage; fetchImpl?: FetchLike } = {},
): Promise<T> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const model = MODEL();
  const key = createHash("sha256").update(JSON.stringify([model, req.schemaName, req.system, req.user])).digest("hex");
  const hit = cacheGet(key);
  if (hit !== undefined) {
    await opts.onUsage?.({ phase: PHASE(), feature: req.feature, model, input: 0, output: 0, cost: 0, ms: 0, cached: true, ok: true });
    return structuredClone(hit) as T;
  }
  if (!configured()) throw new AIUnavailable("OPENROUTER_API_KEY is not set");
  const head = await keyHeadroom(fetchImpl);
  if (head.remaining !== null && head.remaining < reserve()) throw new BudgetPause(`Key has $${head.remaining.toFixed(2)} left, below the $${reserve()} reserve`);

  const t0 = Date.now();
  let ok = false, usage: { prompt_tokens?: number; completion_tokens?: number; cost?: number } | undefined;
  try {
    const r = await fetchImpl(`${BASE}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json", "X-Title": "MarketBlueprint AI" },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 600,
        messages: [{ role: "system", content: req.system }, { role: "user", content: req.user }],
        response_format: { type: "json_schema", json_schema: { name: req.schemaName, strict: true, schema: req.schema } },
        provider: { require_parameters: true },
        usage: { include: true },
      }),
    });
    if (!r.ok) throw new AIUnavailable(`Model request failed (${r.status})`);
    const body = (await r.json()) as { choices?: { message?: { content?: string } }[]; usage?: typeof usage };
    usage = body.usage;
    if (typeof usage?.cost === "number") spentSinceCheck += usage.cost;
    const content = body.choices?.[0]?.message?.content;
    if (!content) throw new AIUnavailable("Model returned no content");
    const parsed = JSON.parse(content) as T;
    ok = true;
    cacheSet(key, parsed);
    return structuredClone(parsed);
  } finally {
    // No automatic retry of paid calls. Log metadata only: never prompts, keys or records.
    await opts.onUsage?.({ phase: PHASE(), feature: req.feature, model, input: usage?.prompt_tokens ?? null, output: usage?.completion_tokens ?? null, cost: typeof usage?.cost === "number" ? usage.cost : null, ms: Date.now() - t0, cached: false, ok });
  }
}
