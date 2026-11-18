import { expect, test, type Page } from "@playwright/test";
import { newList } from "./helpers";

// There is one layout for every screen size; the tests run it at phone and desktop widths.
const isMobile = () => true;

const deal = (chain: string, productKey: string | null, title: string, offer: string, memberOnly = false) => ({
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
  deal("Hemköp", "kaffe", "Kaffe", "2 för 129 kr", true),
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

/** A list on a device that knows its name, with a fixed set of this week's deals. */
async function openList(page: Page) {
  await page.addInitScript(() => (localStorage.setItem("lappen:intro", "1"), localStorage.setItem("lappen:name", "Testare")));
  await page.route("**/api/deals", (route) => route.fulfill({ json: { deals: DEALS } }));
  await page.goto(`/l/${await newList(page.request)}`);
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
  await expect(offers.last()).toContainText("Hemköp · 2 för 129 kr · medlem");

  // A tap opens the whole offer on top of the editor, and closing it comes back to the editor.
  await offers.last().getByRole("button", { name: /^Visa Kaffe, Hemköp/ }).click();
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
  await page.getByRole("button", { name: "Hemköp", pressed: true }).click();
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
  await page.route("**/api/deals", (route) =>
    route.fulfill({ json: { deals: DEALS.filter((d) => d.title !== "Bananer") } }),
  );
  // Offers are kept on the device for an hour; start from what the store says now.
  await page.evaluate(() => localStorage.removeItem("lappen:deals:v2"));
  await page.reload();
  await expect(row(page, "Bananer").locator("img")).toHaveAttribute("src", "https://img.example.test/bananer.png");
  await expect(row(page, "Bananer")).not.toContainText("19,90");
  await page.getByRole("button", { name: "Ändra Bananer" }).click();
  await expect(picked).toContainText("Bananer · Chiquita");
  await expect(picked).toContainText("Kampanjen hos Willys är slut");
  await expect(picked).not.toContainText("19,90");
});

test("with no chain chosen there are no deals", async ({ page }) => {
  await openList(page);
  await add(page, "Kaffe");
  await openDeals(page);
  await page.getByRole("button", { name: "Hemköp", pressed: true }).click();
  await page.getByRole("button", { name: "Willys", pressed: true }).click();
  await page.getByRole("button", { name: "ICA", pressed: true }).click();
  await expect(page.getByRole("main").getByText("Välj minst en butik.")).toBeVisible();
  await backToList(page);
  await expect(row(page, "Kaffe")).not.toContainText("Willys");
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
