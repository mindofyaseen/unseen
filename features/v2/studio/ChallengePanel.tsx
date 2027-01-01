"use client";

import { useState } from "react";
import { challengeStart, checkFix, pickChallenge } from "@/core/v2/cloud/coach";
import s from "../lab/v2.module.css";
import { coach } from "./api";
import type { Studio } from "./useStudio";

/**
 * The playground finds the pressure that hurts this plan most. The verdict comes from the
 * simulator at once; when online the coach then adds a few kind words.
 */
export function ChallengePanel({ st }: { st: Studio }) {
  const [busy, setBusy] = useState(false);
  const open = st.challenge ? pickChallenge(st.challenge.before) : null;

  const start = () => {
    if (!st.graph.nodes.length) return st.say("Your plan has no parts yet. Choose a mission first.");
    const before = st.graph;
    const ch = pickChallenge(before);
    st.setChallenge({ id: ch.id, before });
    st.setGraph(challengeStart(before, ch));
    st.sayLong(ch.briefing);
  };

  const check = async () => {
    if (busy) return;
    if (!st.challenge || !open) return st.say("There is no challenge yet. Choose Give me a challenge first.");
    const before = st.challenge.before;
    const v = checkFix(before, st.graph, open);
    st.sayLong(v.summary);
    if (v.fixed) st.setChallenge(null);
    setBusy(true);
    const r = await coach({ mode: "challenge", before, after: st.graph });
    setBusy(false);
    // The verdict is already said, and its rest waits for Say more. Without a connection there is nothing to add.
    if (r.ok && r.data.said) st.say(r.data.said);
  };

  return (
    <section className={s.panel} aria-labelledby="studio-challenge">
      <h2 id="studio-challenge">Take a challenge</h2>
      <p>{open ? `Now: ${open.title}. Change your plan, then check your fix.` : "No challenge is open."}</p>
      <div className={s.buttons}>
        <button type="button" onClick={start}>
          Give me a challenge
        </button>
        <button type="button" onClick={check} aria-disabled={busy}>
          Check my fix
        </button>
      </div>
    </section>
  );
}
