"use client";

import { useCallback, useEffect, useState } from "react";
import { backend } from "@/lib/backend";

export type User = { id: string; email?: string; name?: string };
export type Profile = { display_name: string; school: string | null };

/** The backend client, or null where sign-in is not set up (a local copy without the backend). */
function client() {
  try {
    return backend();
  } catch {
    return null;
  }
}

/**
 * The signed-in teacher: `user` is undefined while checking, null when signed out; `profile` is
 * undefined while loading, null when the account has no teacher profile yet. `unavailable` is true
 * when sign-in cannot be reached, so the page can say so instead of waiting.
 */
export function useAccount() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [unavailable, setUnavailable] = useState(false);

  const loadProfile = useCallback(async () => {
    const c = client();
    if (!c) return;
    const { data } = await c
      .from("teachers")
      .select("display_name, school")
      .maybeSingle();
    setProfile((data as Profile | null) ?? null);
  }, []);

  useEffect(() => {
    const c = client();
    let live = true;
    const done = (u: User | null, down = false) => {
      if (!live) return;
      setUser(u);
      setUnavailable(down);
    };
    if (!c) {
      void Promise.resolve().then(() => done(null, true));
      return;
    }
    void c.auth
      .getSession()
      .then(({ data }) =>
        done((data.session?.user as User | undefined) ?? null),
      )
      .catch(() => done(null, true));
    return () => {
      live = false;
    };
  }, []);

  // The profile is fetched once the user is known; its state is set when the answer arrives.
  useEffect(() => {
    if (!user) return;
    let live = true;
    void Promise.resolve().then(() => live && void loadProfile());
    return () => {
      live = false;
    };
  }, [user, loadProfile]);

  const signOut = useCallback(async () => {
    await client()
      ?.auth.signOut()
      .catch(() => undefined);
    setUser(null);
    setProfile(undefined);
  }, []);

  return {
    user,
    profile,
    unavailable,
    setUser,
    setProfile,
    loadProfile,
    signOut,
    client,
  };
}
