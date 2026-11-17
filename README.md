# Lappen

A shared grocery list for a household. No login: each list lives at a secret link.
See [PLAN.md](PLAN.md) for decisions, architecture and build phases.

## Develop

```bash
pnpm install
pnpm dev
```

Without `DATABASE_URL` the app uses a Postgres that runs inside the Node process (PGlite) and keeps
its files in `.data/`. Nothing to install. To use Neon instead, copy `.env.example` to `.env.local`,
add the connection string and run `pnpm db:migrate`.

| Command | What it does |
|---|---|
| `pnpm test` | Unit tests (matching, text parsing) |
| `pnpm e2e` | Browser tests with Playwright |
| `pnpm lint` / `pnpm typecheck` | Static checks |
| `pnpm deals:import Willys --dry-run` | Fetch this week's offers and report, storing nothing |
| `pnpm register:review Willys=offers.json` | Show how saved offers match the product register |
| `pnpm db:generate` | Create a SQL migration from `src/db/schema.ts` |
| `pnpm db:migrate` | Apply migrations to the database in `DATABASE_URL` |

## Layout

- `src/core/` — pure logic shared by app, server and scraper: text parsing, the product register, matching.
- `src/db/` — Drizzle schema and database client.
- `src/server/` — list sync and deals logic used by the API routes.
- `src/scraper/` — parsers for the stores' offer data; `scripts/import-deals.ts` runs them.
- `src/store/` — the list on the device: local copy, outbox, polling.
- `src/app/` — Next.js app.
- `drizzle/` — SQL migrations.
- `e2e/` — Playwright tests.
