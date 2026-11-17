"use client";

import { useState } from "react";
import { DEAL_CHAINS, type Deal } from "@/core/types";
import { exploreDeals, type DealRow, type DealScope } from "@/core/view";
import { CheckIcon, PlusIcon, SearchIcon } from "../icons";
import { Sheet } from "./Sheet";
import type { ListController } from "./use-list";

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

const describe = (deals: Deal[]) => deals.map((d) => `${d.chain} ${d.offer}`).join(" · ");

/** The small "Willys 2 för 89 kr +1" marker on a row. */
export function DealBadge({ deals }: { deals: Deal[] }) {
  const [first, ...more] = deals;
  if (!first) return null;
  return (
    <span
      title={`Kampanj: ${describe(deals)}`}
      className="inline-flex h-[19px] items-center gap-[3px] rounded-md bg-[#FFF1D9] px-1.5 font-semibold whitespace-nowrap text-deal-ink"
    >
      <span className="sr-only">Kampanj: </span>
      <strong>{first.chain}</strong> {first.offer}
      {more.length > 0 && <span className="font-bold opacity-75"> +{more.length}</span>}
    </span>
  );
}

/** Every offer on one item, for the item editor. */
export function DealLines({ deals, boxed }: { deals: Deal[]; boxed: boolean }) {
  if (deals.length === 0) return null;
  return (
    <div className={`flex flex-col gap-1 text-deal-ink ${boxed ? "rounded-[10px] bg-[#FFF6E6] px-2.5 py-2 text-xs" : "text-[13px]"}`}>
      <span className="font-bold">På kampanj</span>
      {deals.map((d, i) => (
        <span key={i} className="flex justify-between gap-2">
          <span className="min-w-0">
            <strong>{d.chain}</strong> · {d.title}
            {d.memberOnly && " (medlem)"}
          </span>
          <span className="font-bold whitespace-nowrap">{d.offer}</span>
        </span>
      ))}
    </div>
  );
}

/** "Mina butiker": which chains this list shows deals from. */
export function ChainPicker({ list, compact }: { list: ListController; compact: boolean }) {
  return (
    <div className={`flex flex-wrap ${compact ? "gap-1" : "gap-1.5"}`}>
      {DEAL_CHAINS.map((chain) => {
        const on = list.chains.includes(chain);
        return (
          <button
            key={chain}
            onClick={() => list.setChain(chain, !on)}
            aria-pressed={on}
            className={`rounded-full border font-semibold ${compact ? "h-[26px] px-[9px] text-xs" : "h-[34px] px-3 text-[13px]"} ${
              on ? "border-accent bg-accent-soft text-accent-ink" : "border-[#E2E2DC] bg-paper text-[#4A4A45]"
            }`}
          >
            <span aria-hidden="true" className={compact ? "mr-[3px]" : "mr-1"}>
              {on ? "✓" : "+"}
            </span>
            {chain}
          </button>
        );
      })}
    </div>
  );
}

/** "22/11" from an ISO date. */
const shortDate = (iso: string) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`;

/** The product picture, straight from the store's image server. A neutral tile when there is none. */
function DealImage({ deal, size }: { deal: Deal; size: number }) {
  return (
    <span
      className="flex flex-none items-center justify-center overflow-hidden rounded-lg bg-white text-[#C9C9C2]"
      style={{ width: size, height: size }}
    >
      {deal.image ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote pictures we do not host or optimise
        <img
          src={deal.image}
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
  list,
  center,
  onClose,
}: {
  row: DealRow;
  list: ListController;
  center: boolean;
  onClose(): void;
}) {
  const { deal } = row;
  const facts: [string, string][] = [];
  if (deal.comparePrice) facts.push(["Jämförpris", deal.comparePrice]);
  if (deal.regularPrice) facts.push(["Ordinarie pris", deal.regularPrice]);
  if (deal.limit) facts.push(["Begränsning", deal.limit]);
  facts.push(["Gäller", deal.validFrom ? `${fullDate(deal.validFrom)} – ${fullDate(deal.validTo)}` : `t.o.m. ${fullDate(deal.validTo)}`]);

  return (
    <Sheet label={`Kampanj: ${deal.title}`} onClose={onClose} center={center} className="max-h-[94dvh]">
      <div className={`flex flex-col gap-4 overflow-y-auto px-4 pb-5 ${center ? "pt-5" : "pt-3"}`}>
        <div className="flex items-start gap-3.5">
          <span className="rounded-2xl border border-line p-1.5">
            <DealImage deal={deal} size={96} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-muted">
              {deal.chain}
              {deal.memberOnly && " · medlemspris"}
            </div>
            <h2 className="font-display text-[22px] leading-tight font-bold tracking-[-0.02em]">{deal.title}</h2>
            <div className="text-sm text-muted">{[deal.brand, deal.volume].filter(Boolean).join(" · ")}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-[14px] bg-deal-bg px-3.5 py-3 text-deal-ink">
          <span className="font-display text-2xl font-bold tracking-[-0.02em]">{deal.offer}</span>
          {deal.save && <span className="text-sm font-semibold">{deal.save}</span>}
        </div>

        {deal.description && <p className="text-sm text-ink-2">{deal.description}</p>}

        <dl className="overflow-hidden rounded-[14px] border border-[#E9E9E4] text-sm">
          {facts.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 border-b border-[#F1F1ED] px-3.5 py-2.5 last:border-0">
              <dt className="text-muted">{label}</dt>
              <dd className="text-right font-semibold">{value}</dd>
            </div>
          ))}
        </dl>

        <div className="flex gap-2.5">
          <button onClick={onClose} className="h-[52px] flex-none rounded-[14px] border border-line bg-paper px-4 font-semibold">
            Stäng
          </button>
          {row.inList ? (
            <span className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-[14px] bg-accent-soft font-semibold text-accent-ink">
              <CheckIcon size={16} strokeWidth={3} />I listan
            </span>
          ) : (
            <button
              onClick={() => {
                list.addDeal(deal);
                onClose();
              }}
              className="h-[52px] flex-1 rounded-[14px] bg-accent text-base font-semibold text-white hover:bg-[#36299F]"
            >
              Lägg till i listan
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}

function DealItem({
  row,
  list,
  compact,
  onOpen,
}: {
  row: DealRow;
  list: ListController;
  compact: boolean;
  onOpen(row: DealRow): void;
}) {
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
        onClick={() => onOpen(row)}
        aria-label={`Visa ${deal.title}, ${deal.chain} ${deal.offer}`}
        className={`flex min-w-0 flex-1 items-center text-left ${compact ? "gap-2.5" : "gap-3"}`}
      >
        <DealImage deal={deal} size={compact ? 36 : 44} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-semibold ${compact ? "text-[13px]" : "text-sm"}`}>
            {deal.title}
            {detail && <span className="font-normal text-muted"> · {detail}</span>}
          </span>
          <span className={`block truncate text-muted ${compact ? "text-[11px]" : "text-xs"}`}>
            {deal.chain} · <span className="font-bold text-deal-ink">{deal.offer}</span>
            {deal.memberOnly && " · medlem"} · t.o.m. {shortDate(deal.validTo)}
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
      ) : (
        <button
          onClick={() => list.addDeal(deal)}
          aria-label={`Lägg till ${deal.title}`}
          className={
            compact
              ? "hover-ghost flex size-7 flex-none items-center justify-center rounded-lg border border-line bg-paper"
              : "flex h-10 w-11 flex-none items-center justify-center rounded-xl bg-[#F0F0EC]"
          }
        >
          <PlusIcon size={compact ? 13 : 16} strokeWidth={2.6} />
        </button>
      )}
    </li>
  );
}

const rowKey = (r: DealRow) => `${r.deal.chain}|${r.deal.title}|${r.deal.brand}|${r.deal.offer}`;

/** The short version beside the list on desktop: offers for this list, and a way in to all of them. */
export function DealSummary({ list, onExplore }: { list: ListController; onExplore(): void }) {
  const { relevant, all } = list.view.deals;
  const note = "px-1.5 py-2.5 text-[13px] text-muted";
  const shown = relevant.slice(0, 8);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const open = openKey ? all.find((r) => rowKey(r) === openKey) : undefined;
  return (
    <>
      {open && <DealDetail row={open} list={list} center onClose={() => setOpenKey(null)} />}
      {list.chains.length === 0 ? (
        <p className={note}>Välj minst en butik.</p>
      ) : all.length === 0 ? (
        <p className={note}>Inga kampanjer att visa just nu.</p>
      ) : relevant.length === 0 ? (
        <p className={note}>Inget av det ni har på listan eller brukar köpa är på kampanj den här veckan.</p>
      ) : (
        <ul aria-label="Kampanjer för er">
          {shown.map((row) => (
            <DealItem key={rowKey(row)} row={row} list={list} compact onOpen={(r) => setOpenKey(rowKey(r))} />
          ))}
        </ul>
      )}
      {all.length > 0 && (
        <button onClick={onExplore} className="hover-ghost w-full rounded-lg px-1.5 py-2 text-left text-xs font-semibold text-accent">
          Utforska alla {all.length} kampanjer
        </button>
      )}
    </>
  );
}

/**
 * Browsing this week's offers: search, pick a department, or see what is on
 * offer for this list. `wide` lays the results out in columns for desktop.
 */
export function DealExplorer({ list, wide }: { list: ListController; wide: boolean }) {
  const { all, relevant } = list.view.deals;
  const [query, setQuery] = useState("");
  // Start with what concerns this list, if anything does.
  const [scope, setScope] = useState<DealScope>(() => (relevant.length > 0 ? "for-you" : "all"));
  const explorer = exploreDeals(all, scope, query);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const open = openKey ? all.find((r) => rowKey(r) === openKey) : undefined;
  // A search looks through everything, so "for you" gives way to "all" while typing.
  const shownScope: DealScope = query.trim() && scope === "for-you" ? "all" : scope;
  const panel = wide
    ? "rounded-[18px] border border-[#E8E8E4] bg-paper shadow-[0_1px_0_rgba(23,22,28,0.02),0_12px_32px_-20px_rgba(23,22,28,0.18)]"
    : "rounded-2xl bg-paper";

  return (
    <>
      {open && <DealDetail row={open} list={list} center={wide} onClose={() => setOpenKey(null)} />}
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
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Sök, t.ex. kaffe eller Zoégas"
            autoComplete="off"
            enterKeyHint="search"
            className={`min-w-0 flex-1 bg-transparent outline-none ${wide ? "py-[11px] text-[15px]" : "h-11 text-base"}`}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className={`font-semibold text-muted ${wide ? "text-[11px]" : "text-xs"}`}>Mina butiker</span>
          <ChainPicker list={list} compact={wide} />
        </div>
      </div>

      {list.chains.length === 0 ? (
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
                  onClick={() => setScope(c.scope)}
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
                : "Inget av det ni har på listan eller brukar köpa är på kampanj den här veckan."}
            </p>
          ) : (
            <div className={wide ? `${panel} px-1.5 pt-1.5 pb-2.5` : `${panel} overflow-clip shadow-[0_1px_0_rgba(23,22,28,0.03),0_10px_30px_-18px_rgba(23,22,28,0.2)]`}>
              <div className={wide ? "columns-[330px] gap-1.5 [column-rule:1px_solid_#F0F0EC]" : ""}>
                {explorer.groups.map((g) => {
                  const name = g.department?.name ?? "För er";
                  return (
                    <section key={name} aria-label={name} className={wide ? "px-1 pt-1 pb-2" : ""}>
                      {g.department && (
                        <div
                          className={
                            wide
                              ? "flex items-center gap-[7px] px-2 pt-2 pb-1"
                              : "sticky top-0 z-[2] flex items-center gap-[7px] bg-white/[0.94] px-3.5 pt-2.5 pb-1 backdrop-blur-sm"
                          }
                        >
                          <span className="size-[7px] rounded-xs" style={{ background: g.department.dot }} />
                          <h3 className="text-[11px] font-bold tracking-[0.07em] text-ink-2 uppercase">{name}</h3>
                          <span className="text-[11px] text-faint tabular-nums">{g.rows.length}</span>
                        </div>
                      )}
                      <ul aria-label={name}>
                        {g.rows.map((row) => (
                          <DealItem
                            key={rowKey(row)}
                            row={row}
                            list={list}
                            compact={wide}
                            onOpen={(r) => setOpenKey(rowKey(r))}
                          />
                        ))}
                      </ul>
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
