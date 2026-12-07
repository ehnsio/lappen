"use client";

import { useEffect, useMemo, useState } from "react";
import { matcher } from "@/core/register";
import { DEFAULT_STORES, MAX_STORES, STORE_ID_PATTERN, type StoreRef } from "@/core/types";
import { genericDealRows } from "@/core/view";
import { nextWeek, splitWeeks } from "@/core/weeks";
import { useDeals, useToday } from "@/store/deals";
import { track } from "@/store/track";
import { DealExplorer, type DealSource } from "./list/deals";
import { SiteNav } from "./SiteNav";

const KEY = "lappen:stores";

/** The stores this device looks at when no list is involved. */
function readStores(): StoreRef[] | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!Array.isArray(saved)) return null;
    return (saved as StoreRef[])
      .filter((s) => s && STORE_ID_PATTERN.test(s.id) && typeof s.name === "string" && typeof s.chain === "string")
      .slice(0, MAX_STORES);
  } catch {
    return null;
  }
}

/**
 * This week's offers for anyone, with no list involved: nothing is "for you"
 * and nothing can be added. Inside a list the same explorer knows the list.
 */
export function DealsPage() {
  const [stores, setStores] = useState<StoreRef[]>([...DEFAULT_STORES]);
  // What the device chose before is only known once the page is in the browser.
  useEffect(() => {
    track("view_opened", { view: "offers_page" });
    const saved = readStores();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the device's storage
    if (saved) setStores(saved);
  }, []);
  const ids = useMemo(() => stores.map((s) => s.id), [stores]);
  const deals = useDeals(ids);
  const today = useToday();
  const weeks = useMemo(() => (today ? splitWeeks(deals, today) : { now: [], next: [] }), [deals, today]);
  const all = useMemo(() => genericDealRows(weeks.now, ids, matcher), [weeks, ids]);
  const next = useMemo(() => genericDealRows(weeks.next, ids, matcher, true), [weeks, ids]);

  const source: DealSource = {
    all,
    forYou: null,
    next: { all: next, forYou: null, from: today ? nextWeek(today).from : "" },
    stores,
    setStore: (store, on) => {
      const rest = stores.filter((s) => s.id !== store.id);
      if (on && rest.length >= MAX_STORES) return;
      const next = on ? [...rest, store] : rest;
      setStores(next);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Storage blocked: the choice holds for this visit.
      }
    },
    add: null,
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col gap-3 px-2.5 pt-4 pb-6">
        <div className="px-1.5">
          <h1 className="font-display text-2xl font-bold tracking-[-0.03em]">Veckans kampanjer</h1>
          <p className="mt-0.5 text-[13px] text-muted">
            Sök eller bläddra per avdelning bland veckans erbjudanden, och nästa veckas när de är ute.
          </p>
        </div>
        <DealExplorer source={source} wide={false} />
        <p className="px-1.5 text-[11px] text-faint">Uppdateras varje vecka. Priserna kan skilja sig i din butik.</p>
      </main>
      <SiteNav current="deals" />
    </div>
  );
}
