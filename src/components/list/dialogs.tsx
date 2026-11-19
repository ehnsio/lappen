"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { shoppingDay } from "@/core/text";
import { askForChooser, forgetList, setDeviceName } from "@/store/device";
import { listStore } from "@/store/list-store";
import { track } from "@/store/track";
import { DotsIcon } from "../icons";
import { IntroBody } from "./Intro";
import { markAllLabel } from "./parts";
import { Sheet } from "./Sheet";
import type { ListController } from "./use-list";

export type DialogKind = "share" | "rename" | "name" | "delete" | "members" | "intro";

const title = "font-display text-[22px] font-bold tracking-[-0.02em]";
const body = "text-sm text-ink-2";
const field = "h-[50px] rounded-xl border border-[#DADAD3] px-3 text-base text-ink";
const primary = "h-[52px] rounded-[14px] bg-accent px-4 text-base font-semibold text-white hover:bg-[#36299F]";
const secondary = "h-[52px] rounded-[14px] border border-line bg-paper px-4 text-base font-semibold";

/** A one-field form: used for the list's name and for the person's name. */
function NameForm({
  label,
  initial,
  placeholder,
  submit = "Spara",
  save,
  inputRef,
}: {
  label: string;
  initial: string;
  placeholder: string;
  submit?: string;
  save(value: string): void;
  inputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const [value, setValue] = useState(initial);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) save(value.trim());
      }}
    >
      <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-ink-2">
        {label}
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder}
          maxLength={30}
          autoComplete="off"
          enterKeyHint="done"
          className={field}
        />
      </label>
      <button type="submit" className={primary}>
        {submit}
      </button>
    </form>
  );
}

/**
 * Asks what a new list should be called. Nothing exists until the name is given:
 * `create` gets it and makes the list.
 */
export function NewListDialog({ create, onClose }: { create(name: string): void; onClose(): void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <Sheet label="Ny lista" onClose={onClose} initialFocus={input}>
      <div className="flex flex-col gap-4 px-4 pt-3 pb-5">
        <h2 className={title}>Vad ska listan heta?</h2>
        <p className={body}>Namnet syns för alla som får länken. Du kan byta det senare.</p>
        <NameForm
          label="Listans namn"
          initial=""
          placeholder="T.ex. Hemma"
          submit="Skapa listan"
          inputRef={input}
          save={create}
        />
      </div>
    </Sheet>
  );
}

function ShareBody({ onClose }: { onClose(): void }) {
  const [copied, setCopied] = useState(false);
  const url = window.location.href;
  const canShare = typeof navigator.share === "function";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      track("list_shared", { via: "copy" });
    } catch {
      // Clipboard blocked: the link is selectable in the field.
    }
  };

  return (
    <>
      <h2 className={title}>Dela listan</h2>
      <p className={body}>
        Alla som har länken kan se och ändra listan, utan att logga in. Skicka den bara till dem som ska handla med dig.
      </p>
      <input
        readOnly
        aria-label="Länk till listan"
        value={url}
        onFocus={(e) => e.currentTarget.select()}
        className={`${field} text-sm text-muted`}
      />
      <div className="flex flex-col gap-2.5">
        {canShare && (
          <button
            onClick={() =>
              navigator
                .share({ title: "Lappen", url })
                .then(() => track("list_shared", { via: "send" }))
                .catch(() => {})
            }
            className={primary}
          >
            Skicka länken…
          </button>
        )}
        <button onClick={copy} className={canShare ? secondary : primary}>
          {copied ? "Länken är kopierad" : "Kopiera länken"}
        </button>
        <button onClick={onClose} className="h-10 text-sm text-ink-2">
          Stäng
        </button>
      </div>
    </>
  );
}

function DeleteBody({ list, onClose }: { list: ListController; onClose(): void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const leave = (forEveryone: boolean) => {
    track("list_left", { for_everyone: forEveryone });
    listStore(list.slug).forget();
    forgetList(list.slug);
    askForChooser();
    router.push("/");
  };
  const deleteForAll = async () => {
    setBusy(true);
    setError(false);
    if (await listStore(list.slug).deleteForEveryone()) leave(true);
    else {
      setError(true);
      setBusy(false);
    }
  };

  return (
    <>
      <h2 className={title}>Ta bort ”{list.state.name}”</h2>
      <p className={body}>
        <strong>Ta bort härifrån</strong> tar bara bort listan från den här enheten. Den finns kvar för alla andra, och
        du kommer tillbaka till den med länken.
      </p>
      <p className={body}>
        <strong>Radera för alla</strong> tömmer listan för alla som har länken. Det går inte att ångra.
      </p>
      {error && (
        <p role="alert" className="text-sm font-semibold text-[#B42318]">
          Det gick inte att nå servern. Försök igen när du är online.
        </p>
      )}
      <div className="flex flex-col gap-2.5">
        <button onClick={() => leave(false)} disabled={busy} className={secondary}>
          Ta bort härifrån
        </button>
        <button
          onClick={deleteForAll}
          disabled={busy}
          className="h-[52px] rounded-[14px] bg-[#B42318] px-4 text-base font-semibold text-white disabled:opacity-60"
        >
          {busy ? "Raderar…" : "Radera för alla"}
        </button>
        <button onClick={onClose} className="h-10 text-sm text-ink-2">
          Avbryt
        </button>
      </div>
    </>
  );
}

/** "idag", "igår" or "12/11": the day someone last had the list open. */
function lastSeen(iso: string): string {
  const day = shoppingDay(iso);
  const today = shoppingDay(new Date());
  if (day >= today) return "idag";
  if (day === shoppingDay(new Date(Date.now() - 24 * 3600_000))) return "igår";
  return `${Number(day.slice(8, 10))}/${Number(day.slice(5, 7))}`;
}

function MembersBody({ list, onClose }: { list: ListController; onClose(): void }) {
  return (
    <>
      <h2 className={title}>Vilka är med</h2>
      <p className={body}>Alla som har öppnat listan med länken. Det finns inga konton: varje enhet syns med det namn den har angett.</p>
      <ul aria-label="Medlemmar" className="overflow-hidden rounded-[14px] border border-[#E9E9E4]">
        {list.members.map((m) => (
          <li key={m.id} className="flex min-h-[52px] items-center gap-3 border-b border-[#F1F1ED] px-3.5 last:border-0">
            <span className="flex size-8 flex-none items-center justify-center rounded-full bg-accent-soft text-sm font-bold text-accent-ink">
              {(m.name || "?").charAt(0).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1 truncate font-semibold">
              {m.name || "Utan namn"}
              {m.me && <span className="font-normal text-muted"> · du</span>}
            </span>
            <span className="flex-none text-xs text-muted">Senast {lastSeen(m.seenAt)}</span>
          </li>
        ))}
      </ul>
      <div className="sheet-actions flex">
        <button onClick={onClose} className={`${secondary} flex-1`}>
          Stäng
        </button>
      </div>
    </>
  );
}

const LABELS: Record<DialogKind, string> = {
  intro: "Så funkar Lappen",
  members: "Vilka är med",
  share: "Dela listan",
  rename: "Byt namn på listan",
  name: "Ditt namn",
  delete: "Ta bort listan",
};

/** The dialogs reached from the list menu. `center` shows them as centred dialogs on wide screens. */
export function ListDialog({
  kind,
  list,
  center,
  onClose,
}: {
  kind: DialogKind;
  list: ListController;
  center: boolean;
  onClose(): void;
}) {
  const input = useRef<HTMLInputElement>(null);
  let content: ReactNode;

  if (kind === "intro") content = <IntroBody onClose={onClose} />;
  else if (kind === "share") content = <ShareBody onClose={onClose} />;
  else if (kind === "members") content = <MembersBody list={list} onClose={onClose} />;
  else if (kind === "delete") content = <DeleteBody list={list} onClose={onClose} />;
  else if (kind === "rename") {
    content = (
      <>
        <h2 className={title}>Byt namn på listan</h2>
        <NameForm
          label="Listans namn"
          initial={list.state.name}
          placeholder="T.ex. Hemma"
          inputRef={input}
          save={(name) => {
            list.rename(name);
            onClose();
          }}
        />
      </>
    );
  } else {
    content = (
      <>
        <h2 className={title}>Vad heter du?</h2>
        <p className={body}>Namnet visas för de andra på listan när du bockar av något, till exempel ”Sam 17:42”.</p>
        <NameForm
          label="Ditt namn"
          initial={list.myName}
          placeholder="Förnamn räcker"
          inputRef={input}
          save={(name) => {
            setDeviceName(name);
            track("name_set");
            onClose();
          }}
        />
      </>
    );
  }

  return (
    <Sheet
      label={LABELS[kind]}
      onClose={onClose}
      center={center}
      initialFocus={kind === "rename" || kind === "name" ? input : undefined}
    >
      <div className={`flex flex-col gap-4 overflow-y-auto px-4 ${kind === "members" ? "" : "pb-5"} ${center ? "pt-5" : "pt-3"}`}>
        {content}
      </div>
    </Sheet>
  );
}

/** The "⋯" menu for a list. `bulk` adds the mark-all and clear actions, which desktop shows as buttons instead. */
export function ListMenu({
  list,
  bulk,
  buttonClass,
  onOpen,
}: {
  list: ListController;
  bulk: boolean;
  buttonClass: string;
  onOpen(kind: DialogKind): void;
}) {
  const [open, setOpen] = useState(false);
  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  const item = "h-11 rounded-lg px-3 text-left hover-nav";

  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} aria-label="Fler val" aria-expanded={open} className={buttonClass}>
        <DotsIcon size={18} />
      </button>
      {open && (
        <>
          <button aria-label="Stäng menyn" tabIndex={-1} onClick={() => setOpen(false)} className="fixed inset-0 z-10 cursor-default" />
          <div
            role="menu"
            className="absolute top-full right-0 z-20 mt-2 flex w-60 flex-col rounded-[14px] border border-[#E2E2DC] bg-paper p-1.5 text-[15px] shadow-[0_12px_32px_rgba(0,0,0,0.16)]"
          >
            {bulk && (
              <>
                <button role="menuitem" onClick={run(list.markAll)} className={item}>
                  {markAllLabel(list)}
                </button>
                <button role="menuitem" onClick={run(list.clearBought)} className={item}>
                  Rensa avbockade nu
                </button>
              </>
            )}
            <button role="menuitem" onClick={run(() => onOpen("share"))} className={item}>
              Dela listan…
            </button>
            <button role="menuitem" onClick={run(() => onOpen("members"))} className={item}>
              Vilka är med ({list.members.length})
            </button>
            <button role="menuitem" onClick={run(() => onOpen("rename"))} className={item}>
              Byt namn på listan…
            </button>
            <button role="menuitem" onClick={run(() => onOpen("name"))} className={item}>
              Ditt namn{list.myName ? `: ${list.myName}` : "…"}
            </button>
            <button role="menuitem" onClick={run(() => onOpen("intro"))} className={item}>
              Så funkar Lappen
            </button>
            <button role="menuitem" onClick={run(() => onOpen("delete"))} className={`${item} text-[#B42318]`}>
              Ta bort listan…
            </button>
          </div>
        </>
      )}
    </div>
  );
}
