"use client";

import {
  cleanMemory,
  rememberTopic,
  type AssistantMemory,
} from "@unseen/engine";
import { deviceSetting } from "./store";

/**
 * The assistant's memory of this student (ADR-030), kept in this browser only. The recent lessons go
 * with each assistant request so "continue where I left off" works; the server never stores them.
 */
const memory = deviceSetting<AssistantMemory>("unseen.memory", (raw) =>
  cleanMemory(raw),
);
export const loadMemory = memory.load;
export const rememberLesson = (topic: string): void =>
  void memory.save(rememberTopic(memory.load(), topic));
