# Fitness-App

## Start of every session (required)
1. Read `PROJECT_SPEC.md` in full before doing any other work. It is the permanent master specification for this application.
2. Read `DEVELOPMENT.md` for the current phase, technical decisions and progress log.
3. Read `TODO.md` for outstanding requirements and open bugs.

## Rules
- `PROJECT_SPEC.md` is the source of truth. All features, behaviour, data and design must follow it.
- Never modify `PROJECT_SPEC.md` without explicit permission from the owner (Marcus). If the spec seems wrong, unclear or in conflict with an implementation need, stop, record it in `TODO.md` under "Spec questions", and ask the owner.
- If a request conflicts with the spec, point out the conflict and ask before proceeding.
- Do not start a new phase until the owner has approved the plan for it.
- Explain the plan and wait for the owner's go-ahead before building anything substantial.

## Keeping the tracking files current
- `DEVELOPMENT.md`: update the phase status, add an entry to the decision log for every technical decision (what, why, alternatives, spec section), and add a dated progress note at the end of each session.
- `TODO.md`: add new requirements and bugs as they are found, tick items off when done, and reference the spec section each item comes from.
- Keep `README.md` accurate for how to install, run and test the app.

## Working in the code
- Commands, testing and setup: see `README.md`. Run `pnpm lint`, `pnpm typecheck` and `pnpm test` before every commit; database and browser tests run in CI.
- Every new table needs: `user_id`, timestamps, `private.apply_owner_rls` or `private.apply_shared_rls`, parent-ownership checks for its foreign keys, and a test in `tests/db`. New migrations go in `supabase/migrations` with a later timestamp; never edit an applied migration.
- Pure calculations go in `lib/domain` with unit tests. Store metric units and Australia/Sydney calendar dates; convert only for display.
- Never fabricate nutrition data, live prices or integrations. Label estimates as estimates.
- The app name and branding come only from `config/app.config.ts`.

## Separate projects
This repository is separate from the owner's `TrainMe` and `countme` repositories. Do not modify those repositories from work on Fitness-App.
