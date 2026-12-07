"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { PRESET_CATEGORIES, presets } from "@unseen/engine";
import DiagramCanvas from "./DiagramCanvas";

/** Temporary preview UI: the seven STEM categories as tabs with a live 2D drawing of each example. */
export default function LandingPreview() {
  const all = useMemo(() => presets(), []);
  const [cat, setCat] = useState(PRESET_CATEGORIES[0]!.id);
  const inCat = all.filter((p) => p.category === cat);
  const [index, setIndex] = useState(0);
  const preset = inCat[Math.min(index, inCat.length - 1)]!;
  const doc = preset.doc;

  return (
    <div className="pv-panel">
      <div className="pv-tabs" role="group" aria-label="STEM category">
        {PRESET_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={c.id === cat}
            onClick={() => {
              setCat(c.id);
              setIndex(0);
            }}
          >
            {c.title}
          </button>
        ))}
      </div>
      <DiagramCanvas doc={doc} height={300} />
      <p className="pv-caption">
        <strong>{doc.meta.title}.</strong> {doc.narration?.summary}
      </p>
      <div className="pv-actions">
        <Link className="pv-btn pv-btn-primary" href={`/reference/explore?preset=${encodeURIComponent(doc.id)}`}>
          Hear this diagram
        </Link>
        {inCat.length > 1 && (
          <button type="button" onClick={() => setIndex((index + 1) % inCat.length)}>
            Next example ({(index % inCat.length) + 1} of {inCat.length})
          </button>
        )}
      </div>
    </div>
  );
}
