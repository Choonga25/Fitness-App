# Development log

Read `PROJECT_SPEC.md` first. This file records how the spec is being built. The full proposal is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Current status
- Phase: 0, planning. Architecture and roadmap proposed, waiting for the owner's answers and approval before Phase 1.
- Last updated: 15/12/2026

## Roadmap
Phases follow spec §32. Each phase ends with its tests passing (§31) and a demo to the owner before the next one starts.

| Phase | Scope (spec §32) | Main spec sections | Status |
| --- | --- | --- | --- |
| 0 | Spec review, architecture, schema, roadmap, questions | §1 | In progress |
| 1 | Foundation: project setup, Supabase schema + RLS + migrations, single-user auth, design system (light/dark, colour tokens), app config file, navigation (bottom bar on mobile, collapsible sidebar on desktop), responsive shell, PWA manifest, CI with Vitest + Playwright | §2–5, §26, §27 | Not started |
| 2 | Dashboard, goals, BMR/TDEE calculator, nutrition diary, food search (OFF + USDA), barcode scanning, custom/saved foods and meals | §6–8, §25 | Not started |
| 3 | Exercise library + original SVG muscle diagrams, programmes, live workout logging with drafts and rest timer, progressive overload analytics | §12–15 | Not started |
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

## Progress notes
### 15/12/2026
- Created the repository and the tracking files (CLAUDE.md, DEVELOPMENT.md, TODO.md, README.md).
- Saved the owner's master specification verbatim as PROJECT_SPEC.md (SHA-256 8691f616…3383a9c).
- Reviewed the whole spec (§1–33). Checked current package versions and the Supabase, Vercel and Open Food Facts free-tier limits.
- Wrote docs/ARCHITECTURE.md with the proposed architecture, database structure and limitations. Waiting for the owner's answers before Phase 1.
