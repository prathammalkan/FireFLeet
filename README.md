# FireFleet

[![CI](https://github.com/prathammalkan/FireFLeet/actions/workflows/ci.yml/badge.svg)](https://github.com/prathammalkan/FireFLeet/actions/workflows/ci.yml)
[![Live Production](https://img.shields.io/badge/Live-Vercel-000000?style=flat-square&logo=vercel)](https://fire-f-leet.vercel.app)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](./LICENSE)
[![Security Policy](https://img.shields.io/badge/Security-Policy-green.svg?style=flat-square)](./SECURITY.md)

> A Buckwheat-grade, offline-first daily safe-to-spend budget app for **Native Android (Kotlin + Jetpack Compose + Glance Widgets)** and **Next.js 16 Web PWA** backed by optional **Supabase PostgreSQL** cloud sync (`86` Jest tests across `11` suites + Android JUnit parity suite).

**Live Production:** https://fire-f-leet.vercel.app

## Motive & End-to-End Workflows

Traditional expense trackers force users through multi-field forms just to log a small cash or UPI spend, causing abandonment. **FireFleet** eliminates logging friction with an instant calculator-first daily safe-to-spend engine running identically across **Native Android** (`Kotlin` + `Jetpack Compose` + `SQLite WAL`) and **Web PWA** (`Next.js 16` + `IndexedDB`/`localVault`), syncing idempotently via `client_tx_id` to **Supabase PostgreSQL**.

### Core Use Cases & Procedures
1. **Zero-Friction Daily Capture:** Enter amounts directly on the arithmetic home keypad (`CalculatorHome` / Android Compose screen), see real-time safe-to-spend recalculation in minor units (`shared/firefleet-spec/math-vectors.json`), pick presets/custom tags, or undo within 5 seconds.
2. **Offline-First Cloud Sync (`syncQueue.ts` / `WorkManager`):** Actions persist locally first (Guest Mode or offline) and replay idempotently using `client_tx_id` when online; `pendingDeletes.ts` guards against deleted items reappearing.
3. **Flexible Budget Lifecycle:** Modify active budget amounts or cycle end dates without losing transaction logs, switch between **Even Spread** and **Carry Tomorrow**, or close a period early.
4. **Hardened Data & Migration Governance:** `supabase/migrations/001`–`004` enforce `auth.uid()` RLS, fail-closed privilege checks, `ON DELETE CASCADE` cleanup, and DPDP account deletion (`/api/account/delete`).

## Buckwheat-Parity & Android Features

* **Calculator-First Daily Engine:** Arithmetic keypad (`+`, `-`, `×`, `÷`) right on the home screen with live daily safe-to-spend impact preview, integer minor-unit math (`shared/firefleet-spec/math-vectors.json`), and zero-login offline Guest Mode.
* **Smart Tags, Presets & Refunds:** Most-used tags sorted first, custom emoji/color tags, 1-tap quick presets, tap-to-edit transactions, 5-second undo delete, and dedicated **Refund / Credit** entries.
* **Period Lifecycle & Rest Carry-Over:** Mid-cycle budget & end-date editing without wiping history, choice of **Even Spread** vs. **Carry Tomorrow** distribution strategies, **Finish Budget Early** summary, and leftover rest carry-over.
* **Native Android Easy Access (`com.nisflow.firefleet`):** Material You dynamic colors (`Ember Dark`, `AMOLED`, `Light`, `Material You`), resizable **Jetpack Glance Home Screen Widgets** (with transparent wallpaper option), **Quick Settings Tile**, **Launcher App Shortcuts**, **Biometric App Lock (`BiometricPrompt`)**, and Android Recents privacy mask (`FLAG_SECURE`).
* **Portability & Multi-Tenant Security:** Formula-safe CSV export/import, full JSON backup/restore, `auth.uid()` RLS across `budgets`, `transactions`, and `categories`, offline sync outbox with `client_tx_id` idempotency, and DPDP self-service account deletion.

| Layer | Technology |
| :--- | :--- |
| Native Android App | Kotlin 2.3.20 · Jetpack Compose (BOM 2026.03.01) · Material You · Glance Widgets · SQLite WAL · WorkManager · BiometricPrompt |
| Web / PWA | Next.js 16 · React 19 · TypeScript 5 · Zustand · Tailwind CSS v4 · Recharts |
| Cloud Sync & Auth | Supabase PostgreSQL (RLS + Migrations `001`–`004`) |
| Verification | Jest (`86` tests / `11` suites) · Android JUnit (`4` parity vectors) · R8 Release Bundle · GitHub Actions CI |

## Local development

### Web / PWA (Node.js 24.x)

```bash
npm ci
npm run dev
```

No account or Supabase project is required to try the app. Start it and choose **Guest Mode** to keep your budget on this device.

To enable optional cloud sync, copy `.env.example` to `.env.local` before starting the dev server and fill in:

- `NEXT_PUBLIC_SUPABASE_URL` — the intended Supabase project URL.
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — the browser-safe Supabase publishable/anon key. Never use a service-role key here.
- `NEXT_PUBLIC_APP_URL` — your app's auth redirect origin; the template uses `http://localhost:3000` for local development.

Restart the dev server after changing the file. Keep `.env.local` out of Git.

Run the web verification checks:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

### Native Android (`android/`, JDK 17/21, Android SDK)

```bash
cd android
./gradlew testDebugUnitTest assembleDebug bundleRelease
```

Outputs:
- Debug APK: `android/app/build/outputs/apk/debug/app-debug.apk`
- Play-ready R8-minified AAB: `android/app/build/outputs/bundle/release/app-release.aab`

## Database migrations

`supabase/migrations/001_initial_schema.sql` defines the base `budgets`, `transactions`, and `categories` tables, constraints, indexes, triggers, and RLS policies. `supabase/migrations/002_security_remediation.sql` hardens existing databases fail-closed. `supabase/migrations/003_budget_delete_semantics.sql` repairs `transactions.budget_id` cascade semantics. `supabase/migrations/004_buckwheat_parity_schema.sql` adds budget lifecycle columns (`status`, `finished_at`, `distribution_strategy`, `carryover_cents`, `auto_add_rest`), `transactions` refund & offline idempotency (`entry_type`, `client_tx_id`), and `categories` smart-tag sorting fields (`slug`, `usage_count`, `last_used_at`, `is_archived`) with expanded currency support. Review and test all migrations against a disposable database before applying to production.

## Security & License

- Security disclosure guidelines: [SECURITY.md](./SECURITY.md)
- License: [MIT](./LICENSE)
