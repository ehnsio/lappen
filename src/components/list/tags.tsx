"use client";

import { useState, type RefObject } from "react";
import { TAG_STYLES, tagStyle, type Tag } from "@/core/types";
import type { ListController } from "./use-list";

/** Overlapping colour dots for the dishes an item belongs to. */
export function TagDots({ tags, size = 8 }: { tags: Tag[]; size?: number }) {
  return (
    <span role="img" aria-label={tags.map((t) => t.name).join(", ")} className="inline-flex flex-none pl-0.5">
      {tags.map((t) => (
        <span
          key={t.id}
          className="-ml-0.5 rounded-full shadow-[0_0_0_1.5px_#FFFFFF]"
          style={{ width: size, height: size, background: tagStyle(t).dot }}
        />
      ))}
    </span>
  );
}

/** Checkboxes for which dishes an item belongs to, plus "+ Ny". */
export function ItemTags({
  itemId,
  tagIds,
  list,
  compact,
  onNewTag,
}: {
  itemId: string;
  tagIds: string[];
  list: ListController;
  compact: boolean;
  onNewTag(): void;
}) {
  return (
    // One row that scrolls sideways, out to the edges of the sheet, however many dishes there are.
    <div className={`-mx-4 flex overflow-x-auto px-4 [scrollbar-width:none] ${compact ? "gap-[5px]" : "gap-2"}`}>
      {list.state.tags.map((t) => {
        const on = tagIds.includes(t.id);
        const style = tagStyle(t);
        return (
          <button
            key={t.id}
            role="checkbox"
            aria-checked={on}
            onClick={() => list.toggleItemTag(itemId, t.id)}
            className={`inline-flex flex-none items-center gap-1.5 rounded-full font-semibold whitespace-nowrap ${
              compact ? "h-7 border px-2.5 text-xs" : "h-10 border-[1.5px] px-3 text-sm"
            }`}
            style={{ borderColor: on ? style.dot : "#E2E2DD", background: on && compact ? style.bg : "#FFFFFF" }}
          >
            <span className={`rounded-full ${compact ? "size-[7px]" : "size-2"}`} style={{ background: style.dot }} />
            {t.name}
            {on && !compact && (
              <span aria-hidden="true" className="text-accent">
                ✓
              </span>
            )}
          </button>
        );
      })}
      <button
        onClick={onNewTag}
        className={`flex-none rounded-full border border-dashed border-[#BDBCC2] whitespace-nowrap text-ink-2 ${
          compact ? "h-7 px-2.5 text-xs" : "h-10 px-3 text-sm"
        }`}
      >
        + Ny
      </button>
    </div>
  );
}

/**
 * The form for a new dish or gathering. `compact` is the desktop sidebar
 * version; otherwise it is laid out for the mobile sheet.
 */
export function TagForm({
  list,
  forItem,
  compact = false,
  nameRef,
  onDone,
  onCancel,
}: {
  list: ListController;
  /** Tag this item with the new dish instead of focusing the list on it. */
  forItem?: string;
  compact?: boolean;
  /** Lets the surrounding sheet put focus in the name field when it opens. */
  nameRef?: RefObject<HTMLInputElement | null>;
  onDone(): void;
  onCancel(): void;
}) {
  const [name, setName] = useState("");
  const [when, setWhen] = useState("");
  const [style, setStyle] = useState(list.state.tags.length % TAG_STYLES.length);
  const colors = TAG_STYLES[style];

  const save = () => {
    if (!name.trim()) return;
    list.createTag({ name, when, style, forItem });
    onDone();
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    }
  };

  const label = compact
    ? "flex flex-col gap-1 text-xs font-semibold text-ink-2"
    : "flex flex-col gap-1.5 text-[13px] font-semibold text-ink-2";
  const field = compact
    ? "rounded-[9px] border border-[#DCDCD6] px-2.5 py-2 text-sm font-normal text-ink"
    : "h-[50px] rounded-xl border border-[#DADAD3] px-3 text-base font-normal text-ink";

  const swatches = (
    <div role="radiogroup" aria-label="Färg" className={`flex ${compact ? "gap-2" : "gap-2.5"}`}>
      {TAG_STYLES.map((s, k) => (
        <button
          key={s.dot}
          role="radio"
          aria-checked={k === style}
          aria-label={`Färg ${k + 1}`}
          onClick={() => setStyle(k)}
          className={`rounded-full ${compact ? "size-6 border-2 shadow-[inset_0_0_0_2px_#FFFFFF]" : "size-11 border-[3px] shadow-[inset_0_0_0_3px_#FFFFFF]"}`}
          style={{ background: s.dot, borderColor: k === style ? "#1A1A1A" : "transparent" }}
        />
      ))}
    </div>
  );

  return (
    <>
      <label className={label}>
        Namn
        <input
          ref={nameRef}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="T.ex. Kräftskiva"
          autoComplete="off"
          enterKeyHint="done"
          autoFocus={compact}
          className={field}
        />
      </label>
      <label className={label}>
        När (valfritt)
        <input
          value={when}
          onChange={(e) => setWhen(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="T.ex. lör 28/11"
          autoComplete="off"
          enterKeyHint="done"
          className={field}
        />
      </label>
      {compact ? (
        <>
          {swatches}
          <div className="flex justify-end gap-1.5">
            <button onClick={onCancel} className="hover-ghost h-8 rounded-lg px-3 font-medium">
              Avbryt
            </button>
            <button onClick={save} className="h-8 rounded-lg bg-accent px-3.5 font-semibold text-white hover:bg-[#36299F]">
              Skapa
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <span className="text-[13px] font-semibold text-ink-2">Färg</span>
            {swatches}
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-[#F4F4F1] p-3">
            <span className="text-[13px] text-muted">Förhandsvisning</span>
            <span
              className="inline-flex h-7 items-center gap-[5px] rounded-full px-2.5 text-[13px] font-semibold"
              style={{ background: colors.bg, color: colors.fg }}
            >
              <span className="size-[7px] rounded-full" style={{ background: colors.dot }} />
              {name.trim() || "Namn"}
            </span>
          </div>
          <div className="sheet-actions flex">
            <button onClick={save} className="h-[52px] flex-1 rounded-[14px] bg-accent text-base font-semibold text-white">
              {forItem ? "Skapa" : "Skapa och lägg till varor"}
            </button>
          </div>
        </>
      )}
    </>
  );
}

/** "lör 21/11 · 2/5" — when the dish is and how much of it is bought. */
export function tagMeta(t: { tag: Tag; bought: number; total: number }, suffix = ""): string {
  const progress = `${t.bought}/${t.total}${suffix}`;
  return t.tag.when ? `${t.tag.when} · ${progress}` : progress;
}
