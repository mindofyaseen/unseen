import { expect, test, type Page } from "@playwright/test";
import { answer, openTool, shown } from "./helpers";

/** The failures the Design Plan asks to rehearse on Make: what is unsure, what is spent, what is kept. */

/** A 2 by 2 pixel PNG: enough of a picture for the page to prepare and send. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGMQkbMBIgYIBQALdgG5Vq+kPwAAAABJRU5ErkJggg==", "base64");

async function sendPhoto(page: Page, picture = PNG) {
  await answer(page, "**/api/uploads", { key: "k1", url: "/fake-storage", fields: {}, maxBytes: 1e7 }, 201);
  await page.route("**/fake-storage", (r) => r.fulfill({ status: 204 }));
  await page.goto("/photo");
  await page.locator("#source-upload").setInputFiles({ name: "graph.png", mimeType: "image/png", buffer: picture });
  await expect(page.getByText("graph.png").first()).toBeVisible();
  await page.getByRole("button", { name: "Convert" }).click();
}

test("a low-confidence photo says what is unsure, before and after it is opened", async ({ page }) => {
  const presets = (await (await page.request.get("/api/diagrams/presets")).json()) as { categories: { docs: { id: string; meta: { confidence: string; verification: { status: string } } }[] }[] };
  const doc = presets.categories.flatMap((c) => c.docs).find((d) => d.id === "preset-cubic")!;
  doc.meta.confidence = "low";
  doc.meta.verification = { status: "ai_verified" };
  const job = {
    id: "j1",
    status: "done",
    confidence: "low",
    doc,
    report: { checks: [{ id: "c1", status: "warn", message: "The y axis units are unclear." }] },
    crosscheck: { agreement: 0.5, mismatches: [{ question: "How many times does the curve cross the x axis?", expected: "3", got: "2" }] },
    error: null,
  };
  await answer(page, "**/api/ai/jobs", { ...job, status: "created" }, 201);
  await answer(page, "**/api/ai/jobs/j1/extract", { ...job, status: "extracted" });
  await answer(page, "**/api/ai/jobs/j1/check", job);
  await answer(page, "**/api/ai/jobs/j1", job);
  await sendPhoto(page);
  await expect(page.locator("#photo-result-h")).toBeFocused();
  await expect(shown(page, /The second model saw 1 thing differently/)).toBeVisible();
  await expect(shown(page, /Expected 3; the second model saw 2/)).toBeVisible();
  await expect(shown(page, /not a teacher.s/)).toBeVisible();

  await page.getByRole("link", { name: "Open and hear" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Cubic/);
  await expect(shown(page, /Confidence low: a teacher must review it/)).toBeVisible();
  await openTool(page, /^Touch copy/);
  await expect(shown(page, /left 1 difference unresolved\. Check it before printing/)).toBeVisible();
});

test("a spent budget keeps the photo and the hint, and offers what still works", async ({ page }) => {
  await answer(page, "**/api/ai/jobs", { error: "daily_ai_budget_reached" }, 503);
  await sendPhoto(page);
  await expect(shown(page, /AI budget for today is used up/)).toBeVisible();
  await expect(page.getByText("graph.png").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Make it from an equation" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Search the diagram library" })).toBeVisible();
});

test("a picture that cannot be opened says so before anything is sent, and leads to another one", async ({ page }) => {
  let sent = 0;
  page.on("request", (r) => (sent += Number(r.url().includes("/api/uploads"))));
  await sendPhoto(page, Buffer.from("not a picture"));
  await expect(shown(page, /This picture cannot be opened/)).toBeVisible();
  expect(sent).toBe(0);
  await page.getByRole("link", { name: "Choose another photo" }).click();
  await expect(page.getByRole("button", { name: "Replace photo" })).toBeFocused();
});

test("a photo nobody can read says how to take a better one, at once", async ({ page }) => {
  const job = { id: "j1", status: "created", confidence: null, doc: null, report: null, crosscheck: null, error: null };
  await answer(page, "**/api/ai/jobs", job, 201);
  // The step answers as a stream: 200 with the failure in its body.
  await answer(page, "**/api/ai/jobs/j1/extract", { error: "extraction_error", httpStatus: 502 });
  await sendPhoto(page);
  await expect(shown(page, /No diagram could be read in this photo\. Take it again/)).toBeVisible();
});
