import { expect, test, type Browser, type Page } from "@playwright/test";
import { newList } from "./helpers";

// There is one layout for every screen size; the tests run it at phone and desktop widths.
const isMobile = () => true;

/** A separate device: its own storage, its own name. */
async function device(browser: Browser, slug: string, name: string) {
  const context = await browser.newContext(test.info().project.use);
  const page = await context.newPage();
  await page.addInitScript((n) => localStorage.setItem("lappen:name", n), name);
  await page.goto(`/l/${slug}`);
  await expect(page.getByRole("button", { name: "Fler val" })).toBeVisible();
  return { context, page };
}

async function add(page: Page, text: string) {
  if (isMobile()) await page.getByRole("button", { name: "Lägg till vara" }).click();
  const field = page.getByLabel(isMobile() ? "Sök eller skriv vara" : "Lägg till vara");
  await field.fill(text);
  await field.press("Enter");
  if (isMobile()) await page.getByRole("button", { name: "Klar" }).click();
}

const menu = async (page: Page, item: string | RegExp) => {
  await page.getByRole("button", { name: "Fler val" }).click();
  await page.getByRole("menuitem", { name: item }).click();
};

// Devices learn about each other's changes by polling every few seconds.
const SYNC = { timeout: 12_000 };

test("asks for a name on first visit and signs check-offs with it", async ({ page }) => {
  await page.goto(`/l/${await newList(page.request)}`);
  const dialog = page.getByRole("dialog", { name: "Ditt namn" });
  await dialog.getByLabel("Ditt namn").fill("Adin");
  await dialog.getByRole("button", { name: "Spara" }).click();
  await expect(dialog).toBeHidden();

  await add(page, "Mjölk");
  await page.getByRole("button", { name: "Bocka av Mjölk" }).click();
  await expect(page.getByText(/^Du \d\d:\d\d$/)).toBeVisible();

  // The name is remembered on the device.
  await page.reload();
  await expect(page.getByRole("button", { name: "Ångra avbockning av Mjölk" })).toBeVisible();
  await expect(dialog).toBeHidden();
});

test("two devices with the same link see each other's changes", async ({ browser, request }) => {
  const slug = await newList(request);
  const adin = await device(browser, slug, "Adin");
  const sam = await device(browser, slug, "Sam");

  await add(adin.page, "Mjölk");
  await expect(sam.page.getByRole("button", { name: "Bocka av Mjölk" })).toBeVisible(SYNC);

  await sam.page.getByRole("button", { name: "Bocka av Mjölk" }).click();
  await expect(sam.page.getByText(/^Du \d\d:\d\d$/)).toBeVisible();
  await expect(adin.page.getByText(/^Sam \d\d:\d\d$/)).toBeVisible(SYNC);

  // Each sees the other as a member, without anyone logging in.
  await menu(adin.page, /^Vilka är med \(2\)/);
  const members = adin.page.getByRole("list", { name: "Medlemmar" });
  await expect(members.getByRole("listitem")).toHaveCount(2);
  await expect(members.getByRole("listitem").first()).toContainText("Adin · du");
  await expect(members).toContainText("Sam");
  await expect(members).toContainText("Senast idag");
  await adin.page.getByRole("button", { name: "Stäng" }).click();

  await menu(adin.page, "Byt namn på listan…");
  await adin.page.getByLabel("Listans namn").fill("Stugan");
  await adin.page.getByRole("button", { name: "Spara" }).click();
  await expect(sam.page.getByRole("heading", { name: "Stugan" })).toBeVisible(SYNC);

  await adin.context.close();
  await sam.context.close();
});

test("changes made offline are kept and sent when the connection returns", async ({ browser, request }) => {
  const slug = await newList(request);
  const adin = await device(browser, slug, "Adin");
  const sam = await device(browser, slug, "Sam");
  await add(adin.page, "Bröd");
  await expect(sam.page.getByRole("button", { name: "Bocka av Bröd" })).toBeVisible(SYNC);

  // In the store, no reception.
  await adin.context.setOffline(true);
  await adin.page.getByRole("button", { name: "Bocka av Bröd" }).click();
  await add(adin.page, "Kaffe");
  await expect(adin.page.getByText("offline, sparas här")).toBeVisible(SYNC);
  await expect(adin.page.getByText("1 kvar · 1 avbockade")).toBeVisible();

  // Meanwhile at home.
  await add(sam.page, "Ägg");

  await adin.context.setOffline(false);
  await expect(adin.page.getByText("offline, sparas här")).toBeHidden(SYNC);
  await expect(adin.page.getByText("2 kvar · 1 avbockade")).toBeVisible(SYNC);
  await expect(sam.page.getByText("2 kvar · 1 avbockade")).toBeVisible(SYNC);
  await expect(sam.page.getByText(/^Adin \d\d:\d\d$/)).toBeVisible();

  await adin.context.close();
  await sam.context.close();
});

test("share shows the link, and deleting for everyone reaches the other device", async ({ browser, request }) => {
  const slug = await newList(request);
  const adin = await device(browser, slug, "Adin");
  const sam = await device(browser, slug, "Sam");
  await add(adin.page, "Mjölk");
  await expect(sam.page.getByRole("button", { name: "Bocka av Mjölk" })).toBeVisible(SYNC);

  await menu(adin.page, "Dela listan…");
  await expect(adin.page.getByLabel("Länk till listan")).toHaveValue(new RegExp(`/l/${slug}$`));
  await adin.page.getByRole("button", { name: "Stäng" }).click();

  await menu(adin.page, "Ta bort listan…");
  await adin.page.getByRole("button", { name: "Radera för alla" }).click();
  await expect(adin.page).toHaveURL(/\/$/);
  await expect(adin.page.getByRole("link", { name: "Hemma" })).toHaveCount(0);

  await expect(sam.page.getByRole("heading", { name: "Listan har tagits bort" })).toBeVisible(SYNC);

  await adin.context.close();
  await sam.context.close();
});

test("removing a list from this device leaves it for others", async ({ browser, request }) => {
  const slug = await newList(request);
  const adin = await device(browser, slug, "Adin");
  const sam = await device(browser, slug, "Sam");
  await add(adin.page, "Mjölk");
  await expect(sam.page.getByRole("button", { name: "Bocka av Mjölk" })).toBeVisible(SYNC);

  await menu(adin.page, "Ta bort listan…");
  await adin.page.getByRole("button", { name: "Ta bort härifrån" }).click();
  await expect(adin.page).toHaveURL(/\/$/);

  // Coming back with the link brings everything back.
  await adin.page.goto(`/l/${slug}`);
  await expect(adin.page.getByRole("button", { name: "Bocka av Mjölk" })).toBeVisible(SYNC);
  await expect(sam.page.getByRole("button", { name: "Bocka av Mjölk" })).toBeVisible();

  await adin.context.close();
  await sam.context.close();
});

test("the home page goes to the list opened last, and the chooser is still reachable", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lappen:name", "Adin"));
  const first = await newList(page.request);
  const second = await newList(page.request);
  await page.goto(`/l/${first}`);
  await expect(page.getByRole("button", { name: "Fler val" })).toBeVisible();
  await page.goto(`/l/${second}`);
  await expect(page.getByRole("button", { name: "Fler val" })).toBeVisible();

  await page.goto("/");
  await expect(page).toHaveURL(new RegExp(`/l/${second}$`));

  // "Byt lista" shows the chooser on the home page instead of bouncing back.
  await page.getByRole("link", { name: /byt lista/i }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Mina listor" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Hemma" })).toHaveCount(2);

  // Refreshing the home page is a fresh visit: back to the last list.
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`/l/${second}$`));
});

test("offers can be browsed before there is any list", async ({ page }) => {
  await page.route("**/api/deals", (route) =>
    route.fulfill({
      json: {
        deals: [
          { chain: "Willys", productKey: "kaffe", title: "Bryggkaffe", offer: "2 för 89 kr", memberOnly: false, brand: null, volume: null, validTo: "2099-12-31" },
          { chain: "Hemköp", productKey: "banan", title: "Bananer", offer: "19,90 kr/kg", memberOnly: false, brand: null, volume: null, validTo: "2099-12-31" },
        ],
      },
    }),
  );
  await page.goto("/");
  await page.getByRole("link", { name: "Kampanjer" }).click();
  await expect(page).toHaveURL(/\/kampanjer$/);

  const chips = page.getByRole("group", { name: "Visa" });
  await expect(chips.getByRole("button", { name: /^Alla 2/ })).toHaveAttribute("aria-pressed", "true");
  // No list, so nothing is "for you" and nothing can be added.
  await expect(chips.getByRole("button", { name: /^För er/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Lägg till/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Hemköp", pressed: true }).click();
  await expect(chips.getByRole("button", { name: /^Alla 1/ })).toBeVisible();

  await page.getByRole("link", { name: "Lista" }).click();
  await expect(page.getByRole("button", { name: "Ny lista" })).toBeVisible();
});

test("a new list is named before it is created", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lappen:name", "Adin"));
  const synced: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/l/")) synced.push(r.url());
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Ny lista" }).click();
  await expect(page.getByRole("heading", { name: "Vad ska listan heta?" })).toBeVisible();
  // Asking for a name creates nothing, here or on the server.
  expect(synced).toEqual([]);

  await page.getByLabel("Listans namn").fill("Stugan");
  await page.getByRole("button", { name: "Skapa listan" }).click();
  await expect(page).toHaveURL(/\/l\/[A-Za-z0-9]{22}$/);
  await expect(page.getByRole("heading", { name: "Stugan" })).toBeVisible();
  await expect(page.getByText("offline, sparas här")).toHaveCount(0);

  // The name is what the server has, not only this device.
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole("heading", { name: "Stugan" })).toBeVisible(SYNC);
});

test("opening a link that is not a list creates nothing", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lappen:name", "Adin"));
  const slug = `nolist${Date.now()}${Math.floor(Math.random() * 1e9)}`;
  await page.goto(`/l/${slug}`);
  await expect(page.getByRole("heading", { name: "Listan finns inte" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Fler val" })).toHaveCount(0);

  // Still nothing there on a second visit, and nothing was remembered on this device.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Listan finns inte" })).toBeVisible();
  await page.getByRole("link", { name: "Till mina listor" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Mina listor" })).toHaveCount(0);
});

test("a pasted link opens the list", async ({ page, request }) => {
  await page.addInitScript(() => localStorage.setItem("lappen:name", "Adin"));
  const slug = await newList(request, "Stugan");

  await page.goto("/");
  await page.getByLabel("Har du en länk till en lista?").fill("inte en länk");
  await page.getByRole("button", { name: "Öppna" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "ser inte ut som en länk" })).toBeVisible();

  await page.getByLabel("Har du en länk till en lista?").fill(`Här: https://lappen.example/l/${slug}`);
  await page.getByRole("button", { name: "Öppna" }).click();
  await expect(page).toHaveURL(new RegExp(`/l/${slug}$`));
  await expect(page.getByRole("heading", { name: "Stugan" })).toBeVisible(SYNC);
});

test("installing the app carries the lists and the name into its own storage", async ({ browser, request }) => {
  const home = await newList(request, "Hemma");
  const cabin = await newList(request, "Stugan");

  // In the browser: two lists opened, the cabin last.
  const safari = await device(browser, home, "Adin");
  await safari.page.goto(`/l/${cabin}`);
  await expect(safari.page.getByRole("heading", { name: "Stugan" })).toBeVisible(SYNC);

  // "Add to Home Screen" reads the first manifest link on the page.
  const href = await safari.page.locator('link[rel="manifest"]').first().getAttribute("href");
  expect(href).toContain("/install.webmanifest?med=");
  const manifest = await (await request.get(href!)).json();
  expect(manifest).toMatchObject({ id: "/", scope: "/", display: "standalone" });

  // The installed app: storage of its own, started at the manifest's address.
  const app = await browser.newContext(test.info().project.use);
  const page = await app.newPage();
  await page.goto(manifest.start_url);
  await expect(page).toHaveURL(new RegExp(`/l/${cabin}$`));
  await expect(page.getByRole("heading", { name: "Stugan" })).toBeVisible(SYNC);
  // The name came along, so nobody is asked again.
  await expect(page.getByRole("dialog", { name: "Ditt namn" })).toHaveCount(0);

  await page.getByRole("link", { name: /byt lista/i }).click();
  await expect(page.getByRole("link", { name: "Stugan" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Hemma" })).toBeVisible();

  // The app starts at the same address every time. A list removed in the app must not come back.
  await page.getByRole("link", { name: "Stugan" }).click();
  await page.getByRole("button", { name: "Fler val" }).click();
  await page.getByRole("menuitem", { name: "Ta bort listan…" }).click();
  await page.getByRole("button", { name: "Ta bort härifrån" }).click();
  await page.goto(manifest.start_url);
  await expect(page).toHaveURL(new RegExp(`/l/${home}$`));
  await page.getByRole("link", { name: /byt lista/i }).click();
  await expect(page.getByRole("link", { name: "Stugan" })).toHaveCount(0);

  await safari.context.close();
  await app.close();
});
