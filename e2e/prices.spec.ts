import { expect, test, type Page } from "@playwright/test";
import { newList } from "./helpers";

const kvarg = (storeId: "willys" | "hemkop", title: string, offer: string, extra: object = {}) => ({
  storeId,
  chain: storeId === "willys" ? "Willys" : "Hemköp",
  productKey: "kvarg",
  title,
  offer,
  memberOnly: false,
  brand: null,
  volume: null,
  validTo: "2099-12-31",
  ...extra,
});
const DEALS = [
  kvarg("hemkop", "Kesella kvarg", "12,95 kr/st", { volume: "250g", comparePrice: "51,80 kr/kg" }),
  kvarg("willys", "Kvarg naturell", "22,50 kr/st", { volume: "900g", comparePrice: "25 kr/kg" }),
  // No price per kilo, and none to work out: it cannot be judged against anything.
  kvarg("willys", "Proteinkvarg", "3 för 30 kr", { volume: "170-200g" }),
];

const shelf = (storeId: string, title: string, brand: string, volume: string, price: string, perKilo: number) => ({
  storeId,
  title,
  brand,
  volume,
  price,
  comparePrice: { value: perKilo, unit: "kg" },
  image: null,
});
const SHELF = [
  shelf("willys", "Naturell Kvarg 0,3%", "Eldorado", "500g", "13,90 kr", 27.8),
  shelf("willys", "Naturell Yoghurtkvarg 1,7%", "Verum", "1kg", "23,90 kr", 23.9),
  shelf("hemkop", "Naturell Kvarg 0,3%", "Eldorado", "500g", "14,66 kr", 29.32),
];

/** A list on a device that knows its name, with kvarg on offer in three ways. Returns the list's slug. */
async function openList(page: Page, before: (slug: string) => Promise<void> = async () => {}) {
  await page.addInitScript(() => (localStorage.setItem("lappen:intro", "1"), localStorage.setItem("lappen:name", "Testare")));
  await page.route("**/api/deals?*", (route) => {
    const asked = new URL(route.request().url()).searchParams.get("stores")!.split(",");
    return route.fulfill({ json: { deals: DEALS.filter((d) => asked.includes(d.storeId)) } });
  });
  const slug = await newList(page.request);
  await before(slug);
  await page.goto(`/l/${slug}`);
  await expect(page.getByRole("heading", { name: "Hemma" })).toBeVisible();
  return slug;
}

async function add(page: Page, text: string) {
  await page.getByRole("button", { name: "Lägg till vara" }).click();
  const field = page.getByLabel("Sök eller skriv vara");
  await field.fill(text);
  await field.press("Enter");
  await page.getByRole("button", { name: "Klar" }).click();
}

const row = (page: Page, text: string) =>
  page.getByRole("listitem").filter({ has: page.getByRole("button", { name: `Bocka av ${text}`, exact: true }) });

const openEditor = async (page: Page, text: string) => {
  await page.getByRole("button", { name: `Ändra ${text}` }).click();
  return page.getByRole("dialog", { name: "Ändra vara" });
};

test("a price of our own hides the offers that are no cheaper", async ({ page }) => {
  await openList(page);
  await add(page, "Kvarg");
  // Before: the cheapest per kilo is on the row, as the store writes it, and the others are counted.
  await expect(row(page, "Kvarg")).toContainText("Willys 22,50 kr/st");
  await expect(row(page, "Kvarg")).toContainText("+2");

  let editor = await openEditor(page, "Kvarg");
  const offers = editor.getByRole("list", { name: "Kampanjer på varan" }).getByRole("listitem");
  await expect(offers).toHaveCount(3);
  // Stores that can be searched are among the list's, so the price can be fetched or typed.
  await expect(editor.getByRole("button", { name: "Hämta från butik" })).toBeVisible();
  await editor.getByRole("button", { name: "Ange själv" }).click();
  const form = editor.getByRole("form", { name: "Vårt pris" });
  // Offers on kvarg are priced by the kilo, so that is the unit offered first.
  await expect(form.getByRole("radio", { name: "/kg" })).toHaveAttribute("aria-checked", "true");
  // What is not a price cannot be saved.
  await form.getByLabel("Pris").fill("billigt");
  await expect(form.getByRole("button", { name: "Spara" })).toBeDisabled();
  await form.getByLabel("Pris").press("Enter");
  await expect(form).toBeVisible();
  await form.getByLabel("Pris").fill("27,80");
  // The price is somewhere: one of the list's stores can be named.
  await expect(form.getByRole("radiogroup", { name: "Butik" }).getByRole("radio")).toHaveText(["Willys", "Hemköp"]);
  await form.getByRole("radio", { name: "Willys" }).click();
  await form.getByRole("button", { name: "Spara" }).click();

  const price = editor.getByRole("group", { name: "Vårt pris" });
  await expect(price).toContainText("27,80 kr/kg");
  await expect(price).toContainText("Willys");
  // The dearer offer is one line; the cheaper one says by how much, and the one that cannot be judged stays.
  await expect(offers).toHaveCount(2);
  await expect(offers.first()).toContainText("Kvarg naturell");
  await expect(offers.first()).toContainText("25 kr/kg · 2,80 kr under ert pris");
  await expect(offers.last()).toContainText("Proteinkvarg");
  await editor.getByRole("button", { name: "1 kampanj är inte billigare än Willys 27,80 kr/kg · Visa" }).click();
  await expect(offers).toHaveCount(3);
  await expect(offers.last()).toContainText("Kesella kvarg");
  await expect(offers.last()).toContainText("51,80 kr/kg · 24 kr över ert pris");
  await editor.getByRole("button", { name: "Klar" }).click();

  // The row says what the best offer costs per kilo, which is what it is measured by now.
  await expect(row(page, "Kvarg")).toContainText("Willys 25 kr/kg");
  await expect(row(page, "Kvarg")).toContainText("+1");

  // Under the offers the same holds: two for the item, and the third one line until asked for.
  await page.getByRole("button", { name: /^Kampanjer/ }).click();
  const group = page.getByRole("region", { name: "Kvarg", exact: true });
  await expect(group.getByRole("button", { name: /^Visa .+, (Willys|Hemköp) / })).toHaveText([/Kvarg naturell/, /Proteinkvarg/]);
  await expect(page.getByRole("group", { name: "Visa" }).getByRole("button", { name: /^För er 2/ })).toBeVisible();
  await group.getByRole("button", { name: /^1 kampanj är inte billigare än Willys 27,80 kr\/kg/ }).click();
  await expect(group.getByRole("button", { name: /^Visa .+, (Willys|Hemköp) / })).toHaveText([/Kvarg naturell/, /Proteinkvarg/, /Kesella kvarg/]);
  // Among all offers nothing is ever hidden.
  await page.getByRole("group", { name: "Visa" }).getByRole("button", { name: /^Alla 3/ }).click();
  await expect(page.getByRole("list", { name: "Mejeri & ägg" }).getByRole("listitem")).toHaveCount(3);
  // The offer's own sheet says how it stands, too.
  await page.getByRole("button", { name: /^Visa Kesella kvarg/ }).click();
  await expect(page.getByRole("dialog", { name: "Kampanj: Kesella kvarg" })).toContainText("Mot ert pris24 kr/kg över");
  await page.keyboard.press("Escape");

  // The price belongs to the list: it is there after a reload.
  await page.reload();
  editor = await openEditor(page, "Kvarg");
  await expect(editor.getByRole("group", { name: "Vårt pris" })).toContainText("27,80 kr/kg");

  // A price that no offer beats is what the row says, with its store: that is where to buy it.
  await editor.getByRole("button", { name: "Ändra själv" }).click();
  const again = editor.getByRole("form", { name: "Vårt pris" });
  await expect(again.getByLabel("Pris")).toHaveValue("27,80");
  await expect(again.getByRole("radio", { name: "Willys" })).toHaveAttribute("aria-checked", "true");
  await again.getByLabel("Pris").fill("20");
  await again.getByRole("button", { name: "Spara" }).click();
  await expect(editor.getByRole("button", { name: "2 kampanjer är inte billigare än Willys 20 kr/kg · Visa" })).toBeVisible();
  await editor.getByRole("button", { name: "Klar" }).click();
  await expect(row(page, "Kvarg")).toContainText("Vårt pris: Willys 20 kr/kg");
  // The offer that cannot be compared is still counted, beside it.
  await expect(row(page, "Kvarg")).toContainText("Kampanjer: 1");
  await expect(row(page, "Kvarg")).not.toContainText("25 kr/kg");

  // And it can be taken away again.
  editor = await openEditor(page, "Kvarg");
  await editor.getByRole("group", { name: "Vårt pris" }).getByRole("button", { name: "Ta bort" }).click();
  await expect(editor.getByRole("group", { name: "Vårt pris" })).toBeHidden();
  await expect(editor.getByRole("list", { name: "Kampanjer på varan" }).getByRole("listitem")).toHaveCount(3);
  await editor.getByRole("button", { name: "Klar" }).click();
  await expect(row(page, "Kvarg")).toContainText("Willys 22,50 kr/st");
});

test("the price can be fetched from the stores that can be searched", async ({ page }) => {
  const asked: string[] = [];
  let down = false;
  await page.route("**/api/prices?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    asked.push(`${params.get("store")}: ${params.get("q")}`);
    if (down) return route.fulfill({ status: 502, json: { error: "The store did not answer" } });
    return route.fulfill({ json: { products: SHELF.filter((p) => p.storeId === params.get("store")) } });
  });
  await openList(page);
  await add(page, "Kvarg");
  const editor = await openEditor(page, "Kvarg");

  // Nothing is asked of a store before a person asks.
  expect(asked).toEqual([]);
  await editor.getByRole("button", { name: "Hämta från butik" }).click();
  const lookup = page.getByRole("dialog", { name: "Pris i butik" });
  // Both stores' answers in one list, cheapest per kilo first.
  await expect(lookup.getByRole("list", { name: "Priser i butik" }).getByRole("button")).toHaveText([
    /Naturell Yoghurtkvarg 1,7%Willys · Verum, 1kg · 23,90 kr23,90 kr\/kg/,
    /Naturell Kvarg 0,3%Willys · Eldorado, 500g · 13,90 kr27,80 kr\/kg/,
    /Naturell Kvarg 0,3%Hemköp · Eldorado, 500g · 14,66 kr29,32 kr\/kg/,
  ]);
  expect(asked.sort()).toEqual(["hemkop: kvarg", "willys: kvarg"]);
  await expect(lookup).toContainText("Det ni söker på skickas till Willys och Hemköp.");

  // The words can be changed; they are sent the same way whoever writes them.
  await lookup.getByLabel("Sök i butikerna").fill("  Kvarg   NATURELL ");
  await lookup.getByRole("button", { name: "Sök" }).click();
  await expect.poll(() => asked).toContain("willys: kvarg naturell");

  await lookup.getByRole("button", { name: /^Naturell Kvarg 0,3%, Eldorado, 500g, Willys, 27,80 kr\/kg/ }).click();
  await expect(lookup).toBeHidden();
  const price = editor.getByRole("group", { name: "Vårt pris" });
  await expect(price).toContainText("27,80 kr/kg");
  await expect(price).toContainText("Willys · Naturell Kvarg 0,3%, Eldorado, 500g");
  // It works as a typed price does: the dearer offer is folded away.
  await expect(editor.getByRole("list", { name: "Kampanjer på varan" }).getByRole("listitem")).toHaveCount(2);

  // A store that does not answer is said so, and the price can still be typed.
  down = true;
  await editor.getByRole("button", { name: "Hämta från butik" }).click();
  await expect(lookup.getByRole("status")).toContainText("Det gick inte att hämta priser just nu. Du kan ange priset själv.");
  await lookup.getByRole("button", { name: "Stäng" }).click();
  await expect(editor.getByRole("button", { name: "Ändra själv" })).toBeVisible();
});

test("where no store can be searched the price is typed", async ({ page }) => {
  let searched = false;
  await page.route("**/api/prices?*", (route) => {
    searched = true;
    return route.fulfill({ json: { products: [] } });
  });
  // The list follows one ICA store and nothing else.
  await openList(page, async (slug) => {
    const store = (id: string, chain: string, name: string, on: boolean) => ({ type: "setStore", store: { id, chain, name }, on });
    const res = await page.request.post(`/api/l/${slug}`, {
      data: {
        since: 1,
        batches: [
          {
            id: "stores",
            ops: [store("willys", "Willys", "Willys", false), store("hemkop", "Hemköp", "Hemköp", false), store("ica-1", "ICA", "ICA Kvantum Kungsholmen", true)],
          },
        ],
      },
    });
    expect(res.ok()).toBe(true);
  });
  await add(page, "Kvarg");
  const editor = await openEditor(page, "Kvarg");
  await expect(editor.getByRole("button", { name: "Ange själv" })).toBeVisible();
  await expect(editor.getByRole("button", { name: "Hämta från butik" })).toBeHidden();
  // ICA's shop answers a person, not Lappen: its own search for the item is one tap away.
  await expect(editor.getByRole("link", { name: "ICA Kungsholmen" })).toHaveAttribute(
    "href",
    "https://handlaprivatkund.ica.se/stores/1/search?q=Kvarg",
  );

  // A price per litre, typed with a full stop.
  await editor.getByRole("button", { name: "Ange själv" }).click();
  const form = editor.getByRole("form", { name: "Vårt pris" });
  await form.getByLabel("Pris").fill("12.5");
  await form.getByRole("radio", { name: "/l" }).click();
  // The list's only store is where the price is, unless said otherwise.
  await expect(form.getByRole("radio", { name: "ICA Kungsholmen" })).toHaveAttribute("aria-checked", "true");
  await form.getByLabel("Pris").press("Enter");
  await expect(editor.getByRole("group", { name: "Vårt pris" })).toContainText("12,50 kr/l");
  await expect(editor.getByRole("group", { name: "Vårt pris" })).toContainText("ICA Kvantum Kungsholmen");
  expect(searched).toBe(false);
});

test("prices per kilo are shown when asked for, and a search comes cheapest first", async ({ page }) => {
  await openList(page);
  await add(page, "Kvarg");
  await page.getByRole("button", { name: /^Kampanjer/ }).click();
  // The offers' own buttons: "Visa Kesella kvarg, Hemköp 12,95 kr/st".
  const shown = page.getByRole("button", { name: /^Visa .+, (Willys|Hemköp) / });
  const unitPrice = page.getByRole("switch", { name: /^Visa jämförpris/ });

  // Off to begin with: the offers read as the stores write them, and a search is by name.
  await expect(unitPrice).toHaveAttribute("aria-checked", "false");
  await page.getByLabel("Sök bland kampanjer").fill("kvarg");
  await expect(shown).toHaveText([/Kesella kvarg/, /Kvarg naturell/, /Proteinkvarg/]);
  await expect(shown.first()).not.toContainText("51,80 kr/kg");

  await unitPrice.click();
  await expect(unitPrice).toHaveAttribute("aria-checked", "true");
  await expect(shown).toHaveText([/Kvarg naturell.*25 kr\/kg/, /Kesella kvarg.*51,80 kr\/kg/, /Proteinkvarg/]);

  // It is this device's choice: it holds on the list too, and the next time the app is opened.
  await page.reload();
  await expect(row(page, "Kvarg")).toContainText("Willys 25 kr/kg");
  await page.getByRole("button", { name: /^Kampanjer/ }).click();
  await expect(unitPrice).toHaveAttribute("aria-checked", "true");
  await unitPrice.click();
  await page.getByRole("button", { name: "Lista", exact: true }).click();
  await expect(row(page, "Kvarg")).toContainText("Willys 22,50 kr/st");
});
