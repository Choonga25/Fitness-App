"""Extracts the nutrients GetJacked uses from the AFCD Release 3 nutrient profiles.

Usage: python3 -I scripts/food-data/extract-afcd.py "<path to AFCD Release 3 - Nutrient profiles.xlsx>" data/afcd/afcd-r3.json

Source: Food Standards Australia New Zealand, Australian Food Composition Database,
Release 3 (December 2025), licensed under CC BY-SA 3.0 AU. See data/afcd/README.md.
Values are per 100 g, as published. Blank cells stay null; nothing is filled in.
Needs openpyxl.
"""
import json
import sys

import openpyxl

COLUMNS = {
    "energy_kj": "Energy with dietary fibre, equated",
    "protein_g": "Protein",
    "fat_g": "Fat, total",
    "saturated_fat_g": "Total saturated fatty acids, equated  (g)",
    "carbs_g": "Available carbohydrate, with sugar alcohols",
    "fibre_g": "Total dietary fibre",
    "sugars_g": "Total sugars",
    "sodium_mg": "Sodium (Na)",
}


def number(v):
    if v is None or v == "":
        return None
    try:
        return round(float(v), 3)
    except ValueError:
        return None


def main(src, out):
    ws = openpyxl.load_workbook(src, read_only=True, data_only=True)["All solids & liquids per 100 g"]
    rows = ws.iter_rows(values_only=True)
    for _ in range(2):
        next(rows)
    header = [" ".join(str(h or "").split()) for h in next(rows)]
    index = {}
    for key, label in COLUMNS.items():
        want = " ".join(label.split())
        index[key] = next(i for i, h in enumerate(header) if h.startswith(want))
    foods = []
    for r in rows:
        if not r[0]:
            continue
        food = {"key": r[0], "name": r[3], "classification": str(r[1]), "derivation": r[2]}
        for key, i in index.items():
            food[key] = number(r[i])
        foods.append(food)
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"source": "FSANZ AFCD Release 3", "basis": "per_100g", "foods": foods}, f, ensure_ascii=False, indent=0)
    print(len(foods), "foods")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
