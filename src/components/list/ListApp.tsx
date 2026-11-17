"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { forgetList } from "@/store/device";
import { listStore } from "@/store/list-store";
import { DesktopList } from "./Desktop";
import { ListDialog, type DialogKind } from "./dialogs";
import { MobileList } from "./Mobile";
import { useListController } from "./use-list";

/** From this width the three-column desktop layout has room. */
const DESKTOP = "(min-width: 900px)";

function useIsDesktop(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const mq = window.matchMedia(DESKTOP);
      mq.addEventListener("change", listener);
      return () => mq.removeEventListener("change", listener);
    },
    () => window.matchMedia(DESKTOP).matches,
    () => false,
  );
}

export function ListApp() {
  const { slug } = useParams<{ slug: string }>();
  const list = useListController(slug);
  const desktop = useIsDesktop();
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const [askedName, setAskedName] = useState(false);

  // The list lives on the device, so there is nothing to show until hydration.
  if (!list) return null;

  if (list.status === "deleted") {
    return (
      <main className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center gap-4 px-4 py-10">
        <h1 className="font-display text-3xl font-bold tracking-[-0.03em]">Listan har tagits bort</h1>
        <p className="text-muted">Någon med länken har raderat den här listan för alla.</p>
        <Link
          href="/listor"
          onClick={() => {
            listStore(slug).forget();
            forgetList(slug);
          }}
          className="flex h-[52px] items-center justify-center rounded-[14px] bg-ink font-semibold text-white"
        >
          Till mina listor
        </Link>
      </main>
    );
  }

  // The first time on this device: ask who is shopping, once per visit.
  const shown = dialog ?? (!list.myName && !askedName ? "name" : null);
  const close = () => {
    setDialog(null);
    setAskedName(true);
  };

  return (
    <>
      {desktop ? <DesktopList list={list} onDialog={setDialog} /> : <MobileList list={list} onDialog={setDialog} />}
      {shown && <ListDialog key={shown} kind={shown} list={list} center={desktop} onClose={close} />}
    </>
  );
}
