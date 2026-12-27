# TODO

Every item references the `PROJECT_SPEC.md` section it comes from.

## Now

- [ ] Owner creates the Supabase projects and Vercel deployment (docs/SETUP.md)
- [x] BMR/TDEE calculator with overridable, dated calorie and macro targets and safety warnings (§8)
- [x] Goals: current goal, target weight and body fat, steps, cardio, workouts, milestones, with pause/complete and history (§25)
- [x] Food database search (Open Food Facts + USDA), custom foods, label entry and favourites (§7)
- [x] Food diary, including recently and frequently logged foods, saved meals, copying meals and custom meal categories (§7)
- [x] Barcode scanning by camera or typed number, with label entry for unknown products (§7)
- [x] Dashboard rings, goal card, quick actions, privacy mode, editable layout (§6). Workout, planned meals and medication cards filled in (Phase 3 step 3, Phase 6 step 1)
- [x] Nutrition history: week and month views, daily averages, daily and weekly tables (§7)
- [x] Exercise library with search, filters, custom exercises, editable built-ins and original SVG muscle diagrams (§13)
- [x] Programmes, split presets (suggested exercises optional, with swap), templates and weekly planner (§12)
- [x] Live workout logging with drafts saved on the device and resume (§14)
- [x] Rest timer (adjustable, or N/A per programme or workout), quick weight steps (adjustable) and personal records (§14)
- [x] Progressive overload charts and weekly training analytics (§15)
- [x] Body weight and measurements: weigh-ins, 7-day averages, weekly and 4-week change, goal progress, tape measurements left and right, body fat with method, US Navy tape estimate, estimated lean and fat mass, charts with gaps, edit and remove (§19, Phase 4 step 1)
- [x] Steps: manual entry that replaces the day's count, ring against the day's goal, history with edit and remove, week and month averages of logged days, goal completion over 30 days, day/week/month chart with goal line (§17, Phase 4 step 2)
- [x] Cardio: sessions with activity-specific details, calories measured or estimated (ACSM equations or MET table, net of resting), daily and weekly goals, 12-week charts of time, sessions and distance, edit, log again and remove (§16, Phase 4 step 3)
- [x] Progress photos: upload with metadata removed, categories, timeline, comparison, delete, ZIP export (§20, Phase 4 step 4)

## Questions for later phases

- [x] Contact email for the Open Food Facts User-Agent (§7): supplied 19/12/2026, set as `FOOD_API_CONTACT`
- [x] USDA FoodData Central API key (§7): supplied 19/12/2026, set as `USDA_API_KEY`
- [ ] Owner connects the Vercel project to this repository, so merged work reaches the live app, and runs `supabase db push` for the newer migrations (docs/SETUP.md steps 2 and 4)
- [ ] Owner adds `FOOD_API_CONTACT` and `USDA_API_KEY` to Vercel (docs/SETUP.md step 4)
- [x] Optional extra PIN/biometric lock on the medication diary? Owner chose no lock for now (§21, Phase 6)
- [ ] Automatic nightly database backup to a private GitHub repo via GitHub Actions (free), on top of manual JSON export? Supabase Free has no backups. (§29, Phase 8)

## Outstanding requirements

- [ ] Named portions (for example "1 slice = 38 g") for foods, used as a diary unit (§7)
- [x] Log custom and starter recipes into the diary (§7, Phase 5 step 1)
- [x] Meal planner settings, optimisation engine and single-day plans (§9, Phase 5 step 3)
- [x] Log meals from the meal planner into the diary (§7, Phase 5 step 4)
- [x] Week and custom-range plans, Variety, Meal prep and mixed modes, meal times, ingredient swaps, favourite and duplicated plans (§9, Phase 5 step 4)
- [x] Speed check: a 7-day plan in about 3 s on a phone (§9, Phase 5 step 4)
- [x] Cost per serving on recipes, grocery price table and supermarket preferences (§10, §11, Phase 5 step 2)
- [x] Daily, weekly and monthly food cost from meal plans (§11, Phase 5 step 4)
- [x] Injection diary schedules, records, statuses, one-off records and review flags (§21, Phase 6 step 1)
- [x] Diary weekly and monthly calendars, weekly mg and mL totals, injection site history (§21, Phase 6 step 2)
- [x] Diary reminders: in-app, phone notifications, calendar export, device limits documented (§21, Phase 6 step 3)
- [ ] Owner: add the VAPID keys and cron secret in Vercel and run docs/reminders-cron.sql in Supabase to turn on phone reminders (docs/SETUP.md step 7)
- [x] Unified calendar with day, week and month views, filters, colours, editing and export (§22, Phase 6 step 4)
- [x] Shopping lists from meal plans: combined and grouped items, ticking off, custom items, already owned, quantities, supermarket, saving, print, CSV and text export, supermarket search links (§11, Phase 5 step 5)
- [ ] Owner replaces starter price estimates with checked prices over time (§11)
      Tracked per phase in DEVELOPMENT.md.

Carried into later phases from Phase 1:

- [x] Apply privacy mode (blur sensitive numbers) once the dashboard shows figures (§6, Phase 2)
- [x] Use the "add exercise calories to target" setting in nutrition totals (§16, Phase 4 step 3)
- [ ] Show values in the owner's chosen units everywhere (lb, in, mi, kJ) as features add numbers (§4)
- [x] Rearrangeable and hideable dashboard cards (`user_preferences.dashboard_layout`) (§6, Phase 2)
- [ ] Service worker, offline cache and clearing local data on logout (§28, Phase 8). Sign-out already sends Clear-Site-Data.
- [x] Remove stored files of deleted photos, not only on account deletion (§20, Phase 4)
- [x] Rate limiting for food search (§27). Still needed for exports (Phase 7). Sign-in relies on Supabase Auth's built-in rate limits.
- [x] Dashboard "Today's workout" card reads the weekly plan and whether it's done (§6, Phase 3 step 3)
- [x] Workout history list with summaries and removal (§14, Phase 3 step 5)
- [ ] Editing a finished workout's sets after it's saved (§14). Not built in Phase 3: a finished workout can be viewed or removed, not changed. Needs records recalculated on edit
- [x] Rest duration is recorded by the rest timer (§14, Phase 3 step 4)
- [ ] Free-tier usage warnings (§29, Phase 8)
- [ ] Accessibility audit with automated axe checks (§31, Phase 9)

Phase 1 (§32), done on `phase-1-foundation`:

- [x] Next.js + TypeScript + Tailwind + shadcn/ui project setup, pnpm, lint, format
- [x] `config/app.config.ts` for name, logo, branding (§intro)
- [x] Supabase migrations for the §26 tables, constraints, indexes, RLS on every user table
- [x] RLS and storage permission tests (§27, §31)
- [x] Single-user auth with public sign-up disabled, optional 2FA, password reset, account deletion (§27)
- [x] Design system: colour tokens per category, light/dark/auto, skeletons, toasts, empty states (§3)
- [x] Navigation for all 17 pages grouped into categories; bottom bar on mobile, collapsible sidebar on desktop (§3, §5)
- [x] Australian regional defaults and editable regional settings (§4)
- [x] Web app manifest and icons for home-screen install (§3)
- [x] Vitest and Playwright with mobile + desktop projects, CI on GitHub Actions (§31)
- [x] `.env.example`, README and setup instructions (§33)

## Spec questions

_Ambiguities or conflicts in the spec that need the owner's answer. Never resolve these by editing the spec._

- None found so far.

## Bugs

- [x] Sign-in page's loading placeholder was a second copy of the form, so typing before the page finished streaming was lost (found by CI E2E, fixed 15/12/2026 in PR #1)
- [x] Sign-in said the password was wrong when Supabase was paused or unreachable, and the reset form said an email was on its way (fixed 27/12/2026, §27)
- [x] Password-reset links always failed when opened outside the browser that asked for them, such as from the iPhone Home Screen app (fixed 27/12/2026, §27)
- [x] Sign-in buttons could submit before the page loaded its scripts, losing the error message on slow connections (fixed 15/12/2026 in PR #1)

## Done

- [x] Phase 1 foundation built and tested (15/12/2026)
- [x] Create CLAUDE.md, DEVELOPMENT.md, TODO.md and README.md (15/12/2026)
- [x] Save PROJECT_SPEC.md verbatim (15/12/2026)
- [x] Review the full specification and propose architecture, schema and roadmap (15/12/2026)
