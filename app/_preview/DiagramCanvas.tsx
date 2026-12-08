"use client";

import { useEffect, useRef } from "react";
import type { TactileDoc } from "@unseen/tactile-schema";
import { tryCompileExpr } from "@unseen/engine";

/**
 * Temporary preview UI: a flat 2D drawing of any Tactile document for sighted teachers and helpers.
 * It is decoration only. Every fact it shows is also spoken by the engine, so no task depends on it.
 * The flagship 3D interface replaces this component (see docs/API_HANDOFF.md, "Temporary preview UI").
 */

const COLORS = ["#7cc4ff", "#ffb86b", "#9be38f", "#f78fb3", "#c3a6ff"];

type Props = {
  doc: TactileDoc;
  /** Live parameter values; missing ones fall back to the document defaults. */
  params?: Record<string, number>;
  /** Optional cursor position in diagram units, drawn as a ring. */
  cursor?: [number, number] | null;
  /** Optional path in diagram units, drawn as a dashed line (the Blindfold Reveal trail). */
  trail?: readonly (readonly [number, number])[] | null;
  /** Optional labelled points, drawn as rings with text. */
  marks?: readonly Mark[] | null;
  height?: number;
};

export type Mark = { at: readonly [number, number]; label: string; color?: string };

export default function DiagramCanvas({ doc, params, cursor, trail, marks, height = 320 }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const draw = () => paint(canvas, doc, params ?? {}, cursor ?? null, trail ?? null, marks ?? null);
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [doc, params, cursor, trail, marks]);

  const label = `Visual preview of ${doc.meta.title}. ${doc.narration?.summary ?? ""} Everything shown here is also available by sound.`;
  return <canvas ref={ref} className="pv-canvas" style={{ height }} role="img" aria-label={label} />;
}

function paint(
  canvas: HTMLCanvasElement,
  doc: TactileDoc,
  params: Record<string, number>,
  cursor: [number, number] | null,
  trail: Props["trail"],
  marks: Props["marks"],
) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const pad = 28;
  const { x: ax, y: ay } = doc.space;
  const sx = (x: number) => pad + ((x - ax.min) / (ax.max - ax.min)) * (w - 2 * pad);
  const sy = (y: number) => h - pad - ((y - ay.min) / (ay.max - ay.min)) * (h - 2 * pad);
  const isCircuit = doc.elements.some((e) => e.type === "edge" && e.component);

  ctx.fillStyle = "#0f141d";
  ctx.fillRect(0, 0, w, h);

  // Grid and axes (skipped for circuits, where coordinates are only layout).
  if (!isCircuit) {
    const step = doc.space.grid?.major ?? niceStep(ax.max - ax.min);
    const stepY = doc.space.grid?.major ?? niceStep(ay.max - ay.min);
    ctx.strokeStyle = "#1f2a3a";
    ctx.lineWidth = 1;
    for (let x = Math.ceil(ax.min / step) * step; x <= ax.max; x += step) line(ctx, sx(x), pad, sx(x), h - pad);
    for (let y = Math.ceil(ay.min / stepY) * stepY; y <= ay.max; y += stepY) line(ctx, pad, sy(y), w - pad, sy(y));
    ctx.strokeStyle = "#5b6b84";
    ctx.lineWidth = 1.5;
    if (ay.min <= 0 && ay.max >= 0) line(ctx, pad, sy(0), w - pad, sy(0));
    if (ax.min <= 0 && ax.max >= 0) line(ctx, sx(0), pad, sx(0), h - pad);
    ctx.fillStyle = "#8a98ad";
    ctx.font = "12px system-ui, sans-serif";
    if (ax.label) ctx.fillText(ax.label, w - pad - ctx.measureText(ax.label).width, h - 8);
    if (ay.label) ctx.fillText(ay.label, 6, pad - 10);
  }

  const scope: Record<string, number> = Object.fromEntries(doc.params.map((p) => [p.id, params[p.id] ?? p.value]));
  const nodes = new Map<string, [number, number]>();
  for (const el of doc.elements) if (el.type === "node") nodes.set(el.id, el.at);

  let colorIndex = 0;
  for (const el of doc.elements) {
    const color = COLORS[colorIndex % COLORS.length]!;
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    switch (el.type) {
      case "function": {
        colorIndex++;
        const compiled = tryCompileExpr(el.expr);
        if (!compiled.ok) break;
        const [d0, d1] = el.domain ?? [ax.min, ax.max];
        ctx.save();
        ctx.beginPath();
        ctx.rect(pad, pad, w - 2 * pad, h - 2 * pad);
        ctx.clip();
        ctx.beginPath();
        let pen = false;
        const n = 400;
        for (let i = 0; i <= n; i++) {
          const x = d0 + ((d1 - d0) * i) / n;
          const y = compiled.fn({ ...scope, x });
          if (!Number.isFinite(y) || y < ay.min - (ay.max - ay.min) || y > ay.max + (ay.max - ay.min)) {
            pen = false;
            continue;
          }
          if (pen) ctx.lineTo(sx(x), sy(y));
          else ctx.moveTo(sx(x), sy(y));
          pen = true;
        }
        ctx.stroke();
        ctx.restore();
        break;
      }
      case "curve":
      case "polygon":
      case "region": {
        colorIndex++;
        ctx.beginPath();
        el.points.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
        if (el.type !== "curve" || el.closed) ctx.closePath();
        if (el.type === "region") {
          ctx.globalAlpha = 0.25;
          ctx.fill();
          ctx.globalAlpha = 1;
        }
        ctx.stroke();
        break;
      }
      case "segment": {
        colorIndex++;
        line(ctx, sx(el.from[0]), sy(el.from[1]), sx(el.to[0]), sy(el.to[1]));
        if (el.arrow) arrowHead(ctx, sx(el.from[0]), sy(el.from[1]), sx(el.to[0]), sy(el.to[1]));
        break;
      }
      case "edge": {
        const a = nodes.get(el.from);
        const b = nodes.get(el.to);
        if (!a || !b) break;
        const x1 = sx(a[0]), y1 = sy(a[1]), x2 = sx(b[0]), y2 = sy(b[1]);
        ctx.strokeStyle = "#c9d4e5";
        line(ctx, x1, y1, x2, y2);
        if (el.directed) arrowHead(ctx, x1, y1, x2, y2);
        const tag = [el.component && el.component !== "wire" ? el.component : "", el.value ?? ""].filter(Boolean).join(" ");
        if (tag || el.label) {
          const text = tag || el.label!;
          const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
          ctx.font = "12px system-ui, sans-serif";
          const tw = ctx.measureText(text).width + 10;
          ctx.fillStyle = "#1a2433";
          ctx.strokeStyle = "#ffb86b";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(mx - tw / 2, my - 11, tw, 22, 5);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#ffe2bf";
          ctx.fillText(text, mx - tw / 2 + 5, my + 4);
        }
        break;
      }
      case "node": {
        ctx.fillStyle = "#e9eef6";
        dot(ctx, sx(el.at[0]), sy(el.at[1]), 4.5);
        if (el.label) {
          ctx.font = "12px system-ui, sans-serif";
          ctx.fillText(el.label, sx(el.at[0]) + 7, sy(el.at[1]) - 7);
        }
        break;
      }
      case "point": {
        ctx.fillStyle = "#ffd166";
        dot(ctx, sx(el.at[0]), sy(el.at[1]), 5);
        if (el.label) {
          ctx.font = "12px system-ui, sans-serif";
          ctx.fillText(el.label, sx(el.at[0]) + 8, sy(el.at[1]) - 8);
        }
        break;
      }
      case "label": {
        ctx.fillStyle = "#dfe6f1";
        ctx.font = "13px system-ui, sans-serif";
        ctx.fillText(el.text, sx(el.at[0]), sy(el.at[1]));
        break;
      }
    }
  }

  // Landmarks: small gold diamonds, the same points the engine announces with a sound.
  if (!isCircuit) {
    ctx.fillStyle = "#ffd166";
    for (const lm of doc.landmarks) {
      const x = sx(lm.at[0]), y = sy(lm.at[1]);
      ctx.beginPath();
      ctx.moveTo(x, y - 6);
      ctx.lineTo(x + 6, y);
      ctx.lineTo(x, y + 6);
      ctx.lineTo(x - 6, y);
      ctx.closePath();
      ctx.fill();
    }
  }

  const finite = (p: readonly [number, number]) => Number.isFinite(p[0]) && Number.isFinite(p[1]);
  if (trail && trail.length > 1) {
    ctx.strokeStyle = "#f78fb3";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    let pen = false;
    for (const p of trail) {
      if (!finite(p)) {
        pen = false;
        continue;
      }
      if (pen) ctx.lineTo(sx(p[0]), sy(p[1]));
      else ctx.moveTo(sx(p[0]), sy(p[1]));
      pen = true;
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  for (const m of marks ?? []) {
    if (!finite(m.at)) continue;
    const x = sx(m.at[0]), y = sy(m.at[1]);
    ctx.strokeStyle = m.color ?? "#ffffff";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = "bold 13px system-ui, sans-serif";
    const tw = ctx.measureText(m.label).width;
    const tx = Math.min(Math.max(4, x + 14), w - tw - 4);
    const ty = Math.max(16, y - 14);
    ctx.fillStyle = "rgba(15,20,29,0.85)";
    ctx.fillRect(tx - 3, ty - 13, tw + 6, 18);
    ctx.fillStyle = m.color ?? "#ffffff";
    ctx.fillText(m.label, tx, ty);
  }

  if (cursor) {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx(cursor[0]), sy(cursor[1]), 9, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function line(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function arrowHead(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - 10 * Math.cos(a - 0.4), y2 - 10 * Math.sin(a - 0.4));
  ctx.lineTo(x2 - 10 * Math.cos(a + 0.4), y2 - 10 * Math.sin(a + 0.4));
  ctx.closePath();
  ctx.fill();
}

function niceStep(range: number): number {
  const raw = range / 10;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * mag;
}
