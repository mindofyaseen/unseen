/**
 * How long each kind of record is kept, in days, as Privacy says it. `null` is "no end date yet".
 * `retention.test.ts` compares the numbers with the rules that really delete, so the page cannot go
 * on promising a rule that has changed.
 */
export const KEPT_DAYS = {
  /** A live class and its signals, counted from the end of its hours. */
  liveClass: 2,
  /** A homework answer, counted from the day it was handed in. */
  homework: 180,
  /** The result of a photo, and of one that did not finish. */
  photo: 90,
  unfinishedPhoto: 7,
  /** The picture itself. */
  picture: 30,
  /** Usage limits. */
  usageLimit: 30,
  /** A student in a study class, counted from the last visit. */
  student: 365,
  /** One round of Find by sound. */
  round: 365,
  /** A note sent from Help, with no name. */
  feedback: 180,

  // Rules in stacks with a deploy of their own, live on preview and production since 2026-12-28.
  /** Sound made in a natural voice (`infra/environment.yaml`). */
  speech: 90,
  /** Unseen's own log (`infra/ops.yaml`). */
  log: 30,

  // The platform's own periods. No file here sets them: read from the AWS account on 2026-12-22;
  // backups read again on 2026-12-28 (`Backup retention days: 1`, the Basic plan's limit).
  accessLog: 7,
  databaseLog: 7,
  backup: 1,
  /** A teacher's sign-in, counted from its last use. */
  signIn: 7,
} as const;

/** A live class is over after this many hours at most. */
export const LIVE_CLASS_HOURS = 4;

/** The period in a list: "30 days". */
export const keptFor = (days: number | null) =>
  days === null ? "No end date is set yet" : `${days} days`;

/** The period as a sentence of its own. */
export const deletedAfter = (days: number | null) =>
  days === null
    ? "No end date is set for it yet."
    : `It is deleted after ${days} days.`;
