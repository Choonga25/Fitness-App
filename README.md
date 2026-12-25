# GetJacked

A private, premium personal fitness app: nutrition, meal planning, training, cardio, steps, body progress, a private medication diary, analytics and coach reports. It's built from the master specification in [`PROJECT_SPEC.md`](PROJECT_SPEC.md).

The name, logo and colours are set in [`config/app.config.ts`](config/app.config.ts).

## Status

Phase 1 (foundation) is built: sign-in, database, design system, navigation and all 17 pages. Features arrive phase by phase; see [`DEVELOPMENT.md`](DEVELOPMENT.md).

## Project documents

| File                   | Purpose                                                         |
| ---------------------- | --------------------------------------------------------------- |
| `PROJECT_SPEC.md`      | Master specification. Changed only with the owner's permission. |
| `CLAUDE.md`            | Working instructions for Claude in every development session.   |
| `DEVELOPMENT.md`       | Roadmap, phase status, technical decisions and progress log.    |
| `TODO.md`              | Outstanding requirements, bugs and open questions.              |
| `docs/ARCHITECTURE.md` | Architecture, database structure and known limitations.         |
| `docs/SETUP.md`        | Step-by-step account setup, deployment and iPhone install.      |

## Tech stack

Next.js 16 (App Router) with TypeScript, React 19, Tailwind CSS 4, shadcn/ui, Lucide icons and Recharts, on Supabase (Postgres, Auth and Storage). Tests use Vitest and Playwright. Everything used is free and open source.

## Quick start

New here? Follow [`docs/SETUP.md`](docs/SETUP.md). In short:

```bash
corepack enable
pnpm install                 # also copies the barcode reader into public/wasm
cp .env.example .env.local   # then fill in your Supabase keys
pnpm dev                     # http://localhost:3000
```

## Commands

| Command                        | What it does                                                                      |
| ------------------------------ | --------------------------------------------------------------------------------- |
| `pnpm dev`                     | Run the app locally with hot reload                                               |
| `pnpm build` / `pnpm start`    | Production build and server                                                       |
| `pnpm lint` / `pnpm typecheck` | Code checks                                                                       |
| `pnpm test`                    | Unit tests (calculations, dates, units, validation)                               |
| `pnpm test:db`                 | Database security tests (needs a local Supabase stack)                            |
| `pnpm test:e2e`                | Mobile and desktop browser tests (needs a local Supabase stack)                   |
| `pnpm build:starter`           | Regenerate the starter ingredients and recipes seed migration from `lib/starter/` |
| `pnpm build:prices`            | Regenerate the starter grocery price seed migration from `lib/starter/prices.ts`  |
| `pnpm exec supabase db push`   | Apply database migrations to the linked Supabase project                          |

### Running the database and browser tests

These need Docker for a local Supabase stack. They run automatically on GitHub for every pull request, so you don't need Docker yourself. With Docker:

```bash
pnpm db:start
eval "$(pnpm exec supabase status -o env)"   # then put API_URL, PUBLISHABLE_KEY, SECRET_KEY in .env.local
SUPABASE_TEST_PUBLISHABLE_KEY=$PUBLISHABLE_KEY SUPABASE_TEST_SECRET_KEY=$SECRET_KEY pnpm test:db
pnpm build && pnpm test:e2e
```

## Food data

Starter ingredient nutrition comes from the Australian Food Composition Database (FSANZ, CC BY-SA 3.0 AU). See [`data/afcd/README.md`](data/afcd/README.md) for the licence and how to refresh the extract.

## Reminders

Injection diary reminders show in the app, can be saved to any calendar as a file with alerts, and can be sent as phone notifications through a free Supabase scheduler. Setup and device limits (iPhone needs the app on the Home Screen, iOS 16.4+) are in [`docs/SETUP.md`](docs/SETUP.md#7-turn-on-phone-reminders-optional).

## Database

Migrations live in `supabase/migrations` and are applied in order. Every table has row-level security so only its owner can read or change it, and once two-factor sign-in is on, the database refuses sessions that haven't entered a code. See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#4-database-structure-26).
