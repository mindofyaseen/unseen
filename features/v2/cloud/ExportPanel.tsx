"use client";

import { toTactileDoc } from "@/core/v2/cloud";
import { glueStencilPdf, slateGuidePdf, swellSvg } from "@/core/v2/exporters/paper";
import { reliefV2 } from "@/core/v2/exporters/relief";
import s from "../lab/v2.module.css";
import type { PanelProps } from "./useCloud";

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** The plan as touch files: the same four exporters as every diagram, made on this device. */
export function ExportPanel({ graph, say }: PanelProps) {
  const run = (label: string, make: () => void) => () => {
    if (!graph.nodes.length) return say("Your plan is empty. Add a part first.");
    try {
      make();
      say(`${label} downloaded.`);
    } catch (e) {
      say(`${label} could not be made: ${e instanceof Error ? e.message : "the plan is not complete"}.`);
    }
  };
  const doc = () => toTactileDoc(graph, "My cloud plan");
  return (
    <section aria-labelledby="cloud-export" className={s.panel}>
      <h2 id="cloud-export">Touch copy of my plan</h2>
      <ul className={s.buttons}>
        <li>
          <button type="button" onClick={run("Swell paper file", () => download("cloud-plan-swell.svg", swellSvg(doc()), "image/svg+xml"))}>Swell paper (SVG)</button>
        </li>
        <li>
          <button type="button" onClick={run("Slate guide", () => download("cloud-plan-slate.pdf", slateGuidePdf(doc()) as BlobPart, "application/pdf"))}>Slate and stylus guide (PDF)</button>
        </li>
        <li>
          <button type="button" onClick={run("Glue stencil", () => download("cloud-plan-stencil.pdf", glueStencilPdf(doc()) as BlobPart, "application/pdf"))}>Glue gun stencil (PDF)</button>
        </li>
        <li>
          <button
            type="button"
            onClick={run("3D print file", () => {
              const r = reliefV2(doc());
              if (!r.check.ok) throw new Error(r.badge);
              download("cloud-plan-relief.stl", r.stl, "model/stl");
            })}
          >
            3D print (STL)
          </button>
        </li>
      </ul>
    </section>
  );
}
