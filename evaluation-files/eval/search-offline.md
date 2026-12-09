# AI search accuracy: Built-in pattern reader (no AI)

| Measure | Result |
|---|---|
| Valid answer (the app could apply it) | 100% (36/36) |
| **Exact match: every filter right** | **78% (28/36)** |
| Same results as the expected filters | 78% (28/36) |
| Unsupported requests flagged (recall) | 80% (4/5) |
| Supported requests left unflagged | 100% (31/31) |

**By field** (cases where the field is used by the expected or the given answer)

| Field | Right |
|---|---|
| cities | 95% (21/22) |
| styles | 100% (6/6) |
| priceMin | 91% (10/11) |
| priceMax | 93% (13/14) |
| stories | 100% (11/11) |
| sqftMin | 0% (0/2) |
| sqftMax | 0% (0/1) |
| bathsMin | 0% (0/1) |
| acresMin | 0% (0/1) |
| builtMin | 100% (2/2) |
| soldFrom | 0% (0/2) |
| soldTo | 0% (0/2) |

**By question type** (exact match)

| Type | Exact |
|---|---|
| demo | 100% (4/4) |
| price | 100% (6/6) |
| style | 100% (2/2) |
| spelling | 0% (0/1) |
| synonym | 100% (1/1) |
| combined | 100% (1/1) |
| stories | 100% (2/2) |
| size | 0% (0/2) |
| baths | 0% (0/1) |
| lot | 0% (0/1) |
| year | 100% (3/3) |
| dates | 0% (0/2) |
| compare | 100% (2/2) |
| follow-up | 67% (2/3) |
| unsupported | 100% (4/4) |
| not in data | 100% (1/1) |

**Misses** (results: expected / got)

| Case | Question | What went wrong | Results |
|---|---|---|---|
| s12 | One-story homes in Fuquay-Varina | cities: expected ["Fuquay Varina"], got [] | 28 / 500 |
| s18 | At least 3,000 sq ft in Holly Springs | sqftMin: expected 3000, got null | 99 / 138 |
| s19 | Between 2,000 and 2,500 square feet | sqftMin: expected 2000, got null; sqftMax: expected 2500, got null | 1,486 / 5,364 |
| s20 | 3 or more bathrooms | bathsMin: expected 3, got null | 2,819 / 5,364 |
| s21 | Lots of at least half an acre | acresMin: expected 0.5, got null | 283 / 5,364 |
| s25 | Sold in the first half of 2026 | soldFrom: expected "2026-01-01", got null; soldTo: expected "2026-06-30", got null | 2,760 / 5,364 |
| s26 | Homes sold in March 2026 in Apex | soldFrom: expected "2026-03-01", got null; soldTo: expected "2026-03-31", got null | 57 / 492 |
| s31 | Remove the price limit | priceMin: expected null, got 475000; priceMax: expected null, got 525000 | 3,973 / 452 |
| s36 | Homes in Chapel Hill | filters right; missed the unsupported request | 5,364 / 5,364 |
