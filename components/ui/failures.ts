/**
 * What a failed request means, in plain words, for the codes every route can answer (docs/API_HANDOFF.md,
 * "HTTP API"). A page brings the words for its own codes, or for a code that means more there, and those
 * come first.
 */
const WORDS: Record<string, string> = {
  invalid_body: "Something in the form is not valid. Check each field.",
  quota_reached:
    "This is the most Unseen can keep here. Delete something you no longer need, then try again.",
  too_large: "This is too large to send.",
  rate_limited: "Too many tries from this network. Try again {again}.",
  internal_error:
    "Something went wrong in Unseen, not in what you did. Try again later.",
  unavailable: "The server cannot be reached right now. Try again in a moment.",
  storage_full:
    "Unseen has no room for more right now. What is already there still opens.",
};

/** When a limit starts again, as the server said it (`Retry-After`, in seconds). Never an invented time. */
function again(seconds: number): string {
  if (!(seconds > 0)) return "later";
  if (seconds <= 90) return "in a minute";
  return seconds < 5400
    ? `in ${Math.ceil(seconds / 60)} minutes`
    : `in about ${Math.round(seconds / 3600)} hours`;
}

export function failureWords(
  code: string | null | undefined,
  say: {
    /** For a code nobody foresaw. */
    fallback: string;
    /** `{again}` in the words becomes the time the server gave. */
    own?: Readonly<Record<string, string>>;
    retryAfter?: string | null;
  },
): string {
  const words = (code && (say.own?.[code] ?? WORDS[code])) || say.fallback;
  return words.replace("{again}", again(Number(say.retryAfter)));
}
