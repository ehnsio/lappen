"use client";

import { useMemo, useState } from "react";
import { matcher } from "@/core/register";
import { DEAL_CHAINS } from "@/core/types";
import { genericDealRows } from "@/core/view";
import { useDeals } from "@/store/deals";
import { DealExplorer, type DealSource } from "./list/deals";
import { SiteNav } from "./SiteNav";

/**
 * This week's offers for anyone, with no list involved: nothing is "for you"
 * and nothing can be added. Inside a list the same explorer knows the list.
 */
export function DealsPage() {
  const deals = useDeals();
  const [chains, setChains] = useState<string[]>([...DEAL_CHAINS]);
  const all = useMemo(() => genericDealRows(deals, chains, matcher), [deals, chains]);

  const source: DealSource = {
    all,
    forYou: null,
    chains,
    setChain: (chain, on) => setChains((c) => (on ? [...c.filter((x) => x !== chain), chain] : c.filter((x) => x !== chain))),
    add: null,
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <main className="mx-auto flex w-full max-w-[560px] flex-1 flex-col gap-3 px-2.5 pt-4 pb-6">
        <div className="px-1.5">
          <h1 className="font-display text-2xl font-bold tracking-[-0.03em]">Veckans kampanjer</h1>
          <p className="mt-0.5 text-[13px] text-muted">Sök eller bläddra per avdelning bland veckans erbjudanden.</p>
        </div>
        <DealExplorer source={source} wide={false} />
        <p className="px-1.5 text-[11px] text-faint">Uppdateras varje vecka. Priserna kan skilja sig i din butik.</p>
      </main>
      <SiteNav current="deals" />
    </div>
  );
}
