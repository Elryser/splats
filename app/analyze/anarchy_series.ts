// Anarchy Series history (1.3.8), rebuilt like the X sets: a Series starts at its first match (1 win or 1 loss)
// and ends at 5 wins or 3 losses. What SplatNet tells on the group is read, never guessed: the points earned
// (entry cost not included), whether it was a promotion series, whether the rank went up and the rank after.
// A Series whose result SplatNet had not yet closed when the match was fetched keeps those values null.
import type { MatchRow } from "../types.ts";

export type AnarchySeries = {
  start: string;
  end: string;
  wins: number;
  losses: number;
  maxWins: number;
  maxLosses: number;
  /** null while in progress. */
  won: boolean | null;
  /** false when its first matches were not stored (before SPLATS, or beyond SplatNet's last 50). */
  whole: boolean;
  promo: boolean;
  rankBefore: string | null;
  rankAfter: string | null;
  rankUp: boolean | null;
  points: number | null;
  keys: string[];
};

export function anarchySeries(rows: MatchRow[]): { items: AnarchySeries[]; current: AnarchySeries | null } {
  const ms = rows.filter((r) => r.mode === "anarchy_series" && r.set && !r.set.placement)
    .sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const items: AnarchySeries[] = [];
  let cur: MatchRow[] = [];
  const close = (group: MatchRow[], done: boolean) => {
    const first = group[0], last = group[group.length - 1], s = last.set!;
    const e = done ? last.seriesEnd : null;
    const ended = e && e.state !== "INPROGRESS" ? e : null;
    return {
      start: first.playedAt,
      end: last.playedAt,
      wins: s.wins,
      losses: s.losses,
      maxWins: s.maxWins,
      maxLosses: s.maxLosses,
      won: done ? s.wins >= s.maxWins : null,
      whole: first.set!.wins + first.set!.losses === 1 && group.length === s.wins + s.losses,
      promo: group.some((m) => m.seriesEnd?.promo === true),
      rankBefore: first.anarchyRank,
      rankAfter: ended?.rankAfter ?? null,
      rankUp: ended?.rankUp ?? null,
      points: ended?.points ?? null,
      keys: group.map((m) => m.key),
    };
  };
  for (const m of ms) {
    const s = m.set!;
    const prev = cur[cur.length - 1]?.set;
    // A Series starts at its first match, or wherever the position goes back (matches missing in between).
    if (prev && (s.wins + s.losses === 1 || s.wins + s.losses <= prev.wins + prev.losses)) cur = [];
    cur.push(m);
    if (s.wins >= s.maxWins || s.losses >= s.maxLosses) {
      items.push(close(cur, true));
      cur = [];
    }
  }
  return { items: items.reverse(), current: cur.length ? close(cur, false) : null };
}
