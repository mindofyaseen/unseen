"use client";

import { forwardRef, useState } from "react";
import type { TactileDoc } from "@unseen/tactile-schema";
import { glueStencilPdf, slateGuidePdf, swellSvg } from "@/core/v2/exporters/paper";
import { reliefV2 } from "@/core/v2/exporters/relief";
import s from "../lab/v2.module.css";

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "diagram";

/**
 * The export menu (Unseen 2.0, key E; items 3.2 to 3.5). Every file is made in the browser from the
 * checked document. The 3D print shows its watertight badge before the download, and refuses to
 * download a file that failed the check.
 */
export const ExportPanel = forwardRef<HTMLHeadingElement, { doc: TactileDoc; params: Readonly<Record<string, number>>; say: (text: string) => void }>(function ExportPanel({ doc, params, say }, ref) {
  const [badge, setBadge] = useState<string | null>(null);
  const name = slug(doc.meta.title);
  const p = { ...params };
  const run = (label: string, make: () => void) => () => {
    try {
      make();
      say(`${label} downloaded.`);
    } catch (e) {
      say(`${label} could not be made: ${e instanceof Error ? e.message : "unknown error"}.`);
    }
  };
  return (
    <section aria-labelledby="v2-export" className={s.panel}>
      <h2 id="v2-export" tabIndex={-1} ref={ref}>
        Export
      </h2>
      <p>Every file is made from the checked diagram on this device. Nothing is uploaded.</p>
      <ul className={s.buttons}>
        <li>
          <button
            type="button"
            onClick={run("3D print file", () => {
              const r = reliefV2(doc, { params: p });
              setBadge(r.badge);
              if (!r.check.ok) throw new Error(r.badge);
              download(`${name}-relief.stl`, r.stl, "model/stl");
            })}
          >
            3D print (STL, raised at several heights)
          </button>
        </li>
        <li>
          <button type="button" onClick={run("Swell paper file", () => download(`${name}-swell.svg`, swellSvg(doc, { params: p }), "image/svg+xml"))}>
            Swell paper (pure black and white SVG)
          </button>
        </li>
        <li>
          <button type="button" onClick={run("Slate and stylus guide", () => download(`${name}-slate-guide.pdf`, slateGuidePdf(doc) as BlobPart, "application/pdf"))}>
            Slate and stylus guide (mirrored PDF)
          </button>
        </li>
        <li>
          <button type="button" onClick={run("Glue gun stencil", () => download(`${name}-glue-stencil.pdf`, glueStencilPdf(doc, { params: p }) as BlobPart, "application/pdf"))}>
            Glue gun stencil (PDF)
          </button>
        </li>
      </ul>
      {badge && (
        <p role="status" className={s.badge}>
          {badge}
        </p>
      )}
    </section>
  );
});
