"use client";

import { printMath } from "@/components/lab/format";
import { PRESET_CATEGORIES, PRESETS, type DiagramRow } from "./library";
import s from "@/components/page/paper.module.css";

/** Choose a diagram: your own library first, then the examples by category. */
export function DiagramPicker({
  id,
  value,
  onChange,
  library,
  label = "Diagram",
}: {
  id: string;
  value: string;
  onChange: (key: string) => void;
  library: readonly DiagramRow[] | null;
  label?: string;
}) {
  return (
    <label className={s.field}>
      {label}
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {library && library.length > 0 && (
          <optgroup label="My library">
            {library.map((d) => (
              <option key={d.id} value={`lib:${d.id}`}>
                {printMath(d.title)}
              </option>
            ))}
          </optgroup>
        )}
        {PRESET_CATEGORIES.map((c) => (
          <optgroup key={c.id} label={c.title}>
            {PRESETS.filter((p) => p.category === c.id).map((p) => (
              <option key={p.doc.id} value={`preset:${p.doc.id}`}>
                {printMath(p.doc.meta.title)}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
