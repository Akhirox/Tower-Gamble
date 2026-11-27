import { MAX_QUEUED_ROWS, STATS_ENDPOINT, TELEMETRY_KEYS } from './config';
import type { RunReport } from './runReport';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private mode / storage full: statistics are best effort.
  }
}

function randomId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Anonymous playtest statistics (one row per finished or abandoned run), sent to a Google
 * Apps Script web app that appends them to a spreadsheet. No personal data: a random
 * player id kept in the browser, and game facts only. Players can opt out from the menu.
 */
export class Telemetry {
  readonly playerId: string;
  readonly sessionId = randomId();

  constructor(private readonly endpoint: string = STATS_ENDPOINT) {
    let id = read(TELEMETRY_KEYS.playerId);
    if (!id) {
      id = randomId();
      write(TELEMETRY_KEYS.playerId, id);
    }
    this.playerId = id;
    // Rows that could not be sent last time (offline, page closed…).
    if (this.active) void this.flush();
  }

  /** True when an endpoint is configured (otherwise nothing is ever sent). */
  get configured(): boolean {
    return this.endpoint !== '';
  }

  get optedOut(): boolean {
    return read(TELEMETRY_KEYS.optOut) === '1';
  }

  setOptOut(optOut: boolean): void {
    write(TELEMETRY_KEYS.optOut, optOut ? '1' : null);
    if (optOut) write(TELEMETRY_KEYS.queue, null);
  }

  get active(): boolean {
    return this.configured && !this.optedOut;
  }

  /** Queues a row and tries to send everything waiting. */
  send(row: RunReport): void {
    if (!this.active) return;
    const queue = this.queue();
    queue.push(row);
    this.saveQueue(queue);
    void this.flush();
  }

  /** For the page being closed: fire-and-forget with sendBeacon (survives the unload). */
  sendNow(row: RunReport): void {
    if (!this.active) return;
    const body = JSON.stringify({ rows: [row] });
    const sent =
      typeof navigator.sendBeacon === 'function' && navigator.sendBeacon(this.endpoint, body);
    if (!sent) this.send(row);
  }

  private queue(): RunReport[] {
    try {
      const raw = read(TELEMETRY_KEYS.queue);
      const data: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(data) ? (data as RunReport[]) : [];
    } catch {
      return [];
    }
  }

  private saveQueue(rows: RunReport[]): void {
    const kept = rows.slice(-MAX_QUEUED_ROWS);
    write(TELEMETRY_KEYS.queue, kept.length > 0 ? JSON.stringify(kept) : null);
  }

  private sending = false;

  private async flush(): Promise<void> {
    if (this.sending || !this.active) return;
    const rows = this.queue();
    if (rows.length === 0) return;
    this.sending = true;
    try {
      // text/plain + no-cors: a "simple" request that Apps Script accepts without a CORS
      // preflight. The response is opaque, so a resolved fetch counts as delivered.
      await fetch(this.endpoint, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ rows }),
        keepalive: true,
      });
      // Only drop what was sent (new rows may have been queued meanwhile).
      this.saveQueue(this.queue().slice(rows.length));
    } catch {
      // Offline: the rows stay queued for the next start.
    } finally {
      this.sending = false;
    }
  }
}
