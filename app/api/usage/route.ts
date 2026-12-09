import { pool } from "@/lib/db";
import { json } from "@/lib/server";

// App-request spend only (rows this app logged). Key-wide spend is a separate number from OpenRouter.
export async function GET() {
  const r = await pool().query(`SELECT phase, feature, count(*)::int calls, count(*) FILTER (WHERE cached)::int cache_hits,
    coalesce(sum(input_tokens),0)::int input_tokens, coalesce(sum(output_tokens),0)::int output_tokens,
    sum(cost) cost, count(*) FILTER (WHERE NOT cached AND cost IS NULL)::int unknown_cost_calls, round(avg(ms) FILTER (WHERE NOT cached))::int avg_ms
    FROM mb_usage GROUP BY phase, feature ORDER BY phase, feature`);
  return json({ rows: r.rows.map((x) => ({ ...x, cost: x.cost === null ? null : Number(x.cost) })) });
}
