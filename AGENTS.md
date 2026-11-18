<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->


## The live app

Lappen is deployed at https://lappen-tau.vercel.app. You may open it and use it to see how the
app behaves for real: in a browser (Playwright is the usual way), at a phone-sized viewport, since
that is how it is used.

- It shows what is deployed, not your working tree. To check a change you are making, run
  `pnpm dev` (or `pnpm e2e`) locally; use the live app to reproduce a report, or to compare before and after.
- It writes to the production database. Make a list of your own ("Ny lista") and work in that;
  never open, change or guess at anyone else's list link.
- Do not run the `pnpm e2e` suite against it (`E2E_BASE_URL`): the suite creates many lists and
  assumes a throwaway database.
- In a cloud session the host must be on the environment's network allowlist. If the request is
  refused by the proxy, say so instead of concluding that the app is down.
