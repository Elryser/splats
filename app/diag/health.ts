// Why the matches no longer come (1.9.3), said to somebody who knows nothing about it: whose fault it is, what SPLATS does by
// itself, what is left to do, and how long before matches are lost. The servers asked are those SPLATS already talks to.
import type { App } from "../app.ts";
import type { Cause } from "../collect/classify.ts";
import { MISSED_GROUPS } from "../collect/sync.ts";
import { redact } from "../log.ts";

export type Checks = { net: boolean; splatnet: boolean; nxapi: boolean };
export type Verdict = "ok" | "network" | "offline" | "nintendo" | "nxapi" | "signed_out" | "refused" | "not_linked" | "membership" | "wait" | "unplayed" | "changed" | "passing";
const DAY = 86_400_000, HOUR = 3600_000, LISTED = 50, OVER = 30, ENOUGH = 2, WAIT_MS = 6000, KEPT_MS = 30_000;

/** What the last sync met, set straight by the servers' own answers; null: they were not asked yet. */
export function verdict(cause: Cause | null, up: Checks | null): Verdict {
  if (!cause) return "ok";
  if (cause === "network") return !up ? "network" : !up.net ? "offline" : !up.splatnet ? "nintendo" : !up.nxapi ? "nxapi" : "passing";
  // Signing in again goes through nxapi: while it is down, it would only fail.
  if (cause === "signed_out" || cause === "refused") return up && !up.nxapi ? "nxapi" : cause;
  return cause === "unknown" ? "changed" : cause;
}

/** Whole days before the busiest list turns over since the last sync; null when nothing can be said. `lists`: the hours of the matches of each. */
export function daysLeft(lists: number[][], lastOk: number | null, now: number): number | null {
  if (lastOk === null) return null;
  const pace = Math.max(0, ...lists.map((l) => l.filter((x) => now - x < OVER * DAY).length / OVER));
  return pace < ENOUGH ? null : Math.max(0, Math.floor(LISTED / pace - (now - lastOk) / DAY));
}

/** A server that answers, whatever it says short of "I am broken", is up. */
async function answers(url: string): Promise<boolean> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(WAIT_MS), headers: { "user-agent": "SPLATS" } });
    await r.body?.cancel();
    return r.status < 500;
  } catch {
    return false;
  }
}
let last: { at: number; up: Checks } | null = null;
export async function askServers(ask = answers, now = Date.now()): Promise<Checks> {
  if (last && now - last.at < KEPT_MS) return last.up;
  const [github, splatnet, nxapi] = await Promise.all(["https://api.github.com/", "https://api.lp1.av5ja.srv.nintendo.net/", "https://nxapi-znca-api.fancy.org.uk/api/znca/config"].map((u) => ask(u)));
  last = { at: now, up: { net: github || splatnet || nxapi, splatnet, nxapi } };
  return last.up;
}

export async function health(app: App, asked: boolean) {
  const id = app.accountId, s = app.sync?.status() ?? null, now = Date.now();
  if (!id || !s) return { verdict: "signed_out" as Verdict, up: null, since: null, lastOk: null, error: null, stored: 0, daysLeft: null, nextTry: null, update: null };
  const o = app.repo.outage(id), broken = s.cause !== null, up = !broken || !asked ? null : app.demo ? { net: s.cause !== "network", splatnet: s.cause !== "network" && s.cause !== "nintendo", nxapi: s.cause !== "network" && s.cause !== "nxapi" } : await askServers();
  // A new version may already know what changed: looked for at once, not in six hours.
  if (broken && asked && !app.demo && app.updater.supported() && now - Date.parse(app.updater.status().checkedAt ?? "1970") > HOUR) await app.updater.check().catch(() => null);
  const u = app.updater.status(), since = new Date(now - OVER * DAY).toISOString();
  return {
    verdict: verdict(s.cause, up), up, since: broken ? o.since : null, lastOk: o.lastOk, error: broken && s.lastError ? redact(s.lastError).slice(0, 300) : null, stored: s.matchesStored,
    daysLeft: broken ? daysLeft(MISSED_GROUPS.map((g) => app.repo.playedSince(id, g.modes, since)), o.lastOk ? Date.parse(o.lastOk) : null, now) : null,
    nextTry: s.nextRunAt, update: u.state === "available" || u.state === "ready" ? u.latest?.version ?? null : null,
  };
}
