/**
 * Impact and cost transparency (Unseen 2.0, item 4.4). Every number here has a source and a date.
 * Prices of other products are retailer prices read on 2026-12-28 (docs/research/VERIFIED_FACTS.md);
 * AWS prices are the estimates in server/aws.ts, which the code uses only as a spending brake.
 * Study results are "pending" until real sessions are recorded.
 */
export interface CostLine {
  what: string;
  cost: string;
  source: string;
}

/** What each Unseen feature costs to run. */
export const FEATURE_COSTS: readonly CostLine[] = [
  { what: "Hear, layers, sonar, sweep, Braille line, chemistry lab", cost: "Free: runs in the browser, no server call", source: "core/v2 and packages/engine run on the device" },
  { what: "3D print file, swell paper, slate guide, glue stencil, teacher kit", cost: "Free to make: built on the device", source: "core/v2/exporters" },
  { what: "Grounded tutor answer", cost: "A fraction of a cent per answer (model list prices, estimated)", source: "server/aws.ts price table, capped by the daily AI budget" },
  { what: "Reading a photo of a graph", cost: "About a cent or less per photo (estimated)", source: "server/aws.ts price table" },
  { what: "Natural voice (Amazon Polly)", cost: "Cached once per sentence; under a daily cap", source: "server/speech.ts" },
  { what: "Whole app, any day", cost: "Never above the daily AI budget: USD 5 unless set otherwise", source: "UNSEEN_AI_DAILY_BUDGET_USD in server/ai/budget.ts" },
];

/** What touch output costs with Unseen and with other tools. */
export const OUTPUT_COSTS: readonly CostLine[] = [
  { what: "Slate and stylus", cost: "Under USD 10", source: "APH and AFB, read 2026-12-28" },
  { what: "Hot glue gun stencil", cost: "A glue gun and card; no special paper", source: "Unseen glue stencil export" },
  { what: "Swell paper", cost: "About USD 1.30 to 1.85 a sheet, plus a heater (PIAF USD 1,749 to 1,799)", source: "Retailers, read 2026-12-28" },
  { what: "Tactile graphics software (TactileView)", cost: "USD 595", source: "APH, read 2026-12-28" },
  { what: "Braille embosser (Juliet 120)", cost: "About USD 5,700 to 6,250", source: "HumanWare store, read 2026-12-28" },
  { what: "Refreshable tactile display (Dot Pad X)", cost: "About USD 6,000", source: "US dealers and RNIB, read 2026-12-28" },
  { what: "APH Monarch", cost: "USD 15,500", source: "APH, read 2026-12-28" },
];

export type StudyMetric = { name: string; value: number | "pending"; unit: string };

/** The study metrics, pending until recorded with the NASA-TLX recorder and the task log. */
export function studyMetrics(recorded: Partial<Record<"sessions" | "meanRawTlx" | "taskSuccess", number>> = {}): StudyMetric[] {
  return [
    { name: "Blind student sessions recorded", value: recorded.sessions ?? "pending", unit: "sessions" },
    { name: "Mean Raw NASA-TLX", value: recorded.meanRawTlx ?? "pending", unit: "0 to 100, lower is easier" },
    { name: "Tasks done right", value: recorded.taskSuccess ?? "pending", unit: "percent" },
  ];
}
