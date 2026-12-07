# Lappen

A shared grocery list for a household. No login: each list lives at a secret link.
See [PLAN.md](PLAN.md) for decisions, architecture and build phases.

## Live

The app is deployed at **https://lappen-tau.vercel.app** (Vercel, with the Neon database).
Lists made there are real: make your own with "Ny lista" when trying things out.

## Develop

```bash
pnpm install
pnpm dev
```

`pnpm dev` uses a Postgres that runs inside the Node process (PGlite) and keeps its files in
`.data/`, so development and tests never touch the real database. Nothing to install.

Production uses Neon. `neon link` (or `neon deploy`) pulls `DATABASE_URL` into `.env.local`;
`pnpm db:migrate` applies the schema, and `pnpm deals:import` writes there. A local
`.env.development.local` with `LAPPEN_PGLITE=local` is what keeps `pnpm dev` on the local database.

| Command | What it does |
|---|---|
| `pnpm test` | Unit tests (matching, text parsing) |
| `pnpm e2e` | Browser tests with Playwright, against a local server with a throwaway database |
| `pnpm lint` / `pnpm typecheck` | Static checks |
| `pnpm deals:import Willys --dry-run` | Fetch this week's offers, and next week's where the chain has published them, and report, storing nothing |
| `pnpm deals:import ICA --limit=5 --local` | (`Coop` works the same way.) Read ICA stores' own offers pages with a browser (`pnpm exec playwright install chromium` once). Without `--limit` it reads all of them, about two hours |
| `pnpm register:review Willys=offers.json` | Show how saved offers match the product register |
| `pnpm db:generate` | Create a SQL migration from `src/db/schema.ts` |
| `pnpm db:migrate` | Apply migrations to the database in `DATABASE_URL`. Production gets them by itself when they reach `main` (the Migrate database workflow) |

## Layout

- `src/core/` — pure logic shared by app, server and scraper: text parsing, the product register, matching.
- `src/db/` — Drizzle schema and database client.
- `src/server/` — list sync and deals logic used by the API routes.
- `src/scraper/` — parsers for the stores' offer data; `scripts/import-deals.ts` runs them.
- `src/store/` — the list on the device: local copy, outbox, polling.
- `src/app/` — Next.js app.
- `drizzle/` — SQL migrations.
- `e2e/` — Playwright tests.
