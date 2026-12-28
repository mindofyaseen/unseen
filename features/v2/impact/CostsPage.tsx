import { FEATURE_COSTS, OUTPUT_COSTS, studyMetrics, type CostLine } from "@/core/v2/impact/costs";
import s from "../lab/v2.module.css";

function Table({ caption, rows }: { caption: string; rows: readonly CostLine[] }) {
  return (
    <div className={s.scroll} tabIndex={0} role="region" aria-label="Table, scrolls sideways"><table>
      <caption>{caption}</caption>
      <thead><tr><th scope="col">What</th><th scope="col">Cost</th><th scope="col">Source</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.what}><th scope="row">{r.what}</th><td>{r.cost}</td><td>{r.source}</td></tr>)}</tbody>
    </table></div>
  );
}

/** Impact and cost transparency (Unseen 2.0, 4.4): what costs money, what is free, and what is not measured yet. */
export function CostsPage() {
  return (
    <main id="main" className={s.page}>
      <h1>What it costs</h1>
      <p>Every number says where it comes from. Prices of other products were read from their sellers on 28 December 2026.</p>
      <section className={s.panel} aria-labelledby="c-run"><h2 id="c-run">Running Unseen</h2><Table caption="Cost of each feature" rows={FEATURE_COSTS} /></section>
      <section className={s.panel} aria-labelledby="c-touch"><h2 id="c-touch">Making diagrams you can touch</h2><Table caption="Touch output, with Unseen and other tools" rows={OUTPUT_COSTS} /></section>
      <section className={s.panel} aria-labelledby="c-study">
        <h2 id="c-study">What is not measured yet</h2>
        <p>No study with blind students has been recorded yet, so these stay pending. The workload recorder collects them with no personal data.</p>
        <ul>{studyMetrics().map((m) => <li key={m.name}>{m.name}: {m.value} ({m.unit})</li>)}</ul>
      </section>
    </main>
  );
}
