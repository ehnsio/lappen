"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { newSlug, useKnownLists } from "@/store/device";
import { listStore } from "@/store/list-store";
import { ChecklistIcon, PlusIcon } from "./icons";
import { NewListDialog } from "./list/dialogs";
import { SiteNav } from "./SiteNav";

export function Start() {
  const router = useRouter();
  const lists = useKnownLists();
  const [naming, setNaming] = useState(false);

  // The name is the list's first change. It waits on this device and reaches the
  // server when the list opens, so a list never exists there under a placeholder name.
  const create = (name: string) => {
    const slug = newSlug();
    listStore(slug).dispatch({ type: "setName", name });
    router.push(`/l/${slug}`);
  };

  return (
    <>
    <main className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center gap-6 px-4 py-10">
      <div className="flex flex-col items-start gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl bg-ink text-white">
          <ChecklistIcon size={22} />
        </span>
        <h1 className="font-display text-4xl font-bold tracking-[-0.035em]">Lappen</h1>
        <p className="text-muted">En delad handlingslista för hushållet. Ingen inloggning: listan finns på sin egen länk.</p>
      </div>

      {lists.length > 0 && (
        <section aria-labelledby="my-lists" className="flex flex-col gap-2">
          <h2 id="my-lists" className="text-xs font-bold tracking-[0.06em] text-ink-2 uppercase">
            Mina listor
          </h2>
          <ul className="overflow-hidden rounded-[18px] bg-paper shadow-[0_1px_0_rgba(23,22,28,0.03),0_10px_30px_-18px_rgba(23,22,28,0.2)]">
            {lists.map((l) => (
              <li key={l.slug} className="border-b border-[#F2F2EF] last:border-0">
                <Link href={`/l/${l.slug}`} className="hover-nav flex h-[52px] items-center px-4 font-semibold">
                  {l.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <button
        onClick={() => setNaming(true)}
        className="flex h-[52px] items-center justify-center gap-2 rounded-[14px] bg-accent text-base font-semibold text-white hover:bg-[#36299F]"
      >
        <PlusIcon size={18} />
        Ny lista
      </button>
    </main>
    {naming && <NewListDialog create={create} onClose={() => setNaming(false)} />}
    <SiteNav current="list" />
    </>
  );
}
