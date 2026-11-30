"use client";

import { useEffect, useRef, useState } from "react";
import { CHAIN_STORES, MAX_STORES, RETIRED_STORE_IDS, type StoreInfo, type StoreRef } from "@/core/types";
import { dismissHint, useOpenHints } from "@/store/device";
import { track } from "@/store/track";
import { CheckIcon, PlusIcon, SearchIcon } from "../icons";
import { Hint } from "./Hint";
import { Sheet } from "./Sheet";

/** What the store views need: the stores followed, and a way to follow or drop one. */
export interface StoreChoice {
  stores: StoreRef[];
  setStore(store: StoreRef, on: boolean): void;
}

const km = (n: number) => `${n.toLocaleString("sv-SE", { maximumFractionDigits: n < 10 ? 1 : 0 })} km`;

function StoreRow({
  store,
  detail,
  on,
  full,
  onToggle,
}: {
  store: StoreRef;
  detail: string;
  on: boolean;
  /** No room for one more store. */
  full: boolean;
  onToggle(): void;
}) {
  const blocked = full && !on;
  return (
    <li className="border-b border-[#F1F1ED] last:border-0">
      <button
        onClick={blocked ? undefined : onToggle}
        aria-pressed={on}
        aria-disabled={blocked}
        aria-label={`${store.name}${detail ? `, ${detail}` : ""}`}
        className={`flex min-h-[56px] w-full items-center gap-3 px-3.5 py-2 text-left ${blocked ? "opacity-45" : ""}`}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">{store.name}</span>
          {detail && <span className="block truncate text-xs text-muted">{detail}</span>}
        </span>
        <span
          aria-hidden="true"
          className={`flex size-[26px] flex-none items-center justify-center rounded-full ${
            on ? "bg-accent text-white" : "bg-[#F1F1ED] text-[#3A3A36]"
          }`}
        >
          {on ? <CheckIcon size={13} strokeWidth={3} /> : <PlusIcon size={13} strokeWidth={2.6} />}
        </span>
      </button>
    </li>
  );
}

const sectionLabel = "text-xs font-bold tracking-[0.06em] text-ink-2 uppercase";
const group = "overflow-hidden rounded-[14px] border border-[#E9E9E4]";

/**
 * Choosing "Mina butiker": the stores followed, the chains that are followed as a whole,
 * and single stores found by name or by being near.
 */
export function StorePicker({ choice, center, onClose }: { choice: StoreChoice; center: boolean; onClose(): void }) {
  const { stores } = choice;
  const setStore = (store: StoreRef, on: boolean) => {
    track("store_changed", { chain: store.chain, on });
    choice.setStore(store, on);
  };
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<StoreInfo[] | null>(null);
  /** What the list below the field is showing, or why it is not. */
  const [state, setState] = useState<"idle" | "searching" | "locating" | "near" | "no-position" | "failed">("idle");
  const asked = useRef(0);
  const counted = useRef(false);
  const chosen = new Set(stores.map((s) => s.id));
  const full = stores.length >= MAX_STORES;
  const wholeChains = CHAIN_STORES.filter((s) => !chosen.has(s.id));

  const ask = async (params: string, done: "idle" | "near") => {
    const mine = ++asked.current;
    try {
      const res = await fetch(`/api/stores?${params}`);
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { stores: StoreInfo[] };
      // An answer to an earlier question must not replace a later one.
      if (mine !== asked.current) return;
      setFound(data.stores);
      setState(done);
      // A search by name asks again for every pause in the typing: the first answer is the one counted.
      if (done === "near" || !counted.current) track("stores_searched", { by: done === "near" ? "near" : "text", found: data.stores.length });
      if (done === "idle") counted.current = true;
    } catch {
      if (mine === asked.current) setState("failed");
    }
  };

  // Searching as one types, once the typing pauses.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const timer = setTimeout(() => void ask(`q=${encodeURIComponent(q)}`, "idle"), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const type = (value: string) => {
    setQuery(value);
    if (value.trim().length >= 2) setState("searching");
    else {
      asked.current++;
      setFound(null);
      setState("idle");
    }
  };

  const nearMe = () => {
    setQuery("");
    if (!navigator.geolocation) return setState("no-position");
    setState("locating");
    const mine = ++asked.current;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (mine !== asked.current) return;
        // To about a hundred metres: enough to find the nearest stores, and no more is sent.
        void ask(`lat=${pos.coords.latitude.toFixed(3)}&lng=${pos.coords.longitude.toFixed(3)}`, "near");
      },
      () => {
        if (mine === asked.current) setState("no-position");
      },
      { maximumAge: 10 * 60 * 1000, timeout: 10_000 },
    );
  };

  const detail = (s: StoreInfo) =>
    [[s.address, s.city].filter(Boolean).join(", "), s.distanceKm === undefined ? "" : km(s.distanceKm)].filter(Boolean).join(" · ");

  return (
    <Sheet label="Mina butiker" onClose={onClose} center={center} className={center ? "max-h-[90dvh]" : "h-[90dvh]"}>
      <div className={`flex flex-col gap-1 px-4 ${center ? "pt-5" : "pt-3"}`}>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-[22px] font-bold tracking-[-0.02em]">Mina butiker</h2>
          <button onClick={onClose} className="h-9 rounded-full bg-accent-soft px-3.5 font-semibold text-accent-ink">
            Klar
          </button>
        </div>
        <p role="status" className="text-[13px] text-muted">
          {full
            ? `${MAX_STORES} av ${MAX_STORES} valda. Ta bort en för att välja en annan.`
            : `Kampanjerna visas för butikerna ni väljer, upp till ${MAX_STORES}. ${stores.length} valda.`}
        </p>
      </div>
      <div className="mt-3 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-6 *:flex-none">
        {stores.length > 0 && (
          <section aria-label="Valda butiker" className="flex flex-col gap-1.5">
            <h3 className={sectionLabel}>Valda</h3>
            <ul className={group}>
              {stores.map((s) => (
                <StoreRow
                  key={s.id}
                  store={s}
                  detail={
                    CHAIN_STORES.some((c) => c.id === s.id)
                      ? "Alla butiker"
                      : RETIRED_STORE_IDS.includes(s.id)
                        ? "Välj er egen butik nedan"
                        : ""
                  }
                  on
                  full={full}
                  onToggle={() => setStore(s, false)}
                />
              ))}
            </ul>
          </section>
        )}

        <section aria-label="Hitta butik" className="flex flex-col gap-2">
          <h3 className={sectionLabel}>Hitta din ICA-, Coop- eller Hemköp-butik</h3>
          <p className="-mt-1 text-[13px] text-muted">Hos ICA, Coop och Hemköp har varje butik sina egna kampanjer.</p>
          <div className="flex gap-2">
            <div className="add-field flex h-12 min-w-0 flex-1 items-center gap-2 rounded-xl border-[1.5px] border-line bg-[#FBFBFA] px-3 transition-shadow">
              <SearchIcon size={17} className="flex-none text-muted" />
              <label htmlFor="store-search" className="sr-only">
                Sök butik
              </label>
              <input
                id="store-search"
                type="search"
                value={query}
                onChange={(e) => type(e.target.value)}
                placeholder="Namn, gata eller ort"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="search"
                className="h-full min-w-0 flex-1 bg-transparent text-base outline-none"
              />
            </div>
            <button
              onClick={nearMe}
              aria-pressed={state === "near"}
              className={`h-12 flex-none rounded-xl border px-3.5 text-sm font-semibold ${
                state === "near" ? "border-ink bg-ink text-white" : "border-line bg-paper"
              }`}
            >
              Nära mig
            </button>
          </div>
          {state === "locating" && <p className="text-[13px] text-muted">Hämtar din plats …</p>}
          {state === "searching" && !found && <p className="text-[13px] text-muted">Söker …</p>}
          {state === "no-position" && (
            <p className="text-[13px] text-muted">Det gick inte att få din plats. Sök på butikens namn, gata eller ort i stället.</p>
          )}
          {state === "failed" && <p className="text-[13px] text-muted">Det gick inte att hämta butiker just nu. Försök igen om en stund.</p>}
          {found && state !== "failed" && state !== "locating" && state !== "no-position" && (
            <>
              {found.length === 0 ? (
                <p className="text-[13px] text-muted">
                  {state === "near" ? "Hittade inga butiker i närheten." : `Ingen butik matchar ”${query.trim()}”.`}
                </p>
              ) : (
                <ul aria-label={state === "near" ? "Butiker nära dig" : "Sökträffar"} className={group}>
                  {found.map((s) => (
                    <StoreRow
                      key={s.id}
                      store={{ id: s.id, chain: s.chain, name: s.name }}
                      detail={detail(s)}
                      on={chosen.has(s.id)}
                      full={full}
                      onToggle={() => setStore({ id: s.id, chain: s.chain, name: s.name }, !chosen.has(s.id))}
                    />
                  ))}
                </ul>
              )}
            </>
          )}
        </section>

        {wholeChains.length > 0 && (
          <section aria-label="Hela kedjor" className="flex flex-col gap-1.5">
            <h3 className={sectionLabel}>Hela kedjor</h3>
            <ul className={group}>
              {wholeChains.map((s) => (
                <StoreRow key={s.id} store={s} detail="Alla butiker" on={false} full={full} onToggle={() => setStore(s, true)} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </Sheet>
  );
}

/**
 * "Mina butiker" as a row of chips: the stores followed, each opening the picker, and one to
 * add more. Until the picker has been opened once, a tip under the chips says that stores
 * can be chosen: nothing else on the page gives that away.
 */
export function StoreChips({ choice, compact }: { choice: StoreChoice; compact: boolean }) {
  const [open, setOpen] = useState(false);
  const tip = useOpenHints().has("stores");
  const pick = () => {
    dismissHint("stores");
    track("view_opened", { view: "stores" });
    setOpen(true);
  };
  const size = compact ? "h-[26px] px-[9px] text-xs" : "h-[34px] px-3 text-[13px]";
  return (
    <>
      <div className={`flex min-w-0 flex-wrap ${compact ? "gap-1" : "gap-1.5"}`}>
        {choice.stores.map((s) => (
          <button
            key={s.id}
            onClick={pick}
            aria-label={`${s.name}, ändra butiker`}
            className={`max-w-[220px] truncate rounded-full border border-accent bg-accent-soft font-semibold text-accent-ink ${size}`}
          >
            {s.name}
          </button>
        ))}
        <button onClick={pick} className={`flex-none rounded-full border border-dashed border-[#B9B9B2] font-medium text-ink-2 ${size}`}>
          {choice.stores.length >= MAX_STORES ? "Ändra" : "+ Lägg till butik"}
        </button>
      </div>
      {tip && (
        <Hint onClose={() => dismissHint("stores")} className="basis-full">
          <strong>Välj era butiker.</strong> Hos ICA och Coop har varje butik sina egna kampanjer. Lidl och Willys Hemma finns
          också att lägga till.{" "}
          <button onClick={pick} className="font-semibold underline underline-offset-2">
            Välj butiker
          </button>
        </Hint>
      )}
      {open && <StorePicker choice={choice} center={compact} onClose={() => setOpen(false)} />}
    </>
  );
}
