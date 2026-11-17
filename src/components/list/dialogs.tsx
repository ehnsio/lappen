"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { forgetList, setDeviceName } from "@/store/device";
import { listStore } from "@/store/list-store";
import { DotsIcon } from "../icons";
import { markAllLabel } from "./parts";
import { Sheet } from "./Sheet";
import type { ListController } from "./use-list";

export type DialogKind = "share" | "rename" | "name" | "delete";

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
  save,
  inputRef,
}: {
  label: string;
  initial: string;
  placeholder: string;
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
        Spara
      </button>
    </form>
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
          <button onClick={() => navigator.share({ title: "Lappen", url }).catch(() => {})} className={primary}>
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

  const leave = () => {
    listStore(list.slug).forget();
    forgetList(list.slug);
    router.push("/listor");
  };
  const deleteForAll = async () => {
    setBusy(true);
    setError(false);
    if (await listStore(list.slug).deleteForEveryone()) leave();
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
        <button onClick={leave} disabled={busy} className={secondary}>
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

const LABELS: Record<DialogKind, string> = {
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

  if (kind === "share") content = <ShareBody onClose={onClose} />;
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
      <div className={`flex flex-col gap-4 px-4 pb-5 ${center ? "pt-5" : "pt-3"}`}>{content}</div>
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
            <button role="menuitem" onClick={run(() => onOpen("rename"))} className={item}>
              Byt namn på listan…
            </button>
            <button role="menuitem" onClick={run(() => onOpen("name"))} className={item}>
              Ditt namn{list.myName ? `: ${list.myName}` : "…"}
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
