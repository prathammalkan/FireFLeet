# FireFleet

[![CI](https://github.com/prathammalkan/FireFLeet/actions/workflows/ci.yml/badge.svg)](https://github.com/prathammalkan/FireFLeet/actions/workflows/ci.yml)
[![Live Production](https://img.shields.io/badge/Live-Vercel-000000?style=flat-square&logo=vercel)](https://fire-f-leet.vercel.app)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](./LICENSE)
[![Security Policy](https://img.shields.io/badge/Security-Policy-green.svg?style=flat-square)](./SECURITY.md)

> A personal wealth & budget Progressive Web App built with Next.js 16, React 19, TypeScript, Zustand, Recharts, and Supabase PostgreSQL (`66` automated Jest tests across `9` suites).

**Live Production:** https://fire-f-leet.vercel.app

## Architecture & Security Highlights

* **Strict Multi-Tenant Isolation:** Row-Level Security (`auth.uid()`) across `budgets`, `transactions`, and `categories` backed by fail-closed database security migrations.
* **PWA Offline Resilience & Caching:** Installable service worker, deterministic cache invalidation, and rate-limited API boundaries.
* **Security & Privacy Controls:** Safe redirect host validation, strict HTTP security headers, and DPDP self-service account deletion/data-reset flows.
* **Verified Release Gate:** Branch-protected `main` enforcing ESLint, TypeScript type checking, `66` Jest unit/isolation tests, and `next build` on every PR.

| Layer | Technology |
| :--- | :--- |
| Framework | Next.js 16 · React 19 · TypeScript 5 |
| State & UI | Zustand · Tailwind CSS v4 · Recharts |
| Database & Auth | Supabase PostgreSQL (RLS + Auth Migrations) |
| Verification | Jest (`66` tests / `9` suites) · GitHub Actions CI |

## Local development

Use Node.js 24.x (the Vercel project runtime) and npm:

```bash
npm ci
npm run dev
```

Copy `.env.example` to `.env.local` and provide:

- `NEXT_PUBLIC_SUPABASE_URL` — the intended Supabase project URL.
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — the Supabase publishable/anon key. Never use a service-role key in the browser.
- `NEXT_PUBLIC_APP_URL` — the canonical app URL used for auth redirects.
- `SUPABASE_SERVICE_ROLE_KEY` — server-only; used by the account-deletion route. Never expose it to the browser.

Run the release checks:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

The build can compile without local Supabase credentials, but authentication and data workflows require valid project configuration.

## Database migrations

`supabase/migrations/001_initial_schema.sql` defines the budgets, transactions, and categories tables, constraints, indexes, triggers, and RLS policies. `supabase/migrations/002_security_remediation.sql` is a separate upgrade for an existing schema: it fails closed when required objects, policies, event triggers, privileges, or data invariants differ from the expected model. `supabase/migrations/003_budget_delete_semantics.sql` repairs the known `transactions.budget_id` foreign-key drift from `ON DELETE SET NULL` to the repository's intended `ON DELETE CASCADE`; this matches the Settings reset-data contract and must be tested against a disposable database first. Review all files against the intended Supabase project before applying them. Apply migrations through the Supabase SQL editor or the approved Supabase migration workflow; do not reset or run destructive SQL against production as a shortcut.

PostgreSQL schema-specific default privileges cannot revoke a grant inherited from a global default privilege. Migration 002 stops if a global table default grants `PUBLIC`, `anon`, or `authenticated`, because that grant affects every schema and requires a separately reviewed owner-level change. It revokes unsafe `public`-schema defaults for `postgres` when run with the necessary authority. If `supabase_admin` retains unsafe `public`-schema defaults and the migration role cannot alter them, migration 002 emits a notice rather than changing managed-role permissions or granting role membership. In that case, do not create FireFLeet application objects as `supabase_admin`; review the managed defaults separately with the Supabase project administrator or support. These defaults affect future objects created by that role, not the grants on existing FireFLeet tables.

Every user-owned table must retain RLS and policies that scope rows to `auth.uid()`.

### Migration recovery

Migration files are not evidence that a database change was applied. Record the live migration history before and after applying migrations 002 and 003. Run both only after disposable-database verification and a reviewed production snapshot. If a migration fails before commit, roll back the migration transaction; neither file deletes or rewrites existing rows. Migration 003 changes future budget deletion to intentional cascade behavior, so do not blindly reverse it after application—restore the prior foreign key only through an owner-reviewed forward change that matches the application version. If the application deployment must be reverted, restore the previous Vercel deployment first and keep database changes compatible; do not reverse database migrations as an application rollback shortcut.

## Deployment

Vercel is configured to run `npm install` and `next build`. Configure the three environment variables above in the Vercel Production environment, verify the build, and smoke-test the deployed URL before release. Production deployment is performed through the repository's established Vercel integration.

GitHub Actions runs lint, type checking, tests, and the production build on pushes and pull requests. Protect `main` and require this workflow before merging.

## Security & License

- Security disclosure guidelines: [SECURITY.md](./SECURITY.md)
- License: [MIT](./LICENSE)
