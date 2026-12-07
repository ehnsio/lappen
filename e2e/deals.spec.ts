import { expect, test, type Page } from "@playwright/test";
import { LIDL, newList } from "./helpers";

// There is one layout for every screen size; the tests run it at phone and desktop widths.
const isMobile = () => true;

const deal = (chain: string, productKey: string | null, title: string, offer: string, memberOnly = false) => ({
  storeId: chain === "Willys" ? "willys" : chain === "Lidl" ? "lidl" : "ica-1",
  chain,
  productKey,
  title,
  offer,
  memberOnly,
  brand: null,
  volume: null,
  validTo: "2099-12-31",
});
const DEALS = [
  deal("Willys", "kaffe", "Bryggkaffe", "2 för 89 kr"),
  deal("Lidl", "kaffe", "Kaffe", "2 för 129 kr", true),
  {
    ...deal("Willys", "banan", "Bananer", "19,90 kr/kg"),
    brand: "Chiquita",
    image: "https://img.example.test/bananer.png",
    description: "Klass 1",
    comparePrice: "19,90 kr/kg",
    regularPrice: "27,90 kr/kg",
    limit: "Max 2 köp",
    validFrom: "2026-11-16",
  },
  deal("Willys", null, "Tomtebloss", "3 för 30 kr"),
];

const ICA_DEALS = [
  deal("ICA", "kaffe", "Bryggkaffe mellanrost", "39 kr/st"),
  { ...deal("ICA", "kaffe", "Bryggkaffe mellanrost", "35 kr/st"), storeId: "ica-2" },
];
const ICA_STORES = [1, 2, 3, 4, 5].map((n) => ({
  id: `ica-${n}`,
  chain: "ICA",
  name: n === 1 ? "ICA Kvantum Kungsholmen" : `ICA Nära Nummer ${n}`,
  address: `Storgatan ${n}`,
  city: n === 1 ? "Stockholm" : "Solna",
}));

/** Opens "Mina butiker" from the offers view. */
const openStores = async (page: Page) => {
  await page.getByRole("button", { name: /Lägg till butik|^Ändra$/ }).click();
  return page.getByRole("dialog", { name: "Mina butiker" });
};

/** A list on a device that knows its name, with a fixed set of this week's deals. */
async function openList(page: Page) {
  await page.addInitScript(() => (localStorage.setItem("lappen:intro", "1"), localStorage.setItem("lappen:name", "Testare")));
  // The server answers for the stores asked for, and so does this.
  await page.route("**/api/deals?*", (route) => {
    const asked = new URL(route.request().url()).searchParams.get("stores")!.split(",");
    return route.fulfill({ json: { deals: [...DEALS, ...ICA_DEALS].filter((d) => asked.includes(d.storeId)) } });
  });
  await page.route("**/api/stores?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const q = params.get("q")?.toLowerCase();
    const found = q ? ICA_STORES.filter((s) => `${s.name} ${s.city}`.toLowerCase().includes(q)) : ICA_STORES.map((s, i) => ({ ...s, distanceKm: 0.4 + i }));
    return route.fulfill({ json: { stores: found } });
  });
  await page.goto(`/l/${await newList(page.request, "Hemma", [LIDL])}`);
  await expect(page.getByRole("heading", { name: "Hemma" })).toBeVisible();
}

async function add(page: Page, ...texts: string[]) {
  if (isMobile()) await page.getByRole("button", { name: "Lägg till vara" }).click();
  const field = page.getByLabel(isMobile() ? "Sök eller skriv vara" : "Lägg till vara");
  for (const text of texts) {
    await field.fill(text);
    await field.press("Enter");
  }
  if (isMobile()) await page.getByRole("button", { name: "Klar" }).click();
}

/** The row of an unbought item on the list (not an offer with a similar name). */
const row = (page: Page, text: string) =>
  page.getByRole("listitem").filter({ has: page.getByRole("button", { name: `Bocka av ${text}`, exact: true }) });

const openDeals = async (page: Page) => {
  await page.getByRole("button", { name: isMobile() ? /^Kampanjer/ : /^Veckans kampanjer/ }).click();
};
const backToList = async (page: Page) => {
  await page.getByRole("button", { name: isMobile() ? "Lista" : "Tillbaka till listan", exact: true }).click();
};

test("items on offer are marked, and the list can be narrowed to them", async ({ page }) => {
  await openList(page);
  await add(page, "Kaffe mellanrost", "Mjölk");

  const kaffe = row(page, "Kaffe mellanrost");
  await expect(kaffe).toContainText("Willys 2 för 89 kr");
  await expect(kaffe).toContainText("+1");
  await expect(row(page, "Mjölk")).not.toContainText("Kampanj");

  await page.getByRole("button", { name: isMobile() ? /^Kampanj 1/ : /^På kampanj/ }).click();
  await expect(page.getByText("1 kvar · 0 avbockade")).toBeVisible();
  await expect(page.getByRole("button", { name: "Bocka av Mjölk" })).toBeHidden();

  // The editor shows every offer on the item, the way they look when browsing offers.
  await page.getByRole("button", { name: "Ändra Kaffe mellanrost" }).click();
  const editor = page.getByRole("dialog", { name: "Ändra vara" });
  await expect(editor).toContainText("På kampanj");
  const offers = editor.getByRole("list", { name: "Kampanjer på varan" }).getByRole("listitem");
  await expect(offers).toHaveCount(2);
  await expect(offers.first()).toContainText("Bryggkaffe");
  await expect(offers.first()).toContainText("Willys · 2 för 89 kr · t.o.m. 31/12");
  await expect(offers.last()).toContainText("Lidl · 2 för 129 kr · medlem");

  // A tap opens the whole offer on top of the editor, and closing it comes back to the editor.
  await offers.last().getByRole("button", { name: /^Visa Kaffe, Lidl/ }).click();
  const detail = page.getByRole("dialog", { name: "Kampanj: Kaffe" });
  await expect(detail).toContainText("medlemspris");
  await detail.getByRole("button", { name: "Stäng", exact: true }).click();
  await expect(detail).toBeHidden();
  await expect(offers).toHaveCount(2);

  // Pulling the offer down closes the offer only. The finger is on its title, which Safari
  // reports as a piece of text, right after the tap on the editor that opened the offer.
  await offers.last().evaluate((li) => {
    const button = li.querySelector("button")!;
    const box = button.getBoundingClientRect();
    const touch = new Touch({ identifier: 1, target: button, clientX: box.x + 5, clientY: box.y + 5 });
    button.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [touch], changedTouches: [touch] }));
    button.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [], changedTouches: [touch] }));
    button.click();
  });
  await expect(detail).toBeVisible();
  await detail.evaluate(async (dialog) => {
    const title = dialog.querySelector("h2")!;
    const text = title.firstChild!;
    const box = title.getBoundingClientRect();
    const fire = (type: string, y: number) => {
      const touch = new Touch({ identifier: 1, target: text, clientX: box.x + 10, clientY: y });
      const touches = type === "touchend" ? [] : [touch];
      text.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches, changedTouches: [touch] }));
    };
    fire("touchstart", box.y + 5);
    for (let i = 1; i <= 8; i++) {
      fire("touchmove", box.y + 5 + i * 40);
      await new Promise((r) => setTimeout(r, 40));
    }
    fire("touchend", box.y + 325);
  });
  await expect(detail).toBeHidden();
  await expect(editor).toBeVisible();
  await expect(editor).toHaveCSS("transform", "none");
  await expect(offers).toHaveCount(2);

  // So does Escape.
  await offers.first().getByRole("button", { name: /^Visa Bryggkaffe/ }).click();
  await expect(page.getByRole("dialog", { name: "Kampanj: Bryggkaffe" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Kampanj: Bryggkaffe" })).toBeHidden();
  await expect(editor).toBeVisible();
});

test("exploring offers: for this list, by department, and by search", async ({ page }) => {
  await openList(page);
  await add(page, "Kaffe");
  await openDeals(page);
  const chip = (name: RegExp) => page.getByRole("group", { name: "Visa" }).getByRole("button", { name });
  const offers = (group: string) => page.getByRole("list", { name: group }).getByRole("listitem");

  // It opens on what concerns this list.
  await expect(chip(/^För er 2/)).toHaveAttribute("aria-pressed", "true");
  // They are listed under the item they are about, and are not claimed to be "on the list".
  await expect(offers("Kaffe")).toHaveCount(2);
  await expect(offers("Kaffe").getByText("I listan")).toHaveCount(1);
  await expect(offers("Kaffe").getByRole("button", { name: "Lägg till Bryggkaffe" })).toBeVisible();

  // Everything, grouped by where it is in the store.
  await chip(/^Alla 4/).click();
  await expect(offers("Skafferi")).toHaveCount(2);
  await expect(offers("Frukt & grönt")).toHaveCount(1);
  await expect(offers("Övrigt")).toContainText("Tomtebloss");

  await chip(/^Frukt & grönt 1/).click();
  await expect(offers("Skafferi")).toHaveCount(0);

  // Search looks through everything and forgives a typo.
  await page.getByLabel("Sök bland kampanjer").fill("tomteblsos");
  await expect(chip(/^Alla 1/)).toBeVisible();
  await page.getByRole("button", { name: /^Alla 1/ }).click();
  await expect(offers("Övrigt")).toHaveCount(1);
  await page.getByLabel("Sök bland kampanjer").fill("finns inte");
  await expect(page.getByText("Inga kampanjer matchar ”finns inte”.")).toBeVisible();
});

test("an offer shows its details and can be put on the list", async ({ page }) => {
  await openList(page);
  await add(page, "Kaffe");
  await openDeals(page);
  await page.getByRole("group", { name: "Visa" }).getByRole("button", { name: /^Alla/ }).click();

  await page.getByRole("button", { name: /^Visa Bananer/ }).click();
  const detail = page.getByRole("dialog", { name: "Kampanj: Bananer" });
  await expect(detail).toContainText("19,90 kr/kg");
  await expect(detail).toContainText("Klass 1");
  await expect(detail).toContainText("Jämförpris");
  await expect(detail).toContainText("Max 2 köp");
  await detail.getByRole("button", { name: "Lägg till i listan" }).click();

  await expect(page.getByRole("status")).toContainText("Bananer tillagd");
  // Bananas are on the list now, so their offer concerns this list.
  await expect(page.getByRole("group", { name: "Visa" }).getByRole("button", { name: /^För er 3/ })).toBeVisible();

  // Turning off a chain removes its offers everywhere.
  const stores = await openStores(page);
  await stores.getByRole("button", { name: "Lidl", pressed: true }).click();
  await stores.getByRole("button", { name: "Klar" }).click();
  await expect(page.getByRole("group", { name: "Visa" }).getByRole("button", { name: /^För er 2/ })).toBeVisible();
  await backToList(page);
  await expect(row(page, "Kaffe")).not.toContainText("+1");
  await expect(page.getByRole("button", { name: "Bocka av Bananer" })).toBeVisible();

  // The item remembers which product was picked: its picture is on the row, and the editor says which one.
  await expect(row(page, "Bananer").locator("img")).toHaveAttribute("src", "https://img.example.test/bananer.png");
  await expect(row(page, "Kaffe").locator("img")).toHaveCount(0);
  await page.getByRole("button", { name: "Ändra Bananer" }).click();
  const picked = page.getByRole("dialog", { name: "Ändra vara" }).getByRole("group", { name: "Vald produkt" });
  await expect(picked).toContainText("Bananer · Chiquita");
  await expect(picked).toContainText("Willys · 19,90 kr/kg · t.o.m. 31/12");

  // When the offer is over the product and its picture stay, without the price.
  await page.route("**/api/deals?*", (route) =>
    route.fulfill({ json: { deals: DEALS.filter((d) => d.title !== "Bananer" && d.storeId === "willys") } }),
  );
  // Offers are kept on the device; start from what the store says now.
  await page.evaluate(() => localStorage.removeItem("lappen:deals:v3"));
  await page.reload();
  await expect(row(page, "Bananer").locator("img")).toHaveAttribute("src", "https://img.example.test/bananer.png");
  await expect(row(page, "Bananer")).not.toContainText("19,90");
  await page.getByRole("button", { name: "Ändra Bananer" }).click();
  await expect(picked).toContainText("Bananer · Chiquita");
  await expect(picked).toContainText("Kampanjen hos Willys är slut");
  await expect(picked).not.toContainText("19,90");
});

test("a tip says that stores can be chosen, until the picker has been opened", async ({ page }) => {
  await openList(page);
  await openDeals(page);
  const tip = page.getByRole("complementary", { name: "Tips" }).filter({ hasText: "Välj era butiker" });
  await expect(tip).toContainText("Hos ICA och Coop har varje butik sina egna kampanjer");

  await tip.getByRole("button", { name: "Välj butiker" }).click();
  const stores = page.getByRole("dialog", { name: "Mina butiker" });
  await expect(stores).toBeVisible();
  await stores.getByRole("button", { name: "Klar" }).click();
  // Having seen where stores are chosen, the tip has done its job, for good.
  await expect(tip).toBeHidden();
  await page.reload();
  await openDeals(page);
  await expect(page.getByRole("button", { name: "+ Lägg till butik" })).toBeVisible();
  await expect(tip).toBeHidden();
});

test("an item's offers come best first, three at a time", async ({ page }) => {
  const coffee = (storeId: string, title: string, perKilo: number) => ({
    ...deal(storeId === "willys" ? "Willys" : "Lidl", "kaffe", title, `${perKilo / 2} kr/st`),
    storeId,
    comparePrice: `${perKilo} kr/kg`,
  });
  const offers = [
    coffee("willys", "Kaffe dyrast", 150),
    coffee("willys", "Kaffe tredje", 110),
    coffee("lidl", "Kaffe billigast", 80),
    coffee("willys", "Kaffe fjärde", 130),
    coffee("lidl", "Kaffe näst", 95),
  ];
  await page.addInitScript(() => (localStorage.setItem("lappen:intro", "1"), localStorage.setItem("lappen:name", "Testare")));
  await page.route("**/api/deals?*", (route) => route.fulfill({ json: { deals: offers } }));
  await page.goto(`/l/${await newList(page.request, "Hemma", [LIDL])}`);
  await add(page, "Kaffe");

  // The row shows the best offer, wherever it is, and says how many more there are.
  await expect(row(page, "Kaffe")).toContainText("Lidl 40 kr/st");
  await expect(row(page, "Kaffe")).toContainText("+4");

  await openDeals(page);
  const group = page.getByRole("region", { name: "Kaffe", exact: true });
  const shown = group.getByRole("button", { name: /^Visa Kaffe / });
  await expect(shown).toHaveText([/Kaffe billigast/, /Kaffe näst/, /Kaffe tredje/]);
  // The numbers still count every offer.
  await expect(page.getByRole("group", { name: "Visa" }).getByRole("button", { name: /^För er 5/ })).toBeVisible();

  await group.getByRole("button", { name: "Visa alla 5 kampanjer på Kaffe" }).click();
  await expect(shown).toHaveText([/Kaffe billigast/, /Kaffe näst/, /Kaffe tredje/, /Kaffe fjärde/, /Kaffe dyrast/]);
});

test("next week's offers: marked on the list, behind a switch, and found by a search", async ({ page }) => {
  // Sunday 22 Nov 2026: next week is 23–29 Nov, and Willys has published it; Lidl has not.
  await page.clock.setFixedTime(new Date("2026-11-22T10:00:00+01:00"));
  const nextWeeks = (title: string, productKey: string, offer: string) => ({
    ...deal("Willys", productKey, title, offer),
    validFrom: "2026-11-23",
    validTo: "2026-11-29",
  });
  const offers = [
    deal("Willys", "kaffe", "Bryggkaffe", "2 för 89 kr"),
    nextWeeks("Bryggkaffe", "kaffe", "3 för 99 kr"),
    nextWeeks("Bananer", "banan", "15 kr/kg"),
  ];
  await page.addInitScript(() => (localStorage.setItem("lappen:intro", "1"), localStorage.setItem("lappen:name", "Testare")));
  await page.route("**/api/deals?*", (route) => route.fulfill({ json: { deals: offers } }));
  await page.goto(`/l/${await newList(page.request, "Hemma", [LIDL])}`);
  await add(page, "Kaffe", "Bananer");

  // On the list, an offer now is shown as before; one that starts next week says so.
  await expect(row(page, "Kaffe")).toContainText("Willys 2 för 89 kr");
  await expect(row(page, "Kaffe")).not.toContainText("Nästa v.");
  await expect(row(page, "Bananer")).toContainText("Nästa v.");
  await expect(row(page, "Bananer")).toContainText("Willys 15 kr/kg");
  // The Kampanj chip counts what is on offer now.
  await expect(page.getByRole("button", { name: /^Kampanj 1/ })).toBeVisible();

  await page.getByRole("button", { name: "Ändra Bananer" }).click();
  const editor = page.getByRole("dialog", { name: "Ändra vara" });
  const later = editor.getByRole("list", { name: "Kampanjer på varan, nästa vecka" }).getByRole("listitem");
  await expect(later).toHaveCount(1);
  await expect(later).toContainText("från mån 23/11");
  await page.keyboard.press("Escape");
  await expect(editor).toBeHidden();

  await openDeals(page);
  const week = page.getByRole("radiogroup", { name: "Vecka" });
  await expect(week.getByRole("radio", { name: "Nu" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("button", { name: /^Visa Bryggkaffe, Willys 2 för 89 kr$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Visa Bananer/ })).toHaveCount(0);

  await week.getByRole("radio", { name: /^Nästa vecka/ }).click();
  await expect(week.getByRole("radio", { name: /^Nästa vecka från mån 23\/11/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("button", { name: "Visa Bananer, Willys 15 kr/kg, nästa vecka från mån 23/11" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Visa Bryggkaffe, Willys 2 för 89 kr$/ })).toHaveCount(0);
  await expect(page.getByText("Nästa veckas kampanjer från Lidl är inte ute än.")).toBeVisible();

  // A search looks through both weeks, now first, and says which are next week's.
  await week.getByRole("radio", { name: "Nu" }).click();
  await page.getByLabel("Sök bland kampanjer").fill("kaffe");
  await expect(page.getByRole("button", { name: /^Visa Bryggkaffe/ })).toHaveText([/2 för 89 kr/, /3 för 99 kr.*från mån 23\/11/]);
});

test("with no chain chosen there are no deals", async ({ page }) => {
  await openList(page);
  await add(page, "Kaffe");
  await openDeals(page);
  const stores = await openStores(page);
  await stores.getByRole("button", { name: "Lidl", pressed: true }).click();
  await stores.getByRole("button", { name: "Willys", pressed: true }).click();
  // Dropped chains can be taken back from the same sheet.
  await expect(stores.getByRole("region", { name: "Hela kedjor" }).getByRole("button")).toHaveText([/^Willys/, /^Willys Hemma/, /^Lidl/]);
  await stores.getByRole("button", { name: "Klar" }).click();
  await expect(page.getByRole("main").getByText("Välj minst en butik.")).toBeVisible();
  await backToList(page);
  await expect(row(page, "Kaffe")).not.toContainText("Willys");
});

test("an ICA store is found by name or nearby, and its offers join the list's", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 59.3342, longitude: 18.0451 });
  await openList(page);
  await add(page, "Kaffe");
  await openDeals(page);
  let stores = await openStores(page);
  await expect(stores.getByRole("status")).toContainText("2 valda");

  await stores.getByLabel("Sök butik").fill("kungsholmen");
  const hits = stores.getByRole("list", { name: "Sökträffar" });
  await expect(hits.getByRole("button")).toHaveText([/ICA Kvantum Kungsholmen.*Storgatan 1, Stockholm/]);
  await hits.getByRole("button", { name: /Kungsholmen/ }).click();
  await expect(stores.getByRole("region", { name: "Valda butiker" }).getByRole("button")).toHaveCount(3);
  await stores.getByRole("button", { name: "Klar" }).click();

  // The store is one of "Mina butiker", and its offer on coffee shows next to the others.
  await expect(page.getByRole("button", { name: "ICA Kvantum Kungsholmen, ändra butiker" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Visa Bryggkaffe mellanrost, ICA Kvantum Kungsholmen 39 kr\/st/ })).toBeVisible();
  await backToList(page);
  await expect(row(page, "Kaffe")).toContainText("+2");

  // A whole chain is named by the chain; an ICA store by its own name, since "ICA" does not say which.
  await expect(row(page, "Kaffe")).toContainText("Willys 2 för 89 kr");
  await page.getByRole("button", { name: "Ändra Kaffe" }).click();
  const offers = page.getByRole("dialog", { name: "Ändra vara" }).getByRole("list", { name: "Kampanjer på varan" });
  await expect(offers.getByRole("button", { name: /^Visa Bryggkaffe mellanrost, ICA Kvantum Kungsholmen 39 kr/ })).toBeVisible();
  await page.keyboard.press("Escape");

  // Nearby: the device's place is sent rounded, and the answer comes with distances.
  await openDeals(page);
  stores = await openStores(page);
  const asked = page.waitForRequest((r) => r.url().includes("/api/stores?lat=59.334&lng=18.045"));
  await stores.getByRole("button", { name: "Nära mig" }).click();
  await asked;
  const near = stores.getByRole("list", { name: "Butiker nära dig" });
  await expect(near.getByRole("button").first()).toContainText("0,4 km");
  await expect(near.getByRole("button", { name: /Kungsholmen/ })).toHaveAttribute("aria-pressed", "true");

  // Five is the limit: the rest cannot be chosen until one is dropped.
  await near.getByRole("button", { name: /Nummer 2/ }).click();
  await near.getByRole("button", { name: /Nummer 3/ }).click();
  await expect(stores.getByRole("status")).toContainText("5 av 5 valda");
  await expect(near.getByRole("button", { name: /Nummer 4/ })).toHaveAttribute("aria-disabled", "true");
  await near.getByRole("button", { name: /Nummer 4/ }).click({ force: true });
  await expect(stores.getByRole("region", { name: "Valda butiker" }).getByRole("button")).toHaveCount(5);
  await stores.getByRole("region", { name: "Valda butiker" }).getByRole("button", { name: /^Lidl/ }).click();
  await near.getByRole("button", { name: /Nummer 4/ }).click();
  await expect(near.getByRole("button", { name: /Nummer 4/ })).toHaveAttribute("aria-pressed", "true");
  await stores.getByRole("button", { name: "Klar" }).click();

  // Two ICA stores now, both with coffee on offer: each offer says which store it is in.
  await page.getByRole("button", { name: "Willys, ändra butiker" }).click();
  await page.getByRole("dialog", { name: "Mina butiker" }).getByRole("button", { name: "Willys", pressed: true }).click();
  await page.getByRole("dialog", { name: "Mina butiker" }).getByRole("button", { name: "Klar" }).click();
  await backToList(page);
  await expect(row(page, "Kaffe")).toContainText("ICA Kungsholmen 39 kr/st");
  await expect(row(page, "Kaffe")).toContainText("+1");
  await openDeals(page);
  await expect(page.getByRole("button", { name: /^Visa Bryggkaffe mellanrost, ICA Nära Nummer 2 35 kr/ })).toBeVisible();

  // The choice belongs to the list: it is there after a reload.
  await page.reload();
  await openDeals(page);
  await expect(page.getByRole("button", { name: /, ändra butiker$/ })).toHaveCount(4);
  await expect(page.getByRole("button", { name: "+ Lägg till butik" })).toBeVisible();

  // A product put on the list from a store's offers remembers which store it was.
  const fromStore = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: /^Visa Bryggkaffe mellanrost, ICA Nära Nummer 2/ }) });
  await fromStore.getByRole("button", { name: "Lägg till Bryggkaffe mellanrost" }).click();
  await backToList(page);
  await expect(row(page, "Bryggkaffe mellanrost")).toContainText("ICA Nummer 2 35 kr/st");
  await page.getByRole("button", { name: "Ändra Bryggkaffe mellanrost" }).click();
  await expect(page.getByRole("dialog", { name: "Ändra vara" }).getByRole("group", { name: "Vald produkt" })).toContainText(
    "ICA Nära Nummer 2 · 35 kr/st",
  );
});

test("choosing Kampanj and a dish shows both groups", async ({ page }) => {
  await openList(page);
  await add(page, "Kaffe", "Mjölk");
  await page.getByRole("button", { name: "Ny rätt eller bjudning" }).first().click();
  await page.getByLabel("Namn").fill("Tacokväll");
  await page.getByRole("button", { name: /^Skapa/ }).click();
  const field = page.getByLabel(isMobile() ? "Sök eller skriv vara" : "Lägg till vara");
  await field.fill("Avokado");
  await field.press("Enter");
  if (isMobile()) await page.getByRole("button", { name: "Klar" }).click();

  // The new dish is in focus: only its item shows.
  await expect(page.getByText("1 kvar · 0 avbockade")).toBeVisible();

  // Adding Kampanj brings in the coffee, which is on offer but not part of the dish.
  await page.getByRole("button", { name: isMobile() ? /^Kampanj 1/ : /^På kampanj/ }).click();
  await expect(page.getByText("2 kvar · 0 avbockade")).toBeVisible();
  await expect(page.getByRole("button", { name: "Bocka av Kaffe" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bocka av Avokado" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bocka av Mjölk" })).toBeHidden();
});

test("a list that followed Hemköp as a whole chain is told to pick its store", async ({ page }) => {
  await page.addInitScript(() => (localStorage.setItem("lappen:intro", "1"), localStorage.setItem("lappen:name", "Testare")));
  await page.route("**/api/deals?*", (route) => route.fulfill({ json: { deals: [] } }));
  const odenplan = { id: "hemkop-4129", chain: "Hemköp", name: "Hemköp Stockholm Odenplan", address: "Karlbergsvägen 24", city: "Stockholm" };
  await page.route("**/api/stores?*", (route) => route.fulfill({ json: { stores: [odenplan] } }));
  // Chosen back when one Hemköp store stood in for all of them.
  await page.goto(`/l/${await newList(page.request, "Hemma", [{ id: "hemkop", chain: "Hemköp", name: "Hemköp" }])}`);
  await openDeals(page);

  const stores = await openStores(page);
  const chosen = stores.getByRole("region", { name: "Valda butiker" });
  await expect(chosen.getByRole("button", { name: "Hemköp, Välj er egen butik nedan" })).toBeVisible();
  // Hemköp is no longer among the whole chains: its stores have offers of their own.
  await expect(stores.getByRole("region", { name: "Hela kedjor" }).getByRole("button")).toHaveText([/^Willys Hemma/, /^Lidl/]);

  await chosen.getByRole("button", { name: /^Hemköp/ }).click();
  await stores.getByLabel("Sök butik").fill("odenplan");
  await stores.getByRole("list", { name: "Sökträffar" }).getByRole("button", { name: /Odenplan/ }).click();
  await expect(chosen.getByRole("button")).toHaveText([/^Willys/, /^Hemköp Stockholm Odenplan/]);
});

test("the same offer in several of the list's stores is shown once", async ({ page }) => {
  const hemkop = ["Odenplan", "Torsplan", "Östermalmstorg"].map((place, i) => ({ id: `hemkop-${i + 1}`, chain: "Hemköp", name: `Hemköp Stockholm ${place}` }));
  const at = (n: number, title: string) => ({ ...deal("Hemköp", null, title, "10 kr/st"), storeId: `hemkop-${n}` });
  const offers = [at(1, "Dumplings"), at(2, "Dumplings"), at(3, "Dumplings"), at(1, "Gouda"), at(3, "Gouda"), at(2, "Oreo")];
  await page.addInitScript(() => (localStorage.setItem("lappen:intro", "1"), localStorage.setItem("lappen:name", "Testare")));
  await page.route("**/api/deals?*", (route) => route.fulfill({ json: { deals: offers } }));
  await page.goto(`/l/${await newList(page.request, "Hemma", hemkop)}`);
  await openDeals(page);

  await expect(page.getByRole("group", { name: "Visa" }).getByRole("button", { name: /^Alla 3/ })).toBeVisible();
  // In every Hemköp the list follows it is Hemköp's offer; in some, it says how many; in one, which.
  await expect(page.getByRole("button", { name: "Visa Dumplings, Hemköp 10 kr/st" })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Visa Gouda, 2 Hemköp-butiker 10 kr/st" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Visa Oreo, Hemköp Stockholm Torsplan 10 kr/st" })).toBeVisible();

  // The offer's own sheet names the stores.
  await page.getByRole("button", { name: /^Visa Gouda/ }).click();
  await expect(page.getByRole("dialog", { name: "Kampanj: Gouda" })).toContainText("Hemköp Stockholm Odenplan, Hemköp Stockholm Östermalmstorg");
});
