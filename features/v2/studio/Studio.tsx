"use client";

import s from "../lab/v2.module.css";
import { Builder } from "../cloud/Builder";
import type { PanelProps } from "../cloud/useCloud";
import { ArchitectPanel } from "./ArchitectPanel";
import { BrailleCard } from "./BrailleCard";
import { ChallengePanel } from "./ChallengePanel";
import { CoachPanel } from "./CoachPanel";
import { IdeaPanel } from "./IdeaPanel";
import { RecallPanel } from "./RecallPanel";
import { TalkBuild } from "./TalkBuild";
import { TeachBack } from "./TeachBack";
import { planWords, useStudio } from "./useStudio";
import { useStudioVoice } from "./voice";

/**
 * Cloud studio: choose what to build, find the missing part, build by talking, ask the coach,
 * take a challenge and teach it back, walk a path from memory, lead a sighted builder and take the plan home
 * as a Braille card. Every result is said in one polite live region.
 */
export function Studio() {
  const st = useStudio();
  const props: PanelProps = { graph: st.graph, setGraph: st.setGraph, say: st.say, progress: st.progress, setProgress: st.setProgress };
  useStudioVoice("say_more", st.sayMore);

  return (
    <main id="main" className={s.page}>
      <h1>Cloud studio</h1>
      <p>
        The coach uses AI and needs a connection. Building, missions, hints and challenges work without one. This is a
        teaching model, never a real AWS account.
      </p>
      <div className={s.row}>
        <input id="studio-fast" type="checkbox" checked={st.fast} onChange={(e) => st.setFast(e.target.checked)} aria-describedby="studio-fast-help" />
        <label htmlFor="studio-fast">Point first</label>
        <span id="studio-fast-help">Every long message starts with its point in a few words. Press Say more, in Your plan, for the rest.</span>
      </div>
      <IdeaPanel st={st} />
      <section className={s.panel} aria-labelledby="studio-plan">
        <h2 id="studio-plan">Your plan</h2>
        {st.title && <p>{st.missing.length > 0 && !st.whole ? `${st.title}. Find what is missing.` : `${st.title}. Your plan is whole.`}</p>}
        <div className={s.buttons}>
          <button type="button" onClick={() => st.sayLong(planWords(st.graph))}>
            What is my plan?
          </button>
          <button type="button" onClick={st.sayMore} aria-disabled={!st.more}>
            Say more
          </button>
        </div>
        <Builder {...props} heading="Add and link parts" />
      </section>
      <TalkBuild st={st} />
      <CoachPanel st={st} />
      <ChallengePanel st={st} />
      <TeachBack st={st} />
      <RecallPanel st={st} />
      <ArchitectPanel st={st} />
      <BrailleCard st={st} />
      <p aria-live="polite" role="status" className={s.sr}>
        {st.said}
      </p>
    </main>
  );
}
