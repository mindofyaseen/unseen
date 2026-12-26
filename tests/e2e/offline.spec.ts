import { expect, test, type Page } from "@playwright/test";
import { answer, axeProblems, hasBackend, openTool, pageErrors, shown, tooWide } from "./helpers";

/**
 * Offline (F26, ADR-038, ADR-064): with the network off and a fresh load, what was saved opens and works. The
 * worker registers only in a production build, and the first test of a browser waits until it has every page.
 */
const LESSON = "g9-math-quadratic-graphs";
const main = (page: Page) => page.getByRole("main");
/** One row of the list, by its title. */
const row = (page: Page, title: string | RegExp) =>
  main(page).getByRole("listitem").filter({ hasText: title });

/** Open Offline and wait until the copies are ready. */
async function offlinePage(page: Page) {
  await page.goto("/offline");
  await expect(main(page)).toContainText("The offline copies are ready", {
    timeout: 45_000,
  });
}

/** Save the guided tour of the diagram on this page, as the narrator would send it. */
async function saveTour(page: Page) {
  await answer(page, "**/api/tours", {
    steps: [
      { text: "This is a curve.", audioUrl: "/mock-audio/1.mp3" },
      { text: "Its lowest point.", at: [0, 0], audioUrl: "/mock-audio/2.mp3" },
    ],
  });
  await page.route("**/mock-audio/*.mp3", (r) =>
    r.fulfill({ body: Buffer.alloc(2048), contentType: "audio/mpeg" }),
  );
  await openTool(page, /^Guided tour/);
  await page
    .getByRole("button", { name: "Save this tour for offline" })
    .click();
  await expect(
    shown(page, /2 steps, .* It plays with no connection\./),
  ).toBeVisible({ timeout: 45_000 });
}

/** Turn the network off and load Offline afresh. Nothing answers in the server's place any more. */
async function goOffline(page: Page) {
  await page.unrouteAll();
  await page.context().setOffline(true);
  await page.goto("/offline");
  await expect(main(page)).toContainText("You are offline.");
}

async function playsItsCopy(page: Page) {
  await page.getByRole("button", { name: "Play guided tour" }).click();
  await expect(shown(page, "Your saved copy, with no connection.")).toBeVisible(
    { timeout: 15_000 },
  );
}

test("a saved level opens after a fresh load with no connection, and so do the links between its lessons", async ({
  page,
}) => {
  const errors = pageErrors(page);
  await offlinePage(page);
  const level = row(page, "University first year");
  await expect(level).toContainText("Not saved");
  await level
    .getByRole("button", { name: "Save for offline: University" })
    .click();
  await expect(level).toContainText(
    /5 lessons, .* They open with no connection\./,
    { timeout: 45_000 },
  );
  // The button under the finger stays where it is, and now it opens the level.
  await expect(
    level.getByRole("button", { name: "Open: University" }),
  ).toBeFocused();

  await goOffline(page);
  await expect(level).toContainText(/Ready/);
  await expect(level).toContainText(/5 lessons, .*, saved \d+ \w+ \d{4}\./);
  await level.getByRole("link", { name: "Open: University" }).click();
  await expect(page).toHaveURL(/\/learn\?level=university$/);
  const lessons = page.getByRole("list", { name: "Topics" }).getByRole("link");
  await expect(lessons).toHaveCount(5);
  const path = (await lessons.first().getAttribute("href"))!;
  await lessons.first().click();
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  const title = (await page.locator("h1").textContent())!;
  await page.reload();
  await expect(page.locator("h1")).toHaveText(title);
  // The lesson is not only there: its diagram plays.
  await expect(
    page.getByRole("button", { name: /^Guided tour/ }),
  ).toBeEnabled();
  expect(errors).toEqual([]);
});

test("a second without a network does not end the saving of a level", async ({
  page,
  context,
}) => {
  await offlinePage(page);
  // Every lesson fails once, as when a phone goes from one network to another.
  await context.serviceWorkers()[0]!.evaluate(() => {
    const failed = new Set<string>();
    const real = self.fetch;
    self.fetch = (input, init) => {
      const path = String(input);
      if (!path.startsWith("/learn/") || failed.has(path))
        return real(input, init);
      failed.add(path);
      return Promise.reject(new TypeError("Failed to fetch"));
    };
  });
  const level = row(page, "University first year");
  await level
    .getByRole("button", { name: "Save for offline: University" })
    .click();
  await expect(level).toContainText(
    /5 lessons, .* They open with no connection\./,
    { timeout: 45_000 },
  );
});

test("a lesson's saved tour opens from Offline with no connection and plays its own copy", async ({
  page,
}) => {
  const errors = pageErrors(page);
  await page.goto(`/learn/${LESSON}`);
  const title = (await page.locator("h1").textContent())!;
  await saveTour(page);

  await goOffline(page);
  const tour = row(page, /^Tour:/);
  await expect(tour).toContainText("Ready");
  await tour.getByRole("link", { name: /^Open: Tour/ }).click();
  await expect(page).toHaveURL(new RegExp(`/learn/${LESSON}\\?tour=t\\w+$`));
  await expect(page.locator("h1")).toHaveText(title);
  await playsItsCopy(page);

  // The button that saved it now removes it, so it asks first. A second press by accident keeps the copy.
  await page.getByRole("button", { name: "Stop tour" }).click();
  const remove = page.getByRole("button", { name: "Remove the offline copy" });
  await remove.press("Enter");
  await expect(page.getByRole("dialog")).toContainText("Narrated by Ruth.");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(remove).toBeFocused();
  await remove.press("Enter");
  await page.getByRole("button", { name: "Yes, remove the copy" }).click();
  await expect(
    shown(page, /is gone from this device\. It still plays online\./),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save this tour for offline" }),
  ).toBeFocused();
  // Its lesson was kept for the tour alone, so it goes too.
  await page.goto("/offline");
  await expect(main(page)).toContainText("No lessons saved on this device.");
  await expect(tour).toHaveCount(0);
  await page.goto(`/learn/${LESSON}`);
  await expect(page).toHaveURL(/\/offline\?wanted=/);
  expect(errors).toEqual([]);
});

test("a tour of a library diagram carries its diagram: it opens when the library cannot be reached", async ({
  page,
}) => {
  test.skip(!(await hasBackend(page)), "this build has no backend address");
  const presets = (await (
    await page.request.get("/api/diagrams/presets")
  ).json()) as {
    categories: { docs: { id: string; meta: { title: string } }[] }[];
  };
  const doc = presets.categories
    .flatMap((c) => c.docs)
    .find((d) => d.id === "preset-cubic")!;
  const id = "00000000-0000-4000-8000-000000000001";
  const title = "A cubic my teacher shared";
  await page.route("**/fake-backend/rest/diagrams*", (r) =>
    r.fulfill({
      json: [
        {
          id,
          title,
          verification: "teacher_verified",
          doc: { ...doc, id: "shared-cubic", meta: { ...doc.meta, title } },
        },
      ],
    }),
  );
  await page.goto(`/explore?diagram=${id}`);
  await expect(page.locator("h1")).toHaveText(title);
  await saveTour(page);

  await goOffline(page);
  await row(page, title)
    .getByRole("link", { name: `Open: Tour: ${title}` })
    .click();
  await expect(page).toHaveURL(
    new RegExp(`/explore\\?diagram=${id}&tour=t\\w+$`),
  );
  await expect(page.locator("h1")).toHaveText(title);
  await playsItsCopy(page);
});

test("of two tours with one title, only the one that was named is removed", async ({
  page,
}) => {
  await page.goto("/explore?preset=preset-cubic");
  await saveTour(page);
  await page.evaluate(() =>
    localStorage.setItem("unseen.voice", JSON.stringify({ voice: "Matthew" })),
  );
  await page.reload();
  await saveTour(page);

  await offlinePage(page);
  const tours = row(page, /^Tour:/);
  await expect(tours).toHaveCount(2);
  expect(await axeProblems(page)).toEqual([]);
  await page.setViewportSize({ width: 300, height: 640 });
  expect(await tooWide(page)).toEqual([]);

  const remove = tours
    .filter({ hasText: "Narrated by Matthew." })
    .getByRole("button", { name: /^Remove offline copy/ });
  // First the safe answer: nothing goes, and focus is back on the button.
  await remove.click();
  await expect(page.getByRole("dialog")).toContainText("Narrated by Matthew.");
  await page.keyboard.press("Escape");
  await expect(remove).toBeFocused();
  await expect(tours).toHaveCount(2);

  await remove.click();
  await page.getByRole("button", { name: "Yes, remove the copy" }).click();
  await expect(
    shown(page, /is gone from this device\. It still plays online\./),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Ready on this device" }),
  ).toBeFocused();
  await expect(tours).toHaveCount(1);
  await expect(tours).toContainText("Narrated by Ruth.");
  await page.reload();
  await expect(tours).toHaveCount(1);
  await expect(tours).toContainText("Narrated by Ruth.");
});

test("a page that is not on this device leads to Offline, which names it and brings it back online", async ({
  page,
}) => {
  const errors = pageErrors(page);
  await offlinePage(page);
  await page.context().setOffline(true);
  await page.goto("/photo");
  await expect(page).toHaveURL(/\/offline\?wanted=%2Fphoto$/);
  await expect(main(page)).toContainText(
    "Photo of a graph needs a connection, so this page opened instead.",
  );
  const save = page.getByRole("button", {
    name: "Save for offline: University",
  });
  await expect(save).toHaveAttribute("aria-disabled", "true");
  await expect(save).toHaveAccessibleDescription("Needs a connection");

  await page.context().setOffline(false);
  await expect(main(page)).toContainText("You are online.");
  await expect(save).not.toHaveAttribute("aria-disabled", "true");
  await page.getByRole("link", { name: "Open Photo of a graph" }).click();
  await expect(page).toHaveURL(/\/photo$/);
  expect(errors).toEqual([]);
});
