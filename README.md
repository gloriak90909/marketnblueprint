# MarketBlueprint AI

A three-page Next.js + TypeScript + PostgreSQL app that helps a Wake County homebuilder explore recent home sales and evaluate a proposed design.

- **Market Overview** (`/`): a Wake County market dashboard. Key figures, sales and median price by month, a sortable city table, price ranges and home styles, with All / New / Existing and city controls. Every chart opens its sales in Explorer.
- **Market Explorer** (`/explore`): question box, removable filter chips, two-city comparison, price histogram and paginated records.
- **Builder Workspace** (`/workspace`): comparable-sales evaluation of a proposal, plus an optional AI Design Reviewer.

## Requirements

- Node.js 22 or later (24 recommended by the brief) and npm
- PostgreSQL 14 or later, only for the full app. The frontend preview needs no database.

```bash
npm install
```

## Option 1: frontend only (no database, no keys)

```bash
npm run preview               # http://localhost:5173, rebuilds on save; reload the page to see changes
```

This runs the same pages entirely in the browser over `data/sales.json` (`static/main.tsx` + `lib/local.ts`). AI search falls back to a simple pattern reader and the AI reviewer shows "not available". `npm run build:static` writes a minified copy to `static/dist`, which any static host can serve.

## Option 2: the full app (Next.js + PostgreSQL)

1. Start PostgreSQL. With Docker:

   ```bash
   docker run -d --name mb-postgres -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:16
   ```

2. Create `.env.local` and set `DATABASE_URL`, for example `postgres://postgres:postgres@localhost:5432/postgres`. Add `OPENROUTER_API_KEY` only if you want the AI features.

   ```bash
   cp env.example .env.local
   ```

3. Load the data (creates `mb_wake_20261207` and `mb_usage`, imports `data/sales.json`, checks the benchmarks, then commits):

   ```bash
   npm run seed
   ```

4. Run it at http://localhost:3000:

   ```bash
   npm run dev
   ```

Required environment variables: `DATABASE_URL`. AI features also need `OPENROUTER_API_KEY`. Optional: `OPENROUTER_MODEL` (default `openai/gpt-4.1-mini`), `MB_PHASE` (`testing` | `demo`), `MB_RESERVE` (default `20`).
All of them are read only on the server. Without a key, AI search and review show “unavailable”, and manual filters, charts and calculated summaries still work.

## Where things are

| Path | What it is |
|---|---|
| `app/` | Next.js pages and API routes (`app/api/*/route.ts`) |
| `components/` | Shared UI: `OverviewView`, `BarList`, `Histogram`, `Nav` |
| `app/globals.css` | All styles and theme colors (light and dark) |
| `lib/filters.ts` | The shared filter state, URL encoding, price bands, formatting |
| `lib/queries.ts` | PostgreSQL queries; `lib/local.ts` is the in-browser twin |
| `lib/builder.ts` | Workspace comparable matching and statistics |
| `lib/parser.ts`, `lib/reviewer.ts`, `lib/openrouter.ts` | AI search, AI reviewer, OpenRouter client and cost controls |
| `static/` | Entry point and shims for the browser-only preview |
| `scripts/` | `seed.ts`, `build-static.mjs`, `evaluate.ts` |
| `data/sales.json` | The 17,127 sales the app uses |

## Tests

```bash
npm run typecheck   # tsc --noEmit
npm test            # offline: parser, reviewer, cache, budget guard, URL state (OpenRouter mocked, $0)
npm run test:db     # acceptance benchmarks through the real query path against PostgreSQL (needs .env.local)
```

The `test:db` suite checks every benchmark in the brief: 5,364 baseline; 36 two-story sales at exactly $500K and 452 around $500K; the Apex / Knightdale / Raleigh table; Raleigh 84 / $480,000 / 64 below / 2 ties / 2,523 sq ft / 0.14 ac / $189.77; the same records when only the target changes; 95 with a blank lot; 9 at 2,000 sq ft with the small-sample warning.

Model evaluation (separate from the database checks):

```bash
npx tsx --env-file=.env.local scripts/evaluate.ts path/to/cases.json          # dry run, $0
npx tsx --env-file=.env.local scripts/evaluate.ts path/to/cases.json --live   # billable; writes predictions.json + eval-usage.json
```

Logged spend by phase and feature is available at `GET /api/usage`. That number is app-request spend only; key-wide spend comes from OpenRouter separately.

## How it works

- **Data:** `data/sales.json` holds 17,127 qualified (flag A) one-card, one-family sales sold Dec 1, 2025 – Nov 30, 2026, rebuilt from `RealEstData12072026.xlsx`. Price is BIGINT and ZIP is text; a zero lot becomes null.
- **Filters:** one shared `Filters` state (`lib/filters.ts`) drives the counts, charts, comparison and records, and is kept in the URL. SQL is parameterized from allowlisted fields only (`lib/queries.ts`). Every statistic is computed in PostgreSQL or TypeScript.
- **AI search** (`lib/parser.ts`): the server sends only the question, the current filters, the allowed cities and styles, and a strict JSON schema. The typed response is validated, and price phrases become bounds in code (around ±5%, under → max 499,999). The model never writes SQL.
- **Workspace** (`lib/builder.ts`): matches on city, style, stories and baths; heated area ±10%; lot ±0.05 ac (blank = any); built 2024+. The target price is never a query parameter.
- **AI reviewer** (`lib/reviewer.ts`): receives only `reviewerInput` (summary, proposal, bounds, dates). It is suppressed below 10 matches, and any reply citing a number not in its input is rejected.
- **Cost controls** (`lib/openrouter.ts`): a 128-entry per-process cache, a $20 reserve check before each generation, no automatic retries, and rate limits per client. Usage metadata (no prompts) is logged to `mb_usage`.

## Known limitations

- The kit files the brief mentions (`builder.ts`, `openrouter.mjs`, `postgres.mjs`, `cases.json`, `check.mjs`, `BuilderWorkspace.html`) were not available. Their behavior was reimplemented from the brief and verified against its benchmarks. `cases.json` / `check.mjs` grading has not been run.
- AI search and review have only been tested with mocked responses. No live OpenRouter calls have been made.
- Developed on Node 22 (the brief asks for Node 24 for kit scripts).
- One snapshot: no transaction histories, listings, inventory, demand, profitability or forecasts. No bedrooms, no coordinates, so no map.
- An extreme $2,151,175,000 record (all-ages view) is flagged for review and kept off the chart scale, with a visible notice. It is not deleted.
