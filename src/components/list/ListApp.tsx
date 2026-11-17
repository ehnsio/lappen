"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { askForChooser, chooserDone, forgetList, introDone, useIntroSeen } from "@/store/device";
import { listStore, useListSnapshot } from "@/store/list-store";
import { ListDialog, type DialogKind } from "./dialogs";
import { MobileList } from "./Mobile";
import { useListController } from "./use-list";

export function ListApp() {
  const { slug } = useParams<{ slug: string }>();
  const list = useListController(slug);
  const status = useListSnapshot(slug)?.status;
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  // Being in a list uses up any request to see the chooser: the next visit home goes to a list again.
  useEffect(() => chooserDone(), []);
  const [askedName, setAskedName] = useState(false);
  const introSeen = useIntroSeen();

  if (status === "deleted" || status === "missing") {
    const gone = status === "deleted";
    return (
      <main className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center gap-4 px-4 py-10">
        <h1 className="font-display text-3xl font-bold tracking-[-0.03em]">
          {gone ? "Listan har tagits bort" : "Listan finns inte"}
        </h1>
        <p className="text-muted">
          {gone
            ? "Någon med länken har raderat den här listan för alla."
            : "Det finns ingen lista på den här länken. Kontrollera att hela länken kom med."}
        </p>
        <Link
          href="/"
          onClick={() => {
            askForChooser();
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

  // The list lives on the device, so there is nothing to show until hydration,
  // or until the server has answered for a link this device has not seen before.
  if (!list) return null;

  // The first time on this device: show how the app works, then ask who is shopping, once per visit.
  const shown = dialog ?? (!introSeen ? "intro" : !list.myName && !askedName ? "name" : null);
  const close = () => {
    setDialog(null);
    if (shown === "intro") introDone();
    else setAskedName(true);
  };

  return (
    <>
      <MobileList list={list} onDialog={setDialog} />
      {shown && <ListDialog key={shown} kind={shown} list={list} center={false} onClose={close} />}
    </>
  );
}
