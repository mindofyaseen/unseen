"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { filmDoc } from "@/scenes/film/director";

/** The same print the film shows, as a binary STL built in the browser. */
export function DownloadRelief() {
  const [status, setStatus] = useState<"idle" | "preparing" | "started">(
    "idle",
  );

  const download = async () => {
    setStatus("preparing");
    const [{ layoutTactile }, { pageToStl }] = await Promise.all([
      import("@unseen/braille"),
      import("@unseen/relief"),
    ]);
    const stl = pageToStl(
      layoutTactile(filmDoc(), { paper: "print-small", printText: false })
        .graphic,
    );
    const url = URL.createObjectURL(
      new Blob([stl.bytes], { type: "model/stl" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "parabola-relief.stl";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setStatus("started");
    void fetch("/api/impact/touch-copies", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ format: "stl" }),
      keepalive: true,
    }).catch(() => {});
  };

  return (
    <span className="download">
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => void download()}
        disabled={status === "preparing"}
      >
        <Icon name="download" />
        {status === "preparing"
          ? "Preparing the file"
          : "Download the 3D file (STL)"}
      </button>
      {status === "started" && (
        <span className="confirmed small">
          <Icon name="check" />
          Download started
        </span>
      )}
    </span>
  );
}
