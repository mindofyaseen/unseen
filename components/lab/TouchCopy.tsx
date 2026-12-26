"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  DEVICE_PRESETS,
  PAPERS,
  keyToBrf,
  layoutTactile,
  pageToSvg,
  pagesToPdf,
  presetBrfSize,
  type MathCode,
  type PaperId,
} from "@unseen/braille";
import {
  PRINTER_PRESETS,
  pageToStl,
  presetHeights,
  slicerConfig,
} from "@unseen/relief";
import type { TactileDoc } from "@unseen/tactile-schema";
import { Icon } from "@/components/ui/Icon";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import s from "./lab.module.css";

const slug = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || "diagram";

/** Hand a file to the browser and count it for the Impact page (the format only, nothing else). */
function download(data: BlobPart, type: string, name: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  const format = name.slice(name.lastIndexOf(".") + 1);
  if (format === "pdf" || format === "svg" || format === "stl")
    void fetch("/api/impact/touch-copies", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ format }),
      keepalive: true,
    }).catch(() => {});
}

/** True when the stage can draw (WebGL, no reduced motion), so the 3D relief view can lift the plate. */
const stageLive = () => document.documentElement.dataset.stage === "live";
const subscribeStage = (cb: () => void) => {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-stage"],
  });
  return () => mo.disconnect();
};

interface Props {
  doc: TactileDoc;
  params: Readonly<Record<string, number>>;
  /** A plain warning to keep beside the export when the verification is incomplete. */
  warning: string | null;
  /** The Lab's 3D relief view. Left out outside the Lab (an Equation result), where there is no plate to lift. */
  relief?: boolean;
  onRelief?: (on: boolean) => void;
}

/**
 * Touch copy (PLAN 5b): everything is made in the browser (ADR-008) from the same page the Lab
 * shows, with the current slider values. Each button names its file; the line under them says
 * "Download started" and the file name once the browser has it. Never "printed".
 */
export function TouchCopy({
  doc,
  params,
  warning,
  relief = false,
  onRelief,
}: Props) {
  const [math, setMath] = useState<MathCode>("nemeth");
  const [paper, setPaper] = useState<PaperId>("letter");
  const [printSize, setPrintSize] = useState<PaperId>("print-small");
  const [printText, setPrintText] = useState(true);
  const [deviceId, setDeviceId] = useState("custom");
  const [printerId, setPrinterId] = useState(PRINTER_PRESETS[0]!.id);
  const [status, setStatus] = useState<RequestState>(IDLE);
  const live = useSyncExternalStore(subscribeStage, stageLive, () => false);
  const device = DEVICE_PRESETS.find((d) => d.id === deviceId) ?? null;
  const printer = PRINTER_PRESETS.find((p) => p.id === printerId)!;
  const values = useMemo(() => ({ ...params }), [params]);
  const sheet = useMemo(
    () => layoutTactile(doc, { paper, math, printText, params: values }),
    [doc, paper, math, printText, values],
  );
  const preview = useMemo(
    () =>
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(pageToSvg(sheet.graphic))}`,
    [sheet],
  );
  const name = slug(doc.meta.title);
  const started = (file: string, detail: string) =>
    setStatus({
      kind: "done",
      label: "Download started",
      detail: `${file}. ${detail}`,
    });

  function chooseDevice(id: string) {
    setDeviceId(id);
    const d = DEVICE_PRESETS.find((x) => x.id === id);
    if (!d) return;
    setPaper(d.paper);
    setPrintText(d.printText);
  }

  return (
    <div className={s.toolContent}>
      <p className={s.meaning}>
        Print this diagram to feel it: raised lines and Braille on swell paper
        or an embosser, or a 3D printed relief. It matches what you hear,
        including the slider values.
      </p>
      {warning && (
        <p className={s.warn}>
          <Icon name="error" />
          {warning}
        </p>
      )}
      <div className={s.copyGrid}>
        <figure className={s.preview}>
          {/* A generated page at real proportions: next/image adds nothing here. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview}
            alt={`Preview of the touch copy of ${doc.meta.title}: raised lines, large dots on the key points and Braille labels.`}
          />
          <figcaption className={s.meaning}>
            Black is raised. Grey print is for sighted helpers and does not
            swell.
          </figcaption>
        </figure>
        <div className={s.copyForm}>
          <label className={s.field}>
            My device
            <select
              value={deviceId}
              onChange={(e) => chooseDevice(e.target.value)}
            >
              <option value="custom">I will choose the paper</option>
              {DEVICE_PRESETS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          {device && <p className={s.meaning}>{device.advice}</p>}
          <label className={s.field}>
            Paper size
            <select
              value={paper}
              onChange={(e) => {
                setPaper(e.target.value as PaperId);
                setDeviceId("custom");
              }}
            >
              <option value="letter">
                {PAPERS.letter.label}, 279 by 216 mm
              </option>
              <option value="a4">{PAPERS.a4.label}, 297 by 210 mm</option>
            </select>
          </label>
          <fieldset className={s.choice}>
            <legend>Math code</legend>
            <label className={s.option}>
              <input
                type="radio"
                name="math"
                checked={math === "nemeth"}
                onChange={() => setMath("nemeth")}
              />
              <span>Nemeth</span>
            </label>
            <label className={s.option}>
              <input
                type="radio"
                name="math"
                checked={math === "ueb"}
                onChange={() => setMath("ueb")}
              />
              <span>UEB technical</span>
            </label>
          </fieldset>
          <label className={s.option}>
            <input
              type="checkbox"
              checked={printText}
              onChange={(e) => setPrintText(e.target.checked)}
            />
            <span>Add grey print for sighted helpers</span>
          </label>
          <div className={s.row}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                const file = `${name}-braille.pdf`;
                download(
                  pagesToPdf(sheet.pages) as BlobPart,
                  "application/pdf",
                  file,
                );
                started(
                  file,
                  `The page layout and ${sheet.pages.length - 1} key page${sheet.pages.length > 2 ? "s" : ""}, ${PAPERS[paper].label}.`,
                );
              }}
            >
              <Icon name="download" />
              PDF page layout
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                const file = `${name}-braille.svg`;
                download(
                  pageToSvg(sheet.graphic, {
                    description: doc.narration?.summary,
                  }),
                  "image/svg+xml",
                  file,
                );
                started(file, "The editable drawing at real size.");
              }}
            >
              <Icon name="download" />
              SVG drawing
            </button>
            {device?.file === "brf" && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const size = presetBrfSize(device.id);
                  const file = `${name}-key.brf`;
                  download(
                    keyToBrf(doc.meta.title, sheet.key, size),
                    "text/plain",
                    file,
                  );
                  started(
                    file,
                    `The Braille key, ${size.cells} cells by ${size.lines} lines.`,
                  );
                }}
              >
                <Icon name="download" />
                BRF Braille file
              </button>
            )}
          </div>
          <label className={s.field}>
            3D print size
            <select
              value={printSize}
              onChange={(e) => setPrintSize(e.target.value as PaperId)}
            >
              <option value="print-small">
                {PAPERS["print-small"].label}, 170 by 130 mm
              </option>
              <option value="print-large">
                {PAPERS["print-large"].label}, 240 by 180 mm
              </option>
            </select>
          </label>
          <label className={s.field}>
            My 3D printer
            <select
              value={printerId}
              onChange={(e) => setPrinterId(e.target.value)}
            >
              {PRINTER_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <p className={s.meaning}>{printer.advice}</p>
          <div className={s.row}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                const result = pageToStl(
                  layoutTactile(doc, {
                    paper: printSize,
                    math,
                    printText: false,
                    params: values,
                  }).graphic,
                  presetHeights(printer),
                );
                const file = `${name}-relief.stl`;
                download(result.bytes, "model/stl", file);
                const [w, h, z] = result.sizeMm;
                started(
                  file,
                  `The raised model for ${printer.label}: ${Math.round(w)} by ${Math.round(h)} mm, ${z.toFixed(1)} mm tall.`,
                );
              }}
            >
              <Icon name="download" />
              STL raised model
            </button>
            {printer.kind === "fdm" && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const file = `unseen-${printer.id}.ini`;
                  download(slicerConfig(printer), "text/plain", file);
                  started(
                    file,
                    "Import it in PrusaSlicer, Orca Slicer or SuperSlicer, then open the STL.",
                  );
                }}
              >
                <Icon name="download" />
                Slicer settings for {printer.label}
              </button>
            )}
          </div>
          <RequestStatus state={status} />
          {onRelief && (
            <p className={s.row}>
              <button
                type="button"
                className="btn btn-secondary"
                aria-pressed={relief}
                disabled={!live && !relief}
                onClick={() => onRelief(!relief)}
              >
                {relief ? "Back to flat" : "3D relief view"}
              </button>
              {!live && (
                <span className={s.meaning}>
                  The 3D relief view needs the animated stage. The preview shows
                  the same page flat.
                </span>
              )}
            </p>
          )}
          <p className={s.meaning}>
            The files hold the raised lines, dots and Braille only. The orange
            point is shown on screen and is not printed.
          </p>
        </div>
      </div>
      <details className={s.details}>
        <summary>Braille key ({sheet.key.length} entries)</summary>
        <dl className={s.key}>
          {sheet.key.map((k) => (
            <div key={k.key + k.print}>
              <dt lang="en-Brai">{k.braille}</dt>
              <dd>{k.print}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}
