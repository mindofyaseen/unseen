"use client";

import { useSyncExternalStore } from "react";
import {
  PROGRESS_KEY,
  createProgressStore,
  type ProgressStore,
  type TopicProgress,
} from "@unseen/curriculum/mastery";

/**
 * The learner's state in this browser (F39, F40): curriculum progress (the package's own store)
 * and, when the student joined a teacher's study class, the class token. Both live in
 * localStorage only; nothing leaves the device unless the student joined a class.
 */

const CHANGED = "unseen-learner-changed";
const EMPTY: Record<string, TopicProgress> = Object.freeze({}) as Record<
  string,
  TopicProgress
>;

let rawProgress: string | null | undefined;
let progressSnap: Record<string, TopicProgress> = EMPTY;

function subscribe(listener: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === PROGRESS_KEY || e.key === CLASS_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGED, listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGED, listener);
  };
}

function readProgress(): Record<string, TopicProgress> {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(PROGRESS_KEY);
  } catch {
    return EMPTY;
  }
  if (raw !== rawProgress) {
    rawProgress = raw;
    progressSnap = createProgressStore(localStorage).all();
  }
  return progressSnap;
}

/** Every topic's progress, re-rendered when it changes here or in another tab. */
export function useProgress(): Record<string, TopicProgress> {
  return useSyncExternalStore(subscribe, readProgress, () => EMPTY);
}

/** The store for writes. Changes are announced to every `useProgress` on the page. */
export function progressStore(): ProgressStore {
  const store = createProgressStore(localStorage);
  const tell = <T>(v: T) => {
    window.dispatchEvent(new Event(CHANGED));
    return v;
  };
  return {
    get: store.get,
    all: store.all,
    studied: (id) => tell(store.studied(id)),
    attempt: (id, pid, score, hints) =>
      tell(store.attempt(id, pid, score, hints)),
    clear: () => tell(store.clear()),
  };
}

// ---------------------------------------------------------------- study class membership

export interface ClassMembership {
  token: string;
  studentId: string;
  firstName: string;
  classTitle: string;
  code: string;
}

const CLASS_KEY = "unseen.studyClass.v1";
let rawClass: string | null | undefined;
let classSnap: ClassMembership | null = null;

export function cleanMembership(v: unknown): ClassMembership | null {
  const m = v as ClassMembership | null;
  if (!m || typeof m !== "object") return null;
  const ok = [m.token, m.studentId, m.firstName, m.classTitle, m.code].every(
    (s) => typeof s === "string" && s.length > 0 && s.length <= 200,
  );
  return ok
    ? {
        token: m.token,
        studentId: m.studentId,
        firstName: m.firstName,
        classTitle: m.classTitle,
        code: m.code,
      }
    : null;
}

function readClass(): ClassMembership | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(CLASS_KEY);
  } catch {
    return null;
  }
  if (raw !== rawClass) {
    rawClass = raw;
    try {
      classSnap = cleanMembership(JSON.parse(raw ?? "null"));
    } catch {
      classSnap = null;
    }
  }
  return classSnap;
}

/** The study class this browser joined, if any. */
export function useMembership(): ClassMembership | null {
  return useSyncExternalStore(subscribe, readClass, () => null);
}

export function saveMembership(m: ClassMembership | null): void {
  try {
    if (m) localStorage.setItem(CLASS_KEY, JSON.stringify(m));
    else localStorage.removeItem(CLASS_KEY);
  } catch {
    // Private mode: the membership lasts for this page only.
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** The class token for API calls, read fresh (never from a render). */
export function studentToken(): string | null {
  return readClass()?.token ?? null;
}
