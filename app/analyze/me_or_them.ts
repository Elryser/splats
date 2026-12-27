// "Me or them?" (1.9.4): what changes between my wins and my losses, for me and for an average teammate, in the ranked matches played
// without a team. Nobody is blamed: it says which part is mine to change. By the minute, since a knockout is short.
import { MIN_DURATION_SEC, type TeamRow } from "./performance.ts";
import { meanGap } from "./trials.ts";

type Stat = "deaths" | "ka" | "specials";
export type MeOrThem = {
  n: number; wins: number; losses: number;
  /** Kills and assists for one death. */
  me: { win: number; loss: number }; them: { win: number; loss: number };
  verdict: "hold" | "drop" | "same";
  /** What moves more for me than for them when we lose, in a match of five minutes. */
  change: { what: Stat; me: number; them: number; sure: boolean } | null;
};

const MODES = ["x", "anarchy_series", "anarchy_open"], RECENT = 200, SIDE_MIN = 10, NEAR = 0.1, MATCH_MIN = 5;
const of: Record<Stat, (r: TeamRow) => number> = { deaths: (r) => r.deaths ?? 0, ka: (r) => (r.kills ?? 0) + (r.assists ?? 0), specials: (r) => r.specials ?? 0 };
/** Worse when it goes up (deaths), or down (the rest). */
const SIGN: Record<Stat, 1 | -1> = { deaths: 1, ka: -1, specials: -1 };
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
const round = (x: number) => Math.round(x * 100) / 100;

export function meOrThem(team: TeamRow[]): MeOrThem | null {
  const by = new Map<string, TeamRow[]>();
  for (const r of team) if (r.team === "mine" && MODES.includes(r.mode) && r.kills != null && r.durationSec >= Math.min(MIN_DURATION_SEC, 60)) by.set(r.key, [...by.get(r.key) ?? [], r]);
  const games = [...by.values()].filter((l) => l.some((r) => r.isSelf) && l.length > 1 && (l[0].outcome === "win" || l[0].outcome === "loss")).slice(-RECENT);
  const won = games.filter((l) => l[0].outcome === "win"), lost = games.filter((l) => l[0].outcome === "loss");
  if (won.length < SIDE_MIN || lost.length < SIDE_MIN) return null;
  const worth = (l: TeamRow[][], who: (r: TeamRow) => boolean) => {
    const rows = l.flat().filter(who);
    return rows.reduce((a, r) => a + of.ka(r), 0) / Math.max(1, rows.reduce((a, r) => a + of.deaths(r), 0));
  };
  const self = (r: TeamRow) => r.isSelf, mates = (r: TeamRow) => !r.isSelf;
  const me = { win: worth(won, self), loss: worth(lost, self) }, them = { win: worth(won, mates), loss: worth(lost, mates) }, kept = me.loss / (me.win || 1) - them.loss / (them.win || 1);
  const rate = (l: TeamRow[], s: Stat, who: (r: TeamRow) => boolean) => mean(l.filter(who).map(of[s])) / (l[0].durationSec / 60) * MATCH_MIN;
  const changes = (["deaths", "ka", "specials"] as const).map((what) => {
    const gap = (who: (r: TeamRow) => boolean) => mean(lost.map((l) => rate(l, what, who))) - mean(won.map((l) => rate(l, what, who)));
    const mine = gap(self), theirs = gap(mates), apart = (l: TeamRow[]) => rate(l, what, self) - rate(l, what, mates), g = meanGap(lost.map(apart), won.map(apart));
    // More than chance explains, or nothing is said.
    return { what, me: round(Math.abs(mine)), them: round(Math.max(0, SIGN[what] * theirs)), sure: g.sure, more: SIGN[what] * (mine - theirs), worse: SIGN[what] * mine > 0, size: Math.abs(mine - theirs) / (Math.abs(mean(won.map((l) => rate(l, what, self)))) || 1) };
  }).filter((c) => c.sure && c.worse && c.more > 0).sort((a, b) => b.size - a.size)[0];
  return {
    n: games.length, wins: won.length, losses: lost.length, me: { win: round(me.win), loss: round(me.loss) }, them: { win: round(them.win), loss: round(them.loss) },
    verdict: kept >= NEAR ? "hold" : kept <= -NEAR ? "drop" : "same", change: changes ? { what: changes.what, me: changes.me, them: changes.them, sure: changes.sure } : null,
  };
}
