// "À revoir": up to three matches of a session worth a video review (spec §4.2 screen 8).
import type { Session } from "../analyze/sessions.ts";
import type { MatchRow } from "../types.ts";

export type ReviewReason = "close_loss" | "most_deaths" | "ko_suffered";
export type ReviewPick = { key: string; reason: ReviewReason };

export function pickReviews(s: Session, rows: MatchRow[]): ReviewPick[] {
  const inSession = new Set(s.keys);
  const ms = rows.filter((r) => inSession.has(r.key)).sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const picks: ReviewPick[] = [];
  const taken = () => new Set(picks.map((p) => p.key));
  const add = (m: MatchRow | undefined, reason: ReviewReason) => {
    if (m && !taken().has(m.key)) picks.push({ key: m.key, reason });
  };
  const gap = (m: MatchRow) => Math.abs((m.myScore ?? 0) - (m.theirScore ?? 0));
  const losses = ms.filter((m) => m.outcome === "loss" && m.myScore != null && m.theirScore != null);
  add(losses.sort((a, b) => gap(a) - gap(b))[0], "close_loss");
  const byDeaths = ms.filter((m) => m.deaths != null && !taken().has(m.key)).sort((a, b) => (b.deaths ?? 0) - (a.deaths ?? 0));
  add(byDeaths[0], "most_deaths");
  add(ms.find((m) => m.knockout === "loss" && !taken().has(m.key)), "ko_suffered");
  return picks;
}
