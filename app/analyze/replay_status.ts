// How long a replay code still works (1.3.7). An uploaded replay stays on the servers 30 days from its upload,
// and a replay only plays on the game version it was recorded in: a new x.y.0 release ends every replay played
// before it, while a fix release (x.y.1) keeps them (Nintendo's update notes say so for each version).
// SplatNet does not give the upload time: the time SPLATS first saw the code stands for it (codes stored before
// 1.3.7 have none, so the match time, the earliest the upload could be).
import type { Patch } from "./patches.ts";

const DAYS_ON_SERVER = 30;
const DAY = 86_400_000;

export type ReplayStatus = {
  /** "ok": still works; "expired": the 30 days are over; "update": a game update ended it. */
  state: "ok" | "expired" | "update";
  /** When it stops (or stopped) working. */
  until: string;
  /** The update that ends it, once SPLATS knows of one after the match. */
  update: string | null;
};

const breaksReplays = (version: string) => /^\d+\.\d+\.0$/.test(version);

export function replayStatus(m: { playedAt: string; replayAt: string | null }, patches: Patch[], now = new Date()): ReplayStatus {
  const played = Date.parse(m.playedAt);
  const end30 = Date.parse(m.replayAt ?? m.playedAt) + DAYS_ON_SERVER * DAY;
  const next = patches
    .filter((p) => breaksReplays(p.version) && Date.parse(`${p.date}T00:00:00Z`) > played)
    .sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
  const patchAt = next ? Date.parse(`${next.date}T00:00:00Z`) : null;
  const byUpdate = patchAt != null && patchAt <= end30;
  const until = byUpdate ? patchAt! : end30;
  return {
    state: now.getTime() < until ? "ok" : byUpdate ? "update" : "expired",
    until: new Date(until).toISOString(),
    update: byUpdate ? next!.version : null,
  };
}

/** The row with its replay status beside it (null without a code). */
export function withReplay<T extends { playedAt: string; replayCode: string | null; replayAt?: string | null }>(
  m: T,
  patches: Patch[],
  now = new Date(),
): T & { replay: ReplayStatus | null } {
  return { ...m, replay: m.replayCode ? replayStatus({ playedAt: m.playedAt, replayAt: m.replayAt ?? null }, patches, now) : null };
}
