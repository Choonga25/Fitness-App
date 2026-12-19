# Development log

Read `PROJECT_SPEC.md` first. This file records how the spec is being built. The full proposal is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Current status
- Phase: 3, training. Phases 1 and 2 merged (Phase 2 = PRs #2 to #9, all merged 19/12/2026). Phase 3 plan approved by the owner 19/12/2026 (Claude Doc "GetJacked Phase 3 plan") and built in 5 steps, one pull request each: 1 exercise library and muscle diagrams, 2 programmes and weekly planner, 3 live workout logging, 4 rest timer and personal records, 5 progressive overload and weekly analytics.
- Owner's Phase 3 answers: split presets offer suggested exercises or empty days, and suggested exercises can be changed by hand or swapped for an app-suggested alternative; rest timer and weight steps are adjustable, and the rest timer can be set to N/A per programme or workout.
- Phase 3 step 1 (exercise library) is on branch `phase-3-exercise-library`.
- Last updated: 19/12/2026

## Roadmap
Phases follow spec §32. Each phase ends with its tests passing (§31) and a demo to the owner before the next one starts.

| Phase | Scope (spec §32) | Main spec sections | Status |
| --- | --- | --- | --- |
| 0 | Spec review, architecture, schema, roadmap, questions | §1 | Done |
| 1 | Foundation: project setup, Supabase schema + RLS + migrations, single-user auth, design system (light/dark, colour tokens), app config file, navigation (bottom bar on mobile, collapsible sidebar on desktop), responsive shell, PWA manifest, CI with Vitest + Playwright | §2–5, §26, §27 | Done |
| 2 | Dashboard, goals, BMR/TDEE calculator, nutrition diary, food search (OFF + USDA), barcode scanning, custom/saved foods and meals | §6–8, §25 | Done |
| 3 | Exercise library + original SVG muscle diagrams, programmes, live workout logging with drafts and rest timer, progressive overload analytics | §12–15 | In progress |
| 4 | Cardio, steps, body measurements, weight history, private progress photos | §16, §17, §19, §20 | Not started |
| 5 | 50+ starter recipes, optimisation engine, daily/weekly/prep plans, shopping lists, grocery cost estimates | §9–11 | Not started |
| 6 | Medication diary, schedules, weekly totals, reminders, unified calendar | §21, §22 | Not started |
| 7 | Analytics, weekly check-ins, coach reports, PDF, CSV | §23, §24 | Not started |
| 8 | Apple Health import, full offline logging and sync, backup and restore | §18, §28, §29 | Not started |
| 9 | Security, accessibility, device and performance testing, deployment, documentation and user guide | §30, §31, §33 | Not started |

Note: the PWA shell and IndexedDB layer are set up in Phase 1 and workout drafts are saved locally in Phase 3 (§14 requires it), even though full offline sync is Phase 8.

## Technical decisions
| Date | Decision | Reason | Alternatives considered | Spec ref |
| --- | --- | --- | --- | --- |
| 15/12/2026 | Fitness-App lives in its own repository, separate from TrainMe and countme | Owner's request | Reusing TrainMe | n/a |
| 15/12/2026 | Proposed: Next.js 16.5 + React 19 + Tailwind 4 + shadcn/ui + Supabase, hosted on Vercel Hobby + Supabase Free | Stack named in spec; both have free tiers suitable for one user | Self-hosting Supabase | §2 |
| 15/12/2026 | Proposed: client-generated UUIDs, soft deletes and an IndexedDB outbox (Dexie) | Makes offline writes idempotent and syncable | Server-generated ids | §26, §28 |
| 15/12/2026 | Proposed: nutrient and template snapshots on diary, plan and workout records | Preserve history when foods, recipes or programmes change | Recomputing on read | §7, §12, §26 |
| 15/12/2026 | Proposed: HiGHS (WASM, MIT) MILP solver for meal plans, in a Web Worker | Maintained open-source optimiser, deterministic, no paid AI | javascript-lp-solver, greedy heuristic | §9 |
| 15/12/2026 | Proposed: food search on submit with server cache, not search-as-you-type | Open Food Facts limits search to 10/min and forbids search-as-you-type | Bulk-importing OFF data | §7, §30 |
| 15/12/2026 | Proposed: grocery prices are a seeded, editable, labelled estimate table | No free authorised live price source for Coles, Woolworths or Aldi; scraping excluded | Scraping (rejected by spec) | §11 |
| 15/12/2026 | Proposed: Apple Health export parsed in the browser, only selected records uploaded | Exports are large; avoids storing unrelated health data | Server-side parsing | §18, §27 |
| 15/12/2026 | Owner approved the stack and free hosting (Supabase Free + Vercel Hobby). App name "GetJacked" in `config/app.config.ts`. | Owner's answers | n/a | §2, intro |
| 15/12/2026 | Sign-in is email + password with optional authenticator-app (TOTP) 2FA. Public sign-up disabled; the owner's user is created in the Supabase dashboard. | Owner's answer; §27 invite-only | Magic links | §27 |
| 15/12/2026 | No Docker on the owner's PC: local development uses a second free Supabase project; DB and E2E tests run in GitHub Actions with a local Supabase stack | Owner's answer | Supabase CLI local stack (needs Docker) | §2 |
| 15/12/2026 | Two-factor is enforced in Postgres: a restrictive RLS policy on every table and on storage requires an aal2 session once a verified factor exists | UI-only checks can be bypassed by calling the API directly | Proxy-only check | §27 |
| 15/12/2026 | A trigger checks that foreign keys point at rows owned by the same user (or built-in reference rows) | Foreign keys bypass RLS, so ids from another account could otherwise be linked | Composite foreign keys | §26, §27 |
| 15/12/2026 | Built-in reference data (exercises, recipes, supermarkets, cached foods) lives in the same tables with `user_id` null; users' custom rows have their `user_id` | One query shape for built-in and custom items | Separate tables | §10, §13, §26 |
| 15/12/2026 | Next.js 16 Cache Components and Partial Prefetching left on (framework default); signed-in pages are static shells with client data loading | Fast loads and works well with the offline-first plan | Fully dynamic server rendering | §30 |
| 15/12/2026 | Service worker deferred to Phase 8; Phase 1 ships the manifest and icons so the app can already be added to the iPhone home screen | A caching service worker before offline sync risks serving stale private data | Adding Serwist now | §3, §28 |
| 15/12/2026 | shadcn/ui components copied from the shadcn GitHub repository (`components/ui`) | The shadcn registry host isn't reachable from the build environment; the source is identical | shadcn CLI | §2 |
| 15/12/2026 | BMR: Mifflin-St Jeor by default; Katch-McArdle only when chosen and a body fat estimate is given. TDEE = BMR × activity multiplier (1.2, 1.375, 1.55, 1.725, 1.9). Calories rounded to 10 | Spec default; these are the standard, widely used activity multipliers | Cunningham, training-day-based multipliers | §8 |
| 15/12/2026 | Goal defaults: fat loss −20%, maintenance 0, muscle gain +10%, recomposition −5% of maintenance; adjustable from −35% to +25% | Moderate starting points that avoid extreme restriction | Fixed kcal offsets | §8 |
| 15/12/2026 | Macro defaults: protein 2.0 g/kg, fat 25% of calories but never under 0.6 g/kg, carbohydrates the remainder. Macros follow a hand-set calorie target | Common bodybuilding guidance; owner can change all of it | Percentage splits for all three | §8 |
| 15/12/2026 | Safety flags warn and never block: below BMR, below 1,500 kcal (male) / 1,200 kcal (female), loss faster than 1% of body weight a week, surplus over 20% of TDEE, macros over the calorie target, fat under 0.6 g/kg. Flags are saved with each target | Spec asks to flag rather than encourage extreme restriction | Blocking the save | §8 |
| 15/12/2026 | Targets are dated rows in `nutrition_targets`; saving again for the same start date replaces that day only, earlier dates are never changed, and only upcoming targets can be removed. Values changed by hand are saved in `manual_overrides` | Dated history without rewriting the past | Versioned single row | §8, §25 |
| 15/12/2026 | Saving targets recalculates everything on the server and never logs a body weight or changes targets automatically | Browser values aren't trusted; spec forbids automatic changes | Client-side save | §8 |
| 15/12/2026 | Energy constants: 7,700 kcal per kg of body weight change, used only for the labelled weekly projection | Standard rough estimate | Dynamic models (Hall) | §8 |
| 15/12/2026 | Goals: one open (active or paused) goal per type, enforced by a partial unique index; milestones are unlimited. Changing a goal runs `public.start_goal`, which marks the open goal "superseded" and links the new one to it in one transaction | History is never overwritten, and a half-finished change can't leave two open goals | Editing the row in place | §25 |
| 15/12/2026 | Goal progress: weight and body fat measure from the last reading on or before the start date to the target; steps use today, cardio and workouts use the current week. No data shows as "nothing logged", never as 0% | Missing data must not look like zero | Percent of target only | §23, §25 |
| 15/12/2026 | Completed, changed and cancelled goals are final and stay in Goal history; only active and paused goals can change status | Keeps history trustworthy | Allow reopening | §25 |
| 15/12/2026 | The calculator's goal starts from the current fitness goal, but saving a goal never changes calorie targets | Spec forbids automatic target changes | Recalculating targets when the goal changes | §8, §25 |
| 19/12/2026 | Food search runs as a server action on submit: your foods first, then Open Food Facts (one Australia-only search, plus a worldwide one if it finds fewer than 8) and USDA Foundation/SR Legacy foods. Results are cached for 7 days in `food_search_cache` and saved as built-in `foods` rows so diary entries can point at them | OFF allows 10 searches a minute and forbids search-as-you-type; the cache keeps repeat searches free | Route handler; v2 search (no full-text) | §7, §30 |
| 19/12/2026 | OFF full-text search uses the legacy `/cgi/search.pl` endpoint | The v2 and v3 APIs have no full-text search; Search-a-licious documentation isn't public enough to rely on | Search-a-licious | §7 |
| 19/12/2026 | Rate limits: 8 OFF and 30 USDA requests a minute per server instance, and 20 searches a minute per person | Stays under the providers' limits and limits abuse | Database-backed limiter | §27 |
| 19/12/2026 | Data quality labels: USDA "Verified", Open Food Facts "Community entered", your foods "Entered by you". Every food shows its source and a link | Open Food Facts is crowd-sourced, so calling it verified would mislead | Marking all database foods verified | §7 |
| 19/12/2026 | Missing nutrients stay null and show as "Not listed". OFF energy is converted from kJ only when kcal isn't given. Products with impossible per-100 g values are dropped | Never fabricate nutrition data | Filling gaps with 0 | §7 |
| 19/12/2026 | Custom foods and label entries are stored per 100 g/ml; values typed per serving are scaled. Impossible results (more than 100 g per 100 g, over 950 kcal, sugar above carbohydrates) are refused | Catches unit and serving mistakes | Accepting anything | §7 |
| 19/12/2026 | Removing a custom food archives it; diary entries keep their own copy of the values | Preserves history | Hard delete | §7 |
| 19/12/2026 | API tests use made-up fixtures in each API's shape (`tests/fixtures/food`); E2E tests seed the search cache, so tests never call the real APIs | Deterministic tests that don't use the free quotas; the container can't reach the APIs | Live API tests | §31 |
| 19/12/2026 | Diary entries store a snapshot of the food's name, source, quality and nutrients for the amount eaten. Editing an amount rescales the entry's own snapshot; copying a meal copies snapshots; logging a saved meal uses the foods' current values | History never changes when a food is edited later | Recomputing from the food | §7 |
| 19/12/2026 | Totals that include an entry with a missing value are marked incomplete, and the day shows a note when calories or macros are affected | Missing data is never shown as zero | Treating gaps as 0 silently | §7, §23 |
| 19/12/2026 | Units for logging: grams or millilitres (by the food's basis) and servings when the food has a serving size. Named portions (`food_portions`) wait until a portion editor exists | Covers labels and home cooking without inventing portion weights | Guessed household measures | §7 |
| 19/12/2026 | Recent = last 20 different foods in 90 days; Frequent = foods logged at least twice in 90 days, by count | Simple, predictable lists | Time-weighted scores | §7 |
| 19/12/2026 | Meal categories can be added, renamed, reordered and removed only when nothing is logged in them (otherwise rename) | Removing a used category would hide history | Moving entries automatically | §7 |
| 19/12/2026 | "Remaining" uses the target in force on the diary's date. Exercise calories aren't added yet (no exercise logging until Phase 4) | Spec forbids automatic target changes; the optional exercise setting needs exercise data | — | §7, §8, §16 |
| 19/12/2026 | Barcode reading uses the browser's own BarcodeDetector where it supports EAN-13, EAN-8, UPC-A and UPC-E, and otherwise the `barcode-detector` ponyfill (ZXing compiled to WebAssembly), loaded only when the scanner opens | Safari and Firefox have no BarcodeDetector; one interface for both keeps the code simple | QuaggaJS (unmaintained), a paid scanning SDK | §7 |
| 19/12/2026 | The ZXing WebAssembly file is copied into `public/wasm` on install and served by the app, and the CSP allows `'wasm-unsafe-eval'` (not `'unsafe-eval'`) | The ponyfill's default fetches it from a CDN, which the CSP blocks and which would leak usage to a third party | Allowing a CDN in the CSP | §7, §27 |
| 19/12/2026 | Barcodes are checked (length and check digit) before any lookup, and UPC-A and EAN-13 forms of the same code match each other | Catches typos and mis-scans; the same product is printed both ways | Trusting the scan | §7 |
| 19/12/2026 | Lookup order: your foods, foods already saved from Open Food Facts, then a live Open Food Facts product lookup (12 a minute). "Not found" is cached for 7 days. An unknown product can be entered from its label with the barcode filled in, so the next scan finds it | Fewer API calls and works offline for foods you've had before; nothing is invented when a product is missing | USDA branded foods (US products) | §7 |
| 19/12/2026 | A typed barcode box sits under the camera view | Works when the camera is refused or the barcode is damaged, and lets tests run without a camera | Camera only | §7, §24 |
| 19/12/2026 | Dashboard layout is saved in `user_preferences.dashboard_layout` as an ordered list of card ids with a hidden flag. Unknown cards are dropped and new cards are added at the end, shown | Survives adding cards in later phases without a migration | A separate table | §6 |
| 19/12/2026 | Cards move with Move up and Move down buttons, not drag and drop. Moving skips hidden cards so each press visibly moves the card | Works on phones, with keyboards and screen readers | Drag and drop | §6, §24 |
| 19/12/2026 | Privacy mode replaces body weight, weight and body fat targets and medication details with a placeholder (not just a blur of the real value) until tapped. It can be turned on from the dashboard or Settings | A blurred number can still be read; the real value isn't put on screen | CSS blur only | §6, §22 |
| 19/12/2026 | Cards for later phases (workout, planned meals, medication) say which phase brings them. Steps, cardio, weekly training and body weight already read their tables, so they fill in as those phases add logging. Quick actions for later phases link to those pages and say which phase | Honest about what works; no rework later | Hiding them until built | §1, §6 |
| 19/12/2026 | Body weight card: latest reading, average of readings in the last 7 days, and change from the average of the 7 days before. Each shows "not enough readings" rather than a guess | Matches the spec's seven-day average without inventing values | Moving average across gaps | §6, §19 |
| 19/12/2026 | Nutrition history averages use only days with food logged, and say how many days that is. Days with nothing logged show "Nothing logged" | An unlogged day is unknown, not zero calories; counting it as zero would make averages look low | Averaging over every day | §7, §23 |
| 19/12/2026 | History shows a week (from the owner's week start) or a calendar month, with daily calories against the target in force each day, daily averages against average targets, a week-by-week table for months, and a day-by-day table | Covers daily, weekly and monthly review; tables carry the same numbers as the chart for screen readers | Separate day view | §7 |
| 19/12/2026 | Charts use Recharts, single series in the nutrition colour with a dashed neutral target line and a two-item legend | Stack named in the spec; one series needs no colour palette | Hand-drawn SVG | §2, §7 |
| 19/12/2026 | 164 built-in exercises written for GetJacked (names, aliases, equipment, tracking type, primary and secondary muscles), seeded by migration | Spec asks for a library covering the major muscle groups without paid libraries; nothing copied from another database | Importing an open exercise dataset | §13 |
| 19/12/2026 | Editing a built-in exercise saves the owner's own copy (`exercises.based_on_id`), shown in the original's place; "Restore original" removes the copy. Built-in rows are never changed | Built-ins are shared read-only data; history keeps pointing at what was logged | Letting owners edit shared rows | §13, §27 |
| 19/12/2026 | `save_exercise` database function saves an exercise and its muscles in one transaction, with the caller's rights | No half-saved exercises; RLS and ownership checks still apply | Several calls from the server action | §13, §26 |
| 19/12/2026 | Muscle diagrams are original SVG front and back outlines, one shape per region id in `muscle_groups.diagram_region_ids`, paired muscles mirrored. Primary muscles in the training colour, secondary lighter, and both listed as text | Spec asks for original diagrams highlighting muscles in colour; text keeps it accessible | Licensed anatomy art | §13, §24 |
| 19/12/2026 | Library search matches every word across names and aliases (for example "rdl", "ohp"), with muscle and equipment filters, all in the browser | About 170 rows load instantly and filter without network calls | Server-side search | §13, §30 |

## Progress notes
### 15/12/2026
- Created the repository and the tracking files (CLAUDE.md, DEVELOPMENT.md, TODO.md, README.md).
- Saved the owner's master specification verbatim as PROJECT_SPEC.md (SHA-256 8691f616…3383a9c).
- Reviewed the whole spec (§1–33). Checked current package versions and the Supabase, Vercel and Open Food Facts free-tier limits.
- Wrote docs/ARCHITECTURE.md with the proposed architecture, database structure and limitations.
- Owner answered the Phase 1 questions (free accounts OK, no Docker, email + password sign-in, name GetJacked).
- Phase 1 built: Next.js 16.5 app, design tokens and light/dark themes, 17 pages in 6 navigation groups (bottom bar + More sheet on phones, collapsible sidebar on desktop), settings (appearance, regional, privacy, two-factor, password, sign out, account deletion), password reset, web app manifest and icons, security headers.
- Database: 8 migrations covering every §26 table with constraints, indexes, owner-only RLS, cross-account link checks, private storage buckets, new-user defaults and database-level 2FA.
- Tests: 42 unit tests, 16 database security tests (RLS on every table, isolation between two users, storage privacy, 2FA enforcement, account deletion cascade), 24 Playwright tests across iPhone and desktop layouts. All pass locally. CI workflow runs them on every pull request.
- Wrote docs/SETUP.md for the owner's Supabase and Vercel setup on Windows without Docker.
- CI found two sign-in timing bugs on slower machines (see TODO.md Bugs); both fixed and CI is green on PR #1.
- Phase 2 started after the owner's go-ahead. Step 1: BMR/TDEE calculator, suggested calorie and macro targets, manual overrides, safety warnings and dated target history on the Goals & Calculators page. 20 new unit tests and 2 new Playwright tests (run on iPhone and desktop).
- Phase 2 step 2: goals for fitness goal, target weight and body fat, daily steps, weekly cardio and workouts, and custom milestones, with start and target dates, progress, pause, resume, complete, cancel and history. New migration `20261216000100_goal_changes`. 12 new unit tests, 4 database tests and 2 Playwright tests.

### 19/12/2026
- PR #2 and #3 merged. #3 merged into the step 1 branch instead of `main`, so PR #4 brings the same goals commit into `main`. From now on, PRs target `main` directly.
- Owner supplied the Open Food Facts contact email and USDA key. They're kept in environment variables only.
- Phase 2 step 3: food search (Open Food Facts and USDA, Australian products first, cached, rate limited), food details with sources and "Not listed" for missing values, custom foods, nutrition label entry, editing, removing and favourites. 18 new unit tests and 2 Playwright tests (run on iPhone and desktop).
- Phase 2 step 4: food diary with date navigation, meals (Breakfast, Lunch, Dinner, Snacks and custom), adding from search, recent, frequent, favourites, your foods and saved meals, amounts in g/ml or servings with a live preview, edit, duplicate, remove, copy a meal from another day, save a meal, and daily totals with what's left of the targets. 7 new unit tests and 3 Playwright tests (iPhone and desktop).
- Phase 2 step 5: barcode scanning with the camera (native reader or a self-hosted WebAssembly reader) or by typing the number, from the Foods tab and when adding to the diary. Known products open straight away; unknown ones can be entered from the label with the barcode kept. 3 new unit tests and 2 Playwright tests (iPhone and desktop). Checked in Chromium with a fake camera that the reader loads under the CSP.
- Phase 2 step 6: dashboard with calories and macros (ring and bars), current goal, quick actions, steps and cardio, weekly training, body weight (latest, 7-day average, change and a small chart), privacy mode, and cards you can move, hide and show. 7 new unit tests and 3 Playwright tests (iPhone and desktop).
- Phase 2 step 7: nutrition history tab with week and month views, daily calories chart with targets, daily averages of logged days, week-by-week and day-by-day tables. 6 new unit tests and 1 Playwright test (iPhone and desktop). All Phase 2 steps are now built.
- Phase 2 complete: PRs #6 to #9 merged. Phase 3 plan written and approved.
- Phase 3 step 1: exercise library with 164 built-in exercises, search by name or alias, muscle and equipment filters, original front and back muscle diagrams, custom exercises, and editable built-ins saved as your own version. 7 new unit tests, 4 database tests and 2 Playwright tests (iPhone and desktop).
