/**
 * One icon family (design plan, "Draw one icon family"): 24 px squares, 2 px round strokes,
 * 18 to 20 px visible shapes. Play is filled; Stop matches its visual weight.
 */
export type IconName =
  | "play"
  | "stop"
  | "pause"
  | "download"
  | "check"
  | "sound"
  | "sun"
  | "moon"
  | "left"
  | "right"
  | "next-point"
  | "prev-point"
  | "next-curve"
  | "where"
  | "mic"
  | "bubble"
  | "sheets"
  | "motion"
  | "keys"
  | "fold"
  | "error";

export function Icon({
  name,
  className = "",
}: {
  name: IconName;
  className?: string;
}) {
  return (
    <svg
      className={`icon icon-${name} ${className}`}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {name === "play" && <path className="fill" d="M7.5 4.8v14.4L19 12z" />}
      {name === "stop" && (
        <rect
          className="fill"
          x="5.5"
          y="5.5"
          width="13"
          height="13"
          rx="1.6"
        />
      )}
      {name === "pause" && (
        <>
          <rect className="fill" x="6" y="5.5" width="4" height="13" rx="1.2" />
          <rect
            className="fill"
            x="14"
            y="5.5"
            width="4"
            height="13"
            rx="1.2"
          />
        </>
      )}
      {name === "download" && (
        <>
          <path className="arrow" d="M12 3.5v11.5m-4.8-4.8L12 15l4.8-4.8" />
          <path d="M4.5 20h15" />
        </>
      )}
      {name === "check" && (
        <>
          <path className="check-short" d="M5 12.5l4.2 4.2" pathLength={1} />
          <path className="check-long" d="M9.2 16.7L19.5 6.5" pathLength={1} />
        </>
      )}
      {name === "sound" && (
        <>
          <path className="fill" d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
          <path d="M15.5 9a4.2 4.2 0 010 6M18 6.5a7.8 7.8 0 010 11" />
        </>
      )}
      {name === "moon" && (
        <path d="M20 14.6A8.4 8.4 0 119.4 4a6.6 6.6 0 0010.6 10.6z" />
      )}
      {name === "sun" && (
        <>
          <circle cx="12" cy="12" r="4.2" />
          <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" />
        </>
      )}
      {name === "left" && <path d="M14.5 6L8.5 12l6 6" />}
      {name === "right" && <path d="M9.5 6l6 6-6 6" />}
      {/* Next point: an arrow to a dot; the gap closes 2 px on hover. */}
      {name === "next-point" && (
        <>
          <path className="shaft" d="M3.5 12h9m-3.5-3.5L12.5 12 9 15.5" />
          <circle className="fill" cx="18.5" cy="12" r="2.6" />
        </>
      )}
      {name === "prev-point" && (
        <>
          <path className="shaft" d="M20.5 12h-9m3.5-3.5L11.5 12l3.5 3.5" />
          <circle className="fill" cx="5.5" cy="12" r="2.6" />
        </>
      )}
      {/* Next curve: two nested arcs. */}
      {name === "next-curve" && (
        <path d="M3.5 17.5c2.5-7 14.5-7 17 0M7 17.5c1.7-3.6 8.3-3.6 10 0" />
      )}
      {/* Where am I: a ring with a centre dot; its 2 px break closes on hover. */}
      {name === "where" && (
        <>
          <circle className="ring" cx="12" cy="12" r="8.5" pathLength={100} />
          <circle className="fill" cx="12" cy="12" r="2.4" />
        </>
      )}
      {name === "mic" && (
        <>
          <rect x="9" y="3.5" width="6" height="11" rx="3" />
          <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" />
        </>
      )}
      {name === "bubble" && (
        <path d="M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6l-4.5 3.5v-3.5h-.5a2 2 0 0 1-2-2z" />
      )}
      {/* Copy embed code: two outlined sheets that align on press. */}
      {name === "sheets" && (
        <>
          <rect
            className="back"
            x="8.5"
            y="3.5"
            width="11"
            height="13"
            rx="1.6"
          />
          <rect x="4.5" y="7.5" width="11" height="13" rx="1.6" />
        </>
      )}
      {/* Motion: the point with the path it has just travelled. */}
      {name === "motion" && (
        <>
          <path d="M3.5 7.5h6M3.5 12h8.5M3.5 16.5h6" />
          <circle className="fill" cx="17.5" cy="12" r="3.2" />
        </>
      )}
      {name === "keys" && (
        <>
          <rect x="3" y="6" width="18" height="12" rx="2" />
          <path d="M7 10h.01M12 10h.01M17 10h.01M8 14h8" />
        </>
      )}
      {name === "fold" && <path d="M6 9.5l6 6 6-6" />}
      {name === "error" && (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5v5.5M12 16.2v.3" />
        </>
      )}
    </svg>
  );
}
