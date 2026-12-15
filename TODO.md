# TODO

Every item references the `PROJECT_SPEC.md` section it comes from.

## Now
- [ ] Owner answers the Phase 1 questions below
- [ ] Owner approves the architecture (docs/ARCHITECTURE.md) and roadmap (DEVELOPMENT.md)

## Questions for the owner (before Phase 1)
- [ ] Free Supabase + Vercel Hobby accounts OK, created under the owner's own login? (§2)
- [ ] Is Docker Desktop installed on the Windows PC for local Supabase? If not, use a second free Supabase project for development. (§2 local development)
- [ ] Sign-in method: email + password with optional authenticator-app 2FA, or email magic link? (§27)
- [ ] Working app name for the config file until a real name is chosen (§intro)

## Questions for later phases
- [ ] Contact email to put in the Open Food Facts User-Agent, which their API requires (§7, Phase 2)
- [ ] Optional extra PIN/biometric lock on the medication diary? (§21, Phase 6)
- [ ] Automatic nightly database backup to a private GitHub repo via GitHub Actions (free), on top of manual JSON export? Supabase Free has no backups. (§29, Phase 8)

## Outstanding requirements
Tracked per phase in DEVELOPMENT.md. Phase 1 (§32):
- [ ] Next.js + TypeScript + Tailwind + shadcn/ui project setup, pnpm, lint, format
- [ ] `config/app.config.ts` for name, logo, branding (§intro)
- [ ] Supabase migrations for the §26 tables, constraints, indexes, RLS on every user table
- [ ] RLS and storage permission tests (§27, §31)
- [ ] Single-user auth with public sign-up disabled, secure sessions, account deletion (§27)
- [ ] Design system: colour tokens per category, light/dark/auto, skeletons, toasts, empty states (§3)
- [ ] Navigation for all 17 pages grouped into categories; bottom bar on mobile, collapsible sidebar on desktop (§3, §5)
- [ ] Australian regional defaults and settings page skeleton (§4)
- [ ] PWA manifest and service worker shell (§3)
- [ ] Vitest and Playwright set up with mobile + desktop projects, CI on GitHub Actions (§31)
- [ ] `.env.example`, README setup instructions (§33)

## Spec questions
_Ambiguities or conflicts in the spec that need the owner's answer. Never resolve these by editing the spec._
- None found so far.

## Bugs
_None yet._

## Done
- [x] Create CLAUDE.md, DEVELOPMENT.md, TODO.md and README.md (15/12/2026)
- [x] Save PROJECT_SPEC.md verbatim (15/12/2026)
- [x] Review the full specification and propose architecture, schema and roadmap (15/12/2026)
