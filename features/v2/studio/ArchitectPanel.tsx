"use client";

import { useEffect, useRef, useState } from "react";
import { beginPlan, compareBuild, giveOrder, orderListText, undoOrder, type ArchitectPlan } from "@/core/v2/cloud/coach";
import { ENDING_TEXT, listen, useCanListen, type Listening } from "@/components/speak/recognition";
import s from "../lab/v2.module.css";
import type { Studio } from "./useStudio";

/**
 * Architect and builder: the blind student gives the orders and a sighted friend at the same
 * screen builds them in the plan. Orders are read by rule on this device, so no network is needed.
 */
export function ArchitectPanel({ st }: { st: Studio }) {
  const [plan, setPlan] = useState<ArchitectPlan | null>(null);
  const [words, setWords] = useState("");
  const [result, setResult] = useState("");
  const [listening, setListening] = useState(false);
  const canListen = useCanListen();
  const mic = useRef<Listening | null>(null);
  useEffect(() => () => mic.current?.cancel(), []);

  const add = (text = words) => {
    const w = text.trim();
    if (!w) return st.say("Write an order first, for example: add CloudFront and call it Nearby copies.");
    const r = giveOrder(plan ?? beginPlan(st.graph), w);
    if (!r.ok) return st.say(r.reason);
    setPlan(r.plan);
    setWords("");
    st.say(r.said);
  };

  const undo = () => {
    if (!plan?.orders.length) return st.say("There is no order to take back.");
    const last = plan.orders[plan.orders.length - 1]!;
    setPlan(undoOrder(plan));
    st.say(`Took back: ${last.sentence}`);
  };

  const restart = () => {
    setPlan(null);
    setResult("");
    st.say("The orders are cleared. The next order starts from the plan on screen.");
  };

  const check = () => {
    if (!plan?.orders.length) return st.say("Give at least one order first.");
    const r = compareBuild(plan.intended, st.graph);
    setResult(r.said);
    st.say(r.said);
  };

  const readAll = () => st.say(plan?.orders.length ? orderListText(plan) : "There are no orders yet.");

  const dictate = () => {
    if (listening) return mic.current?.stop();
    mic.current = listen({
      language: "en",
      onLive: () => {
        setListening(true);
        st.say("Listening. Say one order.");
      },
      onWords: (heard) => setWords(heard),
      onEnd: (end) => {
        setListening(false);
        mic.current = null;
        if (end.kind === "heard") setWords(end.guesses[0] ?? "");
        else if (end.kind !== "stopped") st.say(ENDING_TEXT[end.kind]);
      },
    });
    if (!mic.current) st.say("This browser cannot listen. Type the order instead.");
  };

  const orders = plan?.orders ?? [];

  return (
    <section className={s.panel} aria-labelledby="studio-architect">
      <h2 id="studio-architect">Architect and builder</h2>
      <p>
        You are the architect. Give one order at a time and a friend at this screen builds it in the plan. The friend follows the order list and does not
        change anything else. When the friend is done, check the build.
      </p>
      <div className={s.row}>
        <label htmlFor="studio-order">Order</label>
        <input
          id="studio-order"
          type="text"
          maxLength={300}
          value={words}
          onChange={(e) => setWords(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") add();
          }}
        />
        <button type="button" onClick={() => add()}>
          Add order
        </button>
        {canListen !== false && (
          <button type="button" aria-pressed={listening} onClick={dictate}>
            {listening ? "Stop listening" : "Say an order"}
          </button>
        )}
        <p className={s.hint}>For example: add SQS called Line after Library door, link Student to Nearby copies, rename Lesson list to Index or remove CloudWatch.</p>
      </div>
      <div className={s.buttons}>
        <button type="button" onClick={undo}>
          Undo last order
        </button>
        <button type="button" onClick={readAll}>
          Read the orders
        </button>
        <button type="button" onClick={check}>
          Check the build
        </button>
        <button type="button" onClick={restart}>
          Clear the orders
        </button>
      </div>
      <h3 id="studio-orders">Orders for the builder</h3>
      {orders.length ? (
        <ol aria-labelledby="studio-orders" style={{ fontSize: "1.5rem", lineHeight: 1.5 }}>
          {orders.map((o, i) => (
            <li key={i}>{o.sentence}</li>
          ))}
        </ol>
      ) : (
        <p>No orders yet.</p>
      )}
      {result && <p className={s.badge}>{result}</p>}
    </section>
  );
}
