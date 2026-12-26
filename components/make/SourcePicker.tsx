"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import m from "./make.module.css";

export interface Source {
  file: File;
  /** An object URL for the source figure; revoked when replaced or when the page closes. */
  url: string;
}

/** The chosen picture and its object URL, replaced cleanly. */
export function useSource(): [Source | null, (file: File | null) => void] {
  const [source, setSource] = useState<Source | null>(null);
  const current = useRef<Source | null>(null);
  useEffect(
    () => () =>
      void (current.current && URL.revokeObjectURL(current.current.url)),
    [],
  );
  const choose = (file: File | null) => {
    if (current.current) URL.revokeObjectURL(current.current.url);
    current.current = file ? { file, url: URL.createObjectURL(file) } : null;
    setSource(current.current);
  };
  return [source, choose];
}

const ACCEPT = "image/png,image/jpeg,image/webp";

/**
 * Upload photo and Take photo (design plan, "Source"): two plain file choices, one with the camera.
 * A refused camera leaves Upload in place. The tip is shown and can be heard. Once chosen: the file
 * name and Replace.
 */
export function SourcePicker({
  what,
  tip,
  source,
  onChoose,
  disabled,
  say,
}: {
  what: string;
  tip: string;
  source: Source | null;
  onChoose: (f: File | null) => void;
  disabled?: boolean;
  say: (text: string) => void;
}) {
  const upload = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  // The two buttons are the controls; the file inputs stay hidden from everyone and only open the
  // browser's own picker, so a screen reader never meets an unlabelled field.
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (f) onChoose(f);
  };
  return (
    <div className={m.picker}>
      <input
        ref={upload}
        id="source-upload"
        type="file"
        accept={ACCEPT}
        hidden
        onChange={pick}
      />
      <input
        ref={camera}
        type="file"
        accept={ACCEPT}
        capture="environment"
        hidden
        onChange={pick}
      />
      <p className={m.tip}>
        {tip}{" "}
        <button type="button" className="btn-link" onClick={() => say(tip)}>
          <Icon name="sound" />
          Hear the tip
        </button>
      </p>
      {source ? (
        <p className={m.chosen}>
          <span>
            Chosen: <strong className="mono">{source.file.name}</strong>
          </span>
          <button
            id="source-replace"
            type="button"
            className="btn btn-secondary"
            disabled={disabled}
            onClick={() => upload.current?.click()}
          >
            Replace {what}
          </button>
        </p>
      ) : (
        <p className={m.choose}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={disabled}
            onClick={() => upload.current?.click()}
          >
            Upload {what}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={disabled}
            onClick={() => camera.current?.click()}
          >
            Take {what}
          </button>
        </p>
      )}
    </div>
  );
}
