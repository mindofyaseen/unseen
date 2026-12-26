"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { brailleGraph, routerToX, type DisplayAction } from "@unseen/braille";
import { Explorer, type Command } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import {
  canUseHid,
  connectBrailleDisplay,
  type BrailleDisplay,
} from "./brailleDisplay";
import { brailleText } from "@/scenes/lab/plot";
import s from "./lab.module.css";

const KEY = "unseen.brailleCells";
const SIZES = [14, 20, 32, 40, 80] as const;

function savedCells(): number {
  try {
    const saved = Number(localStorage.getItem(KEY));
    return (SIZES as readonly number[]).includes(saved) ? saved : 40;
  } catch {
    return 40;
  }
}

interface Props {
  doc: TactileDoc;
  params: Readonly<Record<string, number>>;
  /** The running explorer, or null before Start exploring (the line then shows the curve at its start). */
  explorer: Explorer | null;
  /** The point; the line is redrawn whole when it settles. */
  at: [number, number] | null;
  run: (cmd: Command) => boolean;
}

/**
 * The Braille line (PLAN 5b, ADR-040 and ADR-056): the traced curve as one line of 8-dot cells with
 * a plain text equivalent and the cell count. Not a live region: a Braille reader moves to it and
 * reads the shape with their fingers. A refreshable display can also be connected straight to the
 * page over WebHID; its router keys move the point.
 */
export function BrailleLine({ doc, params, explorer, at, run }: Props) {
  const [saved, setSaved] = useState(40);
  const [display, setDisplay] = useState<BrailleDisplay | null>(null);
  const [status, setStatus] = useState<RequestState>(IDLE);
  const hidOk = useSyncExternalStore(
    () => () => {},
    canUseHid,
    () => false,
  );
  const displayRef = useRef<BrailleDisplay | null>(null);
  const cells = display?.cells ?? saved;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSaved(savedCells());
  }, []);
  useEffect(() => () => void displayRef.current?.close(), []);

  const sample = useMemo(() => {
    void at;
    // Before Start exploring: the curve with the point at its start.
    return (explorer ?? new Explorer(doc, { params })).sampleCurve(cells * 2);
  }, [doc, params, explorer, at, cells]);

  const line = sample
    ? brailleGraph(sample.ys, {
        cells,
        yMin: sample.yMin,
        yMax: sample.yMax,
        cursor: sample.cursor,
      })
    : "";
  const text = sample ? brailleText(sample, cells) : "";

  useEffect(() => {
    if (display && line)
      display.show(line).catch(() =>
        setStatus({
          kind: "error",
          message:
            "The display stopped answering. The line above still shows the curve.",
          fix: { href: "#braille-connect", label: "Connect again" },
        }),
      );
  }, [display, line]);

  function act(a: DisplayAction) {
    if (a.kind === "router") {
      if (sample)
        run({
          type: "moveTo",
          x: routerToX(a.cell, cells, sample.xMin, sample.xMax),
        });
    } else if (a.kind === "pan")
      run({ type: "move", dx: a.dir, scale: "coarse" });
    else if (a.key === "left" || a.key === "right")
      run({ type: "move", dx: a.key === "left" ? -1 : 1 });
    else if (a.key === "up") run({ type: "prevElement" });
    else if (a.key === "down") run({ type: "nextElement" });
    else run({ type: "whereAmI" });
  }
  // Unplugged or switched off: forget the display and say so at once; the line on screen stays.
  function lost() {
    displayRef.current = null;
    setDisplay(null);
    setStatus({
      kind: "error",
      message:
        "The display was disconnected. The line above still shows the curve.",
      fix: { href: "#braille-connect", label: "Connect again" },
    });
  }
  const actRef = useRef(act);
  const lostRef = useRef(lost);
  useEffect(() => {
    actRef.current = act;
    lostRef.current = lost;
  });

  async function connect() {
    setStatus({ kind: "pending", label: "Connecting" });
    try {
      const d = await connectBrailleDisplay(
        (a) => actRef.current(a),
        () => lostRef.current(),
      );
      displayRef.current = d;
      setDisplay(d);
      setStatus({
        kind: "done",
        label: "Connected",
        detail: `${d.name}, ${d.cells} cells. Router keys move the point there; pan keys move far; the joystick moves step by step.`,
      });
    } catch (e) {
      setStatus(
        e instanceof Error && e.name !== "NotFoundError"
          ? { kind: "error", message: e.message }
          : { kind: "empty", reason: "No display was chosen." },
      );
    }
  }
  async function disconnect() {
    await displayRef.current?.close();
    displayRef.current = null;
    setDisplay(null);
    setStatus({
      kind: "done",
      label: "Disconnected",
      detail: "Your screen reader still shows the line.",
    });
  }

  if (!line) return null;
  return (
    <div className={s.toolContent}>
      <p className={s.braille} lang="en-Brai">
        {line}
      </p>
      <p className={s.meaning}>{text}</p>
      <div className={s.row}>
        <label className={s.inline}>
          Cells on my display
          <select
            value={cells}
            disabled={display !== null}
            onChange={(e) => {
              const n = Number(e.target.value);
              setSaved(n);
              try {
                localStorage.setItem(KEY, String(n));
              } catch {
                // Private mode: the size lasts for this page only.
              }
            }}
          >
            {SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {hidOk &&
          (display ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void disconnect()}
            >
              Disconnect {display.name}
            </button>
          ) : (
            <button
              id="braille-connect"
              type="button"
              className="btn btn-secondary"
              onClick={() => void connect()}
              disabled={status.kind === "pending"}
            >
              {status.kind === "pending"
                ? "Connecting"
                : "Connect a Braille display"}
            </button>
          ))}
      </div>
      <RequestStatus state={status} />
    </div>
  );
}
