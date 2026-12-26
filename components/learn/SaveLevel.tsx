"use client";

import Link from "next/link";
import { useState } from "react";
import { opening, useDevice, type Device } from "@/components/offline/device";
import { KeepButton } from "@/components/offline/KeepButton";
import {
  estimateBytes,
  levelCopy,
  levelRemoval,
  saveLevel,
} from "@/components/offline/levelOffline";
import { RemoveCopy, type Removal } from "@/components/offline/RemoveCopy";
import { counted, spokenSize } from "@/components/offline/words";
import { useWorker } from "@/components/offline/worker";
import { Icon } from "@/components/ui/Icon";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import s from "@/components/page/paper.module.css";

const NOTHING: Device = { pages: new Map(), tours: [] };

/**
 * Save a whole level for offline (F26, ADR-064), beside its name in Learn: the lesson count and an
 * estimated size before, real progress while saving and the real size after. A partial save says what is
 * left. Offline lists the same levels and does it with the same code. It shows only in a browser that can
 * keep offline copies. Until the device has answered it only keeps its room, so no lesson below it moves.
 */
export function SaveLevel({
  levelTitle,
  topics,
}: {
  levelTitle: string;
  topics: readonly { id: string; title: string }[];
}) {
  const level = { title: levelTitle, topics };
  const device = useDevice();
  const worker = useWorker();
  const [state, setState] = useState<RequestState>(IDLE);
  const [asked, setAsked] = useState<Removal | null>(null);
  if (worker === "cannot") return null;

  const known = device && worker ? opening(device, worker) : null;
  const copy = levelCopy(level, known ?? NOTHING);
  const saved = !copy.missing.length;
  const left =
    counted(copy.lessons - copy.saved, "lesson") + (copy.saved ? " left" : "");
  return (
    <div
      className={s.offline}
      style={known ? undefined : { visibility: "hidden" }}
    >
      <KeepButton
        className="btn-link"
        busy={state.kind === "pending"}
        needsInternet={!saved}
        onPress={() =>
          saved
            ? setAsked(levelRemoval(level))
            : void saveLevel(level, setState)
        }
      >
        {saved ? (
          "Remove the offline copy"
        ) : (
          <>
            <Icon name="download" />
            Save level for offline ({left}, about{" "}
            {spokenSize(estimateBytes(copy))})
          </>
        )}
      </KeepButton>
      <Link href="/offline" className={s.muted}>
        Offline status
      </Link>
      <RequestStatus state={state} />
      <RemoveCopy
        asked={asked}
        onKeep={() => setAsked(null)}
        onRemoved={(result) => {
          setAsked(null);
          setState(result);
        }}
      />
    </div>
  );
}
