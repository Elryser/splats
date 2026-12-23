// Your ghost (1.9.1): yourself a season earlier, at the same moment of the season. Both start on the season's first day;
// the ghost keeps its own ups and downs. Pure.
import type { MatchRow, Rule } from "../types.ts";
import { RANKED_RULES } from "../types.ts";
import { type Season, seasonOf } from "./seasons.ts";

const DAY = 86_400_000;
export type GhostPoint = { d: number; xp: number };
export type GhostRule = {
  rule: Rule;
  mine: GhostPoint[];
  past: GhostPoint[];
  /** The season the ghost comes from: the last one with X matches in this mode. */
  from: { id: string; name: string; year: number } | null;
  now: number | null;
  /** Where the ghost stands at this very moment; null while it has not played yet (it starts on day `starts`). */
  ghost: number | null;
  gap: number | null;
  end: number | null;
  starts: number | null;
};
const r1 = (v: number) => Math.round(v * 10) / 10;

export function ghosts(rows: MatchRow[], now: Date): { season: { id: string; name: string; year: number }; day: number; days: number; rules: GhostRule[] } {
  const season = seasonOf(now), t = now.getTime() - season.start.getTime();
  const xs = rows.filter((r) => r.mode === "x").sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const bySeason = new Map<string, { season: Season; ms: MatchRow[] }>();
  for (const r of xs) {
    const s = seasonOf(new Date(r.playedAt)), e = bySeason.get(s.id) ?? { season: s, ms: [] };
    e.ms.push(r);
    bySeason.set(s.id, e);
  }
  const old = [...bySeason.values()].filter((e) => e.season.start < season.start).sort((a, b) => b.season.start.getTime() - a.season.start.getTime());
  const values = (e: { season: Season; ms: MatchRow[] } | undefined, rule: Rule) =>
    (e?.ms ?? []).filter((r) => r.rule === rule && (r.xpAfter ?? r.xpBefore) != null && !(r.set?.placement && r.xpAfter == null))
      .map((r) => ({ t: Date.parse(r.playedAt) - e!.season.start.getTime(), xp: (r.xpAfter ?? r.xpBefore)! }));
  /** One point a day, the day's last, and the day the value is from. */
  const daily = (l: { t: number; xp: number }[]) => {
    const m = new Map<number, GhostPoint>();
    for (const x of l) m.set(Math.floor(x.t / DAY), { d: r1(x.t / DAY), xp: r1(x.xp) });
    return [...m.values()];
  };
  return {
    season: { id: season.id, name: season.name, year: season.year },
    day: Math.floor(t / DAY) + 1,
    days: Math.round((season.end.getTime() - season.start.getTime()) / DAY),
    rules: RANKED_RULES.map((rule) => {
      const mine = values(bySeason.get(season.id), rule), e = old.find((x) => values(x, rule).length), past = values(e, rule);
      const cur = mine.length ? r1(mine[mine.length - 1].xp) : null, then = past.filter((x) => x.t <= t), ghost = then.length ? r1(then[then.length - 1].xp) : null;
      return {
        rule, mine: daily(mine), past: daily(past), from: e ? { id: e.season.id, name: e.season.name, year: e.season.year } : null,
        now: cur, ghost, gap: cur != null && ghost != null ? r1(cur - ghost) : null, end: past.length ? r1(past[past.length - 1].xp) : null,
        starts: past.length ? Math.floor(past[0].t / DAY) + 1 : null,
      };
    }),
  };
}
