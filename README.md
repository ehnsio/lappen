# Lappen

A shared grocery list for a household. No login: each list lives at a secret link.
See [PLAN.md](PLAN.md) for decisions, architecture and build phases.

## Develop

```bash
pnpm install
cp .env.example .env.local   # add the Neon connection string
pnpm dev
```

| Command | What it does |
|---|---|
| `pnpm test` | Unit tests (matching, text parsing) |
| `pnpm e2e` | Browser tests with Playwright |
| `pnpm lint` / `pnpm typecheck` | Static checks |
| `pnpm db:generate` | Create a SQL migration from `src/db/schema.ts` |
| `pnpm db:migrate` | Apply migrations to the database in `DATABASE_URL` |

## Layout

- `src/core/` — pure logic shared by app, server and scraper: text parsing, the product register, matching.
- `src/db/` — Drizzle schema and database client.
- `src/app/` — Next.js app.
- `drizzle/` — SQL migrations.
- `e2e/` — Playwright tests.
