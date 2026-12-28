import { query } from "@/server/db";

/** What looks like an email address or a phone number, so a note never keeps one by accident. */
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
const PHONE = /\+?\d[\d\s().-]{7,}\d/g;

/** Takes out email addresses and phone numbers, and trims the note to 1000 characters. */
export function cleanComment(text: string): string {
  return text.replace(EMAIL, "[email removed]").replace(PHONE, "[number removed]").replace(/\s+/g, " ").trim().slice(0, 1000);
}

/** The page a note is about: its path only, never a query or another site. */
export function cleanPage(page: string): string {
  const path = page.split(/[?#]/)[0] ?? "/";
  return /^\/[A-Za-z0-9/_-]{0,79}$/.test(path) ? path : "/";
}

export interface FeedbackNote {
  page: string;
  rating: number;
  comment: string;
  screenReader: boolean | null;
}

/** Stores one note. No name, account, address or session goes with it. */
export async function saveFeedback(note: FeedbackNote): Promise<void> {
  await query(`insert into public.feedback (page, rating, comment, screen_reader) values ($1, $2, $3, $4)`, [
    cleanPage(note.page),
    note.rating,
    cleanComment(note.comment),
    note.screenReader,
  ]);
}
