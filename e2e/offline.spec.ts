import { expect, test } from "@playwright/test";
import { newList } from "./helpers";

// The service worker only exists in a production build (`next start`), which is what CI runs.
test.use({ serviceWorkers: "allow" });

test("an installed list opens and works without a connection", async ({ page, context, request }) => {
  await page.addInitScript(() => (localStorage.setItem("lappen:intro", "1"), localStorage.setItem("lappen:name", "Adin")));
  const slug = await newList(request);
  await page.goto(`/l/${slug}`);
  await expect(page.getByRole("button", { name: "Fler val" })).toBeVisible();
  const hasWorker = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return false;
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);
    return !!registration;
  });
  test.skip(!hasWorker, "No service worker in a development server");

  await page.getByRole("button", { name: "Lägg till vara" }).click();
  await page.getByLabel("Sök eller skriv vara").fill("Mjölk");
  await page.getByLabel("Sök eller skriv vara").press("Enter");
  await page.getByRole("button", { name: "Klar" }).click();
  await expect(page.getByText("1 kvar · 0 avbockade")).toBeVisible();
  // Give the worker a moment to store what this first visit loaded.
  await page.waitForTimeout(2500);

  await context.setOffline(true);
  await page.reload();
  // The app starts from the device: the list and its item are there.
  await expect(page.getByRole("button", { name: "Bocka av Mjölk" })).toBeVisible({ timeout: 15_000 });

  // And it can be used: the change waits on the device.
  await page.getByRole("button", { name: "Bocka av Mjölk" }).click();
  await expect(page.getByText("0 kvar · 1 avbockade")).toBeVisible();
  await expect(page.getByText("offline, sparas här")).toBeVisible({ timeout: 15_000 });

  // The home page is available offline too, and leads back to the list.
  await page.goto("/");
  await expect(page).toHaveURL(new RegExp(`/l/${slug}$`), { timeout: 15_000 });

  await context.setOffline(false);
  await expect(page.getByText("offline, sparas här")).toBeHidden({ timeout: 15_000 });
});

test("a list reached from the start page, as in the installed app, starts offline the next time", async ({ browser, request }) => {
  const slug = await newList(request, "Stugan");

  // The installed app has storage of its own. The list gets in by pasting its link,
  // so it is reached by moving inside the app, never loaded as a page of its own.
  const app = await browser.newContext({ ...test.info().project.use, serviceWorkers: "allow" });
  const page = await app.newPage();
  await page.addInitScript(() => (localStorage.setItem("lappen:intro", "1"), localStorage.setItem("lappen:name", "Adin")));
  await page.goto("/");
  await page.getByLabel("Har du en länk till en lista?").fill(`https://lappen.example/l/${slug}`);
  await page.getByRole("button", { name: "Öppna" }).click();
  await expect(page.getByRole("heading", { name: "Stugan" })).toBeVisible({ timeout: 12_000 });
  const hasWorker = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return false;
    return !!(await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 4000))]));
  });
  test.skip(!hasWorker, "No service worker in a development server");
  await page.waitForTimeout(3000);

  // Next time the app is opened, at its start page, there is no connection.
  await app.setOffline(true);
  await page.goto("/");
  await expect(page).toHaveURL(new RegExp(`/l/${slug}$`), { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Stugan" })).toBeVisible({ timeout: 15_000 });
  await app.close();
});
