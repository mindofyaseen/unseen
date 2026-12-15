"use client";

import { useMemo, useState } from "react";
import type { TactileDoc } from "@unseen/tactile-schema";
import { DEVICE_PRESETS, PAPERS, keyToBrf, layoutTactile, pageToSvg, pagesToPdf, presetBrfSize, type MathCode, type PaperId } from "@unseen/braille";
import { PRINTER_PRESETS, pageToStl, presetHeights, slicerConfig } from "@unseen/relief";

/**
 * Temporary preview UI: "Make a touch copy" of any diagram (F11 Braille, F12 relief).
 * Everything is generated in the browser (ADR-008): a swell paper or embosser graphic with
 * Nemeth or UEB Braille as SVG or PDF (graphic plus key pages), and a 3D printable STL relief.
 * The flagship interface may restyle this freely; the packages do the work.
 */

type Props = {
  doc: TactileDoc;
  /** Live parameter values, so the copy matches what the student is hearing. */
  params?: Record<string, number>;
};

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || "diagram";

function download(data: BlobPart, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  // Count the download for the Impact Dashboard (format only, nothing about the diagram or the person).
  const format = name.slice(name.lastIndexOf(".") + 1);
  void fetch("/api/impact/touch-copies", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ format }),
    keepalive: true,
  }).catch(() => {});
}

export default function TouchExport({ doc, params }: Props) {
  const [math, setMath] = useState<MathCode>("nemeth");
  const [paper, setPaper] = useState<PaperId>("letter");
  const [printSize, setPrintSize] = useState<PaperId>("print-small");
  const [printText, setPrintText] = useState(true);
  const [status, setStatus] = useState("");
  const [deviceId, setDeviceId] = useState("custom");
  const [printerId, setPrinterId] = useState(PRINTER_PRESETS[0]!.id);
  const device = DEVICE_PRESETS.find((d) => d.id === deviceId) ?? null;
  const printer = PRINTER_PRESETS.find((p) => p.id === printerId)!;

  function chooseDevice(id: string) {
    setDeviceId(id);
    const d = DEVICE_PRESETS.find((x) => x.id === id);
    if (!d) return;
    setPaper(d.paper);
    setPrintText(d.printText);
    setStatus(`${d.label}. ${d.advice}`);
  }

  const sheet = useMemo(() => layoutTactile(doc, { paper, math, printText, params }), [doc, paper, math, printText, params]);
  const preview = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(pageToSvg(sheet.graphic))}`, [sheet]);
  const name = slug(doc.meta.title);

  function pdf() {
    download(pagesToPdf(sheet.pages) as BlobPart, "application/pdf", `${name}-braille.pdf`);
    setStatus(`Downloaded ${name}-braille.pdf: the graphic and ${sheet.pages.length - 1} key page${sheet.pages.length > 2 ? "s" : ""}, ${PAPERS[paper].label}.`);
  }
  function svg() {
    download(pageToSvg(sheet.graphic, { description: doc.narration?.summary }), "image/svg+xml", `${name}-braille.svg`);
    setStatus(`Downloaded ${name}-braille.svg, the graphic at real size.`);
  }
  function brf() {
    if (!device) return;
    const size = presetBrfSize(device.id);
    download(keyToBrf(doc.meta.title, sheet.key, size), "text/plain", `${name}-key.brf`);
    setStatus(`Downloaded ${name}-key.brf: the key in ${size.cells} cells by ${size.lines} lines. ${device.advice}`);
  }
  function stl() {
    const layout = layoutTactile(doc, { paper: printSize, math, printText: false, params });
    const result = pageToStl(layout.graphic, presetHeights(printer));
    download(result.bytes, "model/stl", `${name}-relief.stl`);
    const [w, h, z] = result.sizeMm;
    setStatus(
      `Downloaded ${name}-relief.stl for ${printer.label}: ${Math.round(w)} by ${Math.round(h)} mm, ${z.toFixed(1)} mm tall, ${result.triangles.toLocaleString()} triangles, heights in whole ${printer.layerMm} mm layers. ${printer.advice}`,
    );
  }
  function slicer() {
    download(slicerConfig(printer), "text/plain", `unseen-${printer.id}.ini`);
    setStatus(`Downloaded unseen-${printer.id}.ini. Import it in PrusaSlicer, Orca Slicer or SuperSlicer (File, Import, Import config), then open the STL.`);
  }

  return (
    <section className="pv-export" aria-labelledby="touch-h">
      <h2 id="touch-h">Make a touch copy</h2>
      <p>
        Print this diagram so a student can feel it: Braille and raised lines on swell paper or an embosser, or a 3D printed relief.
        It matches the sound version, including the current slider values.
      </p>

      <div className="pv-export-grid">
        <figure>
          {/* A generated data URL at real proportions: next/image adds nothing here. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt={`Preview of the tactile graphic for ${doc.meta.title}. Raised lines, large dots on the key points and Braille labels.`} />
          <figcaption>Black parts are raised. Grey print is for sighted helpers and does not swell.</figcaption>
        </figure>

        <div>
          <p>
            <label>
              My device{" "}
              <select value={deviceId} onChange={(e) => chooseDevice(e.target.value)}>
                <option value="custom">Choose the paper myself</option>
                {DEVICE_PRESETS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
          </p>
          {device && <p className="pv-caption">{device.advice}</p>}
          <fieldset>
            <legend>Braille for math</legend>
            <label>
              <input type="radio" name="math" checked={math === "nemeth"} onChange={() => setMath("nemeth")} /> Nemeth (US math Braille)
            </label>
            <label>
              <input type="radio" name="math" checked={math === "ueb"} onChange={() => setMath("ueb")} /> UEB technical
            </label>
          </fieldset>

          <p>
            <label>
              Paper{" "}
              <select
                value={paper}
                onChange={(e) => {
                  setPaper(e.target.value as PaperId);
                  setDeviceId("custom");
                }}
              >
                <option value="letter">{PAPERS.letter.label}</option>
                <option value="a4">{PAPERS.a4.label}</option>
              </select>
            </label>
          </p>
          <p>
            <label>
              <input type="checkbox" checked={printText} onChange={(e) => setPrintText(e.target.checked)} /> Add grey print for sighted helpers
            </label>
          </p>
          <div className="pv-actions">
            <button type="button" className="pv-btn pv-btn-primary" onClick={pdf}>
              Download PDF (graphic and key)
            </button>
            <button type="button" className="pv-btn" onClick={svg}>
              Download SVG
            </button>
            {device?.file === "brf" && (
              <button type="button" className="pv-btn" onClick={brf}>
                Download key for a text embosser (BRF)
              </button>
            )}
          </div>

          <p style={{ marginTop: "1.25rem" }}>
            <label>
              3D print size{" "}
              <select value={printSize} onChange={(e) => setPrintSize(e.target.value as PaperId)}>
                <option value="print-small">{PAPERS["print-small"].label}</option>
                <option value="print-large">{PAPERS["print-large"].label}</option>
              </select>
            </label>
          </p>
          <p>
            <label>
              My 3D printer{" "}
              <select value={printerId} onChange={(e) => setPrinterId(e.target.value)}>
                {PRINTER_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          </p>
          <p className="pv-caption">{printer.advice}</p>
          <div className="pv-actions">
            <button type="button" className="pv-btn" onClick={stl}>
              Download 3D print (STL)
            </button>
            {printer.kind === "fdm" && (
              <button type="button" className="pv-btn" onClick={slicer}>
                Download slicer settings
              </button>
            )}
          </div>

          <p role="status" className="pv-caption">
            {status}
          </p>
        </div>
      </div>

      <details>
        <summary>What the key page says ({sheet.key.length} entries)</summary>
        <ul>
          {sheet.key.map((k) => (
            <li key={k.key + k.print}>{k.print}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}
