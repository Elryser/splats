// Session report, matches to review and journal, for the API.
import type { App } from "../app.ts";
import type { Localizer } from "../lexicon/localize.ts";
import { buildSessions, type Session } from "../analyze/sessions.ts";
import { winRate } from "../analyze/stats.ts";
import { localizeRow } from "../analyze/localize_payload.ts";
import { withReplay } from "../analyze/replay_status.ts";
import { pickReviews } from "./review.ts";
import type { MatchRow } from "../types.ts";
import { formScores, formStreak, heldStat, luckOrLevel } from "../analyze/form.ts";
import { type GoalEntry, goalProgress, type GoalProgress, goalsAt } from "../analyze/session_goal.ts";
import { put } from "../analyze/group.ts";

/** Form of a session's matches: each match's score, bad luck or level, and the low-form streak at its end. */
export function sessionForm(rows: MatchRow[], s: Session, scores = formScores(rows)) {
  const keys = new Set(s.keys);
  const ms = rows.filter((r) => keys.has(r.key)).sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const luck = luckOrLevel(ms, scores);
  const formLow = formStreak(ms, scores);
  // What still holds: over the low streak, or over the losses when they read as a drop in level.
  const scored = ms.filter((r) => scores.has(r.key));
  const dip = formLow ? scored.slice(-formLow) : luck.verdict === "level" ? scored.filter((r) => r.outcome === "loss") : [];
  return {
    scores: Object.fromEntries(scored.map((r) => [r.key, scores.get(r.key)!])),
    luck,
    formLow,
    held: dip.length ? heldStat(rows, dip) : null,
  };
}

export const goalsKey = (acc: string) => `sessionGoals:${acc}`;

/** The session goals set so far, oldest first. */
export function goalHistory(repo: App["repo"], accountId: string): GoalEntry[] {
  try {
    const v = JSON.parse(repo.getMeta(goalsKey(accountId)) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** How the session does on each goal set before it started (none when there were none). */
export function sessionGoals(repo: App["repo"], accountId: string, s: Session, rows: MatchRow[]): GoalProgress[] {
  const keys = new Set(s.keys);
  const mine = rows.filter((r) => keys.has(r.key));
  return goalsAt(goalHistory(repo, accountId), s.start).map((g) => goalProgress(g, mine));
}

export const FEELS = ["smooth", "normal", "heavy"] as const;

export function sessionsOf(app: App, accountId: string, now = new Date()): { sessions: Session[]; rows: MatchRow[] } {
  const rows = app.repo.allMatches({ accountId });
  return { sessions: buildSessions(rows, app.settings().sessionGapMin, now), rows };
}

export function sessionDetail(app: App, accountId: string, id: string, loc: Localizer) {
  const { sessions, rows } = sessionsOf(app, accountId);
  const s = sessions.find((x) => x.id === id);
  if (!s) return null;
  for (const p of pickReviews(s, rows)) app.repo.upsertReview(accountId, p.key, s.id, p.reason);
  const keys = new Set(s.keys);
  const patches = app.settings().patches;
  const matches = rows.filter((r) => keys.has(r.key)).sort((a, b) => a.playedAt.localeCompare(b.playedAt))
    .map((r) => withReplay(localizeRow(r, loc), patches));
  const byKey = new Map(matches.map((m) => [m.key, m]));
  const journal = new Map(app.repo.journal(accountId).map((j) => [j.target, j]));
  const form = sessionForm(rows, s);
  return {
    session: s,
    luck: form.luck,
    formLow: form.formLow,
    held: form.held,
    goals: sessionGoals(app.repo, accountId, s, rows),
    // Matches of the session with a first splat, and with an objective medal (1.3.7).
    medals: { firstKo: matches.filter((m) => m.medals.firstKo).length, objective: matches.filter((m) => m.medals.objective).length },
    matches: matches.map((m) => ({ ...m, form: form.scores[m.key] ?? null, journal: journal.get(`match:${m.key}`) ?? null })),
    reviews: app.repo.reviewsOf(accountId, s.id).map((r) => ({ ...r, match: byKey.get(r.key) ?? null })),
    journal: journal.get(`session:${s.id}`) ?? null,
  };
}

/** Win % per feeling and per tag; a session entry applies to its matches that have no entry of their own. */
export function journalSummary(app: App, accountId: string) {
  const { sessions, rows } = sessionsOf(app, accountId);
  const entries = app.repo.journal(accountId);
  const per = new Map<string, { feel: string | null; tag: string | null }>();
  for (const e of entries.filter((e) => e.target.startsWith("session:"))) {
    const s = sessions.find((x) => `session:${x.id}` === e.target);
    for (const k of s?.keys ?? []) per.set(k, e);
  }
  for (const e of entries.filter((e) => e.target.startsWith("match:"))) per.set(e.target.slice(6), e);
  const group = (pick: (e: { feel: string | null; tag: string | null }) => string | null) => {
    const m = new Map<string, MatchRow[]>();
    for (const r of rows) {
      const e = per.get(r.key);
      const label = e ? pick(e) : null;
      if (label) put(m, label, r);
    }
    return [...m.entries()].map(([label, ms]) => ({ label, wr: winRate(ms) })).sort((a, b) => b.wr.n - a.wr.n);
  };
  return { feel: group((e) => e.feel), tags: group((e) => e.tag) };
}
