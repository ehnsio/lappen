"use client";

import { useState } from "react";
import { CHAIN_STORES, type Deal, type StoreRef } from "@/core/types";
import { exploreDeals, type DealRow, type DealScope, type ForYouGroup } from "@/core/view";
import { dayName, type OfferWeek } from "@/core/weeks";
import { track } from "@/store/track";
import { CheckIcon, PlusIcon, SearchIcon } from "../icons";
import { Sheet } from "./Sheet";
import { StoreChips } from "./stores";
import type { ListController } from "./use-list";

/**
 * Where the offer views get their offers and what can be done with them.
 * A list provides one; so does the generic offers page, which has no list.
 */
export interface DealSource {
  /** Offers running now. */
  all: DealRow[];
  /** Offers grouped by what they concern on the list. Null when there is no list. */
  forYou: ForYouGroup[] | null;
  /** Offers that start next week, from the chains that have published them, and when that week begins. */
  next: { all: DealRow[]; forYou: ForYouGroup[] | null; from: string };
  /** "Mina butiker": the stores whose offers are shown. */
  stores: StoreRef[];
  setStore(store: StoreRef, on: boolean): void;
  /** Puts an offer's product on the list. Null when there is no list to put it on. */
  add: ((deal: Deal) => void) | null;
}

export const dealSource = (list: ListController): DealSource => ({
  all: list.view.deals.all,
  forYou: list.view.deals.forYou,
  next: { all: list.view.nextDeals.all, forYou: list.view.nextDeals.forYou, from: list.view.nextWeekFrom },
  stores: list.stores,
  setStore: list.setStore,
  add: list.addDeal,
});

/** The price-tag icon that stands for deals. */
export function TagIcon({ size = 15, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
      <circle cx="7.5" cy="7.5" r="1.2" />
    </svg>
  );
}

/** "ICA Kvantum Kungsholmen" → "ICA Kungsholmen": what tells one ICA from another, short enough for a row. */
export const shortStoreName = (name: string) =>
  name.replace(/\s+(Maxi|Kvantum|Supermarket|Nära|Stormarknad|To ?Go)(?=\s|$)/gi, "").replace(/\s+/g, " ").trim() || name;

/**
 * Where an offer is. For a chain followed as a whole that is the chain. For chains whose
 * stores each have their own offers it is the store: "ICA" alone does not say which ICA,
 * unless the offer is the same in every one of the list's ICA stores.
 */
export function whereIs(deal: Deal, stores: readonly StoreRef[], short = false): string {
  if (CHAIN_STORES.some((s) => s.id === deal.storeId)) return deal.chain;
  // The same offer in several of the list's stores. In all of that chain's it is simply the
  // chain's offer; in some, "2 Hemköp-butiker", and the offer's own sheet names them.
  if (deal.alsoIn?.length) {
    const count = deal.alsoIn.length + 1;
    return count >= stores.filter((s) => s.chain === deal.chain).length ? deal.chain : `${count} ${deal.chain}-butiker`;
  }
  const name = stores.find((s) => s.id === deal.storeId)?.name;
  return name ? (short ? shortStoreName(name) : name) : deal.chain;
}

/**
 * The small "Willys 2 för 89 kr +1" marker on a row. `stores` are the ones the list follows.
 * `next`: the offers start next week, and the marker says so in its own colour.
 */
export function DealBadge({ deals, stores, next = false }: { deals: Deal[]; stores: readonly StoreRef[]; next?: boolean }) {
  const [first, ...more] = deals;
  if (!first) return null;
  const describe = deals.map((d) => `${whereIs(d, stores)} ${d.offer}`).join(" · ");
  const what = next ? `Kampanj nästa vecka, från ${dayName(first.validFrom ?? first.validTo)}` : "Kampanj";
  return (
    <span
      title={`${what}: ${describe}`}
      className={`inline-flex h-[19px] items-center gap-[3px] rounded-md px-1.5 font-semibold whitespace-nowrap ${
        next ? "bg-accent-soft text-accent-ink" : "bg-[#FFF1D9] text-deal-ink"
      }`}
    >
      <span className="sr-only">{what}: </span>
      {next && (
        <span aria-hidden="true" className="font-bold">
          Nästa v.
        </span>
      )}
      <strong>{whereIs(first, stores, true)}</strong> {first.offer}
      {more.length > 0 && <span className="font-bold opacity-75"> +{more.length}</span>}
    </span>
  );
}

/** "22/11" from an ISO date. */
export const shortDate = (iso: string) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;

/** "Från mån 14/12", in the colour that marks next week's offers. */
export function NextWeekTag({ deal, className = "" }: { deal: Deal; className?: string }) {
  return (
    <span className={`rounded bg-accent-soft px-1 font-semibold text-accent-ink ${className}`}>
      från {dayName(deal.validFrom ?? deal.validTo)}
    </span>
  );
}

/** The product picture, straight from the store's image server. A neutral tile when there is none. */
export function DealImage({ deal, size }: { deal: { image?: string | null }; size: number }) {
  // Items carry a picture address that came from another device: only ever load a web address.
  const image = deal.image?.startsWith("https://") ? deal.image : null;
  return (
    <span
      className="flex flex-none items-center justify-center overflow-hidden rounded-lg bg-white text-[#C9C9C2]"
      style={{ width: size, height: size }}
    >
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote pictures we do not host or optimise
        <img
          src={image}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="size-full object-contain"
        />
      ) : (
        <TagIcon size={Math.round(size * 0.45)} />
      )}
    </span>
  );
}

const fullDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("sv-SE", { weekday: "short", day: "numeric", month: "numeric" });

/** Everything the store says about one offer. */
function DealDetail({
  row,
  source,
  center,
  onClose,
}: {
  row: DealRow;
  source: DealSource;
  center: boolean;
  onClose(): void;
}) {
  const add = source.add;
  const { deal } = row;
  const facts: [string, string][] = [];
  if (deal.comparePrice) facts.push(["Jämförpris", deal.comparePrice]);
  if (deal.regularPrice) facts.push(["Ordinarie pris", deal.regularPrice]);
  if (deal.limit) facts.push(["Begränsning", deal.limit]);
  facts.push(["Gäller", deal.validFrom ? `${fullDate(deal.validFrom)} – ${fullDate(deal.validTo)}` : `t.o.m. ${fullDate(deal.validTo)}`]);

  return (
    <Sheet label={`Kampanj: ${deal.title}`} onClose={onClose} center={center} className="max-h-[94dvh]">
      <div className={`flex flex-col gap-4 overflow-y-auto px-4 ${center ? "pt-5" : "pt-3"}`}>
        <div className="flex items-start gap-3.5">
          <span className="rounded-2xl border border-line p-1.5">
            <DealImage deal={deal} size={96} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-muted">
              {[deal.storeId, ...(deal.alsoIn ?? [])].map((id) => source.stores.find((s) => s.id === id)?.name ?? deal.chain).join(", ")}
              {deal.memberOnly && " · medlemspris"}
            </div>
            {row.next && <NextWeekTag deal={deal} className="mt-1 inline-block text-xs" />}
            <h2 className="font-display text-[22px] leading-tight font-bold tracking-[-0.02em]">{deal.title}</h2>
            <div className="text-sm text-muted">{[deal.brand, deal.volume].filter(Boolean).join(" · ")}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-[14px] bg-deal-bg px-3.5 py-3 text-deal-ink">
          <span className="font-display text-2xl font-bold tracking-[-0.02em]">{deal.offer}</span>
          {deal.save && <span className="text-sm font-semibold">{deal.save}</span>}
        </div>

        {deal.description && <p className="text-sm text-ink-2">{deal.description}</p>}
        {row.related.length > 0 && !row.inList && (
          <p className="text-sm text-muted">Ni har ”{row.related.join("”, ”")}” på listan.</p>
        )}

        <dl className="overflow-hidden rounded-[14px] border border-[#E9E9E4] text-sm">
          {facts.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 border-b border-[#F1F1ED] px-3.5 py-2.5 last:border-0">
              <dt className="text-muted">{label}</dt>
              <dd className="text-right font-semibold">{value}</dd>
            </div>
          ))}
        </dl>

        <div className="sheet-actions flex gap-2.5">
          <button
            onClick={onClose}
            className={`h-[52px] rounded-[14px] border border-line bg-paper px-4 font-semibold ${add || row.inList ? "flex-none" : "flex-1"}`}
          >
            Stäng
          </button>
          {row.inList ? (
            <span className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-[14px] bg-accent-soft font-semibold text-accent-ink">
              <CheckIcon size={16} strokeWidth={3} />I listan
            </span>
          ) : add ? (
            <button
              onClick={() => {
                add(deal);
                onClose();
              }}
              className="h-[52px] flex-1 rounded-[14px] bg-accent text-base font-semibold text-white hover:bg-[#36299F]"
            >
              Lägg till i listan
            </button>
          ) : null}
        </div>
      </div>
    </Sheet>
  );
}

function DealItem({
  row,
  source,
  compact,
  onOpen,
}: {
  row: DealRow;
  source: DealSource;
  compact: boolean;
  onOpen(row: DealRow): void;
}) {
  const add = source.add;
  const { deal } = row;
  const detail = [deal.brand, deal.volume].filter(Boolean).join(", ");
  return (
    <li
      className={
        compact
          ? "deal flex items-center gap-2.5 rounded-[10px] p-1.5"
          : "flex min-h-[56px] items-center gap-3 border-b border-[#F2F2EF] py-1.5 pr-2 pl-2.5 last:border-0"
      }
    >
      <button
        onClick={() => {
          track("view_opened", { view: "offer" });
          onOpen(row);
        }}
        aria-label={`Visa ${deal.title}, ${whereIs(deal, source.stores)} ${deal.offer}${
          row.next ? `, nästa vecka från ${dayName(deal.validFrom ?? deal.validTo)}` : ""
        }`}
        className={`flex min-w-0 flex-1 items-center text-left ${compact ? "gap-2.5" : "gap-3"}`}
      >
        <DealImage deal={deal} size={compact ? 36 : 44} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-semibold ${compact ? "text-[13px]" : "text-sm"}`}>
            {deal.title}
            {detail && <span className="font-normal text-muted"> · {detail}</span>}
          </span>
          <span className={`block truncate text-muted ${compact ? "text-[11px]" : "text-xs"}`}>
            {whereIs(deal, source.stores)} · <span className="font-bold text-deal-ink">{deal.offer}</span>
            {deal.memberOnly && " · medlem"} ·{" "}
            {row.next ? <NextWeekTag deal={deal} /> : `t.o.m. ${shortDate(deal.validTo)}`}
          </span>
        </span>
      </button>
      {row.inList ? (
        compact ? (
          <span
            role="img"
            aria-label="I listan"
            title="I listan"
            className="flex size-7 flex-none items-center justify-center rounded-lg bg-accent-soft text-accent"
          >
            <CheckIcon size={13} strokeWidth={3} />
          </span>
        ) : (
          <span className="flex-none pr-2 text-xs font-semibold text-accent">I listan</span>
        )
      ) : add ? (
        <button
          onClick={() => add(deal)}
          aria-label={`Lägg till ${deal.title}`}
          className={
            compact
              ? "hover-ghost flex size-7 flex-none items-center justify-center rounded-lg border border-line bg-paper"
              : "flex h-10 w-11 flex-none items-center justify-center rounded-xl bg-[#F0F0EC]"
          }
        >
          <PlusIcon size={compact ? 13 : 16} strokeWidth={2.6} />
        </button>
      ) : null}
    </li>
  );
}

// Next week's offer can read like this week's, word for word: its first day tells them apart.
const rowKey = (r: DealRow) => `${r.deal.storeId}|${r.deal.title}|${r.deal.brand}|${r.deal.offer}|${r.deal.validFrom}`;

/**
 * Every offer on one item, for the item editor: the same rows as when browsing
 * offers, and a tap opens the same sheet with everything the store says.
 */
export function DealLines({
  rows,
  source,
  compact,
  label,
  title = "På kampanj",
}: {
  rows: DealRow[];
  source: DealSource;
  compact: boolean;
  /** Classes for the section heading, so it matches the editor's other headings. */
  label: string;
  title?: string;
}) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const open = openKey ? rows.find((r) => rowKey(r) === openKey) : undefined;
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <span className={label}>{title}</span>
      <ul
        aria-label={title === "På kampanj" ? "Kampanjer på varan" : `Kampanjer på varan, ${title.toLowerCase()}`}
        className={compact ? "flex flex-col" : "overflow-hidden rounded-[14px] border border-[#E9E9E4]"}
      >
        {rows.map((row) => (
          <DealItem key={rowKey(row)} row={row} source={source} compact={compact} onOpen={(r) => setOpenKey(rowKey(r))} />
        ))}
      </ul>
      {open && <DealDetail row={open} source={source} center={compact} onClose={() => setOpenKey(null)} />}
    </div>
  );
}

/** "ICA, Coop och Hemköp". */
const listed = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} och ${names[names.length - 1]}`;

/**
 * Browsing offers: search, pick a department, or see what is on offer for this list.
 * "Nu" shows the offers running now, "Nästa vecka" those that start next week, once a chain
 * has published them. A search looks through both, and next week's say so.
 * `wide` lays the results out in columns for desktop.
 */
export function DealExplorer({ source, wide }: { source: DealSource; wide: boolean }) {
  const [query, setQuery] = useState("");
  const [week, setWeek] = useState<OfferWeek>("now");
  const hasNext = source.next.all.length > 0;
  // Next week's offers can be gone again: back to now when there are none.
  const showNext = week === "next" && hasNext;
  const searching = !!query.trim();
  const all = searching ? [...source.all, ...source.next.all] : showNext ? source.next.all : source.all;
  const forYou = showNext ? source.next.forYou : source.forYou;
  // Start with what concerns this list, if anything does.
  const [scope, setScope] = useState<DealScope>(() => (source.forYou && source.forYou.length > 0 ? "for-you" : "all"));
  const explorer = exploreDeals(all, scope, query, forYou);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const open = openKey ? [...source.all, ...source.next.all].find((r) => rowKey(r) === openKey) : undefined;
  // The chains of the chosen stores that have not published next week's offers yet.
  const published = new Set(source.next.all.map((r) => r.deal.chain));
  const notYet = [...new Set(source.stores.map((s) => s.chain))].filter((c) => !published.has(c));
  /** Groups whose every offer is shown, not only the best few. */
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  // A search looks through everything, so "for you" gives way to "all" while typing.
  const shownScope: DealScope = scope === "for-you" && (query.trim() || !forYou) ? "all" : scope;
  const panel = wide
    ? "rounded-[18px] border border-[#E8E8E4] bg-paper shadow-[0_1px_0_rgba(23,22,28,0.02),0_12px_32px_-20px_rgba(23,22,28,0.18)]"
    : "rounded-2xl bg-paper";

  return (
    <>
      {open && <DealDetail row={open} source={source} center={wide} onClose={() => setOpenKey(null)} />}
      <div className={`${panel} flex flex-col gap-2.5 p-3`}>
        <div className="add-field flex items-center gap-2 rounded-xl border-[1.5px] border-line bg-[#FBFBFA] px-3 transition-shadow">
          <SearchIcon size={17} className="flex-none text-muted" />
          <label htmlFor="deal-search" className="sr-only">
            Sök bland kampanjer
          </label>
          <input
            id="deal-search"
            type="search"
            value={query}
            onChange={(e) => {
              // That a search was begun; never what was searched for.
              if (!query && e.target.value) track("offers_searched");
              setQuery(e.target.value);
            }}
            placeholder="Sök, t.ex. kaffe eller Zoégas"
            autoComplete="off"
            // A search for part of a word must not be "corrected" into another word.
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="search"
            className={`min-w-0 flex-1 bg-transparent outline-none ${wide ? "py-[11px] text-[15px]" : "h-11 text-base"}`}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className={`font-semibold text-muted ${wide ? "text-[11px]" : "text-xs"}`}>Mina butiker</span>
          <StoreChips choice={source} compact={wide} />
        </div>
      </div>

      {source.stores.length > 0 && hasNext && (
        <div className="flex flex-col gap-1.5">
          <div
            role="radiogroup"
            aria-label="Vecka"
            className={`grid grid-cols-2 gap-[3px] bg-[#E9E9E4] p-[3px] ${wide ? "rounded-[10px]" : "rounded-xl"}`}
          >
            {(["now", "next"] as const).map((w) => {
              const on = w === (showNext ? "next" : "now");
              return (
                <button
                  key={w}
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    if (on) return;
                    setWeek(w);
                    track("offers_week_switched", { week: w });
                  }}
                  className={`flex items-center justify-center gap-1.5 px-1 font-semibold whitespace-nowrap ${
                    wide ? "h-[30px] rounded-lg text-[13px]" : "h-[38px] rounded-[10px] text-sm"
                  } ${on ? "bg-paper shadow-[0_1px_3px_rgba(23,22,28,0.16)]" : "text-ink-2"}`}
                >
                  {w === "now" ? (
                    "Nu"
                  ) : (
                    <>
                      Nästa vecka
                      <span className="text-xs font-medium text-accent-ink">från {dayName(source.next.from)}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
          {showNext && !searching && notYet.length > 0 && (
            <p className="px-1.5 text-xs text-muted">Nästa veckas kampanjer från {listed(notYet)} är inte ute än.</p>
          )}
        </div>
      )}

      {source.stores.length === 0 ? (
        <p className="px-1.5 text-muted">Välj minst en butik.</p>
      ) : all.length === 0 ? (
        <p className="px-1.5 text-muted">Inga kampanjer att visa just nu.</p>
      ) : (
        <>
          <div
            role="group"
            aria-label="Visa"
            className={wide ? "flex flex-wrap gap-1.5" : "-mx-2.5 flex gap-1.5 overflow-x-auto px-2.5 [scrollbar-width:none]"}
          >
            {explorer.counts.map((c) => {
              const on = c.scope === shownScope;
              return (
                <button
                  key={c.scope}
                  onClick={() => {
                    setScope(c.scope);
                    track("offers_scope", { scope: c.scope });
                  }}
                  aria-pressed={on}
                  className={`flex flex-none items-center gap-[5px] rounded-full border font-semibold ${
                    wide ? "h-7 px-2.5 text-[13px]" : "h-8 px-3 text-[13px]"
                  } ${on ? "border-ink bg-ink text-white" : "border-[#E2E2DC] bg-paper"}`}
                >
                  {c.label} <span className="font-medium opacity-70">{c.count}</span>
                </button>
              );
            })}
          </div>

          {explorer.groups.length === 0 ? (
            <p className="px-1.5 text-muted">
              {query.trim()
                ? `Inga kampanjer matchar ”${query.trim()}”.`
                : showNext
                  ? "Inget av det ni har på listan eller brukar köpa är på kampanj nästa vecka, än så länge."
                  : "Inget av det ni har på listan eller brukar köpa är på kampanj just nu."}
            </p>
          ) : (
            <div className={wide ? `${panel} px-1.5 pt-1.5 pb-2.5` : `${panel} overflow-clip shadow-[0_1px_0_rgba(23,22,28,0.03),0_10px_30px_-18px_rgba(23,22,28,0.2)]`}>
              <div className={wide ? "columns-[330px] gap-1.5 [column-rule:1px_solid_#F0F0EC]" : ""}>
                {explorer.groups.map((g) => {
                  const name = g.title;
                  const folded = g.limit !== undefined && g.rows.length > g.limit && !unfolded.has(name);
                  const rows = folded ? g.rows.slice(0, g.limit) : g.rows;
                  return (
                    <section key={name} aria-label={name} className={wide ? "px-1 pt-1 pb-2" : ""}>
                      {(
                        <div
                          className={
                            wide
                              ? "flex items-center gap-[7px] px-2 pt-2 pb-1"
                              : "sticky top-0 z-[2] flex items-center gap-[7px] bg-white/[0.94] px-3.5 pt-2.5 pb-1 backdrop-blur-sm"
                          }
                        >
                          {g.dot && <span className="size-[7px] rounded-xs" style={{ background: g.dot }} />}
                          <h3 className="text-[11px] font-bold tracking-[0.07em] text-ink-2 uppercase">{name}</h3>
                          <span className="text-[11px] text-faint tabular-nums">{g.rows.length}</span>
                        </div>
                      )}
                      <ul aria-label={name}>
                        {rows.map((row) => (
                          <DealItem
                            key={rowKey(row)}
                            row={row}
                            source={source}
                            compact={wide}
                            onOpen={(r) => setOpenKey(rowKey(r))}
                          />
                        ))}
                      </ul>
                      {folded && (
                        <button
                          onClick={() => setUnfolded(new Set([...unfolded, name]))}
                          aria-label={`Visa alla ${g.rows.length} kampanjer på ${name}`}
                          className={`w-full text-left font-semibold text-accent-ink ${wide ? "px-2 py-1.5 text-xs" : "h-11 px-3.5 text-[13px]"}`}
                        >
                          Visa alla {g.rows.length}
                        </button>
                      )}
                    </section>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
