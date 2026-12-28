import { decodeDocFromUrl, encodeDocForUrl, type TactileDoc } from "@unseen/tactile-schema";
import { gateScene } from "../sceneGraph";

/**
 * The share check link (Unseen 2.0, item 1.12). A teacher gets a link that carries the diagram
 * itself (in the address fragment, which browsers never send to a server) and a short fingerprint
 * of it. Opening the link checks the diagram again on the teacher's device and shows the same
 * layers, key points and gaps the student heard, so the teacher can confirm what was taught.
 */
async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A short fingerprint a teacher can read aloud: 12 hex characters in groups of 4. */
export async function docFingerprint(doc: TactileDoc): Promise<string> {
  const hex = await sha256Hex(encodeDocForUrl(doc));
  return hex.slice(0, 12).replace(/(.{4})(?=.)/g, "$1-");
}

export async function checkLink(origin: string, doc: TactileDoc): Promise<string> {
  return `${origin}/v2/check#d=${encodeDocForUrl(doc)}&f=${await docFingerprint(doc)}`;
}

export type CheckResult =
  | { ok: true; doc: TactileDoc; fingerprint: string; matches: boolean; gate: ReturnType<typeof gateScene> }
  | { ok: false; problem: string };

/** Read a check link's fragment ("#d=...&f=..."). */
export async function readCheckLink(hash: string): Promise<CheckResult> {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const d = params.get("d");
  if (!d) return { ok: false, problem: "This link has no diagram in it." };
  const parsed = decodeDocFromUrl(d);
  if (!parsed.ok) return { ok: false, problem: "The diagram in this link is damaged or not a Tactile document." };
  const fingerprint = await docFingerprint(parsed.doc);
  return { ok: true, doc: parsed.doc, fingerprint, matches: fingerprint === params.get("f"), gate: gateScene(parsed.doc) };
}
