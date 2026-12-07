import type { EventsConnection } from "./classroomProtocol";

/**
 * Browser subscription to one AppSync Events channel with a polling fallback (F10, ADR-002).
 *
 * - Connects to wss://<realtime>/event/realtime with the public API key, subscribes and hands every
 *   event to onEvent.
 * - Whenever the socket is not live it calls poll() every 2 seconds and keeps retrying the socket
 *   with backoff (1 s doubling to 30 s). On every (re)subscribe it polls once to catch up.
 * - No connection at all (realtime not configured) means polling only.
 */

export type LiveStatus = "connecting" | "live" | "polling" | "closed";

export interface LiveChannelOptions<E> {
  connection: EventsConnection | null;
  onEvent: (event: E) => void;
  onStatus?: (status: LiveStatus) => void;
  /** Fetch the current state from the server. Errors are swallowed and retried. */
  poll: () => Promise<void>;
  pollMs?: number;
}

export class LiveChannel<E> {
  private ws: WebSocket | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdog: ReturnType<typeof setTimeout> | null = null;
  private timeoutMs = 300_000;
  private backoff = 1000;
  private closed = false;
  private status: LiveStatus = "connecting";

  constructor(private readonly opts: LiveChannelOptions<E>) {}

  start() {
    this.closed = false;
    if (!this.opts.connection) {
      this.setStatus("polling");
      this.startPolling();
      return;
    }
    this.connect();
  }

  close() {
    this.closed = true;
    this.stopPolling();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.watchdog) clearTimeout(this.watchdog);
    this.ws?.close();
    this.ws = null;
    this.setStatus("closed");
  }

  private setStatus(s: LiveStatus) {
    if (s === this.status) return;
    this.status = s;
    this.opts.onStatus?.(s);
  }

  private connect() {
    const c = this.opts.connection!;
    const auth = { host: c.httpDomain, "x-api-key": c.apiKey };
    const header = btoa(JSON.stringify(auth)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    this.setStatus(this.status === "polling" ? "polling" : "connecting");
    let ws: WebSocket;
    try {
      ws = new WebSocket(`wss://${c.realtimeDomain}/event/realtime`, ["aws-appsync-event-ws", `header-${header}`]);
    } catch {
      this.fallBack();
      return;
    }
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ type: "connection_init" }));
    ws.onmessage = (m) => {
      let msg: { type?: string; connectionTimeoutMs?: number; event?: string[] | string };
      try {
        msg = JSON.parse(String(m.data));
      } catch {
        return;
      }
      switch (msg.type) {
        case "connection_ack":
          this.timeoutMs = msg.connectionTimeoutMs ?? 300_000;
          this.armWatchdog();
          ws.send(JSON.stringify({ type: "subscribe", id: "s1", channel: c.channel, authorization: auth }));
          break;
        case "ka":
          this.armWatchdog();
          break;
        case "subscribe_success":
          this.backoff = 1000;
          this.stopPolling();
          this.setStatus("live");
          void this.safePoll(); // catch up on anything missed while disconnected
          break;
        case "data": {
          const list = Array.isArray(msg.event) ? msg.event : msg.event ? [msg.event] : [];
          for (const raw of list) {
            try {
              this.opts.onEvent(JSON.parse(raw) as E);
            } catch {
              // ignore a malformed event; the next poll repairs state
            }
          }
          break;
        }
        case "subscribe_error":
        case "connection_error":
        case "error":
          ws.close();
          break;
      }
    };
    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      if (!this.closed) this.fallBack();
    };
    ws.onerror = () => ws.close();
  }

  private armWatchdog() {
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdog = setTimeout(() => this.ws?.close(), this.timeoutMs);
  }

  private fallBack() {
    if (this.closed) return;
    this.setStatus("polling");
    this.startPolling();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.connect(), this.backoff);
    this.backoff = Math.min(this.backoff * 2, 30_000);
  }

  private startPolling() {
    if (this.pollTimer) return;
    void this.safePoll();
    this.pollTimer = setInterval(() => void this.safePoll(), this.opts.pollMs ?? 2000);
  }

  private stopPolling() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  private async safePoll() {
    try {
      await this.opts.poll();
    } catch {
      // try again next tick
    }
  }
}
