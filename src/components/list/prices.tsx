"use client";

import { useRef, useState } from "react";
import { cleanQuery, comparePriceOf, formatUnitPrice, kronor, parsePrice, storeSearchUrl } from "@/core/price";
import { PRICE_SEARCH, type KnownPrice, type ShelfProduct } from "@/core/types";
import type { ItemView } from "@/core/view";
import { track } from "@/store/track";
import { SearchIcon } from "../icons";
import { DealImage, shortDate, shortStoreName } from "./deals";
import { Sheet } from "./Sheet";
import type { ListController } from "./use-list";

/** The units a price can be typed in. A price picked from a store keeps the store's unit, whatever it is. */
const UNITS = ["kg", "l", "st"] as const;

interface Lookup {
  /** What was searched for, as it was sent. */
  query: string;
  status: "loading" | "done" | "failed";
  /** What the stores answered, cheapest first. */
  products: ShelfProduct[];
}

/**
 * What the household usually pays, on the item's row. It is said when no offer beats it,
 * so the row always tells where the thing is cheapest this week: an offer, or the usual place.
 */
export function KnownPriceBadge({ price }: { price: KnownPrice }) {
  return (
    <span
      title={`Vårt pris: ${[price.where, price.what].filter(Boolean).join(", ") || formatUnitPrice(price)}`}
      className="inline-flex h-[19px] items-center gap-[3px] rounded-md bg-[#ECECE7] px-1.5 font-semibold whitespace-nowrap text-ink-2"
    >
      <span className="sr-only">Vårt pris: </span>
      <strong>{price.where ? shortStoreName(price.where) : "Vårt pris"}</strong> {formatUnitPrice(price)}
    </span>
  );
}

/** "Willys och Hemköp". */
const listed = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} och ${names.at(-1)}`);

/**
 * What the stores' own searches say a thing costs, cheapest per kilo or litre first.
 * A tap on one makes it the household's price. Nothing is asked of a store until a
 * person asks: the search is theirs, and so are the words in it.
 */
function PriceLookup({
  lookup,
  initial,
  asked,
  unasked,
  center,
  onSearch,
  onPick,
  onClose,
}: {
  lookup: Lookup;
  initial: string;
  /** Names of the stores that are searched, and of the list's other stores, which cannot be. */
  asked: string[];
  unasked: string[];
  center: boolean;
  onSearch(query: string): void;
  onPick(product: ShelfProduct): void;
  onClose(): void;
}) {
  const [query, setQuery] = useState(initial);
  const storeName = (id: string) => PRICE_SEARCH[id] ?? id;
  return (
    <Sheet label="Pris i butik" onClose={onClose} center={center} className="max-h-[94dvh]">
      <div className={`flex min-h-0 flex-col gap-3 px-4 ${center ? "pt-5" : "pt-3"}`}>
        <h2 className="font-display text-[22px] leading-tight font-bold tracking-[-0.02em]">Vad kostar det i butiken?</h2>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            onSearch(query);
          }}
        >
          <div className="add-field flex min-w-0 flex-1 items-center gap-2 rounded-xl border-[1.5px] border-line bg-[#FBFBFA] px-3">
            <SearchIcon size={17} className="flex-none text-muted" />
            <label htmlFor="price-search" className="sr-only">
              Sök i butikerna
            </label>
            <input
              id="price-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              maxLength={40}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="search"
              className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none"
            />
          </div>
          <button type="submit" className="h-11 flex-none rounded-xl bg-ink px-4 text-sm font-semibold text-white">
            Sök
          </button>
        </form>

        <p role="status" className="text-[13px] text-muted">
          {lookup.status === "loading"
            ? "Hämtar priser…"
            : lookup.status === "failed"
              ? "Det gick inte att hämta priser just nu. Du kan ange priset själv."
              : lookup.products.length === 0
                ? `Inga träffar på ”${lookup.query}”. Pröva ett annat ord, eller ange priset själv.`
                : "Billigast per kilo eller liter först. Välj den ni brukar köpa."}
        </p>

        {lookup.products.length > 0 && (
          <ul aria-label="Priser i butik" className="min-h-0 overflow-y-auto rounded-[14px] border border-[#E9E9E4]">
            {lookup.products.map((p) => {
              const detail = [p.brand, p.volume].filter(Boolean).join(", ");
              return (
                <li key={`${p.storeId}|${p.title}|${detail}`} className="border-b border-[#F2F2EF] last:border-0">
                  <button
                    onClick={() => onPick(p)}
                    aria-label={`${p.title}${detail ? `, ${detail}` : ""}, ${storeName(p.storeId)}, ${formatUnitPrice(p.comparePrice)}`}
                    className="flex min-h-[56px] w-full items-center gap-3 py-1.5 pr-3.5 pl-2.5 text-left"
                  >
                    <DealImage deal={p} size={44} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{p.title}</span>
                      {/* Brand and size are what tell one from the next: on a line where they fit. */}
                      <span className="block truncate text-xs text-muted">
                        {[storeName(p.storeId), detail, p.price].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className="flex-none text-sm font-semibold whitespace-nowrap tabular-nums">{formatUnitPrice(p.comparePrice)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <p className="text-[11px] text-faint">
          Det ni söker på skickas till {listed(asked)}. Priset är butikens pris på nätet och kan skilja sig i er butik.
          {unasked.length > 0 && ` Hos ${listed(unasked)} går priset inte att hämta: ange det själv.`}
        </p>
        <div className="sheet-actions flex">
          <button onClick={onClose} className="h-[52px] flex-1 rounded-[14px] border border-line bg-paper font-semibold">
            Stäng
          </button>
        </div>
      </div>
    </Sheet>
  );
}

/**
 * "Vårt pris" on one item: what the household usually pays for it, per kilo, litre or
 * piece. It can be looked up in the stores that can be searched, or typed. Offers on the
 * item that are no cheaper are then not shown as offers.
 */
export function KnownPriceEditor({
  view,
  list,
  compact,
  label,
}: {
  view: ItemView;
  list: ListController;
  compact: boolean;
  /** Classes for the section heading, so it matches the editor's other headings. */
  label: string;
}) {
  const { item, price } = view;
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  // The unit the item's offers are priced in is the likeliest one for the household's own price.
  const offerUnit = comparePriceOf(view.deals[0] ?? view.dearer[0] ?? {})?.unit;
  const [unit, setUnit] = useState<string>(UNITS.find((u) => u === offerUnit) ?? "kg");
  /** The store a typed price is in: one of the list's, or none said. */
  const [storeId, setStoreId] = useState<string | null>(null);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  /** The search whose answer is wanted: an earlier one that answers late is dropped. */
  const latest = useRef("");
  const field = useRef<HTMLInputElement>(null);

  const searchable = list.stores.filter((s) => s.id in PRICE_SEARCH);
  const others = list.stores.filter((s) => !(s.id in PRICE_SEARCH));
  // Stores that answer a person but not Lappen: their own search is one tap away, and the price is typed.
  const outside = others.flatMap((s) => {
    const url = storeSearchUrl(s, item.text);
    return url ? [{ store: s, url }] : [];
  });

  const search = async (raw: string) => {
    const query = cleanQuery(raw);
    if (!query) {
      setLookup({ query: raw.trim(), status: "done", products: [] });
      return;
    }
    latest.current = query;
    setLookup({ query, status: "loading", products: [] });
    const answers = await Promise.all(
      searchable.map(async (s) => {
        try {
          const res = await fetch(`/api/prices?store=${s.id}&q=${encodeURIComponent(query)}`);
          return res.ok ? ((await res.json()) as { products: ShelfProduct[] }).products : null;
        } catch {
          return null;
        }
      }),
    );
    const found = answers.flatMap((a) => a ?? []);
    const failed = answers.every((a) => a === null);
    // How many stores and how many hits; never what was searched for.
    track("prices_searched", { stores: searchable.length, found: found.length, failed });
    if (latest.current !== query) return;
    // One list for all the stores, cheapest first in the unit most of the hits are priced in.
    const units = new Map<string, number>();
    for (const p of found) units.set(p.comparePrice.unit, (units.get(p.comparePrice.unit) ?? 0) + 1);
    const usual = [...units].sort((a, b) => b[1] - a[1])[0]?.[0];
    const products = found.sort(
      (a, b) =>
        Number(b.comparePrice.unit === usual) - Number(a.comparePrice.unit === usual) ||
        a.comparePrice.value - b.comparePrice.value,
    );
    setLookup({ query, status: failed ? "failed" : "done", products });
  };

  const openLookup = () => {
    track("view_opened", { view: "prices" });
    void search(item.text);
  };
  const startTyping = () => {
    setTyped(price ? kronor(price.value) : "");
    if (price && UNITS.some((u) => u === price.unit)) setUnit(price.unit);
    // The store the price is in now; with one store on the list, that one.
    const known = list.stores.find((s) => s.id === price?.storeId) ?? (list.stores.length === 1 ? list.stores[0] : null);
    setStoreId(known?.id ?? null);
    setTyping(true);
    // The field is on screen after this render.
    setTimeout(() => field.current?.focus(), 0);
  };
  const value = parsePrice(typed);

  const small = compact ? "text-[11px]" : "text-xs";
  const button = `rounded-xl border border-line bg-paper font-semibold ${compact ? "h-8 px-2.5 text-xs" : "h-11 px-3.5 text-sm"}`;

  return (
    <div className="flex flex-col gap-1.5">
      <span className={label}>Vårt pris</span>
      {typing ? (
        <form
          aria-label="Vårt pris"
          className={`flex flex-col gap-2 bg-[#F4F4F1] ${compact ? "rounded-[10px] p-2" : "rounded-[14px] p-3"}`}
          onSubmit={(e) => {
            e.preventDefault();
            if (!value) return;
            const store = list.stores.find((s) => s.id === storeId);
            list.setPrice(item.text, { value, unit, ...(store ? { where: store.name, storeId: store.id } : {}) }, "typed");
            setTyping(false);
          }}
        >
          <div className="flex gap-2">
            <label className="flex min-w-0 flex-1 items-center gap-1.5 rounded-xl border-[1.5px] border-[#DADAD3] bg-paper px-3">
              <span className="sr-only">Pris</span>
              <input
                ref={field}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                inputMode="decimal"
                placeholder="t.ex. 27,90"
                autoComplete="off"
                enterKeyHint="done"
                aria-invalid={typed.trim() !== "" && !value}
                className={`min-w-0 flex-1 bg-transparent outline-none ${compact ? "h-8 text-sm" : "h-11 text-base"}`}
              />
              <span className="flex-none text-sm text-muted">kr</span>
            </label>
            <div role="radiogroup" aria-label="Per" className="grid flex-none grid-cols-3 gap-[3px] rounded-xl bg-[#E6E6E1] p-[3px]">
              {UNITS.map((u) => (
                <button
                  key={u}
                  type="button"
                  role="radio"
                  aria-checked={unit === u}
                  onClick={() => setUnit(u)}
                  className={`rounded-[9px] font-semibold ${compact ? "px-2 text-xs" : "px-2.5 text-[13px]"} ${
                    unit === u ? "bg-paper shadow-[0_1px_3px_rgba(23,22,28,0.16)]" : ""
                  }`}
                >
                  /{u}
                </button>
              ))}
            </div>
          </div>
          {list.stores.length > 0 && (
            <div role="radiogroup" aria-label="Butik" className="flex flex-wrap items-center gap-1.5">
              <span className={`mr-0.5 text-muted ${small}`}>I vilken butik?</span>
              {list.stores.map((s) => {
                const on = storeId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    // A second tap takes the store away again: the price can be without one.
                    onClick={() => setStoreId(on ? null : s.id)}
                    className={`rounded-full border font-semibold ${compact ? "h-7 px-2.5 text-xs" : "h-[34px] px-3 text-[13px]"} ${
                      on ? "border-ink bg-ink text-white" : "border-[#E2E2DC] bg-paper"
                    }`}
                  >
                    {shortStoreName(s.name)}
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={() => setTyping(false)} className={`${button} flex-none`}>
              Avbryt
            </button>
            <button
              type="submit"
              aria-disabled={!value}
              className={`flex-1 rounded-xl font-semibold text-white ${compact ? "h-8 text-xs" : "h-11 text-sm"} ${value ? "bg-ink" : "bg-[#B9B9B2]"}`}
            >
              Spara
            </button>
          </div>
        </form>
      ) : price ? (
        <div
          role="group"
          aria-label="Vårt pris"
          className={`flex items-center gap-2 border border-[#E9E9E4] ${compact ? "rounded-[10px] p-1.5 pl-2.5" : "rounded-[14px] py-2 pr-2 pl-3.5"}`}
        >
          <span className="min-w-0 flex-1">
            <span className={`block font-semibold tabular-nums ${compact ? "text-[13px]" : "text-[15px]"}`}>{formatUnitPrice(price)}</span>
            {/* Which product it is the price of is the point of it: it gets the lines it needs. */}
            <span className={`block text-muted ${small}`}>
              {[price.where, price.what, price.at ? shortDate(price.at) : null].filter(Boolean).join(" · ")}
            </span>
          </span>
          <button onClick={() => list.setPrice(item.text, null)} className={`${button} flex-none text-[#B42318]`}>
            Ta bort
          </button>
        </div>
      ) : null}
      {!typing && (
        <div className="flex gap-2">
          {searchable.length > 0 && (
            <button onClick={openLookup} className={`${button} flex-1`}>
              Hämta från butik
            </button>
          )}
          <button onClick={startTyping} className={`${button} flex-1`}>
            {price ? "Ändra själv" : "Ange själv"}
          </button>
        </div>
      )}
      <span className={`text-muted ${small}`}>
        {price
          ? "Kampanjer som inte är billigare än så visas inte för varan."
          : "Vad ni brukar betala, till exempel för storpack. Kampanjer som inte är billigare visas då inte för varan."}
      </span>
      {outside.length > 0 && (
        <p className={`text-muted ${small}`}>
          {searchable.length > 0 ? "Andra butiker svarar inte här. " : "Era butiker svarar inte här. "}
          Se priset i butikens egen sökning och skriv in det:{" "}
          {outside.map(({ store, url }, i) => (
            <span key={store.id}>
              {i > 0 && ", "}
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => track("store_search_opened", { chain: store.chain === "Coop" ? "Coop" : "ICA" })}
                className="font-semibold text-accent-ink underline underline-offset-2"
              >
                {shortStoreName(store.name)}
              </a>
            </span>
          ))}
        </p>
      )}
      {lookup && (
        <PriceLookup
          lookup={lookup}
          initial={item.text.toLowerCase()}
          asked={searchable.map((s) => s.name)}
          unasked={others.map((s) => s.name)}
          center={compact}
          onSearch={(q) => void search(q)}
          onPick={(p) => {
            list.setPrice(
              item.text,
              {
                value: p.comparePrice.value,
                unit: p.comparePrice.unit,
                where: PRICE_SEARCH[p.storeId] ?? p.storeId,
                storeId: p.storeId,
                what: [p.title, p.brand, p.volume].filter(Boolean).join(", "),
              },
              "store",
            );
            setLookup(null);
          }}
          onClose={() => setLookup(null)}
        />
      )}
    </div>
  );
}
