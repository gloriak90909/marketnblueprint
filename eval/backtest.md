# Backtest: how well do comparable sales predict the sale price?

5,347 new homes (built 2024+) sold Dec 2025 – Nov 2026. Each one is priced as if it were a proposal, from other sales only.

## A. As the app works (comparables from the whole year)

| Method | Homes it could price | Typical error (median) | Within 5% | Within 10% | Typical error ($) | Bias | Actual price inside middle 50% |
|---|---|---|---|---|---|---|---|
| **Workspace comparables (median)** | 4,889 of 5,347 (91.4%) | **4.4%** | 54.6% | 79.0% | $18,750 | 0.0% | 49.3% |
| City median $/sq ft × the home's sq ft | 5,346 of 5,347 (100.0%) | **10.0%** | 28.9% | 50.0% | $41,845 | +0.0% | — |
| City median price | 5,346 of 5,347 (100.0%) | **21.2%** | 13.9% | 26.3% | $89,000 | 0.0% | — |
| County median price | 5,347 of 5,347 (100.0%) | **24.6%** | 10.5% | 20.5% | $100,000 | 0.0% | — |

### Does the small-sample warning point at the right homes? (method A, by number of comparables)

| Method | Homes it could price | Typical error (median) | Within 5% | Within 10% | Typical error ($) | Bias | Actual price inside middle 50% |
|---|---|---|---|---|---|---|---|
| 1–4 comparables | 694 of 694 (100.0%) | **6.0%** | 43.8% | 66.1% | $34,625 | -0.4% | 32.2% |
| 5–9 comparables (warned) | 498 of 498 (100.0%) | **3.8%** | 58.8% | 81.5% | $18,500 | 0.0% | 39.6% |
| 10–29 comparables | 1,448 of 1,448 (100.0%) | **4.1%** | 58.1% | 82.8% | $17,750 | 0.0% | 48.1% |
| 30+ comparables | 2,249 of 2,249 (100.0%) | **4.3%** | 54.8% | 80.0% | $16,500 | -0.1% | 53.0% |

## B. Strict: only sales that happened before the home sold

| Method | Homes it could price | Typical error (median) | Within 5% | Within 10% | Typical error ($) | Bias | Actual price inside middle 50% |
|---|---|---|---|---|---|---|---|
| **Workspace comparables (median)** | 4,440 of 5,347 (83.0%) | **4.6%** | 53.5% | 76.4% | $19,250 | +0.4% | 43.4% |
| City median $/sq ft × the home's sq ft | 5,325 of 5,347 (99.6%) | **10.1%** | 27.6% | 49.8% | $42,620 | +0.9% | — |
| City median price | 5,325 of 5,347 (99.6%) | **21.6%** | 14.1% | 26.3% | $90,500 | +1.2% | — |
| County median price | 5,339 of 5,347 (99.9%) | **25.8%** | 9.8% | 20.1% | $106,000 | +3.6% | — |

## Sensitivity: how strict should matching be? (method A)

| Method | Homes it could price | Typical error (median) | Within 5% | Within 10% | Typical error ($) | Bias | Actual price inside middle 50% |
|---|---|---|---|---|---|---|---|
| Heated area ±5%, lot ±0.05 ac | 4,753 of 5,347 (88.9%) | **4.0%** | 58.4% | 81.7% | $16,000 | 0.0% | 47.4% |
| **Heated area ±10%, lot ±0.05 ac (the brief's rule)** | 4,889 of 5,347 (91.4%) | **4.4%** | 54.6% | 79.0% | $18,750 | 0.0% | 49.3% |
| Heated area ±15%, lot ±0.05 ac | 4,961 of 5,347 (92.8%) | **4.9%** | 51.6% | 77.5% | $20,000 | -0.1% | 51.4% |
| Heated area ±10%, any lot | 5,149 of 5,347 (96.3%) | **4.8%** | 51.9% | 75.9% | $20,000 | 0.0% | 49.1% |

How to read this: "Typical error" is the median of |estimate − actual| / actual. "Bias" is the median signed error (positive = estimates too high). If the comparables describe the market well, about 50% of actual prices should fall inside their middle 50% (25th–75th percentile); that column counts homes with 4+ comparables.
