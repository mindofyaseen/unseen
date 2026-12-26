import { expect, test, type Page } from "@playwright/test";
import { axeProblems, hasBackend, openTool, shown } from "./helpers";

/**
 * The Library against a stand-in for the Data API. It needs a build with a backend address
 * (`AMPLIFY_BACKEND_URL=http://localhost:3911/fake-backend`, as CI sets it), and skips without one.
 */
interface Shelf {
  rows: { id: string; title: string; [k: string]: unknown }[];
  down: boolean;
}

async function library(page: Page, count: number): Promise<Shelf> {
  test.skip(!(await hasBackend(page)), "this build has no backend address");
  const presets = (await (await page.request.get("/api/diagrams/presets")).json()) as { categories: { docs: { id: string }[] }[] };
  const doc = presets.categories.flatMap((c) => c.docs).find((d) => d.id === "preset-cubic") as unknown as { meta: { verification: unknown } };
  // The document itself says nothing about the teacher: the library keeps that beside it.
  doc.meta.verification = { status: "ai_verified" };
  const shelf: Shelf = {
    down: false,
    rows: Array.from({ length: count }, (_, i) => ({
      id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      title: i ? `Diagram ${i + 1}` : "Cubic y = x^3 - 3x",
      subject: "math.functions",
      summary: "One curve.",
      verification: "teacher_verified",
      doc: { ...doc, id: `lib-${i}` },
    })),
  };
  await page.route("**/fake-backend/rest/diagrams*", (r) => {
    if (shelf.down) return r.abort();
    const ask = new URL(r.request().url()).searchParams;
    const id = ask.get("id")?.replace("eq.", "");
    const words = /\)\.(.*)$/.exec(ask.get("search") ?? "")?.[1]?.toLowerCase();
    const found = shelf.rows.filter((x) => (!id || x.id === id) && (!words || x.title.toLowerCase().includes(words)));
    return r.fulfill({ json: found.slice(0, Number(ask.get("limit") ?? found.length)) });
  });
  await page.goto("/library");
  await expect(page.getByRole("list", { name: "Diagrams" }).getByRole("listitem")).toHaveCount(Math.min(count, 20));
  return shelf;
}
const open = (page: Page, title: string) => page.getByRole("link", { name: `Open and hear: ${title}`, exact: true });
const status = (page: Page) => page.locator("main [aria-live=polite]").first();

test("search, show more and come back: the same rows, the same place, the same link", async ({ page }) => {
  await library(page, 45);
  await expect(page.getByRole("list", { name: "Diagrams" }).getByRole("listitem")).toHaveCount(20);
  // The keyboard meets each diagram once.
  await expect(page.getByRole("list", { name: "Diagrams" }).getByRole("link")).toHaveCount(20);
  expect(await axeProblems(page)).toEqual([]);

  await page.getByLabel("Search diagrams").fill("diagram");
  await page.keyboard.press("Enter");
  await expect(shown(page, 'The first 20 diagrams for "diagram"')).toBeVisible();
  await expect(status(page)).toHaveText('The first 20 diagrams for "diagram".');
  await page.getByRole("button", { name: "Show more" }).click();
  await expect(open(page, "Diagram 22")).toBeFocused();
  await expect(page).toHaveURL(/q=diagram&show=40/);

  const link = open(page, "Diagram 30");
  await link.focus();
  const y = await page.evaluate(() => scrollY);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/explore\?diagram=/);
  await expect(shown(page, "Teacher checked")).toBeVisible();
  await page.goBack();
  await expect(open(page, "Diagram 30")).toBeFocused();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(y);
});

test("a teacher's check stays with the diagram, and maths is said in words", async ({ page }) => {
  await library(page, 1);
  await open(page, "Cubic y equals x cubed minus 3 x").click();
  await expect(page.getByRole("heading", { level: 1, name: "Cubic y equals x cubed minus 3 x" })).toBeVisible();
  await expect(page.locator("#report")).toContainText("A teacher has checked this diagram.");
  await openTool(page, /^Touch copy/);
  await expect(page.getByText("Not yet checked by a teacher")).toHaveCount(0);
});

test("a diagram made private explains itself and leads back to the same results", async ({ page }) => {
  const shelf = await library(page, 3);
  await page.getByLabel("Search diagrams").fill("diagram");
  await page.keyboard.press("Enter");
  // The rows of the search, not those that were there before it.
  await expect(status(page)).toContainText('for "diagram"');
  await expect(open(page, "Diagram 3")).toBeVisible();
  const kept = shelf.rows;
  shelf.rows = [];
  await open(page, "Diagram 3").click();
  await expect(shown(page, /Its teacher may have made it private or removed it/)).toBeVisible();
  shelf.rows = kept;
  await page.getByRole("link", { name: "Back to the results" }).click();
  await expect(page).toHaveURL(/\/library\?q=diagram$/);
  await expect(open(page, "Diagram 3")).toBeFocused();
});

test("a library that does not answer is not blamed on the teacher", async ({ page }) => {
  const shelf = await library(page, 3);
  shelf.down = true;
  await open(page, "Diagram 3").click();
  await expect(shown(page, /The server did not answer, so this cannot be opened right now/)).toBeVisible();
  await expect(shown(page, /made it private/)).toHaveCount(0);
});

test("no match offers a word that is not the one just tried; a lost connection offers the same search again", async ({ page }) => {
  const shelf = await library(page, 2);
  await page.getByRole("button", { name: "Try parabola" }).click();
  await expect(shown(page, /No diagrams match "parabola"\. Try "circuit"/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Try circuit" })).toBeVisible();
  shelf.down = true;
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(shown(page, /The Library cannot be reached right now/)).toBeVisible();
  shelf.down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("list", { name: "Diagrams" }).getByRole("listitem")).toHaveCount(2);
});
