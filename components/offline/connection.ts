import { useSyncExternalStore } from "react";

const subscribe = (fn: () => void) => {
  addEventListener("online", fn);
  addEventListener("offline", fn);
  return () => {
    removeEventListener("online", fn);
    removeEventListener("offline", fn);
  };
};

/** Whether the browser has a connection. Null while the server renders, which cannot know. */
export const useOnline = (): boolean | null =>
  useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => null,
  );
