import { failureWords } from "@/components/ui/failures";

/** A failure between a picture and its diagram or lesson: the code, and when to try again if the server said so. */
export class PipelineError extends Error {
  constructor(
    readonly code: string,
    readonly retryAfter: string | null = null,
  ) {
    super(code);
  }
}

const REFUSED = "This file cannot be sent. Use a PNG, JPEG or WebP picture.";
const NO_DIAGRAM =
  "No diagram could be read in this photo. Take it again straight on and in good light, or say in the hint what it shows.";
const NOT_CHECKED =
  "The diagram was read but could not be checked. Your photo is kept: convert again.";

/** What happened, what is kept and what to do (Motion Guide, "Four endings"). */
const WORDS: Record<string, string> = {
  picture_unreadable:
    "This picture cannot be opened: it may be damaged or of a kind this browser cannot read. Choose a PNG, JPEG or WebP picture.",
  invalid_body: REFUSED,
  upload_refused: REFUSED,
  upload_failed:
    "The photo could not be sent. Check the connection and convert again.",
  image_not_found: "The photo did not arrive. Choose it again and convert.",
  extraction_failed: NO_DIAGRAM,
  extraction_error: NO_DIAGRAM,
  page_unreadable:
    "The words on this page could not be read. Take the photo again straight on and in good light.",
  check_error: NOT_CHECKED,
  invalid_document: NOT_CHECKED,
  timed_out:
    "Reading took too long and stopped. Convert again; a clearer photo often helps.",
  model_busy_retry: "The AI service is busy. Convert again in a minute.",
  rate_limited:
    "The limit of photos from this connection is reached. What you have is kept: try again {again}.",
  daily_ai_budget_reached:
    "Unseen's AI budget for today is used up, so photos cannot be read now. Equations and the Library still work.",
  storage_full:
    "Unseen has no room for more photos right now. What you have is kept: try again later.",
  internal_error:
    "Something went wrong in Unseen, not with your photo. It is kept: try again later.",
  unavailable:
    "Reading photos needs the server, which cannot be reached right now. Try again later; equations work offline.",
};

const codeOf = (error: unknown) =>
  error instanceof PipelineError ? error.code : "";

export const errorWords = (
  error: unknown,
  fallback = "Something went wrong. Your photo is kept: convert again.",
) =>
  failureWords(codeOf(error), {
    own: WORDS,
    retryAfter: error instanceof PipelineError ? error.retryAfter : null,
    fallback,
  });

/** The daily budget or limit is spent: the page offers Equation and Library instead. */
export const isBudget = (error: unknown) =>
  ["daily_ai_budget_reached", "rate_limited"].includes(codeOf(error));

/** Only another picture helps. */
export const needsPicture = (error: unknown) =>
  [
    "picture_unreadable",
    "invalid_body",
    "upload_refused",
    "image_not_found",
    "extraction_failed",
    "extraction_error",
    "page_unreadable",
  ].includes(codeOf(error));
