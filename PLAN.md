# Lappen – build plan

Shared grocery list for a household. Design source: the "Lappen – delad handlingslista" canvas
(desktop list, mobile list, swipe, item sheet, add sheet, new dish, filter, deals).

## Decisions

| Area | Choice |
|---|---|
| Audience | Public, non-commercial to start. No accounts. |
| Access | One unguessable URL per list (`/l/<slug>`, 22 random chars). Anyone with the link can edit. |
| Identity | Display name asked on first visit, stored on the device only. Used for "Sambon 17:42". |
| Platform | One responsive web app, installable PWA. No native app. |
| Framework | Next.js (App Router) + React + TypeScript, hosted on Vercel Hobby. |
| UI | Tailwind, hand-built components ported from the canvas. Inter / Inter Tight, indigo `#4537C8`. `vaul` for bottom sheets, Radix only for menus. Swipe rows with pointer events, as in the prototype. |
| Database | Neon Postgres (free tier), Drizzle ORM, SQL migrations in the repo. |
| Live sync | Smart polling: every ~4 s while visible, back off to ~20 s when nothing changes, pause when hidden, immediate on focus / reconnect / own write. |
| Offline | Full. List cached in IndexedDB; every change goes through an outbox and syncs when online. |
| Nightly clear | Lazy: first open after 04:00 Europe/Stockholm clears items bought before that. Pinned items stay, unchecked. No cron. |
| Matching | Curated product register (a few hundred Swedish groceries, synonyms) + fuzzy match, running in the browser. Unknown text asks "Var i butiken finns …?" and the answer is remembered per list. |
| Unmatched log | Every text or offer title that could not be placed is stored centrally with counts and the department users picked, for batch review into the register. |
| Deals | Weekly scrape, replacing last week's: no history is kept. A list follows up to five stores ("Mina butiker"). Willys, Willys Hemma and Hemköp are followed as whole chains, one store standing in for each: measured on six stores per chain, stores of the same kind differ by about one offer a week, while Willys Hemma has mostly other offers than the large Willys stores. Every ICA store sets its own offers, so all of them (about 1,300) are read, and a list picks its own by name or "nära mig". Coop works like ICA: its roughly 700 stores have their own offers and each store's page is read. Lidl has the same offers in every store (every product is listed for all its regions at one price), so it is one more whole chain, read from its weekly offer pages. |
| Scraper host | GitHub Actions cron, Playwright where a site needs it, writes to Neon. |
| Prices | Lappen knows offers, not shelf prices, so an offer on a small pack can look good while the big pack costs less every day. A household can note what it usually pays for a thing, per kilo, litre or piece ("Vårt pris"): kept in the list under the words the household writes, like a learned department. Offers on the thing that are no cheaper are folded away; those that cannot be compared stay. The price is typed, or picked from what Willys' or Hemköp's own search answers when a person asks: nothing is read in advance, and no catalogue of products is kept or matched. ICA's shop refuses requests that do not come from a person's browser, and Coop's needs the key of Coop's own app, so for those stores Lappen links to the store's own search and the price is typed. A price says which store it is in, and while no offer beats it the item's row says that price and store. What offers cost per kilo or litre is shown to those who switch it on, per device. |
| v1 extras | Several lists per device, "Brukar köpa" from real purchase history, reorder departments. Swedish only. |
| Tests | Vitest on matching, text parsing, sync merge, scraper parsers. A few Playwright flows. CI on GitHub Actions. |

## Architecture

```
Browser (PWA)
  Zustand store  <->  IndexedDB (Dexie): items, tags, outbox, my lists, device name, filters
  register.ts + match()  (bundled, works offline)
        |
        |  POST /api/l/[slug]/sync   { ops[], since }
        v
Next.js route handlers (Vercel)  ->  Drizzle  ->  Neon Postgres
                                                     ^
GitHub Actions (weekly)  scrapers -> match() -> deals + unmatched
```

- `src/core/` holds pure TypeScript shared by app, server and scraper: `parseText` ("mjölk!" → Behövs nu),
  `match`, the register, department list, op types and the op reducer.
- The same reducer applies ops optimistically on the client and authoritatively on the server.

## As built: differences from this plan

- **One JSON document per list** instead of rows per item. Every change is an op; the server applies ops
  in order under a row lock and bumps a version. Devices keep the last confirmed document plus an outbox
  and re-apply the outbox on top. Far less code than per-row revisions, and lists are small.
- **localStorage instead of IndexedDB** for the device copy: synchronous and small enough.
- **PGlite for local development and tests**, so nothing depends on Neon being set up.
- **Deals come from a JSON endpoint**, not from scraping HTML, so no headless browser is needed.
  Willys and Hemköp are both scheduled; see the note on Hemköp's terms in `.github/workflows/deals.yml`.

## Data model (original plan, superseded for lists)

- `lists` — id, slug, name, cat_order (jsonb), chains (jsonb), version (bigint), cleared_on (date), created_at
- `items` — id (client UUID), list_id, text, prio (1–3), cat (manual override, nullable), pinned, tag_ids (uuid[]),
  bought_at, bought_by, rev, deleted_at
- `tags` — id, list_id, name, when_text, style, rev, deleted_at (dishes and gatherings)
- `learned` — list_id, norm_text, cat
- `purchases` — list_id, norm_text, display_text, count, last_bought_at ("Brukar köpa")
- `deals` — chain, product_key (nullable), title, offer, valid_from, valid_to, scraped_at
- `unmatched` — norm_text, sample_text, source (`item` | `offer`), count, picked_cats (jsonb), first_seen, last_seen

Device-only (never synced): display name, list of opened lists, filters (focus, hidden dishes, priority toggles,
only deals / only now).

## Sync protocol

1. Every user action becomes an op (`addItem`, `setBought`, `setText`, `setPrio`, `setCat`, `togglePin`,
   `toggleItemTag`, `removeItem`, `addTag`, `removeTag`, `setChains`, `setCatOrder`), applied locally at once
   and appended to the outbox.
2. `POST /sync` sends pending ops plus the last seen `rev`. The server applies them in order in one
   transaction, bumps `lists.version`, stamps changed rows with it, and returns all rows with `rev > since`
   (tombstones included).
3. Conflicts: last write wins per item field. Ops are idempotent by op id, so retries are safe.
4. Polling calls the same endpoint with an empty op list.

## Phases

1. **Scaffold** — Next.js, Tailwind tokens from the canvas, Drizzle + Neon, Vitest, Playwright, CI, Vercel project.
2. **Core logic** — port `parseText`, `match`, departments from the prototype into `src/core` with tests;
   grow the register to a few hundred products.
3. **List UI, local only** — mobile and desktop list, add sheet, item sheet, swipe to buy / edit / delete,
   undo toasts, priorities, pin. Runs on the local store, no server yet.
4. **Backend and sync** — schema, create-list flow, sync endpoint, outbox, polling, name prompt, share link,
   "my lists" start page.
5. **Dishes, filters, history** — dishes and gatherings, filter sheet, focus cards, mark all, nightly clear,
   reorder departments, purchase history driving "Brukar köpa", unmatched logging.
6. **PWA** — manifest, icons, service worker (Serwist) for the app shell, offline E2E test.
7. **Deals** — spike on Willys and Hemköp offer pages, scrapers with fixture tests, weekly workflow,
   Kampanjer tab, deal badges in the list, chain picker.
8. **Hardening** — per-IP rate limits and list size caps, short privacy note, register review script
   (`pnpm register:review` exports the unmatched table for batch evaluation).

## Risks and open points

- **Scraping** is unverified. I have not checked what Willys and Hemköp expose or their terms; phase 7 starts
  with a spike, and the feature is built so the list works without it.
- **Vercel Hobby is non-commercial.** Moving to a paid plan or Cloudflare is needed if Lappen makes money.
- **Polling vs Neon free compute.** Active lists keep the database awake. Fine for a start; with many
  concurrent users the free allowance runs out and we either pay or add a push channel.
- **Secret links** mean no recovery if a link is lost and no way to remove someone who has it. A "new link"
  action can be added later.
- **iOS** keeps separate storage for Safari and the installed app, so "my lists" does not carry over between
  them, and shared links open in Safari.
- **Needed from you:** a GitHub repo, a Vercel project and a Neon project (connection string in `.env.local`).
