"use client";

import { spokenTitle } from "./format";
import type { TactileDoc } from "@unseen/tactile-schema";
import { engineAt } from "@/scenes/lab/plot";
import { LabPlot } from "./LabPlot";

/**
 * The Lab's still figure: the same plot, key points and line patterns as the Lab, with no point and
 * no link to the stage. Every preview outside the Lab uses it (an equation result, a photo
 * reconstruction, a teacher's preview, a surface slice), so a curve looks the same everywhere.
 * Decorative for assistive technology; the page says the same in words.
 */
export function Figure({
  doc,
  params,
  point = null,
  marks,
  className,
}: {
  doc: TactileDoc;
  params?: Readonly<Record<string, number>>;
  point?: [number, number] | null;
  marks?: [number, number][];
  className?: string;
}) {
  const values =
    params ?? Object.fromEntries(doc.params.map((p) => [p.id, p.value]));
  return (
    <div className={className}>
      <LabPlot
        still
        doc={doc}
        params={values}
        point={point}
        landmarks={engineAt(doc, values).landmarks}
        marks={marks ? { marks, numbered: true } : undefined}
        label={`${spokenTitle(doc.meta.title)}, a still picture of the diagram.`}
      />
    </div>
  );
}
