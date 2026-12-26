"use client";

import { focusSoon } from "@/components/ui/focus";
import { PAGES } from "@/components/page/pages";
import { MathText } from "@/components/ui/MathText";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useSessionState } from "@/components/ui/useSessionState";
import {
  docFromEquations,
  verifyTactileDoc,
  type VerificationReport,
} from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import { Figure } from "@/components/lab/Figure";
import { LOCAL_DOC_EVENT, LOCAL_DOC_KEY } from "@/components/lab/localDoc";
import { Report } from "@/components/lab/Report";
import { TouchCopy } from "@/components/lab/TouchCopy";
import {
  DEMO_FORM,
  EMPTY_FORM,
  MAX_EQUATIONS,
  checkEquationForm,
  equationRequest,
  fieldId,
  formKey,
  parseForm,
  type EquationForm,
  type FieldErrors,
} from "@/components/make/equationForm";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import { PATTERN_WORDS, curvePattern } from "@/scenes/lab/plot";
import s from "@/components/page/paper.module.css";
import m from "@/components/make/make.module.css";

interface Result {
  doc: TactileDoc;
  verification: VerificationReport;
  key: string;
  /** Built in this browser because the device was offline. */
  local: boolean;
}

/** A line sample in the curve's own pattern, so each equation can be matched to its curve. */
function Sample({ index }: { index: number }) {
  const pattern = curvePattern(index);
  return (
    <svg
      className={m.sample}
      viewBox="0 0 40 8"
      aria-hidden="true"
      data-pattern={pattern}
    >
      <path d="M2 4 H38" />
    </svg>
  );
}

/**
 * Equation to tactile (design plan, "04 Equation"; F06). Up to four numbered equations, a title and
 * the ranges, then Make diagram. Each problem is said beside its own field and focus goes to the
 * first; nothing else is cleared. The result is the Lab's still figure with a line sample beside each
 * equation, the verification report, Hear it in the sound explorer and Touch copy. Editing after that
 * marks the result as the previous one. Offline, the engine builds it in the browser.
 */
export function EquationClient() {
  const router = useRouter();
  // The form is kept for this tab: Back from Explore brings the edited expressions back (Motion Guide).
  const [form, setForm] = useSessionState(
    "unseen.equation",
    EMPTY_FORM,
    parseForm,
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [state, setState] = useState<RequestState>(IDLE);
  const [result, setResult] = useState<Result | null>(null);
  const resultHead = useRef<HTMLHeadingElement>(null);
  const stale = result !== null && result.key !== formKey(form);

  const set = (patch: Partial<EquationForm>) => setForm({ ...form, ...patch });
  const setEquation = (i: number, text: string) =>
    setForm({
      ...form,
      equations: form.equations.map((e, j) => (j === i ? text : e)),
    });

  function add() {
    if (form.equations.length >= MAX_EQUATIONS) return;
    const i = form.equations.length;
    setForm({ ...form, equations: [...form.equations, ""] });
    focusSoon(() => document.getElementById(fieldId.equation(i)));
  }

  function remove(i: number) {
    setForm({ ...form, equations: form.equations.filter((_, j) => j !== i) });
    setErrors({});
    focusSoon(() =>
      document.getElementById(fieldId.equation(Math.max(0, i - 1))),
    );
  }

  async function make(e: React.FormEvent) {
    e.preventDefault();
    const check = checkEquationForm(form);
    setErrors(check.errors);
    if (check.first) {
      setState({
        kind: "error",
        message: `${Object.keys(check.errors).length === 1 ? "One field needs" : `${Object.keys(check.errors).length} fields need`} a change. Your other entries are kept.`,
        fix: { href: `#${check.first}`, label: "Go to the first one" },
      });
      document.getElementById(check.first)?.focus();
      return;
    }
    const req = equationRequest(form);
    const key = formKey(form);
    setState({ kind: "pending", label: "Making the diagram" });
    // The engine is exact and runs here too: offline (ADR-038) the diagram is built in the browser.
    if (!navigator.onLine) {
      const local = docFromEquations(req);
      if (!local.ok) return setState({ kind: "error", message: local.error });
      return show({
        doc: local.doc,
        verification: verifyTactileDoc(local.doc),
        key,
        local: true,
      });
    }
    const res = await fetch("/api/diagrams/from-equation", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(req),
    }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as {
      doc?: TactileDoc;
      verification?: VerificationReport;
      message?: string;
    } | null;
    if (!res) {
      const local = docFromEquations(req);
      if (local.ok)
        return show({
          doc: local.doc,
          verification: verifyTactileDoc(local.doc),
          key,
          local: true,
        });
    }
    if (!res?.ok || !body?.doc || !body.verification) {
      setState({
        kind: "error",
        message:
          body?.message ??
          "The diagram could not be made. Check the connection and make it again.",
      });
      return;
    }
    show({ doc: body.doc, verification: body.verification, key, local: false });
  }

  function show(r: Result) {
    setResult(r);
    setState({
      kind: "done",
      label: "Ready",
      detail: `${r.doc.meta.title}.${r.local ? " Made on this device." : ""}`,
    });
    focusSoon(() => resultHead.current);
  }

  /** The same diagram opens in Explore: no second entry. */
  function hear() {
    if (!result) return;
    sessionStorage.setItem(LOCAL_DOC_KEY, JSON.stringify(result.doc));
    window.dispatchEvent(new Event(LOCAL_DOC_EVENT));
    router.push("/explore?local=1");
  }

  const field = (
    id: string,
    label: string,
    value: string,
    onChange: (v: string) => void,
    extra?: React.InputHTMLAttributes<HTMLInputElement>,
  ) => (
    <label className={s.field}>
      {label}
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={errors[id] ? true : undefined}
        aria-describedby={errors[id] ? `${id}-err` : undefined}
        {...extra}
      />
      {errors[id] && (
        <span id={`${id}-err`} className={m.fieldError}>
          {errors[id]}
        </span>
      )}
    </label>
  );

  const madeFor =
    !stale && result ? form.equations.map((e) => e.trim()).filter(Boolean) : [];
  const warn =
    result && result.verification.summary.fail > 0
      ? `${result.verification.summary.fail} check${result.verification.summary.fail > 1 ? "s" : ""} failed. Review the report before printing.`
      : null;

  return (
    <main id="main" className={s.main}>
      <h1 className={s.title}>{PAGES.equation.title}</h1>
      <p className={s.lede}>
        Type up to four equations in x. Unseen draws the exact graph, and you
        can hear it at once.
      </p>
      {result && (
        <a className={m.jump} href="#eq-result-h">
          Jump to the result
        </a>
      )}

      <form
        className={m.compose}
        onSubmit={(e) => void make(e)}
        aria-label="Equations and ranges"
        noValidate
      >
        <fieldset className={m.group}>
          <legend className={s.h3}>Equations</legend>
          {form.equations.map((eq, i) => (
            <div
              key={i}
              className={m.equation}
              data-made={madeFor.includes(eq.trim()) || undefined}
            >
              {field(
                fieldId.equation(i),
                `Equation ${i + 1}`,
                eq,
                (v) => setEquation(i, v),
                {
                  autoComplete: "off",
                  spellCheck: false,
                  placeholder: i === 0 ? "y = x^2 - 4" : undefined,
                  className: "mono",
                },
              )}
              {madeFor.includes(eq.trim()) && (
                <span className={m.legendItem}>
                  <Sample index={madeFor.indexOf(eq.trim())} />
                  {PATTERN_WORDS[curvePattern(madeFor.indexOf(eq.trim()))]}
                </span>
              )}
              {form.equations.length > 1 && (
                <button
                  type="button"
                  className="btn-link"
                  onClick={() => remove(i)}
                >
                  Remove equation {i + 1}
                </button>
              )}
            </div>
          ))}
          <p className={s.row}>
            {form.equations.length < MAX_EQUATIONS && (
              <button type="button" className="btn btn-secondary" onClick={add}>
                Add equation
              </button>
            )}
            <button
              type="button"
              className="btn-link"
              onClick={() => {
                setForm(DEMO_FORM);
                setErrors({});
              }}
            >
              Use the demo equation
            </button>
          </p>
        </fieldset>
        <fieldset className={m.group}>
          <legend className={s.h3}>Title and ranges</legend>
          {field(
            fieldId.title,
            "Title (optional)",
            form.title,
            (v) => set({ title: v }),
            { maxLength: 200 },
          )}
          <div className={m.ranges}>
            {field(
              fieldId.xMin,
              "x minimum",
              form.xMin,
              (v) => set({ xMin: v }),
              { inputMode: "decimal", className: "mono" },
            )}
            {field(
              fieldId.xMax,
              "x maximum",
              form.xMax,
              (v) => set({ xMax: v }),
              { inputMode: "decimal", className: "mono" },
            )}
            {field(
              fieldId.yMin,
              "y minimum",
              form.yMin,
              (v) => set({ yMin: v }),
              { inputMode: "decimal", className: "mono" },
            )}
            {field(
              fieldId.yMax,
              "y maximum",
              form.yMax,
              (v) => set({ yMax: v }),
              { inputMode: "decimal", className: "mono" },
            )}
          </div>
          <p className={s.row}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={state.kind === "pending"}
            >
              {state.kind === "pending" ? "Making the diagram" : "Make diagram"}
            </button>
          </p>
          <RequestStatus state={state} />
        </fieldset>
      </form>

      {result && (
        <section
          className={`${s.section} ${m.section}`}
          aria-labelledby="eq-result-h"
          data-stale={stale || undefined}
        >
          <h2 id="eq-result-h" ref={resultHead} tabIndex={-1} className={s.h2}>
            {stale && "Previous result: "}
            <MathText text={result.doc.meta.title} />
          </h2>
          {stale && (
            <p className={m.staleNote}>
              You changed the form. This is the previous result: make the
              diagram again to update it.
            </p>
          )}
          <div className={m.result} key={result.key}>
            <Figure doc={result.doc} className={m.figure} />
            <div className={m.resultText}>
              {result.doc.narration?.summary && (
                <p>{result.doc.narration.summary}</p>
              )}
              <p className={s.muted}>
                x from {result.doc.space.x.min} to {result.doc.space.x.max}, y
                from {result.doc.space.y.min} to {result.doc.space.y.max}. A
                curve that leaves this range or has no value somewhere is drawn
                in parts, never joined across the gap.
              </p>
              <p className={s.row}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={hear}
                  disabled={stale}
                >
                  Hear it in the sound explorer
                </button>
                <a href="#main" className={m.jumpBack}>
                  Back to the equations
                </a>
              </p>
            </div>
          </div>
          <Report
            checks={result.verification.checks}
            meaning={
              result.local
                ? "Checked automatically on this device."
                : "Checked automatically when it was made. No teacher has checked it yet."
            }
            id="eq-report"
          />
          <section className={s.section} aria-labelledby="eq-copy-h">
            <h2 id="eq-copy-h" className={s.h2}>
              Touch copy
            </h2>
            <TouchCopy
              doc={result.doc}
              params={Object.fromEntries(
                result.doc.params.map((p) => [p.id, p.value]),
              )}
              warning={warn}
            />
          </section>
        </section>
      )}
    </main>
  );
}
