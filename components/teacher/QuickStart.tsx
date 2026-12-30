"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { focusSoon } from "@/components/ui/focus";
import {
  HIDDEN_KEY,
  progressWords,
  quickSteps,
  shareText,
  type QuickStep,
  type StepTarget,
} from "./quickSteps";
import type { useAccount } from "./useAccount";
import s from "@/components/page/paper.module.css";
import t from "./teacher.module.css";

type Account = ReturnType<typeof useAccount>;
export type GuideSection = Exclude<StepTarget, "sign_in">;
type Homework = { count: number; code: string | null };

const LABELS: Record<GuideSection, string> = {
  library: "My library",
  homework: "Homework",
  live: "Live class",
};
const sectionOf = (id: GuideSection) =>
  document.querySelector<HTMLElement>(`section[aria-label="${LABELS[id]}"]`);

/** Watch one teacher section for changes, so the guide can look again (the sections own their state). */
function useWatch(id: GuideSection, on: boolean, look: () => void) {
  const latest = useRef(look);
  useEffect(() => {
    latest.current = look;
  });
  useEffect(() => {
    const el = on ? sectionOf(id) : null;
    if (!el) return;
    let timer = 0;
    const observer = new MutationObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => latest.current(), 800);
    });
    observer.observe(el, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    latest.current();
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [id, on]);
}

/** Put the focus on a heading (made focusable) or a control once it is shown. */
function focusHeading(find: () => HTMLElement | null | undefined) {
  focusSoon(() => {
    const h = find();
    if (!h || h.closest("[hidden]")) return null;
    if (h.matches("h1, h2, h3") && !h.hasAttribute("tabindex"))
      h.setAttribute("tabindex", "-1");
    return h;
  });
}

/**
 * "Start in five minutes": four steps at the top of the teacher page, each opening the section that does
 * it. Shown while the teacher has no homework, or after "Show the guide"; "Hide the guide" is kept in
 * this browser. Signed out, the one step is to sign in.
 */
export function QuickStart({
  account,
  ready,
  liveOpen,
  go,
}: {
  account: Account;
  ready: boolean;
  /** From LiveSection, which owns the open class. */
  liveOpen: boolean;
  go: (section: GuideSection) => void;
}) {
  const [hidden, setHidden] = useState<boolean | null>(null);
  const [shown, setShown] = useState(false);
  const [homework, setHomework] = useState<Homework | null>(null);
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [said, setSaid] = useState("");
  const shareRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let stored = false;
    try {
      stored = localStorage.getItem(HIDDEN_KEY) === "true";
    } catch {}
    void Promise.resolve().then(() => setHidden(stored));
  }, []);

  useWatch("homework", ready, () => {
    void account
      .client()
      ?.from("assignments")
      .select("code")
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        const rows = (data as { code: string }[] | null) ?? [];
        setHomework({ count: rows.length, code: rows[0]?.code ?? null });
      });
  });

  if (account.user === undefined || hidden === null) return null;
  if (ready && !homework) return null;
  if (!ready && account.user && account.profile === undefined) return null;

  const steps = quickSteps({
    signedIn: !!ready,
    homework: homework?.count ?? 0,
    copied,
    liveOpen,
  });
  const site = typeof location === "undefined" ? "" : location.origin;
  const text = homework?.code ? shareText(homework.code, site) : "";
  const visible = !hidden && (shown || !homework?.count);

  function setStored(next: boolean) {
    try {
      if (next) localStorage.setItem(HIDDEN_KEY, "true");
      else localStorage.removeItem(HIDDEN_KEY);
    } catch {}
    setHidden(next);
  }

  /** Hide or show the guide; the focus goes to the button or heading that takes its place. */
  function toggle(hide: boolean) {
    setStored(hide);
    setShown(!hide);
    focusHeading(() => document.getElementById(hide ? "qs-show" : "qs-h"));
  }

  function open(step: QuickStep) {
    if (step.target === "sign_in") {
      focusHeading(
        () =>
          document.getElementById("account-h") ??
          document.getElementById("profile-h") ??
          document.querySelector<HTMLElement>("#main h1"),
      );
      return;
    }
    if (step.id === "share") {
      setSharing(true);
      focusHeading(() => document.getElementById("qs-share-h"));
      return;
    }
    const target = step.target;
    go(target);
    focusHeading(() => sectionOf(target)?.querySelector<HTMLElement>("h2"));
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setSaid("Copied. Paste it into WhatsApp or any chat.");
    } catch {
      shareRef.current?.select();
      shareRef.current?.focus();
      setSaid(
        "Copying was not allowed. The text is selected: copy it with your keyboard.",
      );
    }
  }

  if (!visible)
    return (
      <p>
        <button
          type="button"
          className="btn btn-secondary"
          id="qs-show"
          onClick={() => toggle(false)}
        >
          Show the guide
        </button>
      </p>
    );

  return (
    <section className={t.card} aria-labelledby="qs-h">
      <h2 id="qs-h" className={s.h2}>
        Start in five minutes
      </h2>
      <p role="status" aria-live="polite">
        {progressWords(steps)}
      </p>
      <ol className={t.list}>
        {steps.map((step, i) => (
          <li key={step.id} className={t.item}>
            <span>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => open(step)}
              >
                {steps.length > 1 ? `${i + 1}. ` : ""}
                {step.title}
              </button>{" "}
              <strong>{step.done ? "Done" : "Not done yet"}</strong>
            </span>
            <span className={s.muted}>{step.why}</span>
          </li>
        ))}
      </ol>
      {sharing && ready && (
        <div className={t.stack}>
          <h3 id="qs-share-h" className={s.h3}>
            Share the code
          </h3>
          {text ? (
            <>
              <label className={s.field}>
                Text to send
                <textarea ref={shareRef} readOnly rows={2} value={text} />
              </label>
              <p>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void copy()}
                >
                  Copy for WhatsApp
                </button>
              </p>
              <p role="status">{said}</p>
              <p className={s.muted}>
                For a QR code to show the class, open{" "}
                <Link href="/v2/class">Classroom tools</Link>.
              </p>
            </>
          ) : (
            <p>Set a homework first. Its code appears here, ready to copy.</p>
          )}
        </div>
      )}
      <p>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => toggle(true)}
        >
          Hide the guide
        </button>
      </p>
    </section>
  );
}
