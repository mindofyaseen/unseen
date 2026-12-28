/**
 * Save every tour of a curriculum level in one step (Unseen 2.0, closes the open part of ADR-064: tours
 * of a level were saved one by one). Headless: the page gives it the narrator, the cache and the page
 * keeper, so the order, the skipping and the counting are tested without a browser.
 *
 * One tour at a time, so the narrator's hourly limit and the device's room are spent in order, and a
 * stop or a full device ends the run with everything before it kept.
 */

export interface LevelTopic {
  id: string;
  title: string;
}

export type TourOutcome = "saved" | "had" | "browser" | "failed" | "full";

export interface TourResult {
  topic: LevelTopic;
  outcome: TourOutcome;
  bytes: number;
  /** Whether the lesson page it opens on is on the device too. */
  opens: boolean;
  error?: string;
}

export interface LevelTourDeps {
  /** True when this topic's tour is already saved in the chosen voice. */
  has(topic: LevelTopic): Promise<boolean>;
  /** Save the tour; null when every step is read by the browser voice, so there is nothing to keep. */
  save(topic: LevelTopic): Promise<{ bytes: number } | null>;
  /** Keep the lesson page the tour opens on. */
  keepPage(topic: LevelTopic): Promise<boolean>;
  onProgress?(done: number, total: number, last: TourResult): void;
  /** Checked between tours. */
  stopped?(): boolean;
}

export const NO_ROOM_WORDS = /room|quota|full/i;

export async function saveLevelTours(topics: readonly LevelTopic[], deps: LevelTourDeps): Promise<TourResult[]> {
  const results: TourResult[] = [];
  for (const topic of topics) {
    if (deps.stopped?.()) break;
    let result: TourResult;
    try {
      if (await deps.has(topic)) result = { topic, outcome: "had", bytes: 0, opens: await deps.keepPage(topic) };
      else {
        const saved = await deps.save(topic);
        result = saved ? { topic, outcome: "saved", bytes: saved.bytes, opens: await deps.keepPage(topic) } : { topic, outcome: "browser", bytes: 0, opens: await deps.keepPage(topic) };
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      result = { topic, outcome: NO_ROOM_WORDS.test(message) ? "full" : "failed", bytes: 0, opens: false, error: message };
    }
    results.push(result);
    deps.onProgress?.(results.length, topics.length, result);
    if (result.outcome === "full") break;
  }
  return results;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function size(bytes: number): string {
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1000))} kilobytes`;
  return `${Math.round(bytes / 100_000) / 10} megabytes`;
}

/** What happened, said from the results, never from what was asked for. */
export function levelToursSummary(results: readonly TourResult[], total: number): string {
  const count = (o: TourOutcome) => results.filter((r) => r.outcome === o).length;
  const saved = count("saved");
  const had = count("had");
  const browser = count("browser");
  const failed = results.filter((r) => r.outcome === "failed");
  const bytes = results.reduce((s, r) => s + r.bytes, 0);
  const parts: string[] = [];
  if (saved) parts.push(`Saved ${plural(saved, "tour")}, ${size(bytes)}.`);
  if (had) parts.push(`${plural(had, "tour")} ${had === 1 ? "was" : "were"} saved already.`);
  if (browser) parts.push(`${plural(browser, "tour")} ${browser === 1 ? "is" : "are"} read by the browser voice, which works offline already.`);
  if (failed.length) parts.push(`${plural(failed.length, "tour")} could not be saved: ${failed.slice(0, 3).map((r) => r.topic.title).join(", ")}${failed.length > 3 ? " and more" : ""}. Try again later.`);
  if (results.some((r) => r.outcome === "full")) parts.push("The device has no room left, so saving stopped. Remove something on the Offline page, then try again.");
  else if (results.length < total) parts.push(`Stopped after ${results.length} of ${total}.`);
  const noPage = results.filter((r) => r.outcome !== "failed" && r.outcome !== "full" && !r.opens).length;
  if (noPage) parts.push(`${plural(noPage, "lesson page")} could not be kept, so ${noPage === 1 ? "its tour plays" : "their tours play"} only while this page stays open.`);
  return parts.join(" ") || "Nothing was saved.";
}
