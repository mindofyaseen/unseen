"use client";

import { pagesToPdf } from "@unseen/braille";
import { planCard, planCardLines } from "@/core/v2/cloud/coach/card";
import s from "../lab/v2.module.css";
import { DisplayLines } from "./DisplayLines";
import type { Studio } from "./useStudio";
import { useStudioVoice } from "./voice";

const slug = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || "cloud-plan";

/** Hand a file to the browser. Nothing leaves the device, so it works offline. */
function download(data: BlobPart, type: string, name: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The plan as a Braille card: a BRF file for an embosser, a PDF of dots and line by line on a connected display. */
export function BrailleCard({ st }: { st: Studio }) {
  const title = st.title.trim() || "My cloud plan";
  const name = `${slug(title)}-card`;

  const brf = () => {
    const card = planCard(st.graph, title);
    download(card.brf, "text/plain", `${name}.brf`);
    st.say(`Download started: ${name}.brf, ${card.lines.length} lines in Braille for an embosser or a Braille display.`);
  };

  const pdf = () => {
    const card = planCard(st.graph, title);
    download(pagesToPdf(card.pages) as BlobPart, "application/pdf", `${name}.pdf`);
    const n = card.pages.length;
    st.say(`Download started: ${name}.pdf, ${n} ${n === 1 ? "page" : "pages"} of dots. Print at 100 percent on swell paper or through a graphics embosser.`);
  };

  const read = () => st.sayLong(planCardLines(st.graph, title).join(". ").replace(/\.\./g, "."));
  useStudioVoice("read_card", read);

  return (
    <section className={s.panel} aria-labelledby="studio-card">
      <h2 id="studio-card">Braille card</h2>
      <p>Take your plan home or to class: every part and every link, in uncontracted UEB.</p>
      <div className={s.row}>
        <button type="button" onClick={brf}>
          Download BRF
        </button>
        <button type="button" onClick={pdf}>
          Download PDF
        </button>
        <button type="button" onClick={read}>
          Read the card
        </button>
      </div>
      <DisplayLines st={st} title={title} />
    </section>
  );
}
