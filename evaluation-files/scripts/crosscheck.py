"""Independent cross-check of the app's figures against the original Wake County export.

Recomputes every Overview figure (sales, medians, quartiles, $/sq ft, new-construction counts, every city, month,
price band and style, for all / new / existing homes) straight from the spreadsheet with pandas, and compares it
with what the app computes (eval/app-stats.json, written by `npx tsx scripts/app-stats.mts`).
pandas' default quantile (linear interpolation) is the same method as PostgreSQL's percentile_cont.

Usage:  python scripts/crosscheck.py path/to/RealEstData12072026.xlsx
"""
import json
import sys

import pandas as pd

STYLES = dict(A="Conventional", B="Duplex", C="Townhouse", D="Condo", E="Conversion", F="Colonial", G="Ranch", H="Cape",
              I="Split level", J="Split foyer", K="Contemporary", L="Log", M="Manuf single", N="Manuf multi", O="Modular")
BANDS = [(0, 299999), (300000, 399999), (400000, 499999), (500000, 599999), (600000, 799999), (800000, 999999), (1000000, 10**13)]

if len(sys.argv) < 2:
    sys.exit(__doc__)
app = json.load(open("eval/app-stats.json"))
df = pd.read_excel(sys.argv[1], engine="calamine")
df["Total_Sale_Date"] = pd.to_datetime(df["Total_Sale_Date"], errors="coerce")
s = df.query("NUMBER_OF_CARDS == 1 and TYPE_AND_USE == 1 and Total_sale_Price > 0 and Disq_and_Qual_flag == 'A' and HEATED_AREA > 0")
s = s[(s.Total_Sale_Date >= "2025-12-01") & (s.Total_Sale_Date <= "2026-11-30") & (s.Year_Built <= s.Total_Sale_Date.dt.year)].copy()
s["city"] = s.PHYSICAL_CITY.str.title()
s["price"] = s.Total_sale_Price.astype(float)
s["sqft"] = s.HEATED_AREA.astype(float)
s["ppsf"] = s.price / s.sqft
s["month"] = s.Total_Sale_Date.dt.strftime("%Y-%m")
s["style"] = s.DESIGN_STYLE.map(STYLES)

checks = []


def check(name, got, want):
    ok = abs(float(got) - float(want)) <= 1e-6 * max(1.0, abs(float(want)))
    checks.append((name, ok, got, want))


for scope, sub in [("all", s), ("new", s[s.Year_Built >= 2024]), ("existing", s[s.Year_Built < 2024])]:
    a = app[scope]
    check(f"{scope}: sales", a["summary"]["n"], len(sub))
    for key, q, col in [("medPrice", .5, "price"), ("p25", .25, "price"), ("p75", .75, "price"), ("medSqft", .5, "sqft"), ("medPpsf", .5, "ppsf")]:
        check(f"{scope}: {key}", a["summary"][key], sub[col].quantile(q))
    check(f"{scope}: built 2024+", a["summary"]["nNew"], (sub.Year_Built >= 2024).sum())
    for c in a["byCity"]:
        if not c["city"]:
            check(f"{scope}: no city recorded", c["n"], sub.city.isna().sum())
            continue
        cs = sub[sub.city == c["city"]]
        check(f"{scope}: {c['city']} sales", c["n"], len(cs))
        for key, q, col in [("medPrice", .5, "price"), ("p25", .25, "price"), ("p75", .75, "price"), ("medPpsf", .5, "ppsf")]:
            check(f"{scope}: {c['city']} {key}", c[key], cs[col].quantile(q))
        check(f"{scope}: {c['city']} built 2024+", c["nNew"], (cs.Year_Built >= 2024).sum())
    for m in a["byMonth"]:
        ms = sub[sub.month == m["month"]]
        check(f"{scope}: {m['month']} sales", m["n"], len(ms))
        check(f"{scope}: {m['month']} median", m["medPrice"], ms.price.quantile(.5))
    for b, (lo, hi) in zip(a["bands"], BANDS):
        check(f"{scope}: {b['label']}", b["n"], ((sub.price >= lo) & (sub.price <= hi)).sum())
    for st in a["byStyle"]:
        check(f"{scope}: style {st['style']}", st["n"], (sub["style"] == st["style"]).sum() if st["style"] else sub["style"].isna().sum())

bad = [c for c in checks if not c[1]]
print(f"{len(checks)} figures checked: {len(checks) - len(bad)} agree, {len(bad)} disagree")
for name, _, got, want in bad:
    print(f"  {name}: app {got}, spreadsheet {want}")
sys.exit(1 if bad else 0)
