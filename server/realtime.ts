import "server-only";
import { Sha256 } from "@aws-crypto/sha256-js";
import { defaultProvider } from "@aws-sdk/credential-provider-node";
import { SignatureV4 } from "@smithy/signature-v4";
import type { ClassEvent, EventsConnection, TeacherChannelEvent } from "@/lib/classroomProtocol";
import { region } from "./aws";
import { describe } from "./errors";
import { logLine } from "./log";

/**
 * AppSync Events publisher for the Live Classroom (ADR-002, WA-1).
 * Only the server publishes, over HTTPS, signed with the environment role (SigV4, service "appsync").
 * Browsers subscribe with the public API key; the namespace onSubscribe handler is the channel lock.
 */

/** Students listen on the class's channel, its teacher on another one. Both names are random. */
const channelPath = (channel: string) => `/class/${channel}`;

/** What a browser needs to listen to one channel. Null when realtime is not configured: clients then poll. */
export function connectionFor(channel: string): EventsConnection | null {
  const httpDomain = process.env.UNSEEN_EVENTS_HTTP;
  const realtimeDomain = process.env.UNSEEN_EVENTS_REALTIME;
  const apiKey = process.env.UNSEEN_EVENTS_API_KEY;
  if (!httpDomain || !realtimeDomain || !apiKey) return null;
  return { httpDomain, realtimeDomain, apiKey, channel: channelPath(channel) };
}

let signer: SignatureV4 | undefined;

/** One try. Null when it worked, otherwise what went wrong and whether another try can help. */
async function send(domain: string, body: string, lap: (name: string) => void): Promise<{ again: boolean; status?: number; error?: string } | null> {
  signer ??= new SignatureV4({ service: "appsync", region: region(), credentials: defaultProvider(), sha256: Sha256 });
  try {
    const signed = await signer.sign({ method: "POST", protocol: "https:", hostname: domain, path: "/event", headers: { host: domain, "content-type": "application/json" }, body });
    lap("sign");
    const res = await fetch(`https://${domain}/event`, { method: "POST", headers: signed.headers as Record<string, string>, body, signal: AbortSignal.timeout(2_000) });
    if (res.ok) return null;
    return { again: res.status === 429 || res.status >= 500, status: res.status, error: (await res.text()).slice(0, 300) };
  } catch (error) {
    return { again: true, ...describe(error) };
  }
}

/**
 * Publishes one event to one channel, with a second try when the first one failed: a class that listens
 * does not ask by itself, so it would miss the change until the next one. An event that arrives twice
 * does no harm, because events carry a version or an id. Never throws: the state in Postgres is the
 * truth, and clients read it when they connect.
 */
export async function publish(channel: string, event: ClassEvent | TeacherChannelEvent, lap: (name: string) => void = () => {}): Promise<void> {
  const to = connectionFor(channel);
  if (!to) return;
  const body = JSON.stringify({ channel: to.channel, events: [JSON.stringify(event)] });
  let failed = await send(to.httpDomain, body, lap);
  if (failed?.again) failed = await send(to.httpDomain, body, lap);
  lap("publish");
  if (failed) console.error(logLine({ msg: "class event lost", type: event.type, status: failed.status, error: failed.error }));
}
