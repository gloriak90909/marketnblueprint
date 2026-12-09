# Evaluation

Four checks: is the data right, are the calculations right, are the Workspace comparables a good guide to price,
and does the AI understand questions? Each one can be rerun with the commands below.

| What | How | Result |
|---|---|---|
| Cleaning | Rebuild `data/sales.json` from the county spreadsheet (`scripts/extract.py`) | **Byte-for-byte identical** |
| Calculations | Recompute 468 Overview figures from the spreadsheet with pandas (`scripts/crosscheck.py`) | **468 of 468 agree** |
| Calculations | Brief benchmarks through PostgreSQL and through the in-browser engine (`npm run test:db`, `npm test`) | **All pass** (9 + 17 tests) |
| Comparables | Backtest on 5,347 new homes (`npm run eval:backtest`) | **Typical error 4.4%**, against 10.0% for the best simple method |
| AI search | 36 labeled questions (`eval/search-cases.json`) | Built-in reader **78% exact**; live AI: run it (below) |
| AI reviewer | 30 real proposals (`scripts/eval-review.ts`) | Ready; needs a key to run (about $0.01) |

## 1. Data and calculation accuracy

- **Cleaning is reproducible.** `python scripts/extract.py RealEstData12072026.xlsx` rebuilds the 17,127 sales from the
  original export, byte-for-byte identical to the committed file.
- **Every Overview figure matches an independent recalculation.** `scripts/crosscheck.py` recomputes the figures with
  pandas directly from the spreadsheet: for all, new and existing homes, the sales count, median, quartiles,
  $/sq ft and new-construction count, every city, every month, every price band and every style.
  All 468 agree with what the app shows.
- **PostgreSQL and the browser give the same answers.** Both are tested against the brief's benchmarks: 5,364 baseline;
  36 and 452 two-story sales; the Apex, Knightdale and Raleigh table; Raleigh 84 / $480,000 / 64 below / 2 ties; 95 with a
  blank lot; 9 at 2,000 sq ft.

## 2. Are comparable sales a good guide to price? (`backtest.md`)

Each of the 5,347 new homes (built 2024+, with a recorded city, style, stories and baths) is treated as a builder's
proposal. Its comparables are found with the Workspace's rules, never including the home itself, and their median is
compared with what the home actually sold for. Simpler methods are scored on the same homes.

| Method | Typical error | Within 10% | Typical error ($) |
|---|---|---|---|
| **Workspace comparables** | **4.4%** | **79%** | **$18,750** |
| City median $/sq ft × size | 10.0% | 50% | $41,845 |
| City median price | 21.2% | 26% | $89,000 |
| County median price | 24.6% | 21% | $100,000 |

What this shows:
- **Comparables are about twice as accurate as the best simple method** and five times better than a city median.
- **They're unbiased.** The median error is 0.0%, so they don't run high or low.
- **The range is honest.** The actual price falls inside the comparables' middle 50% for 49% of homes. The ideal is
  50%, so the 25th–75th percentile range the Workspace shows means what it says.
- **They work without hindsight.** Using only sales that happened before each home sold, the typical error is still
  4.6%, and comparables are found for 83% of homes instead of 91%.
- **Few comparables mean a wider spread, not a worse median.** With 1–4 comparables the typical error rises to 6.0%,
  and the middle-50% range catches the actual price only 32% of the time, against 48–53% with 10 or more. With 5–9,
  the median stays accurate (3.8%) but the range is too narrow (40%). The small-sample warning is justified; it should
  be read as "the range is uncertain" more than "the median is wrong".
- **The brief's matching rule is a sensible middle.** Tightening heated area to ±5% gives 4.0% error but prices fewer
  homes (89%). Ignoring the lot prices more homes (96%) at 4.8% error.

Limits: one year of sales; new homes only; many comparables are likely the same builder's models in the same
subdivision, which helps accuracy. Backtest accuracy on past sales is not a forecast of future prices.

## 3. Does AI search understand questions? (`search-cases.json`, `search-offline.md`)

36 questions with the filter state each should produce. They cover the demo conversation, every price phrase,
styles and synonyms, a misspelled city (Fuquay-Varina), size, baths, lot, build year, sale dates, two-city
comparisons, follow-ups ("add Rolesville", "remove the price limit"), requests the data can't answer (bedrooms,
schools, forecasts, pools) and a city that isn't in the data (Chapel Hill).

Measures:
- **Exact match:** every filter right.
- **Same results:** the answer finds exactly the same sales as the expected filters.
- **Accuracy by field and by question type.**
- **Unsupported requests:** how many are flagged, and whether any supported request is wrongly flagged.

| Reader | Valid | Exact match | Same results | Unsupported flagged |
|---|---|---|---|---|
| Built-in pattern reader (the preview's fallback, no AI) | 100% | **78%** (28/36) | 78% | 80% (4/5) |
| `openai/gpt-4.1-mini` (default AI) | run below | | | |

The built-in reader handles the demo flow, prices, styles, stories, comparisons and build year. It misses size, baths,
lot, sale dates, the hyphenated city name and "remove the price limit". That's the baseline the AI has to beat.

### Run the AI and compare models
Each run of 36 questions costs about $0.02 with the default model and needs no database.

```bash
npm run eval:search:live
npx tsx scripts/score-search.ts eval/runs/openai_gpt-4.1-mini.json --md eval/search-gpt-4.1-mini.md
```

To compare another model, set `OPENROUTER_MODEL` for one run, then score its file from `eval/runs/` the same way. In PowerShell:

```powershell
$env:OPENROUTER_MODEL="openai/gpt-4.1-nano"; npm run eval:search:live; Remove-Item Env:OPENROUTER_MODEL
```

## 4. Does the AI reviewer stay within the evidence? (`scripts/eval-review.ts`)

30 real proposals: fixed new homes with 10+ comparables, priced 5% above, at, and 5% below their comparables' median.

Measures:
- how often a review is shown
- how often it's rejected for citing a number that isn't in the summary
- how often it uses wording the reviewer is told to avoid: forecasts, price advice, demand, profit
- review length, tokens and cost

```bash
npm run eval:review:live -- --md eval/review-gpt-4.1-mini.md
```

The wording check only catches listed phrases, so also read the reviews it prints.
