"use client";

import Link from "next/link";
import { useState } from "react";
import { friendlyError } from "@/lib/backend";
import { Confirm } from "@/components/ui/Confirm";
import {
  IDLE,
  RequestStatus,
  type RequestState,
} from "@/components/ui/Request";
import { call } from "./api";
import type { Profile, User, useAccount } from "./useAccount";
import s from "@/components/page/paper.module.css";
import t from "./teacher.module.css";

type Account = ReturnType<typeof useAccount>;
const PHRASE = "delete my account";

/**
 * Sign in and Create account as one switch (Motion Guide, "Account": a 120 ms underline, the field set
 * changes at once, new fields after the shared ones). Labels above fields, password manager support,
 * errors beside the form.
 */
export function SignIn({ account }: { account: Account }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [state, setState] = useState<RequestState>(IDLE);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const c = account.client();
    if (!c)
      return setState({
        kind: "error",
        message: "Sign-in is not available on this copy of Unseen.",
      });
    setState({
      kind: "pending",
      label: mode === "in" ? "Signing in" : "Creating your account",
    });
    const result =
      mode === "up"
        ? await c.auth.signUp.email({ email, password, name })
        : await c.auth.signIn.email({ email, password });
    if (result.error)
      return setState({ kind: "error", message: friendlyError(result.error) });
    const { data } = await c.auth.getSession();
    if (data.session?.user) {
      setState(IDLE);
      account.setUser(data.session.user as User);
    } else
      setState({
        kind: "error",
        message: "Check your email to confirm your account, then sign in.",
      });
  }

  return (
    <form
      className={t.form}
      onSubmit={(e) => void submit(e)}
      aria-labelledby="account-h"
    >
      <h2 id="account-h" className={s.h2}>
        {mode === "in" ? "Sign in" : "Create a teacher account"}
      </h2>
      <div className={t.switch} role="group" aria-label="Account">
        <button
          type="button"
          aria-pressed={mode === "in"}
          onClick={() => setMode("in")}
        >
          Sign in
        </button>
        <button
          type="button"
          aria-pressed={mode === "up"}
          onClick={() => setMode("up")}
        >
          Create account
        </button>
      </div>
      <label className={s.field}>
        Email
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoComplete="email"
        />
      </label>
      <label className={s.field}>
        Password
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={8}
          autoComplete={mode === "up" ? "new-password" : "current-password"}
        />
      </label>
      {mode === "up" && (
        <label className={s.field}>
          Your name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={80}
            autoComplete="name"
          />
        </label>
      )}
      <p className={s.row}>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={state.kind === "pending"}
        >
          {mode === "in" ? "Sign in" : "Create account"}
        </button>
      </p>
      <RequestStatus state={state} />
    </form>
  );
}

/** The teacher profile. Saving holds the name still while the tick presses in. */
export function ProfileForm({
  account,
  first,
}: {
  account: Account;
  first: boolean;
}) {
  const [name, setName] = useState(
    account.profile?.display_name ?? account.user?.name ?? "",
  );
  const [school, setSchool] = useState(account.profile?.school ?? "");
  const [state, setState] = useState<RequestState>(IDLE);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const c = account.client();
    if (!c) return;
    setState({ kind: "pending", label: "Saving your profile" });
    const row: Profile = {
      display_name: name.trim(),
      school: school.trim() || null,
    };
    const { error } = account.profile
      ? await c.from("teachers").update(row).eq("user_id", account.user!.id)
      : await c.from("teachers").insert(row);
    if (error)
      return setState({ kind: "error", message: friendlyError(error) });
    account.setProfile(row);
    setState({
      kind: "done",
      label: "Saved",
      detail: "Only you see your name and school.",
    });
  }
  return (
    <form
      className={t.form}
      onSubmit={(e) => void save(e)}
      aria-labelledby="profile-h"
    >
      <h2 id="profile-h" className={first ? s.h2 : s.h3}>
        Teacher profile
      </h2>
      <p className={s.muted}>
        Your name and school are kept with your account and only you see them.
        Students see your diagrams, homework and classes with no name on them.
      </p>
      <label className={s.field}>
        Your name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={80}
          autoComplete="name"
        />
      </label>
      <label className={s.field}>
        School (optional)
        <input
          value={school}
          onChange={(e) => setSchool(e.target.value)}
          maxLength={120}
          autoComplete="organization"
        />
      </label>
      <p className={s.row}>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={state.kind === "pending"}
        >
          Save profile
        </button>
      </p>
      <RequestStatus state={state} />
    </form>
  );
}

/**
 * Account (design plan, "Teacher / account and library"): the profile and Sign out, then Your data
 * apart from everyday actions: Download my data and Delete my account (the exact phrase, Cancel and
 * Confirm deletion), with honest results and a link to Privacy.
 */
export function AccountSection({
  account,
  onDeleted,
}: {
  account: Account;
  onDeleted: () => void;
}) {
  const [download, setDownload] = useState<RequestState>(IDLE);
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const [del, setDel] = useState<RequestState>(IDLE);

  async function downloadData() {
    setDownload({ kind: "pending", label: "Preparing your data" });
    const mine = await call<unknown>("GET", "/api/me");
    if (!mine.ok)
      return setDownload({
        kind: "error",
        message: `Your data could not be prepared. ${mine.error}`,
      });
    const blob = new Blob([JSON.stringify(mine.data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "unseen-my-data.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDownload({
      kind: "done",
      label: "Download started",
      detail: a.download,
    });
  }

  async function deleteAccount() {
    setDel({ kind: "pending", label: "Deleting your account" });
    const gone = await call("DELETE", "/api/me", { confirm: PHRASE });
    if (!gone.ok)
      return setDel({
        kind: "error",
        message: `Your account is still there. ${gone.error}`,
      });
    setAsking(false);
    onDeleted();
  }

  return (
    <div className={t.stack}>
      <p>
        Signed in as{" "}
        <strong>{account.user?.email ?? account.user?.name}</strong>.{" "}
        <button
          type="button"
          className="btn-link"
          onClick={() => void account.signOut()}
        >
          Sign out
        </button>
      </p>
      <ProfileForm account={account} first={false} />
      <section className={t.apart} aria-labelledby="data-h">
        <h3 id="data-h" className={s.h3}>
          Your data
        </h3>
        <p className={s.muted}>
          Everything this account holds, as one file, or deleted for good.{" "}
          <Link href="/privacy">How Unseen uses data</Link>
        </p>
        <p className={s.row}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void downloadData()}
          >
            Download my data
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setTyped("");
              setDel(IDLE);
              setAsking(true);
            }}
          >
            Delete my account
          </button>
        </p>
        <RequestStatus state={download} />
      </section>
      <Confirm
        open={asking}
        title="Delete your account?"
        keepLabel="Cancel"
        confirmLabel="Confirm deletion"
        state={del}
        canConfirm={typed.trim().toLowerCase() === PHRASE}
        unmet={`Type ${PHRASE} to confirm.`}
        onKeep={() => setAsking(false)}
        onConfirm={() => void deleteAccount()}
      >
        <p>
          Your profile, library, homework with every submission, live classes,
          study classes with their students and results, and tests are deleted
          now and for good.
        </p>
        <p>
          Type <code className={t.phrase}>{PHRASE}</code> to confirm.
        </p>
        <label className={s.field}>
          Confirmation
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
      </Confirm>
    </div>
  );
}
