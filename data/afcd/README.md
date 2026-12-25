# Australian Food Composition Database extract

`afcd-r3.json` holds per-100 g values for 1,588 foods from the **Australian Food Composition Database, Release 3** (Food Standards Australia New Zealand), downloaded December 2026 from https://www.foodstandards.gov.au/science-data/monitoringnutrients/afcd.

- Licence: [Creative Commons Attribution-ShareAlike 3.0 Australia](https://creativecommons.org/licenses/by-sa/3.0/au/). This extract is shared under the same licence.
- Changes: only a subset of columns is kept (energy with dietary fibre in kJ, protein, fat, saturated fat, available carbohydrate, fibre, total sugars, sodium). Blank values stay blank (`null`). GetJacked converts kJ to kcal (÷ 4.184) and combines foods into recipes.
- FSANZ does not endorse GetJacked. The data describes Australian foods and may not suit other countries. Values are averages for generic foods.

Refresh: download "AFCD Release 3 - Nutrient profiles.xlsx" into an empty folder, then run

```bash
python3 -I scripts/food-data/extract-afcd.py <path to xlsx> data/afcd/afcd-r3.json
pnpm build:starter   # regenerates the seed migration; add a new migration rather than editing an applied one
```
