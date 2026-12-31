"use client";

import { useState } from "react";
import { RequestStatus, type RequestState } from "@/components/ui/Request";
import s from "@/components/page/paper.module.css";

const IDLE: RequestState = { kind: "idle" };

/** Tell us what to fix: a rating, a page and a few words. No name or address is asked or kept. */
export function FeedbackForm() {
  const [page, setPage] = useState("/");
  const [rating, setRating] = useState("");
  const [comment, setComment] = useState("");
  const [screenReader, setScreenReader] = useState<"" | "yes" | "no">("");
  const [state, setState] = useState<RequestState>(IDLE);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!rating) return setState({ kind: "error", message: "Choose a rating from 1 to 5 first." });
    setState({ kind: "pending", label: "Sending your note" });
    const res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ page, rating: Number(rating), comment, screenReader: screenReader === "" ? null : screenReader === "yes" }),
    }).catch(() => null);
    if (res?.status === 429) return setState({ kind: "error", message: "Many notes came from this network in the last hour. Try again later." });
    if (!res?.ok) return setState({ kind: "error", message: "Your note was not sent. It is kept here: try again when the connection is back." });
    setComment("");
    setRating("");
    setState({ kind: "done", label: "Thank you. Your note was sent." });
  }

  return (
    <form className={s.filters} onSubmit={(e) => void send(e)} aria-labelledby="feedback">
      <label className={s.field}>
        Which page is it about?
        <select value={page} onChange={(e) => setPage(e.target.value)}>
          <option value="/">The whole site</option>
          <option value="/explore">Hear a graph</option>
          <option value="/v2/lab">Layered lab</option>
          <option value="/learn">Lessons</option>
          <option value="/join">Join a class</option>
          <option value="/homework">Homework</option>
          <option value="/teacher">For teachers</option>
          <option value="/photo">Photo of a graph</option>
          <option value="/v2/chemistry">Chemistry lab</option>
          <option value="/v2/reader">Document reader</option>
          <option value="/v2/desk">Homework desk</option>
          <option value="/v2/cloud/studio">Cloud studio</option>
          <option value="/v2/scratchpad">Math scratchpad</option>
          <option value="/v2/cloud">AWS Playground by Ear</option>
          <option value="/v2/lights-out">Lights Out</option>
          <option value="/v2/cloud/track">Cloud practice track</option>
          <option value="/v2/tour-maker">Tour maker</option>
          <option value="/start">Start here</option>
          <option value="/demo">Three minute demo</option>
        </select>
      </label>
      <fieldset className={s.field}>
        <legend>How well did it work for you?</legend>
        {["1", "2", "3", "4", "5"].map((n) => (
          <label key={n}>
            <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} />
            {n === "1" ? "1, it did not work" : n === "5" ? "5, it worked well" : n}
          </label>
        ))}
      </fieldset>
      <fieldset className={s.field}>
        <legend>Do you use a screen reader? (optional)</legend>
        {(["yes", "no"] as const).map((v) => (
          <label key={v}>
            <input type="radio" name="sr" value={v} checked={screenReader === v} onChange={() => setScreenReader(v)} />
            {v === "yes" ? "Yes" : "No"}
          </label>
        ))}
      </fieldset>
      <label className={s.field}>
        What happened, or what should change? (optional)
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} rows={4} aria-describedby="feedback-note" />
      </label>
      <p id="feedback-note" className={s.muted}>
        Please do not write your name, email or phone number. If you do, the email and number are taken out before the note is kept. Notes are deleted after 180 days.
      </p>
      <p className={s.row}>
        <button type="submit" className="btn btn-primary" disabled={state.kind === "pending"}>
          Send
        </button>
      </p>
      <RequestStatus state={state} />
    </form>
  );
}
