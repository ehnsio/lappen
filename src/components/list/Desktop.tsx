"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import type { ItemView } from "@/core/view";
import { PRIORITIES, tagStyle } from "@/core/types";
import {
  ChecklistIcon,
  ChevronsIcon,
  DotsIcon,
  DoubleCheckIcon,
  EyeIcon,
  EyeOffIcon,
  LinesIcon,
  NowBadge,
  PlusIcon,
  SearchIcon,
  TrashIcon,
} from "../icons";
import { ChainPicker, DealBadge, DealExplorer, DealSummary, TagIcon } from "./deals";
import { ListMenu, type DialogKind } from "./dialogs";
import { TagDots, TagForm, tagMeta } from "./tags";
import {
  ItemEditor,
  ItemName,
  LiveLine,
  markAllLabel,
  OfflineNote,
  PendingQuestion,
  PRIO_COLOR,
  Ring,
  summary,
  UndoBar,
} from "./parts";
import { boughtLabel, type ListController } from "./use-list";

const card =
  "rounded-[18px] border border-[#E8E8E4] bg-paper shadow-[0_1px_0_rgba(23,22,28,0.02),0_12px_32px_-20px_rgba(23,22,28,0.18)]";
const navLabel = "text-[11px] font-semibold tracking-[0.02em] text-muted";
const navRow = "hover-nav flex h-[34px] items-center gap-2.5 rounded-[9px] px-2.5 text-left";

function Row({
  view,
  list,
  open,
  onToggle,
}: {
  view: ItemView;
  list: ListController;
  open: boolean;
  /** Called with the row element, which the editor is placed under. */
  onToggle(row: HTMLElement): void;
}) {
  const { item, placement } = view;
  const done = !!item.bought;
  const toggle = (e: MouseEvent<HTMLElement>) => onToggle(e.currentTarget.closest("li")!);

  return (
    <li data-row={item.id} className="row relative flex min-h-[38px] items-center gap-1.5 rounded-[10px] pr-0.5 pl-2">
      <span
        aria-hidden="true"
        className="absolute top-[11px] bottom-[11px] left-px w-[3px] rounded-xs"
        style={{ background: done ? "transparent" : PRIO_COLOR[item.prio] }}
      />
      <button
        onClick={() => list.toggleBought(item.id)}
        aria-label={`${done ? "Ångra avbockning av" : "Bocka av"} ${item.text}`}
        aria-pressed={done}
        className="check flex size-7 flex-none items-center justify-center"
      >
        <Ring view={view} size={18} />
      </button>
      <button onClick={toggle} className="flex h-[38px] min-w-0 flex-1 items-center gap-2 text-left">
        <ItemName view={view} className="text-sm" />
        <span className="flex flex-none items-center gap-1.5 text-[11px]">
          {item.bought && (
            <span className="whitespace-nowrap text-faint">
              {boughtLabel(item.bought, list.myName)}
            </span>
          )}
          {!done && <DealBadge deals={view.deals} />}
          {view.tags.length > 0 && !done && (
            <span
              title={view.tags.map((t) => t.name).join(", ")}
              className="inline-flex max-w-[110px] items-center gap-1.5 font-semibold"
              style={{ color: tagStyle(view.tags[0]).fg }}
            >
              <TagDots tags={view.tags} size={7} />
              {/* Next to an offer there is only room for the dots. */}
              {view.deals.length === 0 && (
                <span aria-hidden="true" className="truncate">
                  {view.tags[0].name}
                </span>
              )}
              {view.deals.length === 0 && view.tags.length > 1 && (
                <span aria-hidden="true" className="flex-none text-faint">
                  +{view.tags.length - 1}
                </span>
              )}
            </span>
          )}
          {placement.unsure && !done && <span className="font-semibold whitespace-nowrap text-accent">Välj avdelning</span>}
        </span>
      </button>
      <button
        onClick={toggle}
        aria-label={`Ändra ${item.text}`}
        aria-expanded={open}
        className="more hover-ghost flex size-7 flex-none items-center justify-center rounded-lg text-ink-2 opacity-35"
      >
        <DotsIcon />
      </button>
    </li>
  );
}

const EDITOR_WIDTH = 330;

/** Which item is being edited and where its editor sits inside the items card. */
interface OpenEditor {
  id: string;
  top: number;
  left: number;
}

export function DesktopList({ list, onDialog }: { list: ListController; onDialog(kind: DialogKind): void }) {
  const [editor, setEditor] = useState<OpenEditor | null>(null);
  /** The new-dish form in the sidebar; `forItem` tags that item with the new dish. */
  const [tagForm, setTagForm] = useState<{ forItem?: string } | null>(null);
  /** The main area shows either the list or the offer explorer. */
  const [mode, setMode] = useState<"list" | "deals">("list");
  /** A filter chosen in the sidebar always leads back to the list. */
  const inList = (action: () => void) => () => {
    setMode("list");
    action();
  };
  const itemsCard = useRef<HTMLElement>(null);
  const { view, filters } = list;
  const editing = editor && view.departments.flatMap((d) => d.items).find((v) => v.item.id === editor.id);
  const isOpen = !!editing;
  const everything = !view.filterLabel;

  useEffect(() => {
    if (!isOpen) return;
    const close = () => setEditor(null);
    const outside = (e: PointerEvent) => {
      const target = e.target as Element;
      // Clicks on a row are handled by the row itself: they toggle or move the editor.
      if (!target.closest("[data-editor], [data-row], [data-tag-form]")) close();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", close);
    };
  }, [isOpen]);

  // The editor is placed in the card, not in the row: inside the CSS columns it would be split across them.
  const toggleEditor = (id: string, row: HTMLElement) => {
    const cardEl = itemsCard.current;
    if (!cardEl || editor?.id === id) return setEditor(null);
    const c = cardEl.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.right - c.left - EDITOR_WIDTH, c.width - EDITOR_WIDTH - 8));
    setEditor({ id, top: r.bottom - c.top + 2, left });
  };
  const top = list.suggestions.filter((s) => !s.inList).slice(0, 8);

  return (
    <div className="min-h-dvh text-sm leading-[1.4]">
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-start gap-5 p-5">
        <nav aria-label="Listor och filter" className="flex min-w-0 flex-[1_1_220px] flex-col gap-[18px] py-1">
          <div className="flex items-center gap-[9px] px-2 py-0.5">
            <span className="flex size-7 items-center justify-center rounded-lg bg-ink text-white">
              <ChecklistIcon />
            </span>
            <span className="font-display text-lg font-bold tracking-[-0.03em]">Lappen</span>
          </div>

          <Link href="/listor" className="hover-nav flex items-center gap-2.5 rounded-[10px] px-2 py-1.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{list.state.name}</span>
              <span className="block text-xs text-muted">Byt lista</span>
            </span>
            <ChevronsIcon size={14} className="text-muted" />
          </Link>

          <div className="flex flex-col gap-px">
            <button
              onClick={inList(list.clearFilters)}
              aria-pressed={everything && mode === "list"}
              className={`${navRow} ${everything && mode === "list" ? "bg-paper shadow-[0_1px_2px_rgba(23,22,28,0.08)]" : ""}`}
            >
              <LinesIcon size={15} />
              <span className="flex-1 font-medium">Hela listan</span>
              <span className="text-xs text-muted tabular-nums">{view.allOpenCount}</span>
            </button>
            {(view.nowCount > 0 || filters.onlyNow) && (
              <button
                onClick={inList(list.toggleOnlyNow)}
                aria-pressed={filters.onlyNow}
                className={`${navRow} ${filters.onlyNow ? "bg-now-bg" : ""}`}
              >
                <NowBadge />
                <span className="flex-1 font-medium">Behövs nu</span>
                <span className="text-xs font-bold text-[#B42318] tabular-nums">{view.nowCount}</span>
              </button>
            )}
            <button
              onClick={inList(list.toggleOnlyDeals)}
              aria-pressed={filters.onlyDeals}
              className={`${navRow} ${filters.onlyDeals ? "bg-deal-bg" : ""}`}
            >
              <TagIcon className="text-[#B05E00]" />
              <span className="flex-1 font-medium">På kampanj</span>
              <span className="text-xs text-muted tabular-nums">{view.dealCount}</span>
            </button>
          </div>

          <button
            onClick={() => {
              setEditor(null);
              setMode("deals");
            }}
            aria-pressed={mode === "deals"}
            className={`${navRow} ${mode === "deals" ? "bg-paper shadow-[0_1px_2px_rgba(23,22,28,0.08)]" : ""}`}
          >
            <SearchIcon size={15} />
            <span className="flex-1 font-medium">Veckans kampanjer</span>
            <span className="text-xs text-muted tabular-nums">{view.deals.all.length}</span>
          </button>

          <div className="flex flex-col gap-2">
            <span className={`${navLabel} px-2.5`}>Prioritet</span>
            <div className="mx-1 grid grid-cols-3 gap-1 rounded-[10px] bg-[#EAEAE6] p-[3px]">
              {([1, 2, 3] as const).map((p) => {
                const on = !filters.hiddenPrios.includes(p);
                return (
                  <button
                    key={p}
                    onClick={() => list.togglePrio(p)}
                    aria-pressed={on}
                    aria-label={`Visa ${PRIORITIES[p].label}`}
                    title={`Visa/dölj ${PRIORITIES[p].label}`}
                    className={`flex h-7 items-center justify-center gap-[5px] rounded-[7px] text-xs font-semibold ${
                      on ? "bg-paper shadow-[0_1px_2px_rgba(23,22,28,0.14)]" : "text-faint line-through"
                    }`}
                  >
                    <span className="size-[7px] rounded-full" style={{ background: PRIO_COLOR[p], opacity: on ? 1 : 0.35 }} />
                    {view.prioCounts[p]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-px">
            <div className="flex items-center justify-between pr-0.5 pb-1.5 pl-2.5">
              <span className={navLabel}>Rätter &amp; bjudningar</span>
              <button
                onClick={() => setTagForm({})}
                aria-label="Ny rätt eller bjudning"
                className="hover-ghost flex size-[26px] items-center justify-center rounded-[7px]"
              >
                <PlusIcon size={14} />
              </button>
            </div>
            {view.tags.map((t) => (
              <div
                key={t.tag.id}
                className="flex items-center gap-0.5 rounded-[10px]"
                style={{ background: t.focused ? tagStyle(t.tag).bg : undefined }}
              >
                <button
                  onClick={() => list.toggleFocus(t.tag.id)}
                  aria-pressed={t.focused}
                  className={`hover-nav flex min-w-0 flex-1 items-center gap-2.5 rounded-[10px] px-2.5 py-[7px] text-left ${
                    t.hidden ? "text-[#7A7A73]" : ""
                  }`}
                >
                  <span className="size-2.5 flex-none rounded-full" style={{ background: tagStyle(t.tag).dot }} />
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate font-semibold ${t.hidden ? "line-through" : ""}`}>{t.tag.name}</span>
                    <span className="block text-xs text-muted">{tagMeta(t)}</span>
                  </span>
                </button>
                <button
                  onClick={() => list.toggleHidden(t.tag.id)}
                  aria-label={`${t.hidden ? "Visa" : "Dölj"} ${t.tag.name}`}
                  title={`${t.hidden ? "Visa" : "Dölj"} ${t.tag.name}`}
                  className="hover-ghost flex size-[30px] flex-none items-center justify-center rounded-lg text-muted"
                >
                  {t.hidden ? <EyeOffIcon size={15} /> : <EyeIcon size={15} />}
                </button>
                <button
                  onClick={() => list.removeTag(t.tag.id)}
                  aria-label={`Ta bort rätten ${t.tag.name}`}
                  title="Ta bort rätten (varorna blir kvar)"
                  className="hover-ghost flex size-[30px] flex-none items-center justify-center rounded-lg text-muted"
                >
                  <TrashIcon size={15} />
                </button>
              </div>
            ))}
            {tagForm ? (
              <div data-tag-form className="mt-1.5 flex flex-col gap-2.5 rounded-[14px] border border-[#E6E6E1] bg-paper p-3 shadow-[0_10px_30px_-12px_rgba(23,22,28,0.25)]">
                <TagForm
                  list={list}
                  forItem={tagForm.forItem}
                  compact
                  onDone={() => setTagForm(null)}
                  onCancel={() => setTagForm(null)}
                />
              </div>
            ) : (
              <button onClick={() => setTagForm({})} className={`${navRow} mt-0.5 text-muted`}>
                <PlusIcon size={14} />
                Ny rätt eller bjudning
              </button>
            )}
          </div>
        </nav>

        {mode === "deals" && (
          <main className="flex min-w-0 flex-[999_1_560px] flex-col gap-3.5">
            <div className="flex flex-wrap items-center justify-between gap-4 px-0.5 pt-1">
              <div className="min-w-0">
                <h1 className="font-display text-[28px] leading-[1.05] font-bold tracking-[-0.035em]">Veckans kampanjer</h1>
                <div className="mt-[3px] text-[13px] text-muted">
                  Sök, bläddra per avdelning, eller se vad som gäller {list.state.name}.
                </div>
              </div>
              <button
                onClick={() => setMode("list")}
                className="hover-ghost h-[34px] rounded-[10px] border border-line bg-paper px-3 text-[13px] font-semibold"
              >
                Tillbaka till listan
              </button>
            </div>
            <UndoBar list={list} className="rounded-xl py-0.5 pr-1 pl-3.5 text-[13px] [&>button]:h-[34px]" />
            <DealExplorer list={list} wide />
            <p className="px-0.5 text-[11px] text-faint">Uppdateras varje vecka. Priserna kan skilja sig i din butik.</p>
          </main>
        )}

        <main className={`min-w-0 flex-[999_1_560px] flex-col gap-3.5 ${mode === "list" ? "flex" : "hidden"}`}>
          <div className="flex flex-wrap items-center justify-between gap-4 px-0.5 pt-1">
            <div className="min-w-0">
              <h1 className="truncate font-display text-[28px] leading-[1.05] font-bold tracking-[-0.035em]">
                {list.state.name}
              </h1>
              <div className="mt-[3px] text-[13px] text-muted">
                {summary(list)}
                <OfflineNote list={list} />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted">{view.filterLabel ? `Visar ${view.filterLabel}` : "Visar allt"}</span>
              {view.hiddenCount > 0 && (
                <span className="rounded-full bg-[#EAEAE6] px-[9px] py-[3px] text-xs text-ink-2">
                  {view.hiddenCount} {view.hiddenCount > 1 ? "dolda" : "dold"}
                </span>
              )}
              {view.filterLabel && (
                <button onClick={list.clearFilters} className="hover-ghost h-7 rounded-[7px] px-2 text-xs font-semibold text-accent">
                  Visa allt
                </button>
              )}
              <button
                onClick={list.clearBought}
                title="Fästa varor blir kvar, utan bock."
                className="hover-ghost h-[34px] rounded-[10px] px-2.5 text-[13px] font-medium text-ink-2"
              >
                Rensa avbockade
              </button>
              <button
                onClick={list.markAll}
                className="hover-ghost flex h-[34px] items-center gap-[7px] rounded-[10px] border border-line bg-paper px-3 text-[13px] font-semibold"
              >
                <DoubleCheckIcon size={15} className="text-accent" />
                {markAllLabel(list)}
              </button>
              <button onClick={() => onDialog("share")} className="h-[34px] rounded-[10px] bg-ink px-3 text-[13px] font-semibold text-white">
                Dela
              </button>
              <ListMenu
                list={list}
                bulk={false}
                onOpen={onDialog}
                buttonClass="hover-ghost flex size-[34px] items-center justify-center rounded-[10px] border border-line bg-paper"
              />
            </div>
          </div>

          <section aria-label="Lägg till" className={`${card} flex flex-col gap-2 p-2.5`}>
            <div className="add-field flex items-center gap-2.5 rounded-xl border-[1.5px] border-line bg-[#FBFBFA] pr-1.5 pl-3 transition-shadow">
              <PlusIcon size={17} className="flex-none text-accent" />
              <label htmlFor="add-desktop" className="sr-only">
                Lägg till vara
              </label>
              <input
                id="add-desktop"
                value={list.query}
                onChange={(e) => list.setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    list.add(list.query);
                  }
                }}
                placeholder="Lägg till… skriv som på en lapp"
                autoComplete="off"
                className="min-w-0 flex-1 bg-transparent py-[11px] text-[15px] outline-none"
              />
              <kbd className="rounded-md border border-b-2 border-line bg-paper px-1.5 py-px font-sans text-[11px] text-muted">↵</kbd>
            </div>
            {list.state.tags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 px-0.5">
                <span className="mr-1 ml-0.5 text-[11px] font-semibold text-muted">Läggs i</span>
                <button
                  onClick={() => list.setTarget(null)}
                  aria-pressed={!list.target}
                  className={`h-7 rounded-full border px-2.5 text-[13px] font-semibold ${
                    list.target ? "sug border-[#E6E6E1] bg-paper" : "border-ink bg-ink text-white"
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
                      onClick={() => list.setTarget(on ? null : t.id)}
                      aria-pressed={on}
                      className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[13px] font-semibold ${on ? "" : "sug border-[#E6E6E1] bg-paper"}`}
                      style={on ? { background: style.bg, color: style.fg, borderColor: style.fg } : undefined}
                    >
                      <span className="size-[7px] rounded-full" style={{ background: style.dot }} />
                      {t.name}
                    </button>
                  );
                })}
              </div>
            )}
            {list.pending && <PendingQuestion pending={list.pending} onPick={list.resolvePending} compact />}
            <div className="flex min-h-[22px] flex-wrap items-center gap-2.5 px-1 text-xs text-ink-2">
              {list.live ? (
                <span className="inline-flex items-center gap-1.5 text-muted">
                  <LiveLine live={list.live} parens={false} />
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <NowBadge />
                  <span>
                    Tips: lägg till ett <strong className="text-[#B42318]">!</strong> för att markera som extra viktig,
                    t.ex. ”mjölk!”
                  </span>
                </span>
              )}
            </div>
            {top.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 p-0.5">
                <span className="mr-1 ml-0.5 text-[11px] font-semibold text-muted">
                  {list.query.trim() ? "Förslag" : "Brukar köpa"}
                </span>
                {top.map((s) => (
                  <button
                    key={s.text}
                    onClick={() => list.add(s.text)}
                    className="sug h-7 rounded-full border border-[#E6E6E1] bg-paper px-2.5 text-[13px] font-medium"
                  >
                    {s.text}
                  </button>
                ))}
              </div>
            )}
          </section>

          <UndoBar list={list} className="rounded-xl py-0.5 pr-1 pl-3.5 text-[13px] [&>button]:h-[34px]" />

          <section ref={itemsCard} aria-label="Varor" className={`${card} relative px-1.5 pt-1.5 pb-2.5`}>
            <div className="columns-[330px] gap-1.5 [column-rule:1px_solid_#F0F0EC]">
              {view.departments.map(({ department, items, openCount }) => (
                <section key={department.id} aria-label={department.name} className="break-inside-avoid px-1 pt-1 pb-2">
                  <div className="flex items-center gap-[7px] px-2 pt-2 pb-1">
                    <span className="size-[7px] rounded-xs" style={{ background: department.dot }} />
                    <h2 className="text-[11px] font-bold tracking-[0.07em] text-ink-2 uppercase">{department.name}</h2>
                    <span className="text-[11px] text-faint tabular-nums">{openCount || "klart"}</span>
                    {department.id === "okand" && openCount > 0 && (
                      <span className="text-[11px] text-muted">· välj avdelning en gång</span>
                    )}
                  </div>
                  <ul>
                    {items.map((v) => (
                      <Row
                        key={v.item.id}
                        view={v}
                        list={list}
                        open={editing?.item.id === v.item.id}
                        onToggle={(row) => toggleEditor(v.item.id, row)}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
            {view.departments.length === 0 && (
              <p className="px-4 pt-10 pb-[34px] text-center text-muted">
                {list.state.items.length === 0 ? "Listan är tom. Skriv första varan här ovanför." : "Inget kvar att handla här."}
              </p>
            )}
            {editor && editing && (
              <div
                data-editor
                role="dialog"
                aria-label="Ändra vara"
                className="absolute z-[5] flex flex-col gap-3 rounded-2xl border border-[#E6E6E1] bg-paper p-3.5 shadow-[0_24px_48px_-16px_rgba(23,22,28,0.28)]"
                style={{ top: editor.top, left: editor.left, width: EDITOR_WIDTH }}
              >
                <ItemEditor
                  key={editing.item.id}
                  view={editing}
                  list={list}
                  compact
                  onClose={() => setEditor(null)}
                  onNewTag={() => setTagForm({ forItem: editing.item.id })}
                />
              </div>
            )}
          </section>
        </main>

        <aside className={`min-w-0 flex-[1_1_260px] flex-col gap-3.5 pt-1 ${mode === "list" ? "flex" : "hidden"}`}>
          <section aria-labelledby="deals-title" className={`${card} flex flex-col gap-3 p-3.5`}>
            <h2 id="deals-title" className="font-display text-base font-bold tracking-[-0.02em]">
              Veckans kampanjer
            </h2>
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold text-muted">Mina butiker</span>
              <ChainPicker list={list} compact />
            </div>
            <div className="-mx-1.5 flex flex-col">
              <DealSummary list={list} onExplore={() => setMode("deals")} />
            </div>
            <p className="text-[11px] text-faint">Uppdateras varje vecka. Priserna kan skilja sig i din butik.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
