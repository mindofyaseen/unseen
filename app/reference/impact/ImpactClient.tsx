"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { docFromBarChart } from "@unseen/engine";
import { LOCAL_DOC_KEY } from "../localDoc";

/**
 * Impact Dashboard (F17). Every number is plain text first; each chart also has a table and a
 * "Hear this chart" button that opens it in the sound explorer, so nothing depends on sight.
 */

interface Stats {
  generatedAt: string;
  challenge: { runs: number; averageScore: number | null; perfectRuns: number; medianSeconds: number | null };
  diagrams: { photoConverted: number; photoHigh: number; photoMedium: number; photoLow: number; published: number; teacherVerified: number; bySubject: { subject: string; count: number }[] };
  teaching: { teachers: number; schools: number; assignments: number; submissions: number; averageHomeworkScore: number | null; liveClasses: number; studentsJoined: number; foundIt: number; helpRequests: number };
  audio: { tourPlays: number; narratedSteps: number };
  touchCopies: { pdf: number; svg: number; stl: number };
  cost: { aiMicros: number; perPhotoMicros: number | null };
  activity: { day: string; count: number }[];
}

const fmt = (n: number) => n.toLocaleString("en-US");
const usd = (micros: number) => (micros < 10_000 ? `$${(micros / 1e6).toFixed(4)}` : `$${(micros / 1e6).toFixed(2)}`);
const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

type Tile = { label: string; value: string; note?: string };

function Tiles({ items }: { items: Tile[] }) {
  return (
    <dl className="pv-tiles">
      {items.map((t) => (
        <div key={t.label} className="pv-tile">
          <dt>{t.label}</dt>
          <dd>
            <span className="pv-tile-value">{t.value}</span>
            {t.note && <span className="pv-tile-note">{t.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

type Bar = { label: string; value: number };

/** One series bar chart: thin bars from a baseline, value labelled on the peak only, hover tooltip, table view. */
function BarChart({ id, title, summary, bars, unit, onHear }: { id: string; title: string; summary: string; bars: Bar[]; unit: string; onHear: () => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = 220;
  const pad = { l: 36, r: 8, t: 22, b: 34 };
  const max = Math.max(1, ...bars.map((b) => b.value));
  const top = Math.max(1, Math.ceil(max * 1.15));
  const slot = (W - pad.l - pad.r) / Math.max(1, bars.length);
  const bw = Math.max(4, Math.min(28, slot - 2));
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / top);
  const peak = bars.reduce((best, b, i) => (b.value > (bars[best]?.value ?? -1) ? i : best), 0);
  const ticks = [0, Math.round(top / 2), top];
  const every = Math.ceil(bars.length / 7);

  return (
    <figure className="pv-chart" aria-labelledby={`${id}-t`}>
      <figcaption>
        <h3 id={`${id}-t`}>{title}</h3>
        <p>{summary}</p>
      </figcaption>
      <div className="pv-chart-plot" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}. ${summary}`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="pv-chart-grid" />
              <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" className="pv-chart-axis">
                {t}
              </text>
            </g>
          ))}
          {bars.map((b, i) => {
            const x = pad.l + i * slot + (slot - bw) / 2;
            const h = y(0) - y(b.value);
            const r = Math.min(4, h / 2, bw / 2);
            // Rounded data end, square baseline end.
            const d = h <= 0 ? "" : `M${x},${y(0)} V${y(b.value) + r} Q${x},${y(b.value)} ${x + r},${y(b.value)} H${x + bw - r} Q${x + bw},${y(b.value)} ${x + bw},${y(b.value) + r} V${y(0)} Z`;
            return (
              <g key={b.label} onMouseEnter={() => setHover(i)}>
                <rect x={pad.l + i * slot} y={pad.t} width={slot} height={H - pad.t - pad.b} fill="transparent" />
                {d && <path d={d} className={hover === i ? "pv-chart-bar is-hover" : "pv-chart-bar"} />}
                {i === peak && b.value > 0 && (
                  <text x={x + bw / 2} y={y(b.value) - 6} textAnchor="middle" className="pv-chart-label">
                    {fmt(b.value)}
                  </text>
                )}
                {i % every === 0 && (
                  <text x={x + bw / 2} y={H - pad.b + 16} textAnchor="middle" className="pv-chart-axis">
                    {b.label}
                  </text>
                )}
              </g>
            );
          })}
          <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} className="pv-chart-base" />
        </svg>
        {hover != null && bars[hover] && (
          <div className="pv-chart-tip" style={{ left: `${((pad.l + (hover + 0.5) * slot) / W) * 100}%` }} aria-hidden="true">
            <strong>{bars[hover].label}</strong>
            <span>
              {fmt(bars[hover].value)} {unit}
            </span>
          </div>
        )}
      </div>
      <div className="pv-actions">
        <button type="button" className="pv-btn" onClick={onHear} disabled={bars.length < 2 || bars.every((b) => b.value === 0)}>
          Hear this chart
        </button>
      </div>
      <details>
        <summary>Show as a table</summary>
        <table className="pv-table">
          <thead>
            <tr>
              <th scope="col">{id === "activity" ? "Day" : "Subject"}</th>
              <th scope="col">{unit[0]!.toUpperCase() + unit.slice(1)}</th>
            </tr>
          </thead>
          <tbody>
            {bars.map((b) => (
              <tr key={b.label}>
                <th scope="row">{b.label}</th>
                <td>{fmt(b.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

export default function ImpactClient() {
  const router = useRouter();
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void fetch("/api/impact")
      .then((r) => (r.ok ? (r.json() as Promise<Stats>) : Promise.reject(new Error(String(r.status)))))
      .then(setStats)
      .catch(() => setError("The impact numbers could not be loaded. Please try again in a minute."));
  }, []);

  function hear(id: string, title: string, bars: Bar[], unit: string) {
    if (bars.length < 2 || bars.every((b) => b.value === 0)) return;
    const doc = docFromBarChart({ id: `impact-${id}`, title, categories: bars.map((b) => b.label), values: bars.map((b) => b.value), unit: ` ${unit}` });
    sessionStorage.setItem(LOCAL_DOC_KEY, JSON.stringify(doc));
    router.push("/reference/explore?local=1");
  }

  if (error) {
    return (
      <main id="main">
        <h1>Impact</h1>
        <p role="alert">{error}</p>
      </main>
    );
  }
  if (!stats) {
    return (
      <main id="main">
        <h1>Impact</h1>
        <p role="status">Loading the numbers.</p>
      </main>
    );
  }

  const { challenge: c, diagrams: d, teaching: t, audio: a, touchCopies: tc, cost } = stats;
  const touchTotal = tc.pdf + tc.svg + tc.stl;
  const activity = stats.activity.map((x) => ({ label: dayLabel(x.day), value: x.count }));
  const activityTotal = activity.reduce((s, b) => s + b.value, 0);
  const busiest = activity.reduce((best, b) => (b.value > best.value ? b : best), activity[0] ?? { label: "", value: 0 });
  const subjects = d.bySubject.map((s) => ({ label: s.subject, value: s.count }));

  return (
    <main id="main">
      <h1>Impact</h1>
      <p>
        What Unseen has done so far, counted live from the app. Only totals are shown: no names and nothing about any one person. Updated{" "}
        {new Date(stats.generatedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}.
      </p>

      <section aria-labelledby="h-students">
        <h2 id="h-students">Learning by sound</h2>
        <Tiles
          items={[
            { label: "Blindfold Challenge runs", value: fmt(c.runs), note: c.averageScore == null ? undefined : `average score ${c.averageScore} of 100` },
            { label: "Perfect finds", value: fmt(c.perfectRuns), note: c.medianSeconds == null ? undefined : `median time ${c.medianSeconds} seconds` },
            { label: "Guided audio tours played", value: fmt(a.tourPlays), note: `${fmt(a.narratedSteps)} steps narrated by Amazon Polly` },
            { label: "Homework answers", value: fmt(t.submissions), note: t.averageHomeworkScore == null ? undefined : `average score ${t.averageHomeworkScore} of 100` },
          ]}
        />
      </section>

      <section aria-labelledby="h-diagrams">
        <h2 id="h-diagrams">Diagrams made accessible</h2>
        <Tiles
          items={[
            { label: "Textbook photos turned into sound", value: fmt(d.photoConverted), note: `${fmt(d.photoHigh)} high, ${fmt(d.photoMedium)} medium and ${fmt(d.photoLow)} low confidence` },
            { label: "Diagrams in the open library", value: fmt(d.published), note: `${fmt(d.teacherVerified)} checked by a teacher` },
            { label: "Touch copies downloaded", value: fmt(touchTotal), note: `${fmt(tc.pdf)} PDF, ${fmt(tc.svg)} SVG and ${fmt(tc.stl)} 3D print` },
            { label: "AI cost per photo", value: cost.perPhotoMicros == null ? "none yet" : usd(cost.perPhotoMicros), note: "Amazon Bedrock, reading and checking included" },
          ]}
        />
      </section>

      <section aria-labelledby="h-teaching">
        <h2 id="h-teaching">Teachers and classrooms</h2>
        <Tiles
          items={[
            { label: "Teachers", value: fmt(t.teachers), note: `${fmt(t.schools)} ${t.schools === 1 ? "school" : "schools"}` },
            { label: "Homework set", value: fmt(t.assignments) },
            { label: "Live classes", value: fmt(t.liveClasses), note: `${fmt(t.studentsJoined)} student joins` },
            { label: "Found it signals", value: fmt(t.foundIt), note: `${fmt(t.helpRequests)} help requests` },
          ]}
        />
      </section>

      <section aria-labelledby="h-charts">
        <h2 id="h-charts">Charts</h2>
        <BarChart
          id="activity"
          title="Learning activity, last 14 days"
          summary={
            activityTotal
              ? `${fmt(activityTotal)} learning moments in 14 days (challenge runs, homework answers, live class joins and converted photos). The busiest day was ${busiest.label} with ${fmt(busiest.value)}.`
              : "No activity in the last 14 days yet."
          }
          bars={activity}
          unit="learning moments"
          onHear={() => hear("activity", "Learning activity, last 14 days", activity, "learning moments")}
        />
        {subjects.length > 0 && (
          <BarChart
            id="subjects"
            title="Library diagrams by subject"
            summary={`${fmt(d.published)} published diagrams across ${subjects.length} ${subjects.length === 1 ? "subject" : "subjects"}. The largest is ${subjects[0]!.label} with ${fmt(subjects[0]!.value)}.`}
            bars={subjects}
            unit="diagrams"
            onHear={() => hear("subjects", "Library diagrams by subject", subjects, "diagrams")}
          />
        )}
      </section>
    </main>
  );
}
