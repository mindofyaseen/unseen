import type { TactileDoc } from "./schema";
import { parseTactileDoc, type ParseResult } from "./index";

/**
 * Share and embed a diagram by link (product review idea G). A Tactile document travels inside the
 * URL fragment (after #), which browsers never send to a server: the diagram is not stored or
 * logged anywhere, and any site can put a "hear this diagram" frame on its page with no account.
 */

/** Longest encoded document accepted in a link, in characters (about 45 KB of JSON). */
export const SHARE_MAX_CHARS = 60_000;

export type EmbedSource = { doc: TactileDoc } | { preset: string } | { topic: string };

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** A Tactile document as URL safe text (base64url of its UTF-8 JSON). */
export function encodeDocForUrl(doc: TactileDoc): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(doc)));
}

/** Read a document from a link. Too long, broken or invalid text gives a failed result, never a throw. */
export function decodeDocFromUrl(text: string): ParseResult {
  const fail = (message: string): ParseResult => ({ ok: false, issues: [{ path: "", message }] });
  if (text.length > SHARE_MAX_CHARS) return fail("The diagram in this link is too long.");
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return fail("The diagram in this link is damaged.");
  try {
    return parseTactileDoc(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(fromBase64Url(text))));
  } catch {
    return fail("The diagram in this link is damaged.");
  }
}

/** The embed page URL for a document, a built in example or a curriculum topic. */
export function embedUrl(origin: string, source: EmbedSource): string {
  const base = `${origin.replace(/\/$/, "")}/embed`;
  if ("doc" in source) return `${base}#doc=${encodeDocForUrl(source.doc)}`;
  if ("preset" in source) return `${base}?preset=${encodeURIComponent(source.preset)}`;
  return `${base}?topic=${encodeURIComponent(source.topic)}`;
}

const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/**
 * HTML to paste into any web page: a titled frame that plays the diagram as sound. It is tall enough
 * for the player from its title to Start and Stop, so the host page gets no scrolling inside scrolling.
 */
export function embedCode(origin: string, source: EmbedSource, title: string): string {
  return `<iframe src="${escapeAttr(embedUrl(origin, source))}" title="${escapeAttr(`Hear this diagram: ${title}`)}" width="100%" height="760" style="border:0" allow="autoplay"></iframe>`;
}
