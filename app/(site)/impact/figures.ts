import type { Series } from "@/components/impact/chart";
import type { ImpactStats } from "@/server/impact";

/** The part of `/api/impact` this page shows. */
export interface Stats {
  since: ImpactStats["since"];
  challenge: Pick<ImpactStats["challenge"], "runs">;
  diagrams: Omit<ImpactStats["diagrams"], "teacherVerified">;
  teaching: Pick<ImpactStats["teaching"], "submissions" | "liveClasses">;
  audio: Pick<ImpactStats["audio"], "tourPlays">;
  touchCopies: ImpactStats["touchCopies"];
  /** A day without a count is missing, which is not the same as zero. */
  activity: { day: string; count: number | null }[];
}

const day = (iso: string, more?: Intl.DateTimeFormatOptions) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    ...more,
  });

/** Every figure is one of two kinds: what happened since the first day, or what there is now. */
const soFar = ({ since }: Stats) =>
  since ? `Since ${day(since, { year: "numeric" })}` : "So far";
const NOW = "In the Library now";

export interface Total {
  label: string;
  value: number;
  period: string;
  meaning: string;
}

/** Every published diagram has a teacher's check (`published_needs_teacher`), so the two are one total. */
export const totals = (stats: Stats): Total[] => [
  {
    label: "Photos converted",
    value: stats.diagrams.photoConverted,
    period: soFar(stats),
    meaning: "Pictures of graphs turned into diagrams you can hear.",
  },
  {
    label: "Diagrams published",
    value: stats.diagrams.published,
    period: NOW,
    meaning: "A teacher checked each one before it was published.",
  },
  {
    label: "Homework handed in",
    value: stats.teaching.submissions,
    period: soFar(stats),
    meaning: "Answers students sent to their teacher.",
  },
  {
    label: "Live classes",
    value: stats.teaching.liveClasses,
    period: soFar(stats),
    meaning: "Lessons a teacher started for a whole class.",
  },
  {
    label: "Listening game rounds",
    value: stats.challenge.runs,
    period: soFar(stats),
    meaning: "Rounds played, counted with no name.",
  },
  {
    label: "Narrations requested",
    value: stats.audio.tourPlays,
    period: soFar(stats),
    meaning:
      "Guided tours, voice samples and pages asked for in a natural voice.",
  },
];

export interface ImpactChart {
  id: string;
  question: string;
  period: string;
  /** What one unit of the chart is. */
  note: string;
  /** The heading of the first column. */
  column: string;
  series: Series;
}

export function charts(stats: Stats): ImpactChart[] {
  const days = stats.activity.map((d) => ({
    label: day(d.day),
    value: d.count,
  }));
  return [
    {
      id: "days",
      question: "How much happened each day?",
      period: days.length
        ? `${days[0]!.label} to ${days.at(-1)!.label}, days in UTC`
        : "Days in UTC",
      note: "An event is a round of the Listening game, a homework answer handed in, a photo converted or a student joining a live class.",
      column: "Day (UTC)",
      series: {
        kind: "days",
        name: "Events each day",
        unit: ["event", "events"],
        group: ["day", "days"],
        none: `No events were recorded in these ${days.length} days.`,
        points: days,
      },
    },
    {
      id: "subjects",
      question: "Which subjects are the published diagrams about?",
      period: NOW,
      note: "Each diagram counts once, under its own subject.",
      column: "Subject",
      series: {
        kind: "categories",
        name: "Diagrams by subject",
        unit: ["diagram", "diagrams"],
        group: ["subject", "subjects"],
        none: "No diagram is published yet.",
        points: stats.diagrams.bySubject.map((x) => ({
          label: x.subject,
          value: x.count,
        })),
      },
    },
    {
      id: "photos",
      question: "How sure were the photo conversions?",
      period: soFar(stats),
      note: "High: every check agreed. Medium: mostly right. Low: probably wrong somewhere, so a teacher must review it.",
      column: "Confidence",
      series: {
        kind: "categories",
        name: "Photos by confidence",
        unit: ["photo", "photos"],
        group: ["confidence level", "confidence levels"],
        none: "No photo has been converted yet.",
        points: [
          { label: "High", value: stats.diagrams.photoHigh },
          { label: "Medium", value: stats.diagrams.photoMedium },
          { label: "Low", value: stats.diagrams.photoLow },
        ],
      },
    },
    {
      id: "copies",
      question: "Which touch copies were downloaded?",
      period: soFar(stats),
      note: "Each file downloaded counts once.",
      column: "Format",
      series: {
        kind: "categories",
        name: "Downloads by format",
        unit: ["download", "downloads"],
        group: ["format", "formats"],
        none: "No touch copy has been downloaded yet.",
        points: [
          { label: "PDF", value: stats.touchCopies.pdf },
          { label: "SVG", value: stats.touchCopies.svg },
          { label: "3D print (STL)", value: stats.touchCopies.stl },
        ],
      },
    },
  ];
}
