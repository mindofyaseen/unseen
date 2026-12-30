"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AccountSection,
  ProfileForm,
  SignIn,
} from "@/components/teacher/Account";
import { PAGES } from "@/components/page/pages";
import { HomeworkSection } from "@/components/teacher/HomeworkSection";
import { LibrarySection } from "@/components/teacher/LibrarySection";
import { useMyDiagrams } from "@/components/teacher/library";
import { LiveSection } from "@/components/teacher/LiveSection";
import { QuickStart } from "@/components/teacher/QuickStart";
import { StudySection, useClasses } from "@/components/teacher/StudySection";
import {
  TestsSection,
  type PracticeOptions,
} from "@/components/teacher/TestsSection";
import { useAccount } from "@/components/teacher/useAccount";
import { useMedia } from "@/components/ui/useMedia";
import { useSessionState } from "@/components/ui/useSessionState";
import s from "@/components/page/paper.module.css";
import t from "@/components/teacher/teacher.module.css";

const SECTIONS = [
  ["library", "My library"],
  ["homework", "Homework"],
  ["live", "Live class"],
  ["classes", "Study classes"],
  ["tests", "Tests"],
  ["account", "Account"],
] as const;
type Section = (typeof SECTIONS)[number][0];
const parseSection = (v: unknown): Section | null =>
  SECTIONS.some(([id]) => id === v) ? (v as Section) : null;

/**
 * The teacher workspace (design plan, "15 Teacher"). Before sign-in: the account form and one line on
 * the tools. After: six named sections on this one page, a narrow list beside the work (one labelled
 * selector on a phone), kept in the address so Back works. Every section stays mounted, so a running
 * live class keeps going while another section is open. The chosen study class is shared by Study
 * classes and Tests.
 */
export function TeacherClient({ options }: { options: PracticeOptions }) {
  const router = useRouter();
  const query = useSearchParams();
  const phone = useMedia("(max-width: 767px)");
  const account = useAccount();
  // Whether a live class is open, for the five minute guide; LiveSection owns the class itself.
  const [liveOpen, setLiveOpen] = useState(false);
  const { rows, reload } = useMyDiagrams();
  const classes = useClasses();
  // Back to the last section used in this tab when the address does not name one (Design Plan, "Structure").
  const [last, setLast] = useSessionState<Section>(
    "unseen.teacher.section",
    "library",
    parseSection,
  );
  const section = (SECTIONS.find(([id]) => id === query.get("section"))?.[0] ??
    last) as Section;
  const classCode = query.get("class");

  function go(next: Partial<{ section: Section; class: string | null }>) {
    const q = new URLSearchParams(query.toString());
    if (next.section) {
      q.set("section", next.section);
      setLast(next.section);
    }
    if (next.class !== undefined) {
      if (next.class) q.set("class", next.class);
      else q.delete("class");
    }
    router.replace(`/teacher?${q}`, { scroll: false });
  }

  const ready = account.user && account.profile;
  return (
    <main id="main" className={s.main}>
      <h1 className={s.title}>{PAGES.teacher.title}</h1>
      <QuickStart
        account={account}
        ready={!!ready}
        liveOpen={liveOpen}
        go={(next) => go({ section: next })}
      />
      {account.user === undefined ? (
        <p className={s.lede}>Checking your sign-in.</p>
      ) : !account.user ? (
        <>
          <p className={s.lede}>
            Prepare diagrams, set homework, teach a live class and give tests
            that blind students can take too.
          </p>
          {account.unavailable ? (
            <p className={t.card}>
              Sign-in is not available on this copy of Unseen, so the teacher
              tools cannot open here.
            </p>
          ) : (
            <SignIn account={account} />
          )}
        </>
      ) : account.profile === undefined ? (
        <p className={s.lede}>Loading your profile.</p>
      ) : !account.profile ? (
        <ProfileForm account={account} first />
      ) : null}

      {ready && (
        <div className={t.layout}>
          {phone ? (
            <label className={s.field}>
              Section
              <select
                value={section}
                onChange={(e) => go({ section: e.target.value as Section })}
              >
                {SECTIONS.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <nav className={t.nav} aria-label="Teacher sections">
              <ul>
                {SECTIONS.map(([id, label]) => (
                  <li key={id}>
                    <button
                      type="button"
                      aria-current={section === id ? "page" : undefined}
                      onClick={() => go({ section: id })}
                    >
                      {label}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          <div className={t.work}>
            <section hidden={section !== "library"} aria-label="My library">
              <LibrarySection account={account} rows={rows} reload={reload} />
            </section>
            <section hidden={section !== "homework"} aria-label="Homework">
              <HomeworkSection account={account} library={rows} />
            </section>
            <section hidden={section !== "live"} aria-label="Live class">
              <LiveSection library={rows} onOpenChange={setLiveOpen} />
            </section>
            <section hidden={section !== "classes"} aria-label="Study classes">
              <StudySection
                code={classCode}
                onPick={(c) => go({ class: c })}
                classes={classes.classes}
                reloadClasses={classes.reload}
              />
            </section>
            <section hidden={section !== "tests"} aria-label="Tests">
              <TestsSection
                code={classCode}
                onPick={(c) => go({ class: c })}
                classes={classes.classes}
                options={options}
                toClass={() => go({ section: "classes" })}
              />
            </section>
            <section hidden={section !== "account"} aria-label="Account">
              <AccountSection
                account={account}
                onDeleted={() => void account.signOut()}
              />
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
