import { expect, test, type Page } from "@playwright/test";
import { newList } from "./helpers";

// There is one layout for every screen size; the tests run it at phone and desktop widths.
const isMobile = () => true;

/** Opens a list as someone who has already told this device their name. */
async function openList(page: Page, slug?: string, name = "Testare") {
  slug ??= await newList(page.request);
  await page.addInitScript((n) => (localStorage.setItem("lappen:intro", "1"), localStorage.setItem("lappen:name", n)), name);
  await page.goto(`/l/${slug}`);
  await expect(page.getByRole("heading", { name: "Hemma" })).toBeVisible();
}

/** Types items the way a person would on this screen size. */
async function add(page: Page, ...texts: string[]) {
  if (isMobile()) await page.getByRole("button", { name: "Lägg till vara" }).click();
  const field = page.getByLabel(isMobile() ? "Sök eller skriv vara" : "Lägg till vara");
  for (const text of texts) {
    await field.fill(text);
    await field.press("Enter");
  }
  if (isMobile()) await page.getByRole("button", { name: "Klar" }).click();
}

const department = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

test("sorts free text into departments and marks ! as needed now", async ({ page }) => {
  await openList(page);
  await add(page, "Avokado 3 st", "mjölk laktosfri!", "Krosade tomater x2");

  await expect(department(page, "Frukt & grönt")).toContainText("Avokado 3 st");
  await expect(department(page, "Mejeri & ägg")).toContainText("Mjölk laktosfri");
  await expect(department(page, "Mejeri & ägg").getByLabel("Behövs nu")).toBeVisible();
  await expect(department(page, "Skafferi")).toContainText("Krosade tomater x2");
  await expect(page.getByText("3 kvar · 0 avbockade")).toBeVisible();
});

test("the add sheet confirms each item, by button or Enter, and can take one back", async ({ page }) => {
  await openList(page);
  await page.getByRole("button", { name: "Lägg till vara" }).click();
  const field = page.getByLabel("Sök eller skriv vara");
  const button = page.getByRole("button", { name: "Lägg till", exact: true });
  const added = page.getByRole("region", { name: "Tillagt nu" });

  // Nothing typed: the button says so, and nothing is claimed as added.
  await expect(button).toHaveAttribute("aria-disabled", "true");
  await expect(added).toBeHidden();

  await field.fill("mjölk");
  await button.click();
  await expect(field).toHaveValue("");
  // Still typing: the keyboard stays up for the next item.
  await expect(field).toBeFocused();
  await expect(added.getByRole("listitem")).toHaveText([/Mjölk.*Mejeri & ägg/]);
  await expect(page.getByRole("status")).toHaveText("Mjölk tillagd i Mejeri & ägg");

  await field.fill("Avokado");
  await field.press("Enter");
  // Newest first: it is what the keyboard leaves room for.
  await expect(added.getByRole("listitem")).toHaveText([/Avokado.*Frukt & grönt/, /Mjölk/]);

  await field.fill("mjölk");
  await field.press("Enter");
  await expect(added.getByRole("listitem")).toHaveText([/Mjölk.*Finns redan i listan/, /Avokado/]);

  await added.getByRole("button", { name: "Ångra Avokado" }).click();
  await expect(added.getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "Klar" }).click();
  await expect(page.getByText("1 kvar · 0 avbockade")).toBeVisible();

  // What was added last time is not news the next time the sheet opens.
  await page.getByRole("button", { name: "Lägg till vara" }).click();
  await expect(added).toBeHidden();
});

test("asks once where an unknown item is, then remembers", async ({ page }) => {
  await openList(page);
  if (isMobile()) await page.getByRole("button", { name: "Lägg till vara" }).click();
  const field = page.getByLabel(isMobile() ? "Sök eller skriv vara" : "Lägg till vara");

  await field.fill("Grillhandske");
  await field.press("Enter");
  const question = page.getByRole("group", { name: "Välj avdelning" });
  await expect(question).toContainText("Var i butiken finns ”Grillhandske”?");
  await question.getByRole("button", { name: "Hushåll & övrigt" }).click();

  await field.fill("grillhandske!");
  await field.press("Enter");
  await expect(question).toBeHidden();
  if (isMobile()) await page.getByRole("button", { name: "Klar" }).click();

  // The second one raised the priority of the first instead of adding a duplicate.
  const household = department(page, "Hushåll & övrigt");
  await expect(household.getByRole("listitem")).toHaveCount(1);
  await expect(household.getByLabel("Behövs nu")).toBeVisible();
});

test("an unanswered question does not lose the item", async ({ page }) => {
  await openList(page);
  await add(page, "Grillhandske", "Bananer");
  await expect(department(page, "Osorterat")).toContainText("Grillhandske");
  await expect(department(page, "Osorterat")).toContainText("Välj avdelning");
  await expect(department(page, "Frukt & grönt")).toContainText("Bananer");
});

test("checks off with undo, and survives a reload", async ({ page }) => {
  await openList(page);
  await add(page, "Bananer", "Ägg");

  await page.getByRole("button", { name: "Bocka av Bananer" }).click();
  await expect(page.getByText("1 kvar · 1 avbockade")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Bananer avbockad");

  await page.getByRole("button", { name: "Ångra", exact: true }).click();
  await expect(page.getByText("2 kvar · 0 avbockade")).toBeVisible();

  await page.getByRole("button", { name: "Bocka av Ägg" }).click();
  await page.reload();
  await expect(page.getByText("1 kvar · 1 avbockade")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ångra avbockning av Ägg" })).toBeVisible();
});

test("edits an item: priority, department and pin; clearing keeps pinned items", async ({ page }) => {
  await openList(page);
  await add(page, "Bregott", "Kaffe");

  await page.getByRole("button", { name: "Ändra Bregott" }).click();
  const editor = page.getByRole("dialog", { name: "Ändra vara" });
  await editor.getByRole("radio", { name: "Kan vänta" }).click();
  await editor.getByRole("radio", { name: "Fryst" }).click();
  await editor.getByRole("switch", { name: /Fäst i listan/ }).click();
  await editor.getByRole("button", { name: "Klar" }).click();

  await expect(department(page, "Fryst")).toContainText("Bregott");
  await expect(department(page, "Fryst").getByLabel("Fäst")).toBeVisible();

  await page.getByRole("button", { name: "Bocka av Bregott" }).click();
  await page.getByRole("button", { name: "Bocka av Kaffe" }).click();
  if (isMobile()) {
    await page.getByRole("button", { name: "Fler val" }).click();
    await page.getByRole("menuitem", { name: "Rensa avbockade nu" }).click();
  } else await page.getByRole("button", { name: "Rensa avbockade" }).click();

  await expect(page.getByText("1 kvar · 0 avbockade")).toBeVisible();
  await expect(page.getByRole("button", { name: "Bocka av Bregott" })).toBeVisible();
  await expect(department(page, "Skafferi")).toBeHidden();

  // What has been on the list before comes back as a suggestion.
  if (isMobile()) await page.getByRole("button", { name: "Lägg till vara" }).click();
  await expect(page.getByText("Brukar köpa")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Kaffe/ })).toBeVisible();
});

test("swipe right buys, swipe left offers edit and delete", async ({ page }) => {
  await openList(page);
  await add(page, "Bananer", "Ägg");

  const swipe = async (text: string, dx: number) => {
    const box = (await page.getByText(text, { exact: true }).boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + 40, y);
    await page.mouse.down();
    await page.mouse.move(box.x + 40 + dx / 2, y, { steps: 4 });
    await page.mouse.move(box.x + 40 + dx, y, { steps: 4 });
    await page.mouse.up();
  };

  await swipe("Bananer", 160);
  await expect(page.getByRole("button", { name: "Ångra avbockning av Bananer" })).toBeVisible();

  await swipe("Ägg", -120);
  await page.getByRole("button", { name: "Ta bort", exact: true }).click();
  await expect(page.getByText("Ägg", { exact: true })).toBeHidden();
  await expect(page.getByRole("status")).toContainText("Ägg borttagen");
});

test("a list made with Ny lista can be used at once", async ({ page }) => {
  await page.addInitScript(() => (localStorage.setItem("lappen:intro", "1"), localStorage.setItem("lappen:name", "Testare")));
  await page.goto("/");
  await page.getByRole("button", { name: "Ny lista" }).click();
  await page.getByLabel("Listans namn").fill("Stugan");
  await page.getByRole("button", { name: "Skapa listan" }).click();
  await expect(page.getByRole("heading", { name: "Stugan" })).toBeVisible();

  // The page with the "Ny lista" sheet is kept, hidden, after moving on. Its sheet must not
  // still be open there: an open sheet makes everything else untouchable, on this page too.
  await add(page, "Mjölk");
  await page.getByRole("button", { name: "Bocka av Mjölk" }).click();
  await expect(page.getByText("0 kvar · 1 avbockade")).toBeVisible();
});

test("a sheet closes when pulled down, but not while its content is scrolled", async ({ page }) => {
  await openList(page);
  await add(page, "Bananer");
  const editor = page.getByRole("dialog", { name: "Ändra vara" });

  /** A finger on the sheet's field, moved down by `dy`. Returns whether the browser was kept out of it. */
  const pull = (dy: number) =>
    editor.evaluate(async (dialog, dy) => {
      const target = dialog.querySelector("input")!;
      const box = target.getBoundingClientRect();
      const x = box.x + 20;
      const y0 = box.y + 10;
      const fire = (type: string, y: number) => {
        const touch = new Touch({ identifier: 1, target, clientX: x, clientY: y });
        const touches = type === "touchend" ? [] : [touch];
        return target.dispatchEvent(
          new TouchEvent(type, { bubbles: true, cancelable: true, touches, changedTouches: [touch] }),
        );
      };
      fire("touchstart", y0);
      let taken = false;
      for (let i = 1; i <= 8; i++) {
        // dispatchEvent is false when the move was prevented: no scrolling, no pull to refresh.
        taken = !fire("touchmove", y0 + (dy * i) / 8) || taken;
        await new Promise((r) => setTimeout(r, 40));
      }
      fire("touchend", y0 + dy);
      return taken;
    }, dy);

  // A short pull settles back.
  await page.getByRole("button", { name: "Ändra Bananer" }).click();
  expect(await pull(50)).toBe(true);
  await expect(editor).toBeVisible();
  await expect(editor).toHaveCSS("transform", "none");

  // Scrolled content scrolls; the sheet stays where it is.
  const scrolled = await editor.evaluate((dialog) => {
    const scroller = dialog.querySelector(".overflow-y-auto")!;
    scroller.scrollTop = 40;
    return scroller.scrollTop > 0;
  });
  if (scrolled) {
    expect(await pull(300)).toBe(false);
    await expect(editor).toBeVisible();
    await editor.evaluate((dialog) => (dialog.querySelector(".overflow-y-auto")!.scrollTop = 0));
  }

  // A long pull closes it, and the page is still the list.
  expect(await pull(300)).toBe(true);
  await expect(editor).toBeHidden();
  await expect(page.getByRole("button", { name: "Ändra Bananer" })).toBeVisible();
});

async function newDish(page: Page, name: string, when = "") {
  await page.getByRole("button", { name: "Ny rätt eller bjudning" }).first().click();
  await page.getByLabel("Namn").fill(name);
  if (when) await page.getByLabel("När (valfritt)").fill(when);
  await page.getByRole("button", { name: /^Skapa/ }).click();
}

test("a new dish collects the items added for it", async ({ page }) => {
  await openList(page);
  await add(page, "Mjölk", "Diskmedel");
  await newDish(page, "Tacokväll", "lör 21/11");

  // Creating a dish goes straight to adding what it needs: no extra tap on mobile.
  const field = page.getByLabel(isMobile() ? "Sök eller skriv vara" : "Lägg till vara");
  if (isMobile()) await expect(field).toBeFocused();
  for (const text of ["Avokado", "nötfärs!", "diskmedel"]) {
    await field.fill(text);
    await field.press("Enter");
  }
  if (isMobile()) await page.getByRole("button", { name: "Klar" }).click();

  // The list is focused on the dish; Diskmedel was tagged, not duplicated.
  await expect(page.getByText("3 kvar · 0 avbockade")).toBeVisible();
  await expect(page.getByRole("button", { name: /Tacokväll.*0\/3/, pressed: true })).toContainText(isMobile() ? "0/3" : "lör 21/11 · 0/3");
  // On desktop the dish is also selected in the "Läggs i" row under the add field.
  if (!isMobile()) await expect(page.getByRole("button", { name: "Tacokväll", exact: true, pressed: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bocka av Mjölk" })).toBeHidden();

  await page.getByRole("button", { name: isMobile() ? /^Alla/ : "Hela listan" }).click();
  await expect(page.getByText("4 kvar · 0 avbockade")).toBeVisible();
  await expect(page.getByRole("button", { name: "Bocka av Diskmedel" })).toHaveCount(1);
  await expect(page.getByRole("img", { name: "Tacokväll" })).toHaveCount(3);
});

test("hides a dish and a priority, and resets", async ({ page }) => {
  await openList(page);
  await add(page, "Mjölk");
  await newDish(page, "Tacokväll");
  const field = page.getByLabel(isMobile() ? "Sök eller skriv vara" : "Lägg till vara");
  await field.fill("Avokado");
  await field.press("Enter");
  if (isMobile()) await page.getByRole("button", { name: "Klar" }).click();
  await page.getByRole("button", { name: isMobile() ? /^Alla/ : "Hela listan" }).click();
  await expect(page.getByText("2 kvar · 0 avbockade")).toBeVisible();

  if (isMobile()) {
    await page.getByRole("button", { name: "Filter" }).click();
    const sheet = page.getByRole("dialog", { name: "Filter" });
    await sheet.getByRole("switch", { name: "Visa Tacokväll" }).click();
    await expect(sheet.getByRole("button", { name: "Visa 1 varor" })).toBeVisible();
    await sheet.getByRole("button", { name: "Visa Normal" }).click();
    await sheet.getByRole("button", { name: "Visa 0 varor" }).click();
    await expect(page.getByText("Inget kvar att handla här.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Filter" })).toContainText("2");

    // What is hidden stays hidden the next time the list is opened on this device.
    await page.reload();
    await expect(page.getByText("Inget kvar att handla här.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Filter" })).toContainText("2");

    await page.getByRole("button", { name: "Filter" }).click();
    await sheet.getByRole("button", { name: "Återställ" }).click();
    await sheet.getByRole("button", { name: "Visa 2 varor" }).click();
  } else {
    await page.getByRole("button", { name: "Dölj Tacokväll" }).click();
    await expect(page.getByText("1 kvar · 0 avbockade")).toBeVisible();
    await expect(page.getByText("1 dold")).toBeVisible();
    await page.getByRole("button", { name: "Visa Normal" }).click();
    await expect(page.getByText("Inget kvar att handla här.")).toBeVisible();
    await expect(page.getByText("2 dolda")).toBeVisible();

    await page.getByRole("button", { name: "Visa Tacokväll" }).click();
    await page.getByRole("button", { name: "Visa Normal" }).click();
  }
  await expect(page.getByText("2 kvar · 0 avbockade")).toBeVisible();
});

test("tags an item from its editor and removes a dish with undo", async ({ page }) => {
  await openList(page);
  await add(page, "Lax");

  await page.getByRole("button", { name: "Ändra Lax" }).click();
  await page.getByRole("dialog", { name: "Ändra vara" }).getByRole("button", { name: "+ Ny" }).click();
  await page.getByLabel("Namn").fill("Middag med vänner");
  await page.getByRole("button", { name: "Skapa", exact: true }).click();

  // Back in the editor, with the item on the new dish.
  const editor = page.getByRole("dialog", { name: "Ändra vara" });
  await expect(editor.getByRole("checkbox", { name: /Middag med vänner/ })).toBeChecked();
  await editor.getByRole("button", { name: "Klar" }).click();
  await expect(page.getByRole("img", { name: "Middag med vänner" })).toBeVisible();

  if (isMobile()) {
    await page.getByRole("button", { name: /^Middag med vänner/ }).click();
    await page.getByRole("button", { name: "Ta bort rätten" }).click();
  } else await page.getByRole("button", { name: "Ta bort rätten Middag med vänner" }).click();

  await expect(page.getByRole("status")).toContainText("Rätten ”Middag med vänner” borttagen");
  await expect(page.getByRole("img", { name: "Middag med vänner" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Bocka av Lax" })).toBeVisible();

  await page.getByRole("button", { name: "Ångra", exact: true }).click();
  await expect(page.getByRole("img", { name: "Middag med vänner" })).toBeVisible();
});

test("tips appear one at a time, are remembered as closed, and can all be skipped", async ({ page }) => {
  await openList(page);
  const tip = page.getByRole("complementary", { name: "Tips" });
  await expect(tip).toHaveCount(0);

  await add(page, "Kaffe");
  await expect(tip).toContainText("svep en vara");
  await tip.getByRole("button", { name: "Stäng tipset" }).click();

  await expect(tip).toContainText("Handlar ni flera?");
  await tip.getByRole("button", { name: "Dela listan" }).click();
  await expect(page.getByRole("dialog", { name: "Dela listan" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Hemma" })).toBeVisible();
  await expect(tip).toHaveCount(0);

  // On a device that has seen no tips yet, one tap turns them all off.
  await page.evaluate(() => localStorage.removeItem("lappen:hints"));
  await page.reload();
  await tip.getByRole("button", { name: "Visa inga fler tips" }).click();
  await expect(tip).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Hemma" })).toBeVisible();
  await expect(tip).toHaveCount(0);
});
