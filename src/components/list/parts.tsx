"use client";

import { useEffect, useRef, useState } from "react";
import { DEPARTMENTS, type DepartmentId } from "@/core/departments";
import type { Priority } from "@/core/text";
import { PRIORITIES } from "@/core/types";
import { placementNote, type ItemView } from "@/core/view";
import { CheckIcon, LaterIcon, NowBadge, PinIcon } from "../icons";
import { DealImage, DealLines, dealSource, NextWeekTag, shortDate, whereIs } from "./deals";
import { ItemTags } from "./tags";
import type { ListController, LiveHint, Pending } from "./use-list";

/**
 * The mark for a priority: "!" for what is needed now, a clock for what can
 * wait, and nothing for the ordinary case. Priority has no colour of its own.
 */
export function PrioMark({ prio, size = 15, label = false }: { prio: Priority; size?: number; label?: boolean }) {
  if (prio === 1) return <NowBadge size={size} label={label ? PRIORITIES[1].label : undefined} />;
  if (prio === 3) return <LaterIcon size={size} label={label ? PRIORITIES[3].label : undefined} />;
  return null;
}

const PICKABLE = DEPARTMENTS.filter((d) => d.id !== "okand");

/** The round checkbox at the start of a row. */
export function Ring({ view, size }: { view: ItemView; size: number }) {
  const { bought } = view.item;
  return (
    <span
      className={`ring-mark box-border flex items-center justify-center rounded-full text-white transition-all duration-100 ${
        bought ? "border-accent bg-accent" : "border-[#A9A8AE] bg-transparent"
      }`}
      style={{ width: size, height: size, borderWidth: 1.75 }}
    >
      {bought && <CheckIcon size={Math.round(size * 0.55)} />}
    </span>
  );
}

/** Text of a row with its "!" and pin markers. */
export function ItemName({ view, className = "" }: { view: ItemView; className?: string }) {
  const { item } = view;
  const done = !!item.bought;
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1.5">
      {!done && <PrioMark prio={item.prio} label />}
      <span
        className={`truncate ${className} ${
          done ? "text-[#9A99A0] line-through decoration-[#9A99A0]" : item.prio === 3 ? "text-muted" : "text-ink"
        } ${item.prio === 1 && !done ? "font-semibold" : "font-medium"}`}
      >
        {item.text}
      </span>
      {item.pinned && (
        <PinIcon size={12} role="img" aria-label="Fäst" aria-hidden={undefined} className="flex-none text-faint" />
      )}
    </span>
  );
}

/** "Var i butiken finns …?" — asked once for a text the register does not know. */
export function PendingQuestion({
  pending,
  onPick,
  compact = false,
}: {
  pending: Pending;
  onPick(cat: DepartmentId | null): void;
  compact?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label="Välj avdelning"
      className="flex flex-col gap-2 rounded-xl border border-[#DCD8F7] bg-[#F7F6FE] px-3 py-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className={compact ? "text-[13px]" : "text-sm"}>
          Var i butiken finns <strong>”{pending.text}”</strong>?
        </span>
        <button
          onClick={() => onPick(null)}
          className={`flex-none rounded-lg px-1.5 text-xs text-muted ${compact ? "h-[26px]" : "h-9"}`}
        >
          Hoppa över
        </button>
      </div>
      <div className="flex flex-wrap gap-[5px]">
        {PICKABLE.map((d) => (
          <button
            key={d.id}
            onClick={() => onPick(d.id)}
            className={`inline-flex items-center gap-[5px] rounded-full border border-line bg-paper px-2.5 font-medium ${
              compact ? "h-7 text-xs" : "h-9 text-[13px]"
            }`}
          >
            <span className="size-1.5 rounded-xs" style={{ background: d.dot }} />
            {d.name}
          </button>
        ))}
      </div>
      <span className="text-[11px] text-muted">Vi kommer ihåg ert val till nästa gång.</span>
    </div>
  );
}

export function LiveLine({ live, parens }: { live: LiveHint; parens: boolean }) {
  return (
    <>
      {live.now && (
        <span className="rounded-full bg-now-bg px-2 py-0.5 text-xs font-bold text-now-ink">! Behövs nu</span>
      )}
      <span>→ {live.where}</span>
      {live.matches && <span className="text-muted">{parens ? `(matchar ${live.matches})` : `· matchar ${live.matches}`}</span>}
    </>
  );
}

export function Switch({ on, compact }: { on: boolean; compact: boolean }) {
  const [w, h, knob] = compact ? [34, 18, 14] : [46, 28, 22];
  const pad = (h - knob) / 2;
  return (
    <span
      aria-hidden="true"
      className="relative flex-none rounded-full transition-colors"
      style={{ width: w, height: h, background: on ? "var(--color-accent)" : "#C9C9C2" }}
    >
      <span
        className="absolute rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.25)] transition-[left]"
        style={{ top: pad, left: on ? w - knob - pad : pad, width: knob, height: knob }}
      />
    </span>
  );
}

/**
 * The fields for changing one item: text, pin, priority, department.
 * `compact` is the desktop popover; otherwise it is sized for the mobile sheet.
 */
export function ItemEditor({
  view,
  list,
  compact = false,
  onClose,
  onNewTag,
}: {
  view: ItemView;
  list: ListController;
  compact?: boolean;
  onClose(): void;
  /** Open the form for a new dish that this item should belong to. */
  onNewTag(): void;
}) {
  const { item, placement } = view;
  const [text, setText] = useState(item.text);
  const save = () => list.setText(item.id, text);

  // The departments are one row that scrolls sideways: bring the chosen one into view.
  const departments = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = departments.current;
    const chosen = row?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!row || !chosen) return;
    const box = row.getBoundingClientRect();
    const chip = chosen.getBoundingClientRect();
    if (chip.left < box.left + 12 || chip.right > box.right - 12) {
      row.scrollLeft += chip.left - box.left - (box.width - chip.width) / 2;
    }
  }, [placement.cat]);
  const label = compact ? "text-[11px] font-semibold text-muted" : "text-[13px] font-semibold text-ink-2";

  return (
    <>
      <label className={`flex flex-col gap-1.5 ${label}`}>
        {compact ? <span className="sr-only">Vara</span> : "Vara"}
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              save();
            }
          }}
          autoComplete="off"
          className={`border-[1.5px] border-[#DADAD3] font-medium text-ink ${
            compact ? "rounded-[10px] px-2.5 py-[9px] text-[15px]" : "h-[50px] rounded-xl px-3 text-base"
          }`}
        />
      </label>

      {item.product && (
        <div
          role="group"
          aria-label="Vald produkt"
          className={`flex items-center border border-[#E9E9E4] ${compact ? "gap-2.5 rounded-[10px] p-1.5" : "gap-3 rounded-[14px] p-2"}`}
        >
          <DealImage deal={item.product} size={compact ? 40 : 56} />
          <span className="min-w-0 flex-1">
            <span className={`block truncate font-semibold ${compact ? "text-[13px]" : "text-sm"}`}>
              {item.product.title}
              {(item.product.brand || item.product.volume) && (
                <span className="font-normal text-muted">
                  {" · "}
                  {[item.product.brand, item.product.volume].filter(Boolean).join(", ")}
                </span>
              )}
            </span>
            {/* The product stays on the item for good; the price only while the offer runs. */}
            <span className={`block truncate text-muted ${compact ? "text-[11px]" : "text-xs"}`}>
              {view.pickedDeal ? (
                <>
                  {whereIs(view.pickedDeal, list.stores)} · <span className="font-bold text-deal-ink">{view.pickedDeal.offer}</span>
                  {view.pickedDeal.memberOnly && " · medlem"} ·{" "}
                  {view.nextDeals.includes(view.pickedDeal) ? (
                    <NextWeekTag deal={view.pickedDeal} />
                  ) : (
                    `t.o.m. ${shortDate(view.pickedDeal.validTo)}`
                  )}
                </>
              ) : list.stores.some((s) => (item.product!.storeId ? s.id === item.product!.storeId : s.chain === item.product!.chain)) ? (
                `Kampanjen hos ${item.product.store ?? item.product.chain} är slut`
              ) : (
                `Vald hos ${item.product.store ?? item.product.chain}, som inte är bland era butiker`
              )}
            </span>
          </span>
        </div>
      )}

      <button
        role="switch"
        aria-checked={item.pinned}
        onClick={() => list.setPinned(item.id, !item.pinned)}
        className={`flex items-center text-left ${
          compact ? "gap-2.5 rounded-[10px] bg-[#F7F7F5] px-2.5 py-2" : "gap-3 rounded-[14px] bg-[#F4F4F1] px-3 py-2.5"
        }`}
      >
        <PinIcon size={compact ? 15 : 18} />
        <span className="flex-1">
          <span className={`block font-semibold ${compact ? "text-[13px]" : "text-sm"}`}>Fäst i listan</span>
          <span className={`block text-muted ${compact ? "text-[11px]" : "text-xs"}`}>
            Blir kvar när avbockade rensas{compact ? "" : " i natt"}
          </span>
        </span>
        <Switch on={item.pinned} compact={compact} />
      </button>

      <div className="flex flex-col gap-1.5">
        {!compact && <span className={label}>Prioritet</span>}
        <div
          role="radiogroup"
          aria-label="Prioritet"
          className={`grid grid-cols-3 gap-[3px] bg-[#F0F0EC] p-[3px] ${compact ? "rounded-[10px]" : "rounded-xl"}`}
        >
          {([1, 2, 3] as const).map((p) => (
            <button
              key={p}
              role="radio"
              aria-checked={item.prio === p}
              onClick={() => list.setPrio(item.id, p)}
              className={`flex items-center justify-center px-1 font-semibold whitespace-nowrap ${
                compact ? "h-[30px] gap-[5px] rounded-lg text-xs" : "h-[42px] gap-1.5 rounded-[10px] text-sm"
              } ${item.prio === p ? "bg-paper shadow-[0_1px_3px_rgba(23,22,28,0.16)]" : ""}`}
            >
              <PrioMark prio={p} size={compact ? 13 : 15} />
              {PRIORITIES[p].label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className={label}>Rätter &amp; bjudningar</span>
        <ItemTags itemId={item.id} tagIds={item.tagIds} list={list} compact={compact} onNewTag={onNewTag} />
      </div>

      <div className={compact ? "flex flex-col gap-1.5" : "flex flex-col gap-2 rounded-[14px] bg-[#F4F4F1] p-3"}>
        <div className={`flex items-baseline justify-between gap-2 ${label}`}>
          <span>Avdelning</span>
          <span className={`text-right font-medium text-muted ${compact ? "" : "text-xs"}`}>{placementNote(placement)}</span>
        </div>
        <div
          ref={departments}
          role="radiogroup"
          aria-label="Avdelning"
          className={`flex overflow-x-auto [scrollbar-width:none] ${compact ? "gap-1" : "-mx-3 gap-1.5 px-3"}`}
        >
          {PICKABLE.map((d) => {
            const on = placement.cat === d.id;
            return (
              <button
                key={d.id}
                role="radio"
                aria-checked={on}
                onClick={() => list.setCat(item.id, d.id)}
                className={`inline-flex flex-none items-center gap-[5px] rounded-full border font-medium whitespace-nowrap ${
                  compact ? "h-[26px] px-2 text-xs" : "h-[34px] px-2.5 text-[13px]"
                } ${on ? "border-ink bg-ink text-white" : "border-[#E2E2DC] bg-paper text-ink"}`}
              >
                <span className="size-1.5 rounded-xs" style={{ background: d.dot }} />
                {d.name}
              </button>
            );
          })}
        </div>
      </div>

      <DealLines
        rows={list.view.deals.all.filter((r) => view.deals.includes(r.deal))}
        source={dealSource(list)}
        compact={compact}
        label={label}
      />
      <DealLines
        rows={list.view.nextDeals.all.filter((r) => view.nextDeals.includes(r.deal))}
        source={dealSource(list)}
        compact={compact}
        label={label}
        title="Nästa vecka"
      />

      {compact ? (
        <div className="flex items-center justify-between">
          <button
            onClick={() => list.remove(item.id)}
            className="hover-ghost h-8 rounded-lg px-2 text-[13px] font-semibold text-[#B42318]"
          >
            Ta bort
          </button>
          <button
            onClick={() => {
              save();
              onClose();
            }}
            className="h-8 rounded-[9px] bg-accent px-4 text-[13px] font-semibold text-white hover:bg-[#36299F]"
          >
            Klar
          </button>
        </div>
      ) : (
        <div className="sheet-actions flex gap-2.5">
          <button
            onClick={() => {
              onClose();
              list.remove(item.id);
            }}
            className="h-[52px] flex-none rounded-[14px] border border-[#F1C4BF] bg-paper px-4 font-semibold text-[#B42318]"
          >
            Ta bort
          </button>
          <button
            onClick={() => {
              save();
              onClose();
            }}
            className="h-[52px] flex-1 rounded-[14px] bg-ink text-base font-semibold text-white"
          >
            Klar
          </button>
        </div>
      )}
    </>
  );
}

/** The dark bar that reports a change and offers to undo it. */
export function UndoBar({ list, className = "" }: { list: ListController; className?: string }) {
  if (!list.toast) return null;
  return (
    <div role="status" className={`flex items-center justify-between bg-ink text-white ${className}`}>
      <span className="min-w-0 py-1.5 leading-tight">{list.toast.text}</span>
      <button onClick={list.undo} className="flex-none px-3 font-semibold text-[#C3BDFF]">
        Ångra
      </button>
    </div>
  );
}

export function summary(list: ListController): string {
  return `${list.view.openCount} kvar · ${list.view.boughtCount} avbockade`;
}

/** A note next to the summary while changes have not reached the server. */
export function OfflineNote({ list }: { list: ListController }) {
  if (list.status !== "offline") return null;
  return (
    <span title="Ändringarna sparas på enheten och skickas när du är online igen." className="text-[#B05E00]">
      {" "}
      · offline, sparas här
    </span>
  );
}

export function markAllLabel(list: ListController): string {
  return list.view.filterLabel ? "Markera visade som köpta" : "Markera allt som köpt";
}
