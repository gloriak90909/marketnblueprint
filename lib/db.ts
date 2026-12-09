import pg from "pg";

// Server-side only. DATABASE_URL lives in .env.local (Git-ignored).
const g = globalThis as unknown as { __mbPool?: pg.Pool };

export function pool(): pg.Pool {
  if (!g.__mbPool) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
    g.__mbPool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 8 });
  }
  return g.__mbPool;
}

export const SALES_TABLE = "mb_wake_20261207";

/** pg returns NUMERIC and BIGINT as strings; convert deliberately. */
export function num(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}
