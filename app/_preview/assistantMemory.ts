"use client";

import { EMPTY_MEMORY, cleanMemory, rememberTopic, type AssistantMemory } from "@unseen/engine";

/**
 * The assistant's memory of this student (ADR-030), kept in this browser only (localStorage).
 * The recent lessons go with each assistant request so "continue where I left off" works; the
 * server never stores them. Private mode: the memory lasts for this page only.
 */
const KEY = "unseen.memory";

export function loadMemory(): AssistantMemory {
  try {
    return cleanMemory(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return EMPTY_MEMORY;
  }
}

export function rememberLesson(topic: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(rememberTopic(loadMemory(), topic)));
  } catch {
    // Private mode or storage full: nothing to remember.
  }
}

export function forgetMemory(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing stored.
  }
}
