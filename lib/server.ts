// Server helpers for API routes: usage logging, rate limiting, cached allowed values.
import { pool } from "./db";
import { allowedValues } from "./queries";
import type { Usage } from "./openrouter";

export async function recordUsage(u: Usage): Promise<void> {
  try {
    await pool().query(
      "INSERT INTO mb_usage (phase, feature, model, input_tokens, output_tokens, cost, ms, cached, ok) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [u.phase, u.feature, u.model, u.input, u.output, u.cost, u.ms, u.cached, u.ok],
    );
  } catch (e) {
    console.error("usage log failed", (e as Error).message);
  }
}

const buckets = new Map<string, { tokens: number; at: number }>();
/** Simple token bucket: `perMin` requests per minute per client per action. */
export function rateLimit(req: Request, action: string, perMin = 12): boolean {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const k = `${action}:${ip}`, now = Date.now();
  const b = buckets.get(k) ?? { tokens: perMin, at: now };
  b.tokens = Math.min(perMin, b.tokens + ((now - b.at) / 60_000) * perMin);
  b.at = now;
  if (b.tokens < 1) { buckets.set(k, b); return false; }
  b.tokens -= 1;
  buckets.set(k, b);
  return true;
}

let allowed: { at: number; v: { cities: string[]; styles: string[] } } | null = null;
export async function allowed_(): Promise<{ cities: string[]; styles: string[] }> {
  if (!allowed || Date.now() - allowed.at > 300_000) allowed = { at: Date.now(), v: await allowedValues() };
  return allowed.v;
}

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
