import "server-only";
import { Sha256 } from "@aws-crypto/sha256-js";
import { defaultProvider } from "@aws-sdk/credential-provider-node";
import { SignatureV4 } from "@smithy/signature-v4";
import { region } from "./aws";

/**
 * AppSync Events publisher for the Live Classroom (ADR-002, WA-1).
 * Only the server publishes, over HTTPS, signed with the environment role (SigV4, service "appsync").
 * Browsers subscribe with the public API key; the namespace onSubscribe handler is the channel lock.
 */

export const NAMESPACE = "class";
/** AppSync Events accepts at most 5 events per publish request. */
const MAX_BATCH = 5;

export interface EventsConfig {
  httpDomain: string;
  realtimeDomain: string;
  apiKey: string;
}

/** What a browser needs to subscribe. Null when realtime is not configured (clients then poll). */
export function eventsConfig(): EventsConfig | null {
  const httpDomain = process.env.UNSEEN_EVENTS_HTTP;
  const realtimeDomain = process.env.UNSEEN_EVENTS_REALTIME;
  const apiKey = process.env.UNSEEN_EVENTS_API_KEY;
  if (!httpDomain || !realtimeDomain || !apiKey) return null;
  return { httpDomain, realtimeDomain, apiKey };
}

export const channelPath = (channel: string) => `/${NAMESPACE}/${channel}`;

let signer: SignatureV4 | undefined;

/**
 * Publish events to one channel. Best effort: returns false instead of throwing, because the
 * snapshot in Postgres is the source of truth and clients fall back to polling it.
 */
export async function publish(channel: string, events: unknown[], lap: (name: string) => void = () => {}): Promise<boolean> {
  const cfg = eventsConfig();
  if (!cfg || events.length === 0) return false;
  signer ??= new SignatureV4({ service: "appsync", region: region(), credentials: defaultProvider(), sha256: Sha256 });
  let ok = true;
  for (let i = 0; i < events.length; i += MAX_BATCH) {
    const body = JSON.stringify({ channel: channelPath(channel), events: events.slice(i, i + MAX_BATCH).map((e) => JSON.stringify(e)) });
    try {
      const signed = await signer.sign({
        method: "POST",
        protocol: "https:",
        hostname: cfg.httpDomain,
        path: "/event",
        headers: { host: cfg.httpDomain, "content-type": "application/json" },
        body,
      });
      lap("sign");
      const res = await fetch(`https://${cfg.httpDomain}/event`, {
        method: "POST",
        headers: signed.headers as Record<string, string>,
        body,
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) {
        ok = false;
        console.error(JSON.stringify({ msg: "events publish failed", status: res.status, body: (await res.text()).slice(0, 300) }));
      }
    } catch (error) {
      ok = false;
      console.error(JSON.stringify({ msg: "events publish error", error: String(error) }));
    }
  }
  return ok;
}
