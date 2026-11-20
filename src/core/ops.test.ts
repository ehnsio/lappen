import { describe, expect, it } from "vitest";
import { applyOp, emptyList, storesOf, type ListState, type Op } from "./ops";
import { matcher } from "./register";
import { CHAIN_STORES, type Item } from "./types";
import { buildView, exploreDeals, genericDealRows, NO_FILTERS, planAdd, rankDeals, suggestions } from "./view";

const item = (id: string, text: string, extra: Partial<Item> = {}): Item => ({
  id,
  text,
  prio: 2,
  cat: null,
  pinned: false,
  tagIds: [],
  bought: null,
  ...extra,
});

const run = (ops: Op[], start: ListState = emptyList()) => ops.reduce(applyOp, start);
const bought = (at: string) => ({ by: "Du", at });

describe("applyOp", () => {
  it("adds items and replaces them by id", () => {
    const s = run([
      { type: "putItems", items: [item("a", "Mjölk"), item("b", "Bröd")] },
      { type: "putItems", items: [item("a", "Mjölk 2 l")] },
    ]);
    expect(s.items.map((i) => i.text)).toEqual(["Mjölk 2 l", "Bröd"]);
  });

  it("checks off and un-checks", () => {
    let s = run([{ type: "putItems", items: [item("a", "Mjölk")] }]);
    s = applyOp(s, { type: "setBought", ids: ["a"], bought: bought("2026-11-17T17:42:00Z") });
    expect(s.items[0].bought?.by).toBe("Du");
    s = applyOp(s, { type: "setBought", ids: ["a"], bought: null });
    expect(s.items[0].bought).toBeNull();
  });

  it("ignores an empty text edit", () => {
    const s = run([
      { type: "putItems", items: [item("a", "Mjölk")] },
      { type: "setText", id: "a", text: "" },
    ]);
    expect(s.items[0].text).toBe("Mjölk");
  });

  it("keeps the product picked from an offer until the text means something else", () => {
    const product = { chain: "Willys", title: "Bananer", brand: "Chiquita", volume: "1kg", image: null };
    const added: Op = { type: "putItems", items: [item("a", "Bananer", { product })] };
    // Marking it as needed now is the same thing with another priority.
    expect(run([added, { type: "setText", id: "a", text: "bananer", prio: 1 }]).items[0].product).toEqual(product);
    expect(run([added, { type: "setText", id: "a", text: "Äpplen" }]).items[0].product).toBeUndefined();
  });

  it("remembers a hand-picked department for the same text", () => {
    const s = run([
      { type: "putItems", items: [item("a", "Present till mormor")] },
      { type: "setCat", id: "a", cat: "hushall" },
    ]);
    expect(s.items[0].cat).toBe("hushall");
    expect(s.learned).toEqual({ "present till mormor": "hushall" });
  });

  it("clears bought items and keeps pinned ones unchecked", () => {
    const at = "2026-11-17T17:42:00Z";
    const s = run([
      {
        type: "putItems",
        items: [
          item("a", "Mjölk", { bought: bought(at) }),
          item("b", "Bregott", { bought: bought(at), pinned: true }),
          item("c", "Bröd"),
        ],
      },
      { type: "clearBought", at },
    ]);
    expect(s.items.map((i) => [i.text, i.bought])).toEqual([
      ["Bregott", null],
      ["Bröd", null],
    ]);
  });

  it("counts what people add, whether or not it is ever checked off", () => {
    const at = "2026-11-17T10:00:00Z";
    let s = run([
      { type: "putItems", items: [item("a", "Mjölk")], added: true, at },
      // Deleted a few days later without being checked off: it was still needed once.
      { type: "removeItems", ids: ["a"] },
      { type: "putItems", items: [item("b", "mjölk")], added: true, at: "2026-11-24T10:00:00Z" },
    ]);
    expect(s.purchases.mjölk).toEqual({ text: "mjölk", count: 2, last: "2026-11-24T10:00:00Z" });

    // Undo, and edits that replace an item, are not new additions.
    s = applyOp(s, { type: "putItems", items: [item("b", "mjölk", { prio: 1 })] });
    s = applyOp(s, { type: "setBought", ids: ["b"], bought: bought(at) });
    s = applyOp(s, { type: "clearBought", at });
    expect(s.purchases.mjölk.count).toBe(2);
  });

  it("moves the count when a text is corrected", () => {
    const s = run([
      { type: "putItems", items: [item("a", "Mjlök")], added: true, at: "2026-11-17T10:00:00Z" },
      { type: "setText", id: "a", text: "Mjölk" },
    ]);
    expect(Object.keys(s.purchases)).toEqual(["mjölk"]);
    expect(s.purchases.mjölk.count).toBe(1);
  });

  it("the morning clear only takes what was bought on an earlier shopping day", () => {
    const s = run([
      {
        type: "putItems",
        items: [
          item("a", "Mjölk", { bought: bought("2026-11-16T17:00:00Z") }),
          // 01:30 Swedish time on the 17th still belongs to the evening of the 16th.
          item("b", "Chips", { bought: bought("2026-11-17T00:30:00Z") }),
          item("c", "Bröd", { bought: bought("2026-11-17T09:00:00Z") }),
          item("d", "Bregott", { bought: bought("2026-11-16T17:00:00Z"), pinned: true }),
          item("e", "Kaffe"),
        ],
      },
      { type: "clearBought", at: "2026-11-17T09:05:00Z", beforeDay: "2026-11-17" },
    ]);
    expect(s.items.map((i) => [i.text, !!i.bought])).toEqual([
      ["Bröd", true],
      ["Bregott", false],
      ["Kaffe", false],
    ]);
  });

  it("keeps track of who is on the list, per device", () => {
    const s = run([
      { type: "join", deviceId: "phone", name: "Adin", at: "2026-11-17T10:00:00Z" },
      { type: "join", deviceId: "laptop", name: "Sam", at: "2026-11-17T11:00:00Z" },
      // The same device again, a day later and renamed: one member, not two.
      { type: "join", deviceId: "phone", name: "Adin E", at: "2026-11-18T09:00:00Z" },
    ]);
    expect(s.members).toEqual({
      phone: { name: "Adin E", joinedAt: "2026-11-17T10:00:00Z", seenAt: "2026-11-18T09:00:00Z" },
      laptop: { name: "Sam", joinedAt: "2026-11-17T11:00:00Z", seenAt: "2026-11-17T11:00:00Z" },
    });
  });

  it("does not change the state it was given", () => {
    const start = run([{ type: "putItems", items: [item("a", "Mjölk")] }]);
    const frozen = JSON.stringify(start);
    applyOp(start, { type: "setPrio", id: "a", prio: 1 });
    applyOp(start, { type: "removeItems", ids: ["a"] });
    expect(JSON.stringify(start)).toBe(frozen);
  });
});

describe("buildView", () => {
  const s = run([
    {
      type: "putItems",
      items: [
        item("1", "Diskmedel", { prio: 3 }),
        item("2", "Mjölk"),
        item("3", "Ägg", { prio: 1 }),
        item("4", "Yoghurt", { bought: bought("2026-11-17T17:38:00Z") }),
        item("5", "Avokado"),
        item("6", "Present till mormor"),
      ],
    },
  ]);

  it("groups by department in walking order with Osorterat last", () => {
    const v = buildView(s, NO_FILTERS, matcher);
    expect(v.departments.map((d) => d.department.id)).toEqual(["frukt", "mejeri", "hushall", "okand"]);
  });

  it("sorts by priority and puts bought items last", () => {
    const mejeri = buildView(s, NO_FILTERS, matcher).departments[1];
    expect(mejeri.items.map((v) => v.item.text)).toEqual(["Ägg", "Mjölk", "Yoghurt"]);
    expect(mejeri.openCount).toBe(2);
  });

  it("counts open and bought", () => {
    expect(buildView(s, NO_FILTERS, matcher)).toMatchObject({ openCount: 5, boughtCount: 1, nowCount: 1 });
  });

  it("filters to Behövs nu", () => {
    const v = buildView(s, { ...NO_FILTERS, onlyNow: true }, matcher);
    expect(v.shownOpenIds).toEqual(["3"]);
    expect(v.allOpenCount).toBe(5);
  });

  it("puts on each chip the number of items choosing it gives, not counting what is hidden", () => {
    // A chip that says 7 and then shows 4 reads as a bug: hidden priorities are left out of the numbers too.
    const all = buildView(s, NO_FILTERS, matcher);
    const hidden = buildView(s, { ...NO_FILTERS, hiddenPrios: [1] }, matcher);
    expect(hidden.allOpenCount).toBe(all.allOpenCount - all.nowCount);
    expect(hidden.nowCount).toBe(0);
    expect(hidden.allOpenCount).toBe(hidden.openCount);
    // The filter sheet still says how many there are of each priority, so they can be found again.
    expect(hidden.prioCounts[1]).toBe(all.nowCount);
  });
});

describe("planAdd", () => {
  const s = run([{ type: "putItems", items: [item("a", "Mjölk")] }]);

  it("adds a known product directly", () => {
    expect(planAdd("avokado 3 st", s, matcher)).toEqual({ kind: "add", text: "Avokado 3 st", prio: 2 });
  });

  it("asks for a department when the text is unknown", () => {
    expect(planAdd("grillhandske!", s, matcher)).toEqual({ kind: "ask", text: "Grillhandske", prio: 1 });
  });

  it("does not ask again once the list has learned it", () => {
    const learned = applyOp(s, { type: "learn", text: "Grillhandske", cat: "hushall" });
    expect(planAdd("grillhandske", learned, matcher).kind).toBe("add");
  });

  it("raises priority instead of adding a duplicate", () => {
    const plan = planAdd("mjölk!", s, matcher);
    expect(plan).toMatchObject({ kind: "existing", item: { id: "a", prio: 1 } });
  });

  it("ignores empty input", () => {
    expect(planAdd("  ", s, matcher)).toEqual({ kind: "empty" });
  });
});

describe("suggestions", () => {
  it("lists the most bought first and marks what is already on the list", () => {
    const s: ListState = {
      ...run([{ type: "putItems", items: [item("a", "Bananer")] }]),
      purchases: {
        bananer: { text: "Bananer", count: 12, last: "2026-11-10" },
        mjölk: { text: "Mjölk", count: 14, last: "2026-11-10" },
        kaffe: { text: "Kaffe", count: 6, last: "2026-11-10" },
      },
    };
    expect(suggestions(s, "")).toEqual([
      { text: "Mjölk", count: 14, inList: false },
      { text: "Bananer", count: 12, inList: true },
      { text: "Kaffe", count: 6, inList: false },
    ]);
    expect(suggestions(s, "ka!").map((x) => x.text)).toEqual(["Kaffe"]);
  });
});

describe("dishes", () => {
  const tacos = { id: "t1", name: "Tacokväll", when: "lör 21/11", style: 0 };
  const dinner = { id: "t2", name: "Middag", when: "", style: 1 };
  const s = run([
    { type: "putTag", tag: tacos },
    { type: "putTag", tag: dinner },
    {
      type: "putItems",
      items: [
        item("1", "Avokado", { tagIds: ["t1"] }),
        item("2", "Nötfärs", { tagIds: ["t1"], prio: 1, bought: bought("2026-11-17T17:42:00Z") }),
        item("3", "Lax", { tagIds: ["t2"] }),
        item("4", "Citron", { tagIds: ["t1", "t2"] }),
        item("5", "Mjölk", { prio: 3 }),
      ],
    },
  ]);
  const texts = (f: Partial<typeof NO_FILTERS>) =>
    buildView(s, { ...NO_FILTERS, ...f }, matcher)
      .departments.flatMap((d) => d.items)
      .map((v) => v.item.text)
      .sort();

  it("counts progress per dish", () => {
    const v = buildView(s, NO_FILTERS, matcher);
    expect(v.tags.map((t) => [t.tag.name, t.bought, t.total])).toEqual([
      ["Tacokväll", 1, 3],
      ["Middag", 0, 2],
    ]);
  });

  it("focuses on one or several dishes", () => {
    expect(texts({ focus: ["t2"] })).toEqual(["Citron", "Lax"]);
    expect(texts({ focus: ["t1", "t2"] })).toEqual(["Avokado", "Citron", "Lax", "Nötfärs"]);
    expect(buildView(s, { ...NO_FILTERS, focus: ["t1"], onlyNow: true }, matcher).filterLabel).toBe("behövs nu + Tacokväll");
  });

  it("adds up the chips instead of narrowing", () => {
    // Middag has Lax and Citron; Mjölk becomes needed now but belongs to no dish.
    const urgent = applyOp(s, { type: "setPrio", id: "5", prio: 1 });
    const both = buildView(urgent, { ...NO_FILTERS, focus: ["t2"], onlyNow: true }, matcher);
    expect(both.departments.flatMap((d) => d.items).map((v) => v.item.text).sort()).toEqual(["Citron", "Lax", "Mjölk", "Nötfärs"]);
    // Hidden things stay hidden whatever is chosen.
    const hidden = buildView(urgent, { ...NO_FILTERS, focus: ["t2"], onlyNow: true, hiddenPrios: [1] }, matcher);
    expect(hidden.shownOpenIds.sort()).toEqual(["3", "4"]);
  });

  it("hides a dish, but keeps items that also belong to a visible one", () => {
    expect(texts({ hiddenTags: ["t1"] })).toEqual(["Citron", "Lax", "Mjölk"]);
    expect(buildView(s, { ...NO_FILTERS, hiddenTags: ["t1"], hiddenPrios: [3] }, matcher).hiddenCount).toBe(2);
  });

  it("hides open items by priority but still shows bought ones", () => {
    expect(texts({ hiddenPrios: [1, 3] })).toEqual(["Avokado", "Citron", "Lax", "Nötfärs"]);
  });

  it("ignores filters that point at a removed dish", () => {
    const without = applyOp(s, { type: "removeTag", id: "t1" });
    const v = buildView(without, { ...NO_FILTERS, focus: ["t1"], hiddenTags: ["t1"] }, matcher);
    expect(v.openCount).toBe(4);
    expect(v.filterLabel).toBeNull();
    expect(v.hiddenCount).toBe(0);
  });

  it("removing a dish keeps its items", () => {
    const without = applyOp(s, { type: "removeTag", id: "t1" });
    expect(without.items).toHaveLength(5);
    expect(without.items.find((i) => i.id === "4")?.tagIds).toEqual(["t2"]);
  });

  it("tags and untags an item", () => {
    let next = applyOp(s, { type: "setItemTag", id: "5", tagId: "t2", on: true });
    next = applyOp(next, { type: "setItemTag", id: "5", tagId: "t2", on: true });
    expect(next.items.find((i) => i.id === "5")?.tagIds).toEqual(["t2"]);
    next = applyOp(next, { type: "setItemTag", id: "5", tagId: "t2", on: false });
    expect(next.items.find((i) => i.id === "5")?.tagIds).toEqual([]);
  });

  it("adding an existing item for a dish tags it instead of duplicating", () => {
    expect(planAdd("mjölk", s, matcher, "t1")).toMatchObject({ kind: "existing", item: { id: "5", tagIds: ["t1"] } });
  });
});

describe("deals", () => {
  const [WILLYS, HEMKOP] = CHAIN_STORES;
  const deal = (chain: string, productKey: string | null, title: string, offer = "10 kr/st") => ({
    storeId: chain === "Willys" ? "willys" : "hemkop",
    chain,
    productKey,
    title,
    offer,
    brand: null,
    volume: null,
    memberOnly: false,
    validTo: "2026-11-22",
  });
  const deals = [
    deal("Willys", "kaffe", "Bryggkaffe", "2 för 89 kr"),
    deal("Hemköp", "kaffe", "Kaffe", "2 för 129 kr"),
    deal("Hemköp", "avokado", "Avokado 3-pack"),
    deal("Willys", "banan", "Bananer"),
    deal("Willys", null, "Tomtebloss"),
  ];
  const s: ListState = {
    ...run([{ type: "putItems", items: [item("1", "Kaffe mellanrost"), item("2", "Mjölk"), item("3", "Avokado", { bought: bought("2026-11-17T10:00:00Z") })] }]),
    purchases: { bananer: { text: "Bananer", count: 4, last: "2026-11-10" } },
  };

  it("attaches this week's offers to matching items", () => {
    const v = buildView(s, NO_FILTERS, matcher, deals);
    const kaffe = v.departments.flatMap((d) => d.items).find((x) => x.item.id === "1")!;
    expect(kaffe.deals.map((d) => `${d.chain} ${d.offer}`)).toEqual(["Willys 2 för 89 kr", "Hemköp 2 för 129 kr"]);
    expect(v.dealCount).toBe(1);
    // Hidden by its priority, it is not one of the items the Kampanj chip would show.
    expect(buildView(s, { ...NO_FILTERS, hiddenPrios: [kaffe.item.prio] }, matcher, deals).dealCount).toBe(0);
  });

  it("filters the list to items on offer", () => {
    const v = buildView(s, { ...NO_FILTERS, onlyDeals: true }, matcher, deals);
    expect(v.shownOpenIds).toEqual(["1"]);
    expect(v.filterLabel).toBe("kampanjvaror");
  });

  it("does not show an offer on a different product from the same register entry", () => {
    const dairy = [
      deal("Hemköp", "kvarg", "Kesella kvarg naturell", "12,95 kr/st"),
      deal("Willys", "yoghurt", "Turkisk yoghurt", "16,90 kr/st"),
      deal("Willys", "ost", "Hushållsost", "69,90 kr/kg"),
      deal("Willys", "ost", "Mozzarella", "2 för 30 kr"),
      deal("Willys", "disk", "Handdiskmedel", "29,90 kr/st"),
      deal("Willys", "maskindisk", "Maskindiskmedel", "69,90 kr/st"),
    ];
    const offersOn = (text: string) =>
      buildView(run([{ type: "putItems", items: [item("x", text)] }]), NO_FILTERS, matcher, dairy)
        .departments[0].items[0].deals.map((d) => d.title);

    expect(offersOn("Kvarg")).toEqual(["Kesella kvarg naturell"]);
    expect(offersOn("Yoghurt naturell")).toEqual(["Turkisk yoghurt"]);
    // The general word gets the specific kinds that contain it, but not unrelated ones.
    expect(offersOn("Ost")).toEqual(["Hushållsost"]);
    expect(offersOn("Mozzarella")).toEqual(["Mozzarella"]);
    expect(offersOn("Diskmedel")).toEqual(["Handdiskmedel"]);
    expect(offersOn("Disktabletter")).toEqual([]);
  });

  it("knows whether the offer an item was picked from is still running", () => {
    const product = { chain: "Hemköp", title: "Kaffe", brand: null, volume: null, image: null };
    const picked = run([{ type: "putItems", items: [item("1", "Kaffe", { product })] }]);
    const kaffe = (state: ListState, offers = deals) =>
      buildView(state, NO_FILTERS, matcher, offers).departments.flatMap((d) => d.items)[0];

    // Running: it is the item's offer, ahead of the same thing in another store.
    expect(kaffe(picked).pickedDeal?.offer).toBe("2 för 129 kr");
    expect(kaffe(picked).deals.map((d) => d.chain)).toEqual(["Hemköp", "Willys"]);
    // Over: the product stays on the item, the offer does not.
    const nextWeek = deals.filter((d) => d.title !== "Kaffe");
    expect(kaffe(picked, nextWeek).pickedDeal).toBeNull();
    expect(kaffe(picked, nextWeek).item.product).toEqual(product);
    expect(kaffe(picked, nextWeek).deals.map((d) => d.chain)).toEqual(["Willys"]);
    // A store the list no longer follows has no offers here.
    expect(kaffe(applyOp(picked, { type: "setStore", store: HEMKOP, on: false })).pickedDeal).toBeNull();
    // Typed by hand: nothing was picked.
    expect(kaffe(run([{ type: "putItems", items: [item("1", "Kaffe")] }])).pickedDeal).toBeNull();
  });

  it("only uses the stores the list follows", () => {
    const willysOnly = applyOp(s, { type: "setStore", store: HEMKOP, on: false });
    const v = buildView(willysOnly, NO_FILTERS, matcher, deals);
    expect(v.departments.flatMap((d) => d.items).find((x) => x.item.id === "1")!.deals).toHaveLength(1);
    expect([...v.deals.relevant, ...v.deals.others].every((r) => r.deal.chain === "Willys")).toBe(true);
    const none = applyOp(willysOnly, { type: "setStore", store: WILLYS, on: false });
    expect(buildView(none, NO_FILTERS, matcher, deals).dealCount).toBe(0);
  });

  describe("ranking offers", () => {
    const at = (storeId: string, title: string, comparePrice: string | null, offer = "10 kr/st") => ({
      ...deal(storeId === "hemkop" ? "Hemköp" : "Willys", "kaffe", title, offer),
      storeId,
      comparePrice,
    });

    it("puts the lowest price per kilo first, and offers that say none after, in the order of the stores", () => {
      const offers = [
        at("willys", "Dyr", "120 kr/kg"),
        at("hemkop", "Utan A", null),
        at("willys", "Utan B", null),
        at("hemkop", "Billig", "79,90 kr/kg"),
        at("willys", "Mellan", "99–110 kr/kg"),
      ];
      expect(rankDeals(offers, ["willys", "hemkop"]).map((d) => d.title)).toEqual(["Billig", "Mellan", "Dyr", "Utan B", "Utan A"]);
      // The household's first store breaks a tie.
      const tie = [at("hemkop", "H", "50 kr/kg"), at("willys", "W", "50 kr/kg")];
      expect(rankDeals(tie, ["willys", "hemkop"]).map((d) => d.title)).toEqual(["W", "H"]);
      expect(rankDeals(tie, ["hemkop", "willys"]).map((d) => d.title)).toEqual(["H", "W"]);
    });

    it("only compares prices in the unit most of the offers use", () => {
      const offers = [at("willys", "Per styck", "5 kr/st"), at("willys", "Kilo B", "90 kr/kg"), at("willys", "Kilo A", "80 kr/kg")];
      // 5 kr a piece is not cheaper than 80 kr a kilo: it is another measure.
      expect(rankDeals(offers, ["willys"]).map((d) => d.title)).toEqual(["Kilo A", "Kilo B", "Per styck"]);
    });

    it("keeps the offer an item was picked from first, whatever it costs", () => {
      const offers = [at("willys", "Billig", "50 kr/kg"), at("hemkop", "Vald", "90 kr/kg")];
      expect(rankDeals(offers, ["willys", "hemkop"], offers[1]).map((d) => d.title)).toEqual(["Vald", "Billig"]);
    });

    it("shows an item's best offer on its row, and the best three under För er", () => {
      const offers = [
        at("willys", "Kaffe E", "150 kr/kg"),
        at("willys", "Kaffe C", "110 kr/kg"),
        at("hemkop", "Kaffe A", "79 kr/kg"),
        at("willys", "Kaffe D", "130 kr/kg"),
        at("hemkop", "Kaffe B", "95 kr/kg"),
      ];
      const v = buildView(s, NO_FILTERS, matcher, offers);
      const kaffe = v.departments.flatMap((d) => d.items).find((x) => x.item.id === "1")!;
      expect(kaffe.deals.map((d) => d.title)).toEqual(["Kaffe A", "Kaffe B", "Kaffe C", "Kaffe D", "Kaffe E"]);
      const group = exploreDeals(v.deals.all, "for-you", "", v.deals.forYou).groups.find((g) => g.title === kaffe.item.text)!;
      expect(group.limit).toBe(3);
      expect(group.rows.map((r) => r.deal.title)).toEqual(["Kaffe A", "Kaffe B", "Kaffe C", "Kaffe D", "Kaffe E"]);
      // Browsing a department shows everything, by name.
      expect(exploreDeals(v.deals.all, "all", "", v.deals.forYou).groups.every((g) => g.limit === undefined)).toBe(true);
    });

    it("orders what the list usually buys by how often it has been added", () => {
      const often: ListState = {
        ...s,
        items: [],
        purchases: {
          kaffe: { text: "Kaffe", count: 2, last: "2026-11-01" },
          bananer: { text: "Bananer", count: 9, last: "2026-11-01" },
        },
      };
      const offers = [at("willys", "Bryggkaffe", "90 kr/kg"), { ...deal("Willys", "banan", "Bananer"), comparePrice: "19 kr/kg" }];
      const groups = buildView(often, NO_FILTERS, matcher, offers).deals.forYou;
      expect(groups).toEqual([expect.objectContaining({ title: "Ni brukar köpa", limit: 8 })]);
      expect(groups[0].rows.map((r) => r.deal.title)).toEqual(["Bananer", "Bryggkaffe"]);
    });

    it("lists the items as the list does: by department, with what is needed now first", () => {
      const two = applyOp(s, { type: "putItems", items: [item("9", "Bananer")] });
      const offers = [at("willys", "Bryggkaffe", "90 kr/kg"), { ...deal("Willys", "banan", "Bananer"), comparePrice: "19 kr/kg" }];
      const titles = (state: ListState) => buildView(state, NO_FILTERS, matcher, offers).deals.forYou.map((g) => g.title);
      // Fruit comes before the pantry in the store, and so in the list.
      expect(titles(two)).toEqual(["Bananer", "Kaffe mellanrost"]);
      expect(titles(applyOp(two, { type: "setPrio", id: "1", prio: 1 }))).toEqual(["Kaffe mellanrost", "Bananer"]);
    });
  });

  describe("what the household usually pays", () => {
    const kvarg = (storeId: string, title: string, comparePrice: string | null, offer = "12 kr/st") => ({
      ...deal(storeId === "hemkop" ? "Hemköp" : "Willys", "kvarg", title, offer),
      storeId,
      comparePrice,
    });
    const offers = [
      kvarg("hemkop", "Kesella kvarg", "51,80 kr/kg"),
      kvarg("willys", "Kvarg naturell", "24,90 kr/kg"),
      kvarg("willys", "Kvarg i lösvikt", null, "2 för 30 kr"),
      kvarg("hemkop", "Kvarg vanilj", "27,80 kr/kg"),
    ];
    const list = run([{ type: "putItems", items: [item("k", "Kvarg"), item("m", "Mjölk")] }]);
    const priced = applyOp(list, { type: "setPrice", text: "kvarg", price: { value: 27.8, unit: "kg", at: "2026-11-20T10:00:00Z", where: "Willys" } });
    const row = (state: ListState, filters = NO_FILTERS) =>
      buildView(state, filters, matcher, offers).departments.flatMap((d) => d.items).find((x) => x.item.id === "k")!;

    it("is remembered for the words the household writes, and forgotten when asked", () => {
      expect(priced.prices).toEqual({ kvarg: { value: 27.8, unit: "kg", at: "2026-11-20T10:00:00Z", where: "Willys" } });
      // The same thing written another way is the same price.
      const changed = applyOp(priced, { type: "setPrice", text: " KVARG! ", price: { value: 30, unit: "kg", at: "" } });
      expect(changed.prices).toEqual({ kvarg: { value: 30, unit: "kg", at: "" } });
      expect(applyOp(changed, { type: "setPrice", text: "Kvarg", price: null }).prices).toEqual({});
      // Something that is not a price changes nothing.
      const junk = { value: -1, unit: "kg", at: "" };
      expect(applyOp(priced, { type: "setPrice", text: "Kvarg", price: junk }).prices).toEqual(priced.prices);
      expect(applyOp(priced, { type: "setPrice", text: "!!", price: { value: 5, unit: "kg", at: "" } }).prices).toEqual(priced.prices);
      // It stays when the item is bought and cleared away.
      const gone = run([{ type: "setBought", ids: ["k"], bought: bought("2026-11-20T10:00:00Z") }, { type: "clearBought", at: "2026-11-21T10:00:00Z" }], priced);
      expect(gone.items.map((i) => i.id)).toEqual(["m"]);
      expect(gone.prices?.kvarg.value).toBe(27.8);
    });

    it("leaves every offer in place for an item without one", () => {
      const v = row(list);
      expect(v.price).toBeNull();
      expect(v.deals.map((d) => d.title)).toEqual(["Kvarg naturell", "Kvarg vanilj", "Kesella kvarg", "Kvarg i lösvikt"]);
      expect(v.dearer).toEqual([]);
    });

    it("folds away the offers that are no cheaper, and keeps those that cannot be judged", () => {
      const v = row(priced);
      expect(v.price?.value).toBe(27.8);
      // Cheaper stays, and so does the one with no price per kilo. The same price is not cheaper.
      expect(v.deals.map((d) => d.title)).toEqual(["Kvarg naturell", "Kvarg i lösvikt"]);
      expect(v.dearer.map((d) => d.title)).toEqual(["Kvarg vanilj", "Kesella kvarg"]);
    });

    it("is what the row says while no offer beats it", () => {
      // An offer is cheaper this week: the row is about the offer.
      expect(row(priced).holds).toBe(false);
      // Nothing is cheaper: the household's own price, and its store, is the best there is.
      const low = applyOp(priced, { type: "setPrice", text: "Kvarg", price: { value: 20, unit: "kg", at: "", where: "Willys", storeId: "willys" } });
      expect(row(low)).toMatchObject({ holds: true, price: { value: 20, where: "Willys", storeId: "willys" } });
      // The offer that cannot be judged is still there, next to it.
      expect(row(low).deals.map((d) => d.title)).toEqual(["Kvarg i lösvikt"]);
      // Without a price there is nothing to hold.
      expect(row(list).holds).toBe(false);
      // The folded offers say what they were measured against.
      expect(buildView(low, NO_FILTERS, matcher, offers).deals.forYou[0]).toMatchObject({ title: "Kvarg", price: { value: 20, where: "Willys" } });
    });

    it("counts an item as on offer only while something beats the price", () => {
      expect(buildView(priced, NO_FILTERS, matcher, offers).dealCount).toBe(1);
      const cheap = applyOp(priced, { type: "setPrice", text: "Kvarg", price: { value: 20, unit: "kg", at: "" } });
      const onlyDear = offers.filter((o) => o.comparePrice);
      const v = buildView(cheap, NO_FILTERS, matcher, onlyDear);
      expect(v.dealCount).toBe(0);
      expect(buildView(cheap, { ...NO_FILTERS, onlyDeals: true }, matcher, onlyDear).shownOpenIds).toEqual([]);
      // Nothing is lost: the offers are under the item still, folded, and among all offers.
      expect(v.deals.forYou).toEqual([expect.objectContaining({ title: "Kvarg", rows: [], limit: 3 })]);
      expect(v.deals.forYou[0].dearer.map((r) => r.deal.title)).toEqual(["Kvarg naturell", "Kvarg vanilj", "Kesella kvarg"]);
      expect(v.deals.all).toHaveLength(3);
      const explorer = exploreDeals(v.deals.all, "for-you", "", v.deals.forYou);
      expect(explorer.groups.map((g) => [g.title, g.rows.length, g.dearer?.length])).toEqual([["Kvarg", 0, 3]]);
      // The chip counts what choosing it shows.
      expect(explorer.counts.find((c) => c.scope === "for-you")?.count).toBe(0);
    });

    it("says on each offer how it stands against the price", () => {
      const rows = buildView(priced, NO_FILTERS, matcher, offers).deals.all;
      expect(Object.fromEntries(rows.map((r) => [r.deal.title, r.versus]))).toEqual({
        "Kesella kvarg": 24,
        "Kvarg naturell": -2.9,
        "Kvarg i lösvikt": null,
        "Kvarg vanilj": 0,
      });
      // Without a price nothing is said.
      expect(buildView(list, NO_FILTERS, matcher, offers).deals.all.every((r) => r.versus === null)).toBe(true);
    });

    it("holds for what the list usually buys too: an offer that is no cheaper is not news", () => {
      const usual: ListState = { ...priced, items: [], purchases: { kvarg: { text: "Kvarg", count: 3, last: "2026-11-01" } } };
      const v = buildView(usual, NO_FILTERS, matcher, offers);
      expect(v.deals.forYou[0].title).toBe("Ni brukar köpa");
      expect(v.deals.forYou[0].rows.map((r) => r.deal.title).sort()).toEqual(["Kvarg i lösvikt", "Kvarg naturell"]);
      expect(v.deals.newCount).toBe(2);
      expect(buildView({ ...usual, prices: {} }, NO_FILTERS, matcher, offers).deals.newCount).toBe(4);
    });

    it("puts what a search finds cheapest first, for those who asked to see prices per kilo", () => {
      const rows = buildView(list, NO_FILTERS, matcher, offers).deals.all;
      const titles = (cheapestFirst: boolean, query = "kvarg") =>
        exploreDeals(rows, "all", query, null, cheapestFirst).groups.flatMap((g) => g.rows.map((r) => r.deal.title));
      expect(titles(false)).toEqual(["Kesella kvarg", "Kvarg i lösvikt", "Kvarg naturell", "Kvarg vanilj"]);
      expect(titles(true)).toEqual(["Kvarg naturell", "Kvarg vanilj", "Kesella kvarg", "Kvarg i lösvikt"]);
      // Browsing without a search stays by name: a department is not one kind of thing.
      expect(titles(true, "")).toEqual(titles(false, ""));
    });
  });

  describe("the stores a list follows", () => {
    const ica = (n: number) => ({ id: `ica-${n}`, chain: "ICA", name: `ICA Nära ${n}` });

    it("starts with the whole chains, and keeps what was chosen when only chains could be", () => {
      expect(storesOf(s)).toEqual([WILLYS, HEMKOP]);
      expect(storesOf({ ...s, chains: ["Hemköp"] })).toEqual([HEMKOP]);
      expect(storesOf({ ...s, chains: [] })).toEqual([]);
      // The small Willys stores have other offers: followed only when chosen.
      const hemma = CHAIN_STORES.find((c) => c.id === "willys-hemma")!;
      expect(storesOf(applyOp(s, { type: "setStore", store: hemma, on: true }))).toEqual([WILLYS, HEMKOP, hemma]);
    });

    it("adds single stores next to the chains, and only shows offers from those", () => {
      const withIca = applyOp(s, { type: "setStore", store: ica(1), on: true });
      expect(storesOf(withIca)).toEqual([WILLYS, HEMKOP, ica(1)]);
      const offers = [...deals, { ...deal("ICA", "kaffe", "Kaffe ICA", "39 kr/st"), storeId: "ica-1" }, { ...deal("ICA", "kaffe", "Kaffe annan ICA"), storeId: "ica-2" }];
      const titles = buildView(withIca, NO_FILTERS, matcher, offers).deals.all.map((r) => r.deal.title);
      expect(titles).toContain("Kaffe ICA");
      expect(titles).not.toContain("Kaffe annan ICA");
    });

    it("shows the offer in the very store a product was picked in", () => {
      const both = [ica(1), ica(2)].reduce((st, store) => applyOp(st, { type: "setStore", store, on: true }), s);
      const offers = [
        { ...deal("ICA", "kaffe", "Mellanrost", "39 kr/st"), storeId: "ica-1" },
        { ...deal("ICA", "kaffe", "Mellanrost", "35 kr/st"), storeId: "ica-2" },
      ];
      const product = { chain: "ICA", storeId: "ica-2", store: "ICA Nära 2", title: "Mellanrost", brand: null, volume: null, image: null };
      const picked = applyOp(both, { type: "putItems", items: [{ ...item("9", "Mellanrost"), product }] });
      const view = buildView(picked, NO_FILTERS, matcher, offers).departments.flatMap((d) => d.items).find((v) => v.item.id === "9")!;
      expect(view.pickedDeal?.offer).toBe("35 kr/st");
      expect(view.deals[0].storeId).toBe("ica-2");
    });

    it("stops at five, and adding one twice changes nothing", () => {
      let state = s;
      for (const n of [1, 2, 3, 4, 5]) state = applyOp(state, { type: "setStore", store: ica(n), on: true });
      expect(storesOf(state).map((x) => x.id)).toEqual(["willys", "hemkop", "ica-1", "ica-2", "ica-3"]);
      expect(applyOp(state, { type: "setStore", store: ica(1), on: true })).toEqual(state);
      // Dropping one makes room again.
      const room = applyOp(state, { type: "setStore", store: WILLYS, on: false });
      expect(storesOf(applyOp(room, { type: "setStore", store: ica(4), on: true }))).toHaveLength(5);
    });

    it("ignores a store whose id could not be one", () => {
      const bad = { id: "../etc", chain: "ICA", name: "x" };
      expect(applyOp(s, { type: "setStore", store: bad, on: true })).toEqual(s);
    });

    it("still understands a device that picks whole chains", () => {
      expect(storesOf(applyOp(s, { type: "setChain", chain: "Hemköp", on: false }))).toEqual([WILLYS]);
      expect(applyOp(s, { type: "setChain", chain: "ICA", on: true })).toEqual(s);
    });
  });

  it("relates offers to the items they are about, without calling them all 'on the list'", () => {
    const v = buildView(s, NO_FILTERS, matcher, deals);
    const row = (title: string) => v.deals.all.find((r) => r.deal.title === title)!;
    // The list has "Kaffe mellanrost": both coffee offers are about it, but neither is that exact item.
    expect(row("Bryggkaffe")).toMatchObject({ related: ["Kaffe mellanrost"], inList: false, relevant: true });
    expect(row("Kaffe")).toMatchObject({ related: ["Kaffe mellanrost"], inList: false });
    // Bananas are not on the list but have been before.
    expect(row("Bananer")).toMatchObject({ related: [], relevant: true });
    // Avokado is bought already, so its offer is no longer about this trip.
    expect(row("Avokado 3-pack")).toMatchObject({ related: [], relevant: false });
    expect(v.deals.newCount).toBe(1);

    const exact = applyOp(s, { type: "putItems", items: [item("9", "bananer")] });
    expect(buildView(exact, NO_FILTERS, matcher, deals).deals.all.find((r) => r.deal.title === "Bananer")).toMatchObject({
      inList: true,
      related: ["bananer"],
    });
  });

  it("groups the offers for this list by the item they are about", () => {
    const v = buildView(s, NO_FILTERS, matcher, deals);
    expect(v.deals.forYou.map((g) => [g.title, g.rows.map((r) => r.deal.title)])).toEqual([
      ["Kaffe mellanrost", ["Bryggkaffe", "Kaffe"]],
      ["Ni brukar köpa", ["Bananer"]],
    ]);
  });

  describe("exploring", () => {
    const view = buildView(s, NO_FILTERS, matcher, deals).deals;
    const explore = (scope: Parameters<typeof exploreDeals>[1], query = "") => exploreDeals(view.all, scope, query, view.forYou);
    const titles = (e: ReturnType<typeof exploreDeals>) => e.groups.map((g) => [g.title, g.rows.map((r) => r.deal.title)]);

    it("starts with offers for this list, under the item they are about", () => {
      expect(titles(explore("for-you"))).toEqual([
        ["Kaffe mellanrost", ["Bryggkaffe", "Kaffe"]],
        ["Ni brukar köpa", ["Bananer"]],
      ]);
    });

    it("groups everything by department, with unknown products under Övrigt", () => {
      expect(titles(explore("all"))).toEqual([
        ["Frukt & grönt", ["Avokado 3-pack", "Bananer"]],
        ["Skafferi", ["Bryggkaffe", "Kaffe"]],
        ["Övrigt", ["Tomtebloss"]],
      ]);
    });

    it("shows one department", () => {
      expect(titles(explore("skafferi"))).toEqual([["Skafferi", ["Bryggkaffe", "Kaffe"]]]);
    });

    it("counts what each choice would show", () => {
      expect(explore("all").counts.map((c) => `${c.label} ${c.count}`)).toEqual([
        "För er 3",
        "Alla 5",
        "Frukt & grönt 2",
        "Skafferi 2",
        "Övrigt 1",
      ]);
    });

    it("searches every offer, forgiving a typo, even from the for-you view", () => {
      const e = explore("for-you", "avokaod");
      expect(titles(e)).toEqual([["Frukt & grönt", ["Avokado 3-pack"]]]);
      expect(e.total).toBe(1);
      expect(explore("all", "hemköp").total).toBe(2);
      expect(explore("all", "xyzzy").groups).toEqual([]);
    });

    it("has no for-you view when there is no list", () => {
      const rows = genericDealRows(deals, ["willys"], matcher);
      const e = exploreDeals(rows, "for-you", "", null);
      expect(e.counts.map((c) => c.label)).toEqual(["Alla", "Frukt & grönt", "Skafferi", "Övrigt"]);
      expect(titles(e)).toEqual([
        ["Frukt & grönt", ["Bananer"]],
        ["Skafferi", ["Bryggkaffe"]],
        ["Övrigt", ["Tomtebloss"]],
      ]);
      expect(rows.every((r) => !r.inList && !r.relevant)).toBe(true);
    });
  });
});
