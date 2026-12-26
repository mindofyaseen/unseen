"use client";

import { Fragment } from "react";
import {
  digits,
  finding,
  heard,
  introduction,
  top,
  type Point,
} from "@/components/impact/chart";
import type { Hearing } from "@/components/impact/player";
import { Icon } from "@/components/ui/Icon";
import { useReducedMotion } from "@/components/ui/motion";
import { named } from "@/components/ui/named";
import { IDLE, RequestStatus } from "@/components/ui/Request";
import s from "@/components/page/paper.module.css";
import type { ImpactChart } from "./figures";
import i from "./impact.module.css";

interface Drawn {
  points: readonly Point[];
  /** What a value counts, on its axis. */
  unit: string;
  /** What a label names, on its axis. */
  column: string;
  /** The value at the top of the scale. */
  max: number;
  /** The place of the value that carries the orange point. */
  marked: number | null;
}

/** Days in order: one line through the true values. A missing day is a labelled gap in it. */
function DayLine({ points, unit, column, max, marked }: Drawn) {
  const x = (k: number) => ((k + 0.5) / points.length) * 100;
  const y = (value: number) => 100 - (value / max) * 100;
  let line = "";
  points.forEach(({ value }, k) => {
    if (value === null) return;
    const joined = k > 0 && points[k - 1]!.value !== null;
    line += `${joined ? "L" : "M"}${x(k)} ${y(value)}`;
  });
  return (
    <div className={i.days}>
      <span className={i.unit}>{unit}</span>
      <span className={i.scale}>
        <span>{digits(max)}</span>
        <span>0</span>
      </span>
      <div className={i.plot}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d={line} />
        </svg>
        {points.map(({ label, value }, k) =>
          value === null ? (
            <span key={label} className={i.gap} style={{ left: `${x(k)}%` }}>
              unavailable
            </span>
          ) : (
            <span
              key={label}
              className={i.dot}
              data-heard={marked === k || undefined}
              style={{ left: `${x(k)}%`, top: `${y(value)}%` }}
            />
          ),
        )}
      </div>
      <div className={i.labels}>
        {points.map(({ label }, k) => (
          <span key={label} style={{ left: `${x(k)}%` }}>
            {label}
          </span>
        ))}
      </div>
      <span className={i.axisName}>{column}</span>
    </div>
  );
}

/** Groups that do not depend on each other: a bar beside each name, on one scale. */
function Bars({ points, unit, max, marked }: Drawn) {
  return (
    <div className={i.bars}>
      {points.map(({ label, value }, k) => (
        <Fragment key={label}>
          <span className={i.name}>{label}</span>
          <span className={i.track}>
            {value === null ? (
              "unavailable"
            ) : (
              <span
                className={i.bar}
                data-heard={marked === k || undefined}
                style={{ width: `${(value / max) * 100}%` }}
              >
                <span className={i.value}>{digits(value)}</span>
              </span>
            )}
          </span>
        </Fragment>
      ))}
      <span className={i.barScale}>
        <span>0</span>
        <span>{digits(max)}</span>
        <span className={i.unit}>{unit}</span>
      </span>
    </div>
  );
}

const NO_SOUND = {
  kind: "error",
  message:
    "This browser cannot play the notes. The same values are in the table.",
} as const;

/**
 * One chart (Design Plan, "One chart, three readings"): a question, the time it covers, one finding,
 * the drawing, Hear this chart and the table, all in the same order. The line beside the button says
 * what the notes will mean, and the value being heard takes its place while they play.
 */
export function HeardChart({
  chart: { id, question, period, note, column, series },
  hearing,
  onHear,
  onStop,
}: {
  chart: ImpactChart;
  /** Set while this is the chart that was asked for last. */
  hearing: Hearing | null;
  onHear: () => void;
  onStop: () => void;
}) {
  const still = useReducedMotion();
  const { points } = series;
  const unit = series.unit[1][0]!.toUpperCase() + series.unit[1].slice(1);
  const max = top(points);
  const at = hearing?.at ?? null;
  const on = hearing?.phase === "told" || hearing?.phase === "playing";
  // With motion off the words follow the notes and the marks wait for the value it rests on.
  const marked = on && still ? null : at;
  const action = on ? "Stop" : "Hear this chart";
  const drawn = { points, unit, column, max, marked };
  return (
    <section className={i.chart} aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className={s.h3}>
        {question}
      </h2>
      <p className={i.period}>{period}</p>
      <p className={i.finding}>{finding(series)}</p>
      <p className={`${s.muted} ${i.note}`}>{note}</p>
      {max > 0 && (
        <>
          <div className={i.figure} aria-hidden="true">
            {series.kind === "days" ? (
              <DayLine {...drawn} />
            ) : (
              <Bars {...drawn} />
            )}
          </div>
          <div className={i.player}>
            <button
              type="button"
              className={`btn btn-secondary ${i.hear}`}
              onClick={on ? onStop : onHear}
              {...named(action, series.name)}
            >
              <Icon name={on ? "stop" : "sound"} />
              {action}
            </button>
            <div className={i.line}>
              <p
                data-told={hearing?.phase === "told" || undefined}
                data-away={(hearing && hearing.phase !== "told") || undefined}
              >
                {introduction(series)}
              </p>
              {at !== null && <p className="mono">{heard(points[at]!)}</p>}
              <RequestStatus
                state={hearing?.phase === "silent" ? NO_SOUND : IDLE}
              />
            </div>
          </div>
        </>
      )}
      {points.length > 0 && (
        <table className={i.table}>
          <caption className="sr-only">
            {series.name}. {period}
          </caption>
          <thead>
            <tr>
              <th scope="col">{column}</th>
              <th scope="col">{unit}</th>
            </tr>
          </thead>
          <tbody>
            {points.map(({ label, value }, k) => (
              <tr key={label}>
                <th scope="row" aria-current={marked === k || undefined}>
                  {label}
                </th>
                <td>{value === null ? "Unavailable" : digits(value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
