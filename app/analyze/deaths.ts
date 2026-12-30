// Match review (1.5): what killed you, death by death, as you tell it while you watch the replay in the game.
// SPLATS never sees the video (a replay code only opens inside the game) and SplatNet gives the number of deaths,
// not their moment: the causes come from you alone, and this file only counts them.
import type { Repo } from "../db/repo.ts";
import type { MatchRow } from "../types.ts";

export const CAUSES = ["place", "duel", "flank", "special", "outnumbered", "rush", "trade", "revenge", "unknown"] as const;
export type Cause = (typeof CAUSES)[number];
export type DeathReviews = Record<string, { c: Cause[]; at: string }>;

/** Reviewed matches before SPLATS says what comes back. */
export const REVIEW_MIN = 10;
/** Among the last matches only: an old one is not worth a review any more. */
const RECENT = 40;
const MAX_REVIEWS = 2000;

export const deathsKey = (acc: string) => `deaths:${acc}`;

export function readDeaths(raw: string | null): DeathReviews {
  try {
    const v = JSON.parse(raw ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

/** The causes sent by the page: known ones only, never more than the match's deaths. */
export function cleanCauses(raw: unknown, deaths: number): Cause[] {
  return Array.isArray(raw) ? raw.filter((x): x is Cause => (CAUSES as readonly string[]).includes(x as string)).slice(0, Math.max(0, deaths)) : [];
}

/** Keeps (or, with no cause, removes) the review of one match; the oldest ones go past MAX_REVIEWS. */
export function saveDeaths(repo: Repo, accountId: string, key: string, causes: Cause[], at: string): void {
  const all = readDeaths(repo.getMeta(deathsKey(accountId)));
  if (causes.length) all[key] = { c: causes, at };
  else delete all[key];
  const kept = Object.entries(all).sort((a, b) => a[1].at.localeCompare(b[1].at)).slice(-MAX_REVIEWS);
  repo.setMeta(deathsKey(accountId), JSON.stringify(Object.fromEntries(kept)));
}

/**
 * What comes back over the reviewed matches of `rows`. `top` only from REVIEW_MIN matches, and only when one cause
 * is alone in front: the wins and losses next to it are counts, never a verdict.
 */
export function deathSummary(rows: MatchRow[], reviews: DeathReviews) {
  const seen = rows.filter((r) => reviews[r.key]?.c.length);
  const causes = CAUSES.map((id) => ({ id, n: 0, win: 0, loss: 0 }));
  let win = 0, loss = 0;
  for (const r of seen) {
    for (const c of reviews[r.key].c) {
      const x = causes.find((k) => k.id === c);
      if (!x) continue;
      x.n++;
      if (r.outcome === "win") {
        x.win++;
        win++;
      } else if (r.outcome === "loss") {
        x.loss++;
        loss++;
      }
    }
  }
  const deaths = causes.reduce((a, c) => a + c.n, 0);
  const known = causes.filter((c) => c.id !== "unknown").sort((a, b) => b.n - a.n);
  const [a, b] = known;
  // "Sure" when the lead is beyond what chance would share between the two first causes.
  const top = seen.length >= REVIEW_MIN && a.n >= 3 && a.n > b.n ? { ...a, sure: (a.n - b.n) / Math.sqrt(a.n + b.n) >= 1.96 } : null;
  return { matches: seen.length, need: Math.max(0, REVIEW_MIN - seen.length), min: REVIEW_MIN, deaths, win, loss, causes: [...known, causes.find((c) => c.id === "unknown")!].filter((c) => c.n), top };
}

/** The recent matches worth a review: the ones already started, then the losses whose recording was read (each death then plays by itself),
 * those with a replay, then the losses. */
export function toReview(rows: MatchRow[], reviews: DeathReviews, read: Pick<Set<string>, "has"> = new Set(), limit = 6): (MatchRow & { reviewed: number })[] {
  const rank = (r: MatchRow) => (reviews[r.key]?.c.length ? 0 : r.outcome === "loss" ? (read.has(r.key) ? 1 : r.replayCode ? 2 : 3) : 4);
  return rows.filter((r) => (r.outcome === "win" || r.outcome === "loss") && (r.deaths ?? 0) > 0)
    .sort((a, b) => b.playedAt.localeCompare(a.playedAt)).slice(0, RECENT)
    .filter((r) => (reviews[r.key]?.c.length ?? 0) < r.deaths!)
    .sort((a, b) => rank(a) - rank(b) || b.playedAt.localeCompare(a.playedAt)).slice(0, limit)
    .map((r) => ({ ...r, reviewed: reviews[r.key]?.c.length ?? 0 }));
}

/** The one thing you want in mind next session, in your words. */
export const cueKey = (acc: string) => `cue:${acc}`;
export const cleanCue = (raw: unknown) => (typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, 120) : "");
