"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import type { ItemView } from "@/core/view";
import { askForChooser, dismissHint, useOpenHints, useShowUnitPrice } from "@/store/device";
import { PRIORITIES, tagStyle } from "@/core/types";
import { track } from "@/store/track";
import { CheckIcon, ChecklistIcon, ChevronDownIcon, FilterIcon, NowBadge, PencilIcon, PlusIcon, TrashIcon } from "../icons";
import { DealBadge, DealCount, DealExplorer, DealImage, dealSource, TagIcon } from "./deals";
import { Hint } from "./Hint";
import { ListMenu, type DialogKind } from "./dialogs";
import {
  ItemEditor,
  ItemName,
  LiveLine,
  OfflineNote,
  PendingQuestion,
  PrioMark,
  Ring,
  summary,
  UndoBar,
} from "./parts";
import { KnownPriceBadge } from "./prices";
import { Sheet } from "./Sheet";
import { Switch } from "./Switch";
import { TagDots, TagForm, tagMeta } from "./tags";
import { boughtLabel, type ListController } from "./use-list";

/** How far a row slides left to show Ändra and Ta bort. */
const REVEAL = -136;
const BUY_AT = 90;
const REVEAL_AT = -70;
const MAX_DRAG = 230;

interface Gesture {
  x0: number;
  y0: number;
  base: number;
  moving: boolean;
}

function SwipeRow({
  view,
  list,
  unitPrice,
  revealed,
  onReveal,
  onOpen,
}: {
  view: ItemView;
  list: ListController;
  /** This device wants offers said per kilo or litre. */
  unitPrice: boolean;
  revealed: boolean;
  onReveal(id: string | null): void;
  onOpen(): void;
}) {
  const { item, placement } = view;
  const done = !!item.bought;
  const [drag, setDrag] = useState<number | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const dx = drag ?? (revealed ? REVEAL : 0);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (!revealed) onReveal(null);
    gesture.current = { x0: e.clientX, y0: e.clientY, base: revealed ? REVEAL : 0, moving: false };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g) return;
    const mx = e.clientX - g.x0;
    const my = e.clientY - g.y0;
    if (!g.moving) {
      if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my)) {
        g.moving = true;
        // From here on the row owns the gesture, so the buttons inside it do not click.
        e.currentTarget.setPointerCapture(e.pointerId);
      } else if (Math.abs(my) > 8) {
        gesture.current = null;
        return;
      } else return;
    }
    setDrag(Math.max(-MAX_DRAG, Math.min(MAX_DRAG, g.base + mx)));
  };
  const up = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g?.moving) return;
    dismissHint("swipe");
    const v = drag ?? 0;
    setDrag(null);
    if (v > BUY_AT) {
      onReveal(null);
      list.toggleBought(item.id, "swipe");
    } else onReveal(v < REVEAL_AT ? item.id : null);
  };

  return (
    <li className="relative overflow-hidden">
      {dx > 0 && (
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center gap-2 pl-[18px] text-sm font-semibold text-white"
          style={{ background: dx > BUY_AT ? "var(--color-accent)" : "#8C82DE" }}
        >
          <CheckIcon size={18} strokeWidth={3} />
          {done ? "Ångra" : "Köpt"}
        </div>
      )}
      {dx < 0 && (
        <div className="absolute inset-y-0 right-0 flex">
          <button onClick={onOpen} className="w-[68px] bg-ink-2 text-xs font-semibold text-white">
            Ändra
          </button>
          <button onClick={() => list.remove(item.id)} className="w-[68px] bg-[#B42318] text-xs font-semibold text-white">
            Ta bort
          </button>
        </div>
      )}
      <div
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        className="relative flex min-h-[46px] touch-pan-y items-center bg-paper pl-1 select-none"
        style={{
          transform: `translateX(${dx}px)`,
          transition: drag === null ? "transform 240ms cubic-bezier(.2,.8,.2,1)" : "none",
        }}
      >
        <button
          onClick={() => list.toggleBought(item.id)}
          aria-label={`${done ? "Ångra avbockning av" : "Bocka av"} ${item.text}`}
          aria-pressed={done}
          className="flex h-[46px] w-11 flex-none items-center justify-center"
        >
          <Ring view={view} size={20} />
        </button>
        <button
          onClick={onOpen}
          className="flex h-[46px] min-w-0 flex-1 items-center gap-2 border-b border-[#F2F2EF] pr-0.5 text-left"
        >
          {item.product?.image && (
            // The product picked from the offers: the picture says which one, at a glance.
            <span className={`flex-none rounded-lg border border-[#ECECE7] ${done ? "opacity-50" : ""}`}>
              <DealImage deal={item.product} size={32} />
            </span>
          )}
          <ItemName view={view} className="text-[15px]" />
          <span className="flex flex-none items-center gap-[5px] text-[11px]">
            {item.bought && (
              <span className="whitespace-nowrap text-faint">
                {boughtLabel(item.bought, list.myName)}
              </span>
            )}
            {/* Where the thing is cheapest this week: an offer, or the household's own price when none beats it. */}
            {!done && view.price && view.holds ? (
              <>
                <KnownPriceBadge price={view.price} />
                <DealCount deals={view.deals} stores={list.stores} />
              </>
            ) : (
              !done && <DealBadge deals={view.deals} stores={list.stores} unitPrice={unitPrice || !!view.price} />
            )}
            {view.tags.length > 0 && !done && <TagDots tags={view.tags} />}
            {placement.unsure && !done && (
              <span className="font-semibold whitespace-nowrap text-accent">Välj avdelning</span>
            )}
          </span>
        </button>
        <button
          onClick={onOpen}
          aria-label={`Ändra ${item.text}`}
          className="flex h-[46px] w-[38px] flex-none items-center justify-center border-b border-[#F2F2EF] text-[#A9A8AE]"
        >
          <PencilIcon size={15} />
        </button>
      </div>
    </li>
  );
}

/** Keeps the keyboard up: a tap on a button must not take focus from the field being typed in. */
const keepFocus = (e: MouseEvent) => e.preventDefault();

function AddSheet({ list, onClose, onNewTag }: { list: ListController; onClose(): void; onNewTag(): void }) {
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const add = (raw: string, via: "typed" | "suggestion" = "typed") => {
    list.add(raw, via);
    input.current?.focus();
  };
  // The keyboard leaves room for a few lines only, and the newest confirmation is the first of them.
  const newest = list.added[0];
  useEffect(() => {
    if (results.current) results.current.scrollTop = 0;
  }, [newest?.seq]);

  return (
    <Sheet label="Lägg till vara" onClose={onClose} initialFocus={input} className="h-[90dvh]">
      <div className="flex flex-col gap-3 px-4 pt-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-[22px] font-bold tracking-[-0.02em]">Lägg till</h2>
          <button onClick={onClose} className="h-9 rounded-full bg-accent-soft px-3.5 font-semibold text-accent-ink">
            Klar
          </button>
        </div>
        <div className="flex h-[54px] items-center gap-2 rounded-[16px] border-[1.5px] border-accent pr-[6px] pl-3.5 shadow-[0_0_0_3px_rgba(69,55,200,0.14)]">
          <label htmlFor="add-mobile" className="sr-only">
            Sök eller skriv vara
          </label>
          <input
            id="add-mobile"
            ref={input}
            value={list.query}
            onChange={(e) => list.setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add(list.query);
              }
            }}
            placeholder="Skriv en vara, t.ex. mjölk"
            autoComplete="off"
            // The key that adds must not read "Klar": that is the button that closes the sheet.
            enterKeyHint="send"
            className="min-w-0 flex-1 bg-transparent text-base outline-none"
          />
          <button
            onMouseDown={keepFocus}
            onClick={() => add(list.query)}
            // Not `disabled`: a tap on a disabled button would still take the keyboard down.
            aria-disabled={!list.canAdd}
            className={`flex h-[40px] flex-none items-center gap-1.5 rounded-[11px] pr-3.5 pl-2.5 text-[15px] font-semibold transition-colors ${
              list.canAdd
                ? "bg-accent text-white shadow-[0_4px_10px_-4px_rgba(69,55,200,0.7)] active:bg-accent-ink"
                : "bg-[#ECEBF3] text-[#9A99A6]"
            }`}
          >
            <PlusIcon size={16} strokeWidth={2.8} />
            Lägg till
            <kbd aria-hidden="true" className="hidden font-sans text-[13px] font-medium opacity-70 [@media(hover:hover)]:inline">
              ↵
            </kbd>
          </button>
        </div>

        <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]">
          <span className="mr-0.5 flex-none text-[13px] text-muted">Läggs i</span>
          <button
            onMouseDown={keepFocus}
            onClick={() => list.setTarget(null)}
            aria-pressed={!list.target}
            className={`h-[34px] flex-none rounded-full border px-3 text-[13px] font-semibold ${
              list.target ? "border-[#E2E2DC] bg-paper" : "border-ink bg-ink text-white"
            }`}
          >
            Bara listan
          </button>
          {list.state.tags.map((t) => {
            const on = list.target?.id === t.id;
            const style = tagStyle(t);
            return (
              <button
                key={t.id}
                onMouseDown={keepFocus}
                onClick={() => list.setTarget(t.id)}
                aria-pressed={on}
                className="h-[34px] flex-none rounded-full border px-3 text-[13px] font-semibold"
                style={on ? { background: style.bg, color: style.fg, borderColor: style.fg } : { background: "#FFFFFF", borderColor: "#E2E2DC" }}
              >
                {t.name}
              </button>
            );
          })}
          <button
            onClick={onNewTag}
            className="h-[34px] flex-none rounded-full border border-dashed border-[#B9B9B2] px-3 text-[13px] font-medium text-ink-2"
          >
            + Ny rätt
          </button>
        </div>

        {list.pending && <PendingQuestion pending={list.pending} onPick={list.resolvePending} />}

        {list.live && (
          <div className="flex flex-wrap items-center gap-1.5 text-[13px] text-[#4A4A45]">
            <LiveLine live={list.live} parens />
          </div>
        )}
      </div>
      <div ref={results} className="mt-3 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-6 *:flex-none">
        {/* Said aloud for those who do not see the list below grow. */}
        <p role="status" className="sr-only">
          {newest && (newest.already ? `${newest.text} finns redan i listan` : `${newest.text} tillagd i ${newest.where}`)}
        </p>
        {list.added.length > 0 && (
          <section aria-label="Tillagt nu" className="flex flex-col gap-1.5">
            <h3 className={sectionLabel}>
              Tillagt nu <span className="font-medium text-faint">{list.added.length}</span>
            </h3>
            <ul className="overflow-hidden rounded-[14px] border border-[#DCD8F7] bg-[#F7F6FE]">
              {list.added.map((a) => (
                <li
                  key={`${a.id}:${a.seq}`}
                  className="added-row flex min-h-[44px] items-center gap-2.5 border-b border-[#E7E4FA] pr-1 pl-3 last:border-0"
                >
                  <span className="flex size-[22px] flex-none items-center justify-center rounded-full bg-accent text-white">
                    <CheckIcon size={11} />
                  </span>
                  <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
                    <span className="flex min-w-0 items-center gap-1.5 text-[15px] font-semibold">
                      <PrioMark prio={a.prio} label />
                      <span className="truncate">{a.text}</span>
                    </span>
                    <span className="flex-none text-xs text-muted">{a.already ? "Finns redan i listan" : a.where}</span>
                  </span>
                  {!a.already && (
                    <button
                      onMouseDown={keepFocus}
                      onClick={() => list.undoAdded(a.id)}
                      aria-label={`Ångra ${a.text}`}
                      className="h-11 flex-none px-2.5 text-[13px] font-semibold text-accent-ink"
                    >
                      Ångra
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {list.added.length === 0 && !list.live?.now && (
          <div className="flex items-center gap-2 rounded-[10px] bg-[#FDF1EF] px-2.5 py-[7px] text-[13px] text-ink-2">
            <NowBadge size={18} />
            <span>
              <strong>Tips:</strong> lägg till ett <strong className="text-now-ink">!</strong> för att markera som
              extra viktig, t.ex. ”mjölk!”. Den hamnar överst som Behövs nu.
            </span>
          </div>
        )}
        <div className="flex flex-col gap-2">
          <h3 className={sectionLabel}>{list.query.trim() ? "Förslag" : "Brukar köpa"}</h3>
          {list.suggestions.length === 0 ? (
            <p className="text-[13px] text-muted">
              {list.query.trim() ? "Inget ni har lagt till förut matchar." : "Det ni ofta lägger till dyker upp här."}
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {list.suggestions.map((s) => (
                <button
                  key={s.text}
                  onMouseDown={keepFocus}
                  onClick={() => add(s.text, "suggestion")}
                  aria-pressed={s.inList}
                  className={`flex min-h-[66px] flex-col items-start gap-[5px] rounded-[14px] border px-3 py-2.5 text-left ${
                    s.inList ? "border-accent bg-accent-soft" : "border-[#E7E7E2] bg-paper"
                  }`}
                >
                  <span className="flex w-full items-center justify-between gap-1.5 text-sm font-semibold">
                    {s.text}
                    <span
                      className={`flex size-[22px] flex-none items-center justify-center rounded-full ${
                        s.inList ? "bg-accent text-white" : "bg-[#F1F1ED] text-[#3A3A36]"
                      }`}
                    >
                      {s.inList ? <CheckIcon size={11} /> : <PlusIcon size={12} />}
                    </span>
                  </span>
                  <span className="text-xs text-muted">{s.count === 1 ? "Tillagd 1 gång" : `Tillagd ${s.count} ggr`}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}

const sectionLabel = "text-xs font-bold tracking-[0.06em] text-ink-2 uppercase";
const chip = "flex h-8 flex-none items-center gap-[5px] rounded-full border px-3 text-[13px] font-semibold";
const iconButton =
  "flex size-10 flex-none items-center justify-center rounded-xl bg-paper shadow-[0_1px_2px_rgba(23,22,28,0.08)]";

type SheetState = { kind: "add" } | { kind: "item"; id: string } | { kind: "filter" } | { kind: "newtag"; forItem?: string };

export function MobileList({ list, onDialog }: { list: ListController; onDialog(kind: DialogKind): void }) {
  const [sheet, setSheet] = useState<SheetState | null>(null);
  /** For a sheet the person asked for; moving on from one sheet to the next sets it directly. */
  const openSheet = (next: SheetState) => {
    track("view_opened", { view: next.kind === "newtag" ? "new_dish" : next.kind });
    setSheet(next);
  };
  const tagName = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<"list" | "deals">("list");
  const [revealed, setRevealed] = useState<string | null>(null);
  const unitPrice = useShowUnitPrice();
  const { view, filters } = list;
  // Sharing by any route means the tip about sharing has done its job.
  const openDialog = (kind: DialogKind) => {
    if (kind === "share") dismissHint("share");
    track("view_opened", { view: kind });
    onDialog(kind);
  };
  // One tip at a time: first how a row works, then, while nobody else has joined, how to share.
  const openHints = useOpenHints();
  const alone = Object.keys(list.state.members ?? {}).length <= 1;
  const hint =
    view.allOpenCount > 0 && openHints.has("swipe")
      ? "swipe"
      : list.state.items.length > 0 && alone && openHints.has("share")
        ? "share"
        : null;

  const allViews = view.departments.flatMap((d) => d.items);
  const editing = sheet?.kind === "item" ? allViews.find((v) => v.item.id === sheet.id) : undefined;
  const closeSheet = () => {
    setSheet(null);
    list.setQuery("");
    // The question is only visible in the add sheet; closing it counts as "Hoppa över".
    list.resolvePending(null);
    list.clearAdded();
  };
  const openNewTag = () => openSheet({ kind: "newtag" });
  const focused = view.tags.filter((t) => t.focused);
  // The card describes one choice; with several chips chosen the chips themselves say what is shown.
  const chosen = focused.length + (filters.onlyNow ? 1 : 0) + (filters.onlyDeals ? 1 : 0);
  const focusCard =
    chosen !== 1
      ? null
      : focused.length === 1
      ? {
          name: focused[0].tag.when ? `${focused[0].tag.name} · ${focused[0].tag.when}` : focused[0].tag.name,
          meta: `${focused[0].bought} av ${focused[0].total} avbockade`,
          bg: tagStyle(focused[0].tag).bg,
          fg: tagStyle(focused[0].tag).fg,
          tagId: focused[0].tag.id,
        }
      : filters.onlyNow
        ? { name: "Behövs nu", meta: "Det här ska med idag", bg: "var(--color-now-bg)", fg: "var(--color-now-ink)", tagId: null }
        : filters.onlyDeals
          ? {
              name: "På kampanj i era butiker",
              meta: "Köp dem där kampanjen gäller",
              bg: "var(--color-deal-bg)",
              fg: "var(--color-deal-ink)",
              tagId: null,
            }
          : null;
  const everything = !filters.onlyNow && !filters.onlyDeals && focused.length === 0;
  const isList = tab === "list";

  return (
    // One layout for every screen: a phone-width column, centred on anything wider.
    <div className="relative mx-auto flex h-dvh w-full max-w-[560px] flex-col text-[15px] leading-[1.35]">
      <header className="flex flex-col gap-2.5 pt-3.5 pr-3 pb-2 pl-4">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            onClick={() => {
              askForChooser();
              track("view_opened", { view: "lists" });
            }}
            aria-label={`${list.state.name}, byt lista`}
            className="flex min-w-0 flex-1 flex-col items-start"
          >
            <div className="flex max-w-full items-center gap-[5px] font-display text-2xl leading-[1.1] font-bold tracking-[-0.035em]">
              <h1 className="truncate">{list.state.name}</h1>
              <ChevronDownIcon size={14} className="flex-none text-faint" />
            </div>
            <span className="text-xs text-muted">
              {summary(list)}
              <OfflineNote list={list} />
            </span>
          </Link>
          <button
            onClick={() => openSheet({ kind: "filter" })}
            aria-label="Filter"
            className={`relative ${iconButton} ${isList ? "" : "invisible"}`}
          >
            <FilterIcon size={19} />
            {view.hiddenCount > 0 && (
              <span className="absolute -top-[3px] -right-[3px] flex h-[17px] min-w-[17px] items-center justify-center rounded-full border-2 border-surface bg-accent px-1 text-[10px] font-bold text-white">
                {view.hiddenCount}
              </span>
            )}
          </button>
          <ListMenu list={list} bulk buttonClass={iconButton} onOpen={openDialog} />
        </div>
        <div className={`-mr-3 -ml-4 gap-1.5 overflow-x-auto pr-3 pl-4 [scrollbar-width:none] ${isList ? "flex" : "hidden"}`}>
          <button
            onClick={list.clearFilters}
            aria-pressed={everything}
            className={`${chip} ${everything ? "border-ink bg-ink text-white" : "border-[#E2E2DC] bg-paper"}`}
          >
            Alla <span className="font-medium opacity-70">{view.allOpenCount}</span>
          </button>
          {(view.nowCount > 0 || filters.onlyNow) && (
            <button
              onClick={list.toggleOnlyNow}
              aria-pressed={filters.onlyNow}
              className={`${chip} px-2.5 ${
                filters.onlyNow ? "border-now-ink bg-now-bg text-now-ink" : "border-[#E2E2DC] bg-paper"
              }`}
            >
              <NowBadge size={14} />
              Nu <span className="font-bold text-[#B42318]">{view.nowCount}</span>
            </button>
          )}
          {(view.dealCount > 0 || filters.onlyDeals) && (
            <button
              onClick={list.toggleOnlyDeals}
              aria-pressed={filters.onlyDeals}
              className={`${chip} px-2.5 ${
                filters.onlyDeals ? "border-deal-ink bg-deal-bg text-deal-ink" : "border-[#E2E2DC] bg-paper"
              }`}
            >
              <TagIcon size={13} className="text-[#B05E00]" />
              Kampanj <span className="font-medium opacity-70">{view.dealCount}</span>
            </button>
          )}
          {view.tags
            .filter((t) => !t.hidden)
            .map((t) => {
              const style = tagStyle(t.tag);
              return (
                <button
                  key={t.tag.id}
                  onClick={() => list.toggleFocus(t.tag.id)}
                  aria-pressed={t.focused}
                  className={`${chip} gap-1.5 px-2.5`}
                  style={
                    t.focused
                      ? { background: style.bg, color: style.fg, borderColor: style.fg }
                      : { background: "#FFFFFF", borderColor: "#E2E2DC" }
                  }
                >
                  <span className="size-[7px] rounded-full" style={{ background: style.dot }} />
                  {t.tag.name}{" "}
                  <span className="font-medium opacity-70">
                    {t.bought}/{t.total}
                  </span>
                </button>
              );
            })}
          <button
            onClick={openNewTag}
            aria-label="Ny rätt eller bjudning"
            className="flex size-8 flex-none items-center justify-center rounded-full border border-dashed border-[#BDBCC2] text-ink-2"
          >
            <PlusIcon size={14} />
          </button>
        </div>
      </header>

      <main className={`min-h-0 flex-1 overflow-y-auto px-2.5 pb-28 ${isList ? "" : "hidden"}`}>
        {focusCard && (
          <div
            className="mt-0.5 mb-2 flex items-center justify-between gap-3 rounded-[14px] py-2.5 pr-2 pl-3.5"
            style={{ background: focusCard.bg, color: focusCard.fg }}
          >
            <div className="min-w-0">
              <div className="truncate text-sm font-bold">{focusCard.name}</div>
              <div className="text-xs">{focusCard.meta}</div>
            </div>
            <div className="flex flex-none gap-1.5">
              {focusCard.tagId && (
                <button
                  onClick={() => list.removeTag(focusCard.tagId)}
                  aria-label="Ta bort rätten"
                  className="flex size-9 items-center justify-center rounded-[10px] bg-white/70"
                >
                  <TrashIcon size={16} />
                </button>
              )}
              <button onClick={list.markAll} className="h-9 rounded-[10px] bg-paper px-3 text-[13px] font-semibold">
                Bocka av alla
              </button>
            </div>
          </div>
        )}
        <div className="overflow-clip rounded-[18px] bg-paper shadow-[0_1px_0_rgba(23,22,28,0.03),0_10px_30px_-18px_rgba(23,22,28,0.2)]">
          {view.departments.map(({ department, items, openCount }) => (
            <section key={department.id} aria-label={department.name}>
              <div className="sticky top-0 z-[2] flex items-center gap-[7px] bg-white/[0.94] px-3.5 pt-2.5 pb-1 backdrop-blur-sm">
                <span className="size-[7px] rounded-xs" style={{ background: department.dot }} />
                <h2 className="text-[11px] font-bold tracking-[0.07em] text-ink-2 uppercase">{department.name}</h2>
                <span className="text-[11px] text-faint">{openCount || "klart"}</span>
              </div>
              <ul>
                {items.map((v) => (
                  <SwipeRow
                    key={v.item.id}
                    view={v}
                    list={list}
                    unitPrice={unitPrice}
                    revealed={revealed === v.item.id}
                    onReveal={setRevealed}
                    onOpen={() => {
                      setRevealed(null);
                      openSheet({ kind: "item", id: v.item.id });
                    }}
                  />
                ))}
              </ul>
            </section>
          ))}
          {view.departments.length === 0 && (
            <p className="px-6 py-10 text-center text-muted">
              {list.state.items.length === 0 ? "Listan är tom. Tryck på + för att lägga till." : "Inget kvar att handla här."}
            </p>
          )}
        </div>
        {hint === "swipe" && (
          <Hint onClose={() => dismissHint("swipe")}>
            <strong>Tips:</strong> svep en vara åt höger för att bocka av den, åt vänster för att ändra eller ta bort.
          </Hint>
        )}
        {hint === "share" && (
          <Hint onClose={() => dismissHint("share")}>
            <strong>Handlar ni flera?</strong> Skicka länken, så ser alla samma lista direkt.{" "}
            <button
              onClick={() => openDialog("share")}
              className="font-semibold underline underline-offset-2"
            >
              Dela listan
            </button>
          </Hint>
        )}
        {view.boughtCount > 0 && (
          <p className="flex items-center justify-center gap-1.5 px-3 pt-1 text-center text-xs text-faint">
            <span>Avbockade varor försvinner från listan i natt.</span>
            <button onClick={list.clearBought} className="font-semibold text-muted underline underline-offset-2">
              Rensa nu
            </button>
          </p>
        )}
      </main>

      {!isList && (
        <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2.5 pt-1 pb-24 *:flex-none">
          <div className="px-1.5">
            <h2 className="font-display text-xl font-bold tracking-[-0.03em]">Veckans kampanjer</h2>
            <p className="mt-0.5 text-[13px] text-muted">Sök, bläddra per avdelning, eller se vad som gäller er lista.</p>
          </div>
          <DealExplorer source={dealSource(list)} wide={false} />
          <p className="px-1.5 text-[11px] text-faint">Uppdateras varje vecka. Priserna kan skilja sig i din butik.</p>
        </main>
      )}

      <UndoBar
        list={list}
        className="absolute right-[84px] bottom-20 left-3 z-[4] min-h-[46px] rounded-[14px] py-0.5 pr-1 pl-4 text-sm shadow-[0_12px_28px_-8px_rgba(23,22,28,0.4)] [&>button]:h-10"
      />

      <button
        onClick={() => openSheet({ kind: "add" })}
        aria-label="Lägg till vara"
        className={`absolute right-4 bottom-20 z-[3] size-14 ${isList ? "flex" : "hidden"} items-center justify-center rounded-[18px] bg-accent text-white shadow-[0_10px_24px_-8px_rgba(69,55,200,0.6),0_2px_6px_rgba(23,22,28,0.12)]`}
      >
        <PlusIcon size={24} strokeWidth={2.6} />
        {list.target && (
          <span
            aria-hidden="true"
            className="absolute -top-[3px] -right-[3px] size-4 rounded-full border-[3px] border-surface"
            style={{ background: tagStyle(list.target).dot }}
          />
        )}
      </button>

      <nav
        aria-label="Vyer"
        className="relative z-[2] grid h-16 flex-none grid-cols-2 border-t border-[#ECECE8] bg-white/[0.92] backdrop-blur-md"
      >
        <button
          onClick={() => setTab("list")}
          aria-current={isList ? "page" : undefined}
          className={`flex flex-col items-center justify-center gap-[3px] text-[11px] font-semibold ${isList ? "text-ink" : "text-faint"}`}
        >
          <ChecklistIcon size={21} strokeWidth={2.1} />
          Lista
          <span className={`size-1 rounded-full ${isList ? "bg-accent" : "bg-transparent"}`} />
        </button>
        <button
          onClick={() => {
            setTab("deals");
            setRevealed(null);
            if (isList) track("view_opened", { view: "offers" });
          }}
          aria-current={isList ? undefined : "page"}
          className={`relative flex flex-col items-center justify-center gap-[3px] text-[11px] font-semibold ${isList ? "text-faint" : "text-ink"}`}
        >
          <TagIcon size={21} />
          Kampanjer
          <span className={`size-1 rounded-full ${isList ? "bg-transparent" : "bg-accent"}`} />
          {view.deals.newCount > 0 && (
            <span className="absolute top-1.5 left-[calc(50%+6px)] flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-[#E08A00] px-1 text-[10px] font-bold text-white">
              <span className="sr-only">, </span>
              {view.deals.newCount}
              <span className="sr-only"> nya</span>
            </span>
          )}
        </button>
      </nav>

      {sheet?.kind === "add" && <AddSheet list={list} onClose={closeSheet} onNewTag={openNewTag} />}
      {sheet?.kind === "newtag" && (
        <Sheet label="Ny rätt eller bjudning" onClose={closeSheet} initialFocus={tagName}>
          <div className="flex flex-col gap-4 overflow-y-auto px-4 pt-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-[22px] font-bold tracking-[-0.02em]">Ny rätt eller bjudning</h2>
              <button onClick={closeSheet} className="h-10 px-1 text-sm text-ink-2">
                Avbryt
              </button>
            </div>
            <TagForm
              list={list}
              nameRef={tagName}
              forItem={sheet.forItem}
              onCancel={closeSheet}
              // A dish made from an item goes back to that item; otherwise straight to adding what it needs.
              onDone={() => setSheet(sheet.forItem ? { kind: "item", id: sheet.forItem } : { kind: "add" })}
            />
          </div>
        </Sheet>
      )}
      {sheet?.kind === "filter" && (
        <Sheet label="Filter" onClose={closeSheet} className="max-h-[94dvh]">
          <div className="flex flex-col gap-4 overflow-y-auto px-4 pt-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-[22px] font-bold tracking-[-0.02em]">Vad vill du se?</h2>
              <button onClick={list.resetFilters} className="h-10 px-1 text-sm font-semibold text-accent-ink">
                Återställ
              </button>
            </div>
            {view.tags.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className={sectionLabel}>Rätter &amp; bjudningar</h3>
                <ul className="overflow-hidden rounded-[14px] border border-[#E9E9E4]">
                  {view.tags.map((t) => (
                    <li key={t.tag.id} className="flex min-h-[60px] items-center gap-3 border-b border-[#F1F1ED] pr-2 pl-3.5 last:border-0">
                      <span className="size-2.5 flex-none rounded-full" style={{ background: tagStyle(t.tag).dot }} />
                      <div className="min-w-0 flex-1">
                        <div className={`truncate font-semibold ${t.hidden ? "text-[#7A7A73] line-through" : ""}`}>{t.tag.name}</div>
                        <div className="text-xs text-muted">{tagMeta(t, " avbockade")}</div>
                      </div>
                      <button
                        role="switch"
                        aria-checked={!t.hidden}
                        aria-label={`Visa ${t.tag.name}`}
                        onClick={() => list.toggleHidden(t.tag.id)}
                        className="flex h-11 w-16 items-center justify-center"
                      >
                        <Switch on={!t.hidden} compact={false} />
                      </button>
                      <button
                        onClick={() => list.removeTag(t.tag.id)}
                        aria-label={`Ta bort rätten ${t.tag.name}`}
                        className="flex h-11 w-10 items-center justify-center text-[#B42318]"
                      >
                        <TrashIcon size={18} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex flex-col gap-2">
              <h3 className={sectionLabel}>Prioritet</h3>
              <div className="grid grid-cols-3 gap-2">
                {([1, 2, 3] as const).map((p) => {
                  const on = !filters.hiddenPrios.includes(p);
                  return (
                    <button
                      key={p}
                      onClick={() => list.togglePrio(p)}
                      aria-pressed={on}
                      aria-label={`Visa ${PRIORITIES[p].label}`}
                      className={`flex min-h-[60px] flex-col items-center gap-1 rounded-xl border-[1.5px] px-1 py-2.5 text-sm font-semibold ${
                        on ? "border-ink bg-paper" : "border-[#E2E2DC] bg-surface text-muted"
                      }`}
                    >
                      <span className={`flex items-center gap-1.5 ${on ? "" : "opacity-60"}`}>
                        <PrioMark prio={p} />
                        {PRIORITIES[p].label}
                      </span>
                      <span className={`text-xs font-medium ${on ? "" : "line-through"}`}>{view.prioCounts[p]} varor</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <h3 className={sectionLabel}>Övrigt</h3>
              <div className="flex min-h-[60px] items-center gap-3 rounded-[14px] border border-[#E9E9E4] pr-2 pl-3.5">
                <TagIcon size={18} className="flex-none text-[#B05E00]" />
                <div className="flex-1">
                  <div className="font-semibold">Bara kampanjvaror</div>
                  <div className="text-xs text-muted">{view.dealCount} i listan just nu</div>
                </div>
                <button
                  role="switch"
                  aria-checked={filters.onlyDeals}
                  aria-label="Bara kampanjvaror"
                  onClick={list.toggleOnlyDeals}
                  className="flex h-11 w-16 items-center justify-center"
                >
                  <Switch on={filters.onlyDeals} compact={false} />
                </button>
              </div>
            </div>
            <div className="sheet-actions flex">
              <button onClick={closeSheet} className="h-[52px] flex-1 rounded-[14px] bg-ink text-base font-semibold text-white">
                Visa {view.openCount} varor
              </button>
            </div>
          </div>
        </Sheet>
      )}
      {editing && (
        <Sheet label="Ändra vara" onClose={closeSheet} className="max-h-[94dvh]">
          <div className="flex flex-col gap-4 overflow-y-auto px-4 pt-3">
            <ItemEditor
              key={editing.item.id}
              view={editing}
              list={list}
              onClose={closeSheet}
              onNewTag={() => openSheet({ kind: "newtag", forItem: editing.item.id })}
            />
          </div>
        </Sheet>
      )}
    </div>
  );
}
