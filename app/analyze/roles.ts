// The part each player of a team has (1.9.5): who opens, who follows, who paints and protects, who holds from afar. The weapon gives a
// starting point; the player corrects it for anybody, since one weapon can be played in more than one way. What is worth pointing at in
// a match depends on it: falling first is an entry for one, and a hole in the team for another.
import type { Repo } from "../db/repo.ts";
import type { Rule } from "../types.ts";
import { LONG_RANGE, SHORT_RANGE, type WeaponInfo } from "./composition.ts";
import { weaponNumber } from "./weapon_class.ts";

export const ROLES = ["aggro", "mid", "support", "back"] as const;
export type Role = typeof ROLES[number];
/** The main weapons by their number in the game without its last digit, which is the kit. */
const MAINS: Record<Role, number[]> = {
  aggro: [0, 2, 4, 5, 20, 21, 23, 26, 100, 101, 110, 111, 301, 500, 501, 504, 602, 603, 800, 801, 802],
  mid: [7, 8, 10, 22, 24, 25, 30, 31, 40, 102, 103, 112, 205, 300, 302, 305, 405, 502, 505, 601],
  support: [1, 3, 6, 104, 303, 400, 503, 600, 702],
  back: [9, 200, 201, 202, 203, 204, 206, 207, 304, 401, 402, 403, 404, 701, 703],
};
const OF = new Map(ROLES.flatMap((r) => MAINS[r].map((n) => [n, r] as const)));

export const mainOf = (weaponId: string): number | null => {
  const n = weaponNumber(weaponId);
  return n === null ? null : Math.floor(n / 10);
};
/** What a weapon is usually for. One that came after this list goes by its range. */
export function weaponRole(weaponId: string, info: WeaponInfo): Role | null {
  const n = weaponNumber(weaponId), known = n === null ? undefined : OF.get(Math.floor(n / 10));
  if (known || n === null) return known ?? null;
  const range = info.get(n)?.range;
  return range === undefined ? null : range >= LONG_RANGE ? "back" : range <= SHORT_RANGE ? "aggro" : "mid";
}

const KEY = "roles", MAX = 400;
const kept = new WeakMap<Repo, Map<string, { n: number; norms: Norms }>>();
type Who = { isSelf: boolean; uid?: string | null; name: string; weaponId: string };
/** One player with one weapon, whatever its kit. */
const idOf = (p: Who) => `${p.isSelf ? "me" : p.uid ?? p.name}|${mainOf(p.weaponId)}`;
export function chosenRoles(repo: Repo): Record<string, Role> {
  try {
    const v = JSON.parse(repo.getMeta(KEY) ?? "{}");
    return Object.fromEntries(Object.entries(v).filter(([, r]) => ROLES.includes(r as Role))) as Record<string, Role>;
  } catch {
    return {};
  }
}
/** The role the player says somebody has with this weapon; the weapon's usual one is not written down. */
export function chooseRole(repo: Repo, p: Who, role: Role) {
  const all = chosenRoles(repo), id = idOf(p);
  delete all[id];
  if (role !== weaponRole(p.weaponId, repo.weaponInfo())) all[id] = role;
  repo.setMeta(KEY, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-MAX))));
  kept.delete(repo);
}
export function rolesOf(repo: Repo): (p: Who) => Role | null {
  const set = chosenRoles(repo), info = repo.weaponInfo(), by = new Map<string, Role | null>();
  return (p) => {
    if (set[idOf(p)]) return set[idOf(p)];
    if (!by.has(p.weaponId)) by.set(p.weaponId, weaponRole(p.weaponId, info));
    return by.get(p.weaponId)!;
  };
}

export type Norm = { n: number; kills: number; deaths: number; specials: number };
export type Norms = Partial<Record<Role, Norm>>;
/** Players seen in a role before their average means something. */
const NORM_MIN = 80;
/** What each role does per minute among everybody met, in ranked battles or in Turf War. */
export function roleNorms(repo: Repo, accountId: string, rule: Rule): Norms {
  const turf = rule === "turf", id = `${accountId}|${turf}`, rows = repo.teamRows({ accountId }), had = kept.get(repo)?.get(id);
  if (had?.n === rows.length) return had.norms;
  const of = rolesOf(repo), sums = new Map<Role, { n: number; min: number; kills: number; deaths: number; specials: number }>();
  for (const r of rows) {
    if (r.rule === "tricolor" || (r.rule === "turf") !== turf || !r.durationSec || r.kills === null || r.deaths === null || r.specials === null) continue;
    const role = of(r);
    if (!role) continue;
    const s = sums.get(role) ?? { n: 0, min: 0, kills: 0, deaths: 0, specials: 0 };
    s.n++;
    s.min += r.durationSec / 60;
    s.kills += r.kills;
    s.deaths += r.deaths;
    s.specials += r.specials;
    sums.set(role, s);
  }
  const norms: Norms = Object.fromEntries([...sums].filter(([, s]) => s.n >= NORM_MIN).map(([k, s]) => [k, { n: s.n, kills: s.kills / s.min, deaths: s.deaths / s.min, specials: s.specials / s.min }]));
  if (!kept.has(repo)) kept.set(repo, new Map());
  kept.get(repo)!.set(id, { n: rows.length, norms });
  return norms;
}
