"use client";

import { useState } from "react";
import { Confirm } from "@/components/ui/Confirm";
import { IDLE, type RequestState } from "@/components/ui/Request";

/** One offline copy that can go. */
export interface Removal {
  /** The copy as the question names it. */
  name: string;
  /** What goes with it, and what stays. */
  means: string;
  /** Do it, and say what is true now. */
  remove: () => Promise<string>;
}

/** The question before an offline copy goes. A failure stays in the dialog and keeps the copy. */
export function RemoveCopy({
  asked,
  onKeep,
  onRemoved,
}: {
  asked: Removal | null;
  onKeep: () => void;
  onRemoved: (result: RequestState) => void;
}) {
  const [state, setState] = useState<RequestState>(IDLE);

  async function remove(copy: Removal) {
    setState({ kind: "pending", label: "Removing the offline copy" });
    try {
      const detail = await copy.remove();
      setState(IDLE);
      onRemoved({ kind: "done", label: "Removed", detail });
    } catch {
      setState({
        kind: "error",
        message: "The offline copy could not be removed. Try again.",
      });
    }
  }

  return (
    <Confirm
      open={asked !== null}
      title={asked ? `Remove the offline copy of ${asked.name}?` : ""}
      keepLabel="Keep it"
      confirmLabel="Yes, remove the copy"
      state={state}
      onKeep={() => {
        setState(IDLE);
        onKeep();
      }}
      onConfirm={() => asked && void remove(asked)}
    >
      <p>{asked?.means}</p>
    </Confirm>
  );
}
