// Who can stand next to a player watched (1.9.5): the player of this PC, or anybody of their own matches. SplatNet gives their deaths, splats and
// specials in every match; the films of those matches say the rest. Somebody is compared with the same weapon when there is enough of it, else in
// the same part of the team, else over all their ranked matches.
import type { Repo, Seat } from "../db/repo.ts";
import type { Rule } from "../types.ts";
import type { TeamRow } from "../analyze/performance.ts";
import { mainOf, type Role, rolesOf } from "../analyze/roles.ts";
import type { Film } from "../ui/js/vision/facts.js";
import { addCounts, FIVE, playerCounts, rates } from "../ui/js/vision/player.js";
import { playerId } from "../team/sets.ts";
import type { FilmView } from "./store.ts";

const RANKED: Rule[] = ["zones", "tower", "rainmaker", "clams"];
/** Matches with a weapon before it is compared with, and films. */
const OWN = 10, OWN_FILMS = 3;
/** Matches together before a teammate who is in none of your teams is offered, and how many of them. */
const OFTEN = 20, MOST = 12;

export const most = <T extends string | null>(l: T[]): T | null => [...l.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<T, number>())].filter(([x]) => x).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
/** A list counted by something, with the wins, the most frequent first. */
export function tally<X, T extends string>(l: X[], of: (x: X) => T | null, won: (x: X) => boolean): { id: T; n: number; wins: number }[] {
  const by = new Map<T, { id: T; n: number; wins: number }>();
  for (const x of l) {
    const id = of(x);
    if (!id) continue;
    const e = by.get(id) ?? { id, n: 0, wins: 0 };
    e.n++;
    if (won(x)) e.wins++;
    by.set(id, e);
  }
  return [...by.values()].sort((a, b) => b.n - a.n);
}

/** One player of the matches kept, on the measures of a player watched. `id`: null for the player of this PC. `like`: whom they are put next to. */
export function metSide(repo: Repo, acc: string, id: string | null, like: { gun: string | null; role: Role | null } | null) {
  const roleOf = rolesOf(repo), rows = repo.teamRows({ accountId: acc, rules: RANKED }).filter((r) => (id === null ? r.isSelf : !r.isSelf && playerId(r) === id) && (r.outcome === "win" || r.outcome === "loss"));
  if (!rows.length) return null;
  const kinds = [["weapon", (r: TeamRow) => !!like?.gun && mainOf(r.weaponId) === mainOf(like.gun)], ["role", (r: TeamRow) => !!like?.role && roleOf(r) === like.role], ["all", () => true]] as const;
  const [kind, f] = kinds.find(([, f]) => rows.filter(f).length >= OWN) ?? kinds[2], l = rows.filter(f), won = (r: TeamRow) => (r.outcome === "win") === (r.team === "mine");
  // The films say the rest: those of the same matches when there are some.
  const films = new Map(repo.films(acc, "").map((x) => [x.key, x.film as Film])), shot = kinds.map(([, g]) => rows.filter((r) => g(r) && films.has(r.key))).find((x) => x.length >= OWN_FILMS) ?? [];
  const here = (s: Seat) => (id === null ? s.isSelf : s.uid ? s.uid === id : id.startsWith(`n:${s.name}#`)), seen = rates(addCounts(shot.map((r) => {
    const film = films.get(r.key)!, ord = repo.seats(acc, r.key).find(here)?.ord;
    // Their own picture, when a teammate's recording was added to the match.
    return ord === undefined ? null : playerCounts(film, ord, id === null ? film.eyes : (repo.filmExtra(acc, r.key, "views") as FilmView[]).find((v) => v.who === ord)?.eyes);
  })));
  const five = (v: (r: TeamRow) => number | null) => {
    const k = l.filter((r) => v(r) !== null), sec = k.reduce((n, r) => n + r.durationSec, 0);
    return sec ? Math.round((k.reduce((n, r) => n + v(r)!, 0) / sec) * FIVE * 10) / 10 : null;
  };
  return {
    kind, name: rows.at(-1)!.name, gun: most(l.map((r) => r.weaponId)), role: most(l.map(roleOf)), matches: l.length, films: shot.length, wins: l.filter(won).length, losses: l.length - l.filter(won).length,
    weapons: tally(l, (r) => r.weaponId, won), rules: tally(l, (r) => r.rule, won), rates: { ...seen, deaths: five((r) => r.deaths), kills: five((r) => r.kills), specials: five((r) => r.specials) },
  };
}

/** The teammates to choose from: those of the player's teams, the latest team first, then those met the most. */
export function matesOf(repo: Repo, acc: string): { ref: string; name: string; team: string | null; n: number }[] {
  const by = new Map<string, { ref: string; name: string; team: string | null; n: number }>();
  for (const r of repo.teamRows({ accountId: acc })) {
    if (r.isSelf || r.team !== "mine") continue;
    const id = playerId(r);
    by.set(id, { ref: `m:${id}`, name: r.name, team: null, n: (by.get(id)?.n ?? 0) + 1 });
  }
  const out = new Map<string, { ref: string; name: string; team: string | null; n: number }>();
  for (const t of repo.teams(acc).reverse()) for (const m of t.members) if (by.has(m.id) && !out.has(m.id)) out.set(m.id, { ...by.get(m.id)!, name: m.name, team: t.name });
  return [...out.values(), ...[...by].filter(([id, x]) => !out.has(id) && x.n >= OFTEN).map(([, x]) => x).sort((a, b) => b.n - a.n).slice(0, MOST)];
}
