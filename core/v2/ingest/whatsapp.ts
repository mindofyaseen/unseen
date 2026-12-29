import { z } from "zod";
import { assertDocumentStream, type DocumentBlockInput, type DocumentStream } from "../reader/stream";

/**
 * WhatsApp chat exports to a readable stream. Many classes in Pakistan run on a WhatsApp group: the
 * teacher posts homework, a photo of the board and voice notes. A blind student exports the chat as
 * a .txt file and the reader reads it like a document, a day at a time.
 *
 * Formats handled (from real exports; the names in our fixtures are made up):
 *   Android 12 hour   12/31/24, 9:05 PM - Name: message
 *   Android 24 hour   31/12/2024, 21:05 - Name: message
 *   iOS               [31/12/24, 9:05:12 PM] Name: message
 * Newer phones put a narrow no break space (U+202F) before AM and PM, iOS puts a left to right mark
 * (U+200E) before system lines and attachments, and some files start with a byte order mark.
 * Whether 03/04 is the 3rd of April or the 4th of March is decided over the whole file: any first
 * number above 12 means day first, any second number above 12 means month first, else the option.
 */

export const WhatsAppOptionsSchema = z.object({
  dateOrder: z.enum(["auto", "dmy", "mdy"]).default("auto"),
  /** Used when the file cannot tell; most of our users write the day first. */
  ambiguousOrder: z.enum(["dmy", "mdy"]).default("dmy"),
  /** Sender name to role, matched without case or extra spaces. */
  roles: z.record(z.string().min(1).max(120), z.enum(["teacher", "student"])).default({}),
  maxMessages: z.number().int().min(1).max(50_000).default(10_000),
});
export type WhatsAppOptions = z.input<typeof WhatsAppOptionsSchema>;

export type MediaKind = "image" | "audio" | "video" | "document" | "sticker" | "file" | "omitted";

export interface ChatMedia {
  kind: MediaKind;
  /** The file name, when the export kept it. */
  file?: string;
}

export interface ChatMessage {
  index: number;
  /** Local time as written in the file, ISO 8601 without a time zone: "2024-12-31T21:05:00". */
  at: string;
  /** Empty for a system line. */
  sender: string;
  role: "teacher" | "student" | "unknown";
  text: string;
  media: ChatMedia[];
  links: string[];
  system: boolean;
}

export interface ParsedChat {
  messages: ChatMessage[];
  dateOrder: "dmy" | "mdy";
  /** False when the file could be read either way and the option decided. */
  dateOrderCertain: boolean;
  platform: "android" | "ios" | "unknown";
  /** Lines before the first message, or past the limit. */
  skippedLines: number;
  truncated: boolean;
}

const SPACE = "[\\s\\u202F\\u00A0]";
const AMPM = `(?:${SPACE}?([AaPp])\\.?${SPACE}?[Mm]\\.?)?`;
const DATE = "(\\d{1,2})[/.\\-](\\d{1,2})[/.\\-](\\d{2,4}),?";
const TIME = `(\\d{1,2})[:.](\\d{2})(?:[:.](\\d{2}))?${AMPM}`;
const ANDROID = new RegExp(`^${DATE}${SPACE}+${TIME}${SPACE}+[-\\u2013]${SPACE}+([\\s\\S]*)$`);
const IOS = new RegExp(`^\\[${DATE}${SPACE}+${TIME}\\]${SPACE}+([\\s\\S]*)$`);

interface Header {
  a: number;
  b: number;
  year: number;
  hour: number;
  minute: number;
  second: number;
  half: "a" | "p" | null;
  rest: string;
  platform: "android" | "ios";
}

const MARKS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

function header(line: string): Header | null {
  const clean = line.replace(MARKS, "");
  const ios = IOS.exec(clean);
  const m = ios ?? ANDROID.exec(clean);
  if (!m) return null;
  const year = Number(m[3]);
  return {
    a: Number(m[1]),
    b: Number(m[2]),
    year: m[3]!.length === 2 ? 2000 + year : year,
    hour: Number(m[4]),
    minute: Number(m[5]),
    second: m[6] ? Number(m[6]) : 0,
    half: m[7] ? (m[7].toLowerCase() as "a" | "p") : null,
    // The rest keeps its marks: a mark at the start of an iOS line says it is a system line or an attachment.
    rest: restOf(line),
    platform: ios ? "ios" : "android",
  };
}

/** The text after the time stamp, from the original line, so the marks inside it survive. */
function restOf(line: string): string {
  const i = line.indexOf("]");
  const ios = /^[\u200E\u200F]*\[/.test(line);
  if (ios && i >= 0) return line.slice(i + 1).replace(/^[\s\u202F\u00A0]+/, "");
  const dash = /[\s\u202F\u00A0][-\u2013][\s\u202F\u00A0]/.exec(line);
  return dash ? line.slice(dash.index + dash[0].length) : "";
}

/** System lines: the encryption notice and group changes. Matched only before any "Name:" colon. */
const SYSTEM =
  /^(?:Messages and calls are end-to-end encrypted|Messages to this group are now secured|You (?:created|were added|joined|left|changed|removed|added)\b|.{1,80}? (?:added|removed|left|joined using|joined|changed the (?:group|subject|description|icon|settings)|changed this group's|created (?:the )?group|changed their phone number|changed to|deleted this group's|reset this group's|was added|was removed)\b)/;

const OMITTED = /^(?:<Media omitted>|(?:image|audio|video|sticker|document|GIF|Contact card) omitted|<(?:image|video|audio) omitted>)$/i;
const ATTACHED = /<attached: ([^>]+)>/gi;
const FILE_ATTACHED = /(\S+\.[A-Za-z0-9]{2,5}) \(file attached\)/g;
const LINK = /\bhttps?:\/\/[^\s<>"]+/gi;

export function mediaKind(file: string): MediaKind {
  const f = file.toLowerCase();
  if (/\.(jpe?g|png|heic|gif)$/.test(f) || /photo|img-/.test(f)) return "image";
  if (/\.(opus|m4a|mp3|aac|ogg|wav)$/.test(f) || /audio|ptt-|aud-/.test(f)) return "audio";
  if (/\.(mp4|mov|3gp|mkv)$/.test(f) || /video|vid-/.test(f)) return "video";
  if (/\.webp$/.test(f) || /sticker|stk-/.test(f)) return "sticker";
  if (/\.(pdf|docx?|xlsx?|pptx?|txt|csv)$/.test(f)) return "document";
  return "file";
}

function splitMedia(raw: string): { text: string; media: ChatMedia[] } {
  const media: ChatMedia[] = [];
  let text = raw.replace(ATTACHED, (_, file: string) => {
    media.push({ kind: mediaKind(file.trim()), file: file.trim() });
    return "";
  });
  text = text.replace(FILE_ATTACHED, (_, file: string) => {
    media.push({ kind: mediaKind(file), file });
    return "";
  });
  const lines = text.split("\n").filter((line) => {
    if (!OMITTED.test(line.trim())) return true;
    const word = /^<?(\w+)/.exec(line.trim())?.[1]?.toLowerCase() ?? "";
    const kinds: Record<string, MediaKind> = { image: "image", audio: "audio", video: "video", sticker: "sticker", document: "document", gif: "image" };
    media.push({ kind: kinds[word] ?? "omitted" });
    return false;
  });
  return { text: lines.join("\n").trim(), media };
}

const links = (text: string) => [...text.matchAll(LINK)].map((m) => m[0].replace(/[.,;:!?)\]]+$/, ""));

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const two = (n: number) => String(n).padStart(2, "0");

function stamp(h: Header, order: "dmy" | "mdy"): string | null {
  const day = order === "dmy" ? h.a : h.b;
  const month = order === "dmy" ? h.b : h.a;
  if (month < 1 || month > 12 || day < 1 || day > daysIn(h.year, month)) return null;
  let hour = h.hour;
  if (h.half) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (h.half === "p" ? 12 : 0);
  }
  if (hour > 23 || h.minute > 59 || h.second > 59) return null;
  return `${h.year}-${two(month)}-${two(day)}T${two(hour)}:${two(h.minute)}:${two(h.second)}`;
}

const norm = (name: string) => name.replace(/\s+/g, " ").trim().toLowerCase();

/** Parse the text of a WhatsApp .txt export. Never throws on a strange file: lines it cannot place are counted. */
export function parseWhatsApp(input: string, options: WhatsAppOptions = {}): ParsedChat {
  const opts = WhatsAppOptionsSchema.parse(options);
  const roles = new Map(Object.entries(opts.roles).map(([k, v]) => [norm(k), v]));
  const lines = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const heads = lines.map(header);

  let order: "dmy" | "mdy" = opts.dateOrder === "auto" ? opts.ambiguousOrder : opts.dateOrder;
  let certain = opts.dateOrder !== "auto";
  if (opts.dateOrder === "auto") {
    const found = heads.filter((h): h is Header => h !== null);
    if (found.some((h) => h.a > 12)) [order, certain] = ["dmy", true];
    else if (found.some((h) => h.b > 12)) [order, certain] = ["mdy", true];
  }

  const messages: ChatMessage[] = [];
  const raw: string[] = [];
  let skipped = 0;
  let truncated = false;
  let platform: ParsedChat["platform"] = "unknown";
  let open = false;
  lines.forEach((line, i) => {
    const h = heads[i];
    const at = h ? stamp(h, order) : null;
    if (!h || !at) {
      if (open) raw[raw.length - 1] += `\n${line}`;
      else if (line.trim()) skipped++;
      return;
    }
    if (messages.length >= opts.maxMessages) {
      truncated = true;
      open = false;
      skipped++;
      return;
    }
    if (platform === "unknown") platform = h.platform;
    open = true;
    messages.push({ index: messages.length, at, sender: "", role: "unknown", text: "", media: [], links: [], system: false });
    raw.push(h.rest);
  });

  messages.forEach((m, i) => {
    const rest = raw[i]!;
    const plain = rest.replace(MARKS, "");
    const colon = plain.indexOf(": ");
    const sys = SYSTEM.exec(plain);
    let sender = "";
    let body = plain;
    let system = colon < 0 || (sys !== null && sys.index + sys[0].length <= colon);
    if (!system) {
      sender = plain.slice(0, colon).trim();
      // The original text after the colon keeps its marks: iOS starts a system line or an attachment with one.
      const rawColon = rest.indexOf(": ");
      const original = rawColon >= 0 ? rest.slice(rawColon + 2) : plain.slice(colon + 2);
      body = plain.slice(colon + 2);
      if (/^[\u200E\u200F]/.test(original) && SYSTEM.test(body.trim())) {
        system = true;
        sender = "";
      }
    }
    const { text, media } = splitMedia(body.trim());
    m.sender = sender;
    m.role = sender ? (roles.get(norm(sender)) ?? "unknown") : "unknown";
    m.text = text;
    m.media = system ? [] : media;
    m.links = links(text);
    m.system = system;
  });

  return { messages, dateOrder: order, dateOrderCertain: certain, platform, skippedLines: skipped, truncated };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Tuesday, 31 December 2024" from "2024-12-31T...". */
export function spokenDay(at: string): string {
  const [y, m, d] = at.slice(0, 10).split("-").map(Number) as [number, number, number];
  return `${DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${d} ${MONTHS[m - 1]} ${y}`;
}

/** "9:05 PM" from "...T21:05:00". */
export function spokenTime(at: string): string {
  const hour = Number(at.slice(11, 13));
  return `${hour % 12 || 12}:${at.slice(14, 16)} ${hour < 12 ? "AM" : "PM"}`;
}

const MEDIA_WORDS: Record<MediaKind, string> = {
  image: "a photo", audio: "a voice note or audio file", video: "a video", document: "a document", sticker: "a sticker", file: "a file",
  omitted: "a file that is not in the export",
};

/** Room for the last block that says how many messages were left out. */
const MAX_BLOCKS = 4990;
const MAX_TEXT = 19_000;

const cut = (text: string) => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)} (cut short)` : text);

/**
 * The chat as a document stream: a heading for each day, one paragraph per message
 * ("Sir Ahmed at 9:05 PM: ...") and a note for each attachment, which says what was sent and never
 * guesses what is in it.
 */
export function toDocumentStream(chat: ParsedChat, opts: { id: string; title?: string }): DocumentStream {
  const blocks: DocumentBlockInput[] = [];
  let day = "";
  let shown = 0;
  for (const m of chat.messages) {
    if (blocks.length >= MAX_BLOCKS) break;
    const today = m.at.slice(0, 10);
    if (today !== day) {
      day = today;
      blocks.push({ kind: "heading", id: `day-${blocks.length + 1}-${today}`, text: spokenDay(m.at), level: 2 });
    }
    const who = m.system ? "Group note" : m.sender;
    const when = spokenTime(m.at);
    if (m.text) blocks.push({ kind: "prose", id: `m${m.index + 1}`, text: cut(`${who} at ${when}: ${m.text.replace(/\n+/g, " ")}`) });
    m.media.forEach((media, j) => {
      const file = media.file ? `, ${media.file}` : "";
      blocks.push({ kind: "prose", id: `m${m.index + 1}-media-${j + 1}`, text: `Note: ${m.sender || "Someone"} sent ${MEDIA_WORDS[media.kind]}${file} at ${when}.` });
    });
    shown++;
  }
  const left = chat.messages.length - shown + (chat.truncated ? 1 : 0);
  if (left > 0) blocks.push({ kind: "prose", id: "more", text: chat.truncated ? "The chat is longer than I can show; the rest is not shown." : `${left} more ${left === 1 ? "message is" : "messages are"} not shown.` });
  if (!blocks.length) blocks.push({ kind: "prose", id: "empty", text: "This chat has no messages." });
  return assertDocumentStream({ id: opts.id, title: opts.title ?? "WhatsApp chat", blocks });
}
