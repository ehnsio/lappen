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

## Usage tracking

Lappen sends usage events to Amplitude, to learn which features are used and how. Everything goes
through `track()` in `src/store/track.ts`, and the `Events` type there is the full list of what is sent.

When you build or change a feature, keep the tracking in step with it:

- **A new feature gets an event**, or a new value on an existing one (a new sheet is one more `view` in
  `view_opened`), added to `Events` in the same change. Name events as the others are: `thing_done`,
  in English. A feature nobody can see being used cannot be improved from data.
- **When you remove or rename a feature, remove or rename its event** in `Events`, and say so in the
  commit: charts in Amplitude are built on these names.
- **Track where the person acts**, once per action: in the handler, not in an effect that can run
  again, and not on every keystroke.
- **Never send what people write or who they are.** No list links or slugs, no list, dish, item or
  person names, no search text, no store names or positions, no device ids from `src/store/device.ts`.
  A property is a choice from a fixed set, a count, or yes/no; type it that way, not as `string`,
  unless the values come from a fixed list in the code. A list is identified only by the hash that
  `track()` adds itself.
- **Only `track.ts` talks to Amplitude.** Do not import the SDK elsewhere, and do not turn on
  autocapture, session replay or remote configuration: they record page addresses and screen
  contents, and a list's address is its password.
- **Tracking must never be felt.** `track()` returns at once and failures are silent; do not await it
  or make a feature depend on it. It works offline: events wait on the device.
- If what is sent changes in kind, update the note on the first slide of the introduction
  (`src/components/list/Intro.tsx`), which tells people what is measured.

Nothing is sent without `NEXT_PUBLIC_AMPLITUDE_API_KEY`, nor from automated browsers, so tests and
your own visits to the live app are not counted. To see what would be sent, run `pnpm dev` with a
made-up key and watch the requests to `api.eu.amplitude.com` (their bodies are gzipped).
