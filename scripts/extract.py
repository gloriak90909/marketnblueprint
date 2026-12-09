"""Rebuild data/sales.json from the Wake County REALINFO export.

Usage:  python scripts/extract.py path/to/RealEstData12072026.xlsx [data/sales.json]
Needs:  pip install pandas python-calamine

Keeps qualified (flag A) sales of one-family, one-building parcels sold in the app's window, and decodes the
county's codes (CodeDescriptions.pdf). Codes not in the list become null rather than guessed.
"""
import json
import sys

import pandas as pd

WINDOW = ("2025-12-01", "2026-11-30")
STORIES = dict(A=1, B=1.5, C=2, D=2.5, E=3, F=3.5, G=4, I=1.75, J=1.4, K=1.63, L=1.88, M=2.4, N=2.63, R=2.75)
BATHS = dict(A=1, B=1.5, C=2, D=2.5, E=3, F=3.5)
STYLES = dict(A="Conventional", B="Duplex", C="Townhouse", D="Condo", E="Conversion", F="Colonial", G="Ranch", H="Cape",
              I="Split level", J="Split foyer", K="Contemporary", L="Log", M="Manuf single", N="Manuf multi", O="Modular")


def load(path: str) -> pd.DataFrame:
    df = pd.read_excel(path, engine="calamine")
    df["Total_Sale_Date"] = pd.to_datetime(df["Total_Sale_Date"], errors="coerce")
    return df


def sales(df: pd.DataFrame) -> pd.DataFrame:
    s = df[(df.NUMBER_OF_CARDS == 1)              # one building, so the price belongs to one house
           & (df.TYPE_AND_USE == 1)               # one-family home
           & (df.Total_sale_Price > 0)
           & (df.Disq_and_Qual_flag == "A")       # qualified (arm's-length) sale
           & (df.HEATED_AREA > 0)]
    s = s[(s.Total_Sale_Date >= WINDOW[0]) & (s.Total_Sale_Date <= WINDOW[1])]
    return s[s.Year_Built <= s.Total_Sale_Date.dt.year]  # drop land sales recorded before the house existed


def records(s: pd.DataFrame) -> pd.DataFrame:
    return pd.DataFrame({
        "city": s.PHYSICAL_CITY.str.title(),
        "zip": s.PHYSICAL_ZIP_CODE.map(lambda z: None if pd.isna(z) else str(int(z))),
        "sold": s.Total_Sale_Date.dt.strftime("%Y-%m-%d"),
        "price": s.Total_sale_Price.astype("int64"),
        "sqft": s.HEATED_AREA,
        "built": s.Year_Built,
        "acres": s.Deeded_Acreage.where(s.Deeded_Acreage > 0),  # a zero lot means unknown
        "style": s.DESIGN_STYLE.map(STYLES),
        "stories": s.Story_Height.map(STORIES),
        "baths": s.BATH.map(BATHS),
    })


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    out = sys.argv[2] if len(sys.argv) > 2 else "data/sales.json"
    recs = records(sales(load(sys.argv[1])))
    recs.to_json(out, orient="records")
    print(f"Wrote {len(recs):,} sales to {out} ({int((recs.built >= 2024).sum()):,} built 2024 or later)")
