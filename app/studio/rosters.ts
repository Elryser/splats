// The players of each side before a set (1.7), with the weapons they play and what they do on a map, taken from the
// private battles: nobody types them again. Names given by hand come first; up to four substitutes (1.9.7). Pure.
import { buildRoster, playerId } from "../team/sets.ts";
import type { TeamRow } from "../analyze/performance.ts";
import { MIN_DURATION_SEC } from "../analyze/performance.ts";

export type RosterPlayer = { name: string; weapons: { weaponId: string; weaponName: string }[]; kills: number | null; deaths: number | null; /** does not start */ sub: boolean };
export type SideIn = {
  /** Every row of that side in the private battles it played. */
  rows: TeamRow[];
  /** The names given by hand, each in its place ("" leaves it to SPLATS); those of the team's starters; the ones who
   * really play this set. `auto`: false for two teams that are not yours, where only the typed names may show. The places
   * from the fifth on are those of the substitutes; `bench`: the ones of the team. */
  auto: boolean; typed: string[]; starters: string[]; bench?: string[]; playing: { name: string; weaponId: string; weaponName: string }[];
};
/** Who plays, and how many more may be shown. */
const STARTERS = 4, SUBS = 4;
/** Fewer maps than this say nothing of a player. */
export const MIN_MAPS = 5;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const avg = (v: number[]) => (v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null);

export function rosterOf(s: SideIn): RosterPlayer[] {
  const known = buildRoster(s.rows.map((r) => ({ ...r, team: "mine" as const }))), latest = [...s.rows].sort((a, b) => b.playedAt.localeCompare(a.playedAt));
  // Without a team nor names: the four of the latest battle, not four players who never met.
  const last = latest.filter((r) => r.key === latest[0]?.key).map((r) => r.name);
  const auto = (!s.auto ? [] : s.playing.length ? s.playing.map((p) => p.name) : s.starters.length ? s.starters : last);
  // A name given by hand replaces the player of that place, the others stay.
  const names = Array.from({ length: STARTERS }, (_, i) => s.typed[i] || (s.typed.some((x) => same(x, auto[i] ?? "")) ? "" : auto[i] ?? "")).filter(Boolean);
  // The substitutes: those given by hand, else the ones of the team who are not playing.
  const typed = s.typed.slice(STARTERS).filter(Boolean), others = typed.length ? typed : s.auto && s.bench ? [...s.starters, ...s.bench] : [];
  const subs = others.filter((x, i) => !names.some((n) => same(n, x)) && others.findIndex((y) => same(x, y)) === i).slice(0, SUBS);
  return [...names, ...subs].map((name, i) => {
    const k = known.find((p) => same(p.name, name)), now = s.playing.find((p) => same(p.name, name));
    const mine = k ? s.rows.filter((r) => playerId(r) === k.id && r.durationSec >= MIN_DURATION_SEC && r.kills !== null) : [];
    const weapons = [...(now ? [{ weaponId: now.weaponId, weaponName: now.weaponName }] : []), ...(k?.weapons ?? []).filter((w) => w.weaponId !== now?.weaponId)].slice(0, 3);
    return {
      name, weapons: weapons.map(({ weaponId, weaponName }) => ({ weaponId, weaponName })),
      sub: i >= names.length, kills: mine.length >= MIN_MAPS ? avg(mine.map((r) => r.kills!)) : null, deaths: mine.length >= MIN_MAPS ? avg(mine.map((r) => r.deaths ?? 0)) : null,
    };
  });
}
