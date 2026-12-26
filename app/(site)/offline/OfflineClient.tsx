"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { spokenTitle } from "@/components/lab/format";
import { PAGES } from "@/components/page/pages";
import { LOCAL_DOC_EVENT, LOCAL_DOC_KEY } from "@/components/lab/localDoc";
import { useOnline } from "@/components/offline/connection";
import { useDevice } from "@/components/offline/device";
import {
  groupOf,
  inventory,
  saveItem,
  wantedPage,
  type Group,
  type Item,
  type ListedLevel,
} from "@/components/offline/inventory";
import { KeepButton } from "@/components/offline/KeepButton";
import { HANDED_OVER, keptDoc } from "@/components/offline/openable";
import { RemoveCopy } from "@/components/offline/RemoveCopy";
import { useWorker, type WorkerState } from "@/components/offline/worker";
import { MathText } from "@/components/ui/MathText";
import { named } from "@/components/ui/named";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import s from "@/components/page/paper.module.css";
import o from "./offline.module.css";

const COPIES: Record<WorkerState, string> = {
  ready:
    "The offline copies are ready: what is listed first opens with no connection.",
  preparing:
    "The offline copies are still being prepared. This list updates by itself.",
  cannot:
    "This browser cannot keep offline copies, so every page needs a connection.",
};

const GROUPS: readonly [Group, string][] = [
  ["ready", "Ready on this device"],
  ["download", "Needs a download"],
  ["online", "Needs a connection"],
];
const never = () => () => {};

/**
 * Offline (Design Plan, "20 Offline"): "What can I use on this device right now?" The connection and the
 * offline copies in words first, then three plain groups in the rows of Learn: the name, one line about it,
 * a status word and one action. Everything is read from the copies themselves, and nothing here moves by
 * itself or fetches a picture.
 */
export function OfflineClient({ levels }: { levels: ListedLevel[] }) {
  const router = useRouter();
  const online = useOnline();
  const worker = useWorker();
  const device = useDevice();
  const search = useSyncExternalStore(
    never,
    () => location.search,
    () => "",
  );
  const wanted = search && wantedPage(location, levels);
  /**
   * The rows the learner acted on: where each one stood, and how its request goes. A row stays there until
   * focus goes to another one, so nothing moves under a finger or a reading voice. A group's own entry says
   * what left it.
   */
  const [acted, setActed] = useState<
    Record<string, { group: Group; state: RequestState }>
  >({});
  const [asked, setAsked] = useState<{ item: Item; group: Group } | null>(null);

  const tell = (id: string, group: Group) => (state: RequestState) =>
    setActed((rows) => ({ ...rows, [id]: { group, state } }));
  const moveOn = (to: string) =>
    setActed((rows) => {
      const stay = Object.entries(rows).filter(
        ([id, { state }]) => id === to || state.kind === "pending",
      );
      return stay.length === Object.keys(rows).length
        ? rows
        : Object.fromEntries(stay);
    });

  function open({ href, tour }: Item) {
    if (tour?.href === HANDED_OVER) {
      sessionStorage.setItem(LOCAL_DOC_KEY, JSON.stringify(keptDoc(tour)));
      window.dispatchEvent(new Event(LOCAL_DOC_EVENT));
    }
    router.push(href);
  }

  function removed(state: RequestState) {
    if (!asked) return;
    const { item, group } = asked;
    // A level stays in the list, so its row says so. A tour is gone with its row.
    const [id, next] = item.level
      ? [item.id, `do-${item.id}`]
      : [group, `${group}-h`];
    // The Remove button is gone too, so focus goes to what is there once the list and the dialog are done.
    flushSync(() => {
      setAsked(null);
      tell(id, group)(state);
    });
    document.getElementById(next)?.focus();
  }

  const row = (item: Item, group: Group) => {
    const state = acted[item.id]?.state ?? IDLE;
    const name = spokenTitle(item.title);
    const opens = item.action === "Open";
    const about = `about-${item.id}`;
    // What a row does can change under the finger that pressed it, so an acted row keeps its button.
    const link = opens && !acted[item.id] && item.tour?.href !== HANDED_OVER;
    const control = {
      id: `do-${item.id}`,
      className: "btn btn-secondary",
      // Tours can share a title: the line about each one tells them apart.
      "aria-describedby": item.tour && about,
    };
    return (
      <li
        key={item.id}
        className={`${s.rowItem} ${link ? s.whole : ""}`.trim()}
        onFocus={() => moveOn(item.id)}
      >
        <div>
          <p className={s.rowTitle}>
            <MathText text={item.title} />
          </p>
          <p id={about} className={s.rowMeta} hidden={state !== IDLE}>
            {item.detail}
          </p>
          {group !== "online" && <RequestStatus state={state} />}
        </div>
        <p className={s.testStatus}>{item.status}</p>
        {link ? (
          <Link {...control} href={item.href} {...named("Open", name)} />
        ) : (
          item.action && (
            <KeepButton
              {...control}
              busy={state.kind === "pending"}
              needsInternet={!opens}
              onPress={() =>
                opens ? open(item) : void saveItem(item, tell(item.id, group))
              }
              {...named(
                state.kind === "pending" ? "Saving" : item.action,
                name,
              )}
            />
          )
        )}
        {item.removal && state.kind !== "pending" && (
          <button
            type="button"
            className={`btn-link ${o.remove}`}
            aria-describedby={control["aria-describedby"]}
            onClick={() => setAsked({ item, group })}
            {...named("Remove offline copy", name)}
          />
        )}
      </li>
    );
  };

  const items = device && worker && inventory(levels, device, worker);
  return (
    <main id="main" className={s.main}>
      <h1 className={s.title}>{PAGES.offline.title}</h1>
      <div className={o.state} data-online={online || undefined} role="status">
        {wanted && online === false && (
          <p>
            <MathText text={wanted.title ?? "The page you asked for"} /> needs a
            connection, so this page opened instead.
          </p>
        )}
        {wanted && online && (
          <p>
            <Link href={wanted.href}>
              Open <MathText text={wanted.title ?? "the page you asked for"} />
            </Link>
          </p>
        )}
        {online !== null && worker && (
          <p>
            {online ? "You are online." : "You are offline."} {COPIES[worker]}
          </p>
        )}
      </div>
      {!items ? (
        <p className={s.muted}>Checking this device.</p>
      ) : (
        GROUPS.map(([group, title]) => {
          const rows = items.filter(
            (item) => (acted[item.id]?.group ?? groupOf(item.status)) === group,
          );
          if (group === "download" && worker === "cannot") return null;
          return (
            <section
              key={group}
              className={s.section}
              aria-labelledby={`${group}-h`}
            >
              <div>
                <h2 id={`${group}-h`} className={s.h2} tabIndex={-1}>
                  {title}
                </h2>
                <RequestStatus state={acted[group]?.state ?? IDLE} />
              </div>
              {group === "ready" && !rows.some((r) => r.level || r.tour) && (
                <p className={s.muted}>No lessons saved on this device.</p>
              )}
              {group === "download" && !rows.length && (
                <p className={s.muted}>Nothing is waiting for a download.</p>
              )}
              {rows.length > 0 && (
                <ul className={`${s.rows} ${o.list}`}>
                  {rows.map((item) => row(item, group))}
                </ul>
              )}
              {group === "download" && (
                <p className={s.muted}>
                  A guided tour is saved from its diagram, under Guided tour.
                </p>
              )}
              {group === "online" && (
                <p className={s.muted}>
                  An answer you have not sent is never marked as handed in while
                  you are offline.
                </p>
              )}
            </section>
          );
        })
      )}
      <RemoveCopy
        asked={asked?.item.removal ?? null}
        onKeep={() => setAsked(null)}
        onRemoved={removed}
      />
    </main>
  );
}
