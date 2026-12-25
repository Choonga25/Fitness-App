# Proposed architecture

Status: **approved and in use** (Phase 1 built 15/12/2026). Every choice here traces to `PROJECT_SPEC.md`; section numbers are given as §n.

## 1. Summary

A single Next.js (TypeScript) Progressive Web App, hosted free on Vercel Hobby, backed by one free Supabase project (Postgres, Auth, private Storage). The browser keeps an IndexedDB copy of the data needed for offline logging and syncs it through an outbox queue. All calculation logic (BMR/TDEE, macros, meal-plan optimiser, volume, PRs, weekly totals, deduplication) lives in pure TypeScript modules with no UI or database code, so it can be unit-tested with Vitest and reused by a future native iOS companion (§18).

```
Browser / installed PWA (iPhone, Android, desktop)
 ├─ Next.js App Router UI (React 19, Tailwind 4, shadcn/ui, Recharts, Lucide)
 ├─ Service worker (Serwist): app-shell cache, offline page, web push
 ├─ IndexedDB (Dexie): offline cache + outbox of pending writes + workout drafts
 ├─ Web Workers: Apple Health import parsing, meal-plan optimiser (HiGHS WASM)
 └─ Supabase JS client (user's session, RLS-enforced)
        │ HTTPS
 Next.js server (Vercel functions)
 ├─ Route handlers: food search proxy + cache (Open Food Facts, USDA), PDF/CSV
 │   export, push-notification sender, rate limiting
 └─ Server-only secrets (USDA key, VAPID keys, service-role key never sent to client)
        │
 Supabase (free plan)
 ├─ Postgres 15+: all tables, row-level security on every table, SQL migrations
 ├─ Auth: single user, public sign-up disabled
 └─ Storage: private "progress-photos" bucket, signed URLs only
```

## 2. Technology choices (current versions checked 15/12/2026)

| Area                      | Choice                                                                                                                                 | Why                                |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Framework                 | Next.js 16.5 (App Router), React 19.3, TypeScript strict                                                                               | §2                                 |
| Styling / UI              | Tailwind CSS 4.3, shadcn/ui, Lucide, Framer-style CSS transitions                                                                      | §2, §3                             |
| Charts                    | Recharts 3                                                                                                                             | §2                                 |
| Database / auth / storage | Supabase (Postgres) via `@supabase/ssr`                                                                                                | §2, §26, §27                       |
| Validation                | Zod 4 shared by forms, API handlers and import parsers                                                                                 | §27 input validation               |
| Offline store             | Dexie 4 over IndexedDB                                                                                                                 | §28                                |
| PWA                       | Web app manifest now; service worker (Serwist 9) in Phase 8 with offline sync                                                          | §3, §28                            |
| Dates / DST               | date-fns 4 + `@date-fns/tz`, all logic in Australia/Sydney                                                                             | §4                                 |
| Barcode                   | `barcode-detector` polyfill (zxing-wasm); uses native BarcodeDetector where it exists (Android Chrome), WASM fallback on iPhone Safari | §7                                 |
| Meal-plan optimiser       | HiGHS (`highs`, MIT, WASM) mixed-integer linear programming, run in a Web Worker                                                       | §9                                 |
| PDF                       | `@react-pdf/renderer` 4                                                                                                                | §24                                |
| Progress photo export     | `fflate` (zip, loaded on demand)                                                                                                       | §20                                |
| Apple Health import       | `fflate` (unzip) + `saxes` streaming XML parser in a Web Worker                                                                        | §18                                |
| Image handling            | Canvas re-encode to WebP/JPEG in the browser (strips EXIF/GPS) before upload                                                           | §20                                |
| Tests                     | Vitest 5 (unit/integration), Playwright 1.66 (mobile + desktop E2E), pgTAP-style SQL tests for RLS                                     | §31                                |
| Package manager           | pnpm                                                                                                                                   | fast, strict dependency resolution |

All are free and open source. No paid AI API is used anywhere (§2, §9).

## 3. Code layout

```
app/                      Next.js routes, grouped: (auth), (app)/dashboard, nutrition, ...
components/ui/            shadcn primitives
components/<feature>/     feature components
lib/domain/               pure logic: energy.ts, macros.ts, mealplan/, training/, steps.ts,
                          medication.ts, units.ts, dates.ts, csv.ts ... (no I/O, fully tested)
lib/data/                 repositories: one per entity, read/write via Supabase or Dexie outbox
lib/offline/              Dexie schema, outbox, sync engine, conflict rules
lib/integrations/         openfoodfacts.ts, usda.ts, applehealth/, push.ts
config/app.config.ts      app name, logo, colours, defaults (the name is undecided, §intro)
supabase/migrations/      SQL migrations (schema, RLS, indexes, seed data)
supabase/seed/            starter recipes, ingredients, exercises, muscle groups, grocery prices
public/                   icons, manifest, original SVG muscle diagrams
tests/unit, tests/e2e, tests/db
docs/                     architecture, user guide, deployment, backup, limitations
```

## 4. Database structure (§26)

Conventions: every table has `id uuid primary key` (client-generated, so offline writes are idempotent), `user_id uuid references auth.users` (except shared reference data), `created_at`, `updated_at`, `deleted_at` (soft delete for sync). RLS policy on every user table: `user_id = auth.uid()`. Shared reference tables (exercises, muscle groups, starter recipes, supermarkets) are readable by any signed-in user and writable only through migrations; user-created rows live in the same tables with `user_id` set.

**Profile and settings**

- `profiles` (display name, date of birth, sex for calculations, height)
- `user_preferences` (locale, timezone, units, kJ display, theme, week start, privacy mode, dashboard layout JSON, hidden categories)
- `notification_preferences` (in-app, phone and diary reminders on/off, reminder wording), `push_subscriptions` (one per device), `reminder_log` (each diary reminder sent once, Phase 6)

**Goals and targets**

- `goals` (type, target value, start/target date, status: active/paused/completed/superseded) — never overwritten, a change creates a new row
- `nutrition_targets` (effective_from date, kcal, protein, carbs, fat, method, inputs JSON, manual-override flags) — dated history (§8)

**Nutrition**

- `foods` (source: off/usda/custom/label/recipe, source id, barcode, brand, verification level: verified/user_entered/estimate, nutrients per 100 g/ml, nullable where unknown — never fabricated, §7)
- `food_portions` (food, label, grams/ml)
- `meal_categories` (breakfast, lunch, dinner, snacks + custom)
- `food_diary_entries` (date, category, food_id, quantity, unit, raw/cooked, **nutrient snapshot columns** so later edits to the food do not change history)
- `saved_meals`, `saved_meal_items`; `food_favourites`; recents/frequency come from a view over diary entries

**Recipes and meal planning**

- `recipes` (servings, prep/cook time, instructions, equipment, storage, reheating, difficulty, tags, cost estimate)
- `recipe_ingredients` (recipe, food_id, quantity, unit, raw/cooked, substitution notes)
- `meal_plans` (date range, mode: variety/prep/mixed, settings JSON, status, favourite)
- `meal_plan_entries` (plan, date, slot, recipe, servings, locked, time, nutrient snapshot, logged diary entry id)
- `meal_plan_preferences` (budget, dislikes, allergens, preferred proteins, max cook time, repetition rules)

**Shopping and prices**

- `supermarkets` (Coles, Woolworths, Aldi, custom; product search URL template)
- `grocery_products` (food_id, supermarket, product name, pack size, unit)
- `grocery_prices` (product, price, unit price, source, recorded_at) — history kept
- `shopping_lists`, `shopping_list_items` (consolidated quantity, category, purchased, already-owned, custom)

**Training**

- `muscle_groups`; `exercises` (tracking type: weight_reps/bodyweight/weighted_bodyweight/assisted/timed/distance, equipment); `exercise_muscles` (primary/secondary)
- `training_programmes` (active flag, split type), `programme_days` (weekday, rest day)
- `workout_templates`, `workout_template_exercises`, `workout_template_sets`
- `workout_sessions` (template snapshot, started/ended, status: in_progress/completed/abandoned)
- `workout_exercises` (session, exercise, order, superset group, notes)
- `workout_sets` (set type: warm-up/working/drop, reps, weight kg, assistance kg, duration, RIR, RPE, rest, completed_at)
- `personal_records` (materialised from sets: heaviest, best e1RM, best reps at weight, best volume)

**Activity and body**

- `cardio_sessions` (activity, duration, distance, speed, incline, resistance, HR, calories, calories_source: measured/estimated, intensity)
- `daily_steps` (date, steps, source, source device) with a unique key per date + source; daily total resolves overlapping sources (§17, §18)
- `body_measurements` (date, type, side left/right/none, value, unit, estimated flag)
- `progress_photos` (storage path, category, taken_on, notes, linked weight / body fat)

**Medication diary (§21)**

- `medication_schedules` (user-entered clinician schedule: medication name, concentration, recurrence rule, reminder settings)
- `medication_entries` (schedule, scheduled at, actual at, dose mg, volume ml, concentration, site, status: scheduled/completed/missed/skipped/rescheduled, consistency flag)
- Weekly totals computed only from `completed` entries; no dose logic anywhere

**Calendar, reports, imports**

- `calendar_events` (only for things that are not already dated records, e.g. photo check-ins and custom events; the calendar view unions workouts, meals, cardio, etc. from their own tables)
- `reports` (period, sections included, sensitive sections explicitly selected, generated file path)
- `import_batches` (source, file hash, status, counts) and `import_records` (batch, external id hash) for duplicate prevention

## 5. Key designs

- **History is never rewritten.** Diary entries, plan entries and workout sessions store nutrient/template snapshots. Targets and goals are dated rows (§7, §8, §12, §25).
- **Offline sync (§28).** Writes go to Dexie first with a client UUID and land in an outbox; a sync loop pushes them as upserts when online. Conflicts: last-writer-wins per row using `updated_at`, except workout sets (append-only) and deletes (tombstones win). Pending/offline indicators in the header. Cached data is cleared on logout.
- **Meal-plan optimiser (§9).** Recipes are filtered by allergens/dislikes/time/difficulty, then a MILP chooses recipes and serving multiples (in 0.25 steps within min/max) per slot to minimise weighted deviation from kcal/protein/carb/fat targets, with repetition, budget and lock constraints. It returns real totals and, if the targets cannot be met, the closest plan plus which constraint is binding. Deterministic for the same inputs and seed.
- **Food search (§7, §30).** Searches run through our server route, which caches results in Postgres. Open Food Facts allows only 10 searches and 15 product reads per minute per IP and forbids search-as-you-type, so search runs on submit, local foods are searched first, and barcode lookups are cached permanently. Australian products are prioritised with the `countries_tags=en:australia` filter. USDA FoodData Central is used for generic whole foods (free API key).
- **Prices (§11).** No Coles, Woolworths or Aldi offers a free public price API, and scraping is excluded by the spec. Prices are a seeded, clearly labelled estimate table you can edit, each with source and date. "Open in supermarket" links go to their public search pages.
- **Apple Health (§18).** The export ZIP is parsed entirely in the browser in a Web Worker; only the selected record types (steps, workouts, weight, cardio) are sent to the server after a preview. Each record gets a hash of type + start + end + source to prevent re-import. iPhone and Watch overlap is resolved by preferring one source per time window rather than summing.
- **Privacy (§27).** Single user, public sign-up disabled. RLS on every table with automated tests. Once two-factor sign-in is on, a restrictive policy on every table and on storage refuses sessions that haven't passed it. A trigger stops rows linking to another account's rows. Photos in a private bucket served by short-lived signed URLs. Medication data hidden from dashboard and excluded from reports unless explicitly chosen. No analytics, no third-party trackers, no health data in logs. Security headers (CSP, HSTS) set in Next.js config.

## 6. Hosting and free-tier limits (checked 15/12/2026)

| Service               | Free allowance                                                                                                                      | Impact                                                                                                                                                    |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase Free         | 500 MB database, 1 GB file storage, 5 GB egress, 2 active projects, **paused after 1 week of inactivity**, **no automatic backups** | Fine for one person. Photos compressed to ~200–400 KB allows a few thousand. Backups need our own solution (JSON export plus an optional scheduled dump). |
| Vercel Hobby          | 1M function invocations, 100 GB transfer, 4 active CPU-hrs per month; personal, non-commercial use                                  | Fine for a private app.                                                                                                                                   |
| Open Food Facts       | Free, ODbL licence, 10 searches/min, 15 product reads/min                                                                           | Needs caching and an app User-Agent with a contact email.                                                                                                 |
| USDA FoodData Central | Free API key                                                                                                                        | Server-side only.                                                                                                                                         |

## 7. Technical limitations to know up front

- A website cannot read Apple Health directly. Import is by export file; live sync needs a future native iOS app (Apple Developer Program, about A$149/year).
- iPhone web push works only once the app is added to the Home Screen (iOS 16.4+), and is less reliable than native notifications.
- Live supermarket prices are not available legally for free, so costs are labelled estimates.
- Barcode scanning needs camera permission and HTTPS; low light or damaged barcodes may need manual entry.
- Food search needs internet; offline logging works from recent, favourite and custom foods.
- Calorie, body-fat and projection figures are estimates and will be labelled as such.
