// The part each player of a team has (1.9.5): who opens, who follows, who paints and protects, who holds from afar. The weapon gives a
// starting point; the player corrects it for anybody, since one weapon can be played in more than one way. What is worth pointing at in
// a match depends on it: falling first is an entry for one, and a hole in the team for another.
import type { Repo } from "../db/repo.ts";
import type { Rule } from "../types.ts";
import { LONG_RANGE, SHORT_RANGE, type WeaponInfo } from "./composition.ts";
import { weaponNumber } from "./weapon_class.ts";

export const ROLES = ["aggro", "mid", "support", "back"] as const;
export type Role = typeof ROLES[number];
/** How a role is played with a weapon (1.9.6): looking for splats, by the sides, painting for the special, shutting a place, holding from afar, behind a cover. */
export const STYLES = ["kill", "flank", "paint", "zone", "far", "cover"] as const;
export type Style = typeof STYLES[number];
/**
 * What each main weapon is for, by its number in the game without its last digit, which is the kit. Range alone does not say it: this is how competitive players
 * place them, from the position lists of the Japanese team database (merci-splatoon.com/hensei-db), the paint and splat shares of kanki2kei.com and the
 * glossary of Inkipedia, checked on 28 December 2026 and brought to the four roles here.
 */
const MAINS: Record<number, [Role, Style]> = {
  0: ["aggro", "flank"], 1: ["support", "paint"], 2: ["aggro", "kill"], 3: ["support", "paint"], 4: ["aggro", "kill"], 5: ["aggro", "kill"], 6: ["support", "paint"], 7: ["mid", "kill"], 8: ["mid", "zone"], 9: ["back", "zone"], 10: ["support", "paint"],
  20: ["aggro", "flank"], 21: ["aggro", "kill"], 22: ["mid", "kill"], 23: ["aggro", "kill"], 24: ["mid", "zone"], 25: ["mid", "zone"], 26: ["mid", "kill"], 30: ["aggro", "kill"], 31: ["mid", "zone"], 40: ["mid", "kill"],
  100: ["aggro", "flank"], 101: ["aggro", "kill"], 102: ["mid", "zone"], 103: ["mid", "kill"], 104: ["support", "paint"], 110: ["aggro", "flank"], 111: ["aggro", "flank"], 112: ["mid", "kill"],
  200: ["mid", "kill"], 201: ["back", "far"], 202: ["back", "far"], 203: ["back", "far"], 204: ["back", "far"], 205: ["back", "far"], 206: ["back", "zone"], 207: ["back", "paint"],
  300: ["support", "paint"], 301: ["aggro", "kill"], 302: ["mid", "kill"], 303: ["back", "zone"], 304: ["back", "zone"], 305: ["mid", "zone"], 400: ["support", "paint"], 401: ["back", "zone"], 402: ["back", "far"], 403: ["back", "zone"], 404: ["mid", "zone"], 405: ["mid", "zone"],
  500: ["aggro", "flank"], 501: ["aggro", "kill"], 502: ["aggro", "kill"], 503: ["support", "paint"], 504: ["aggro", "kill"], 505: ["mid", "zone"], 600: ["aggro", "cover"], 601: ["aggro", "cover"], 602: ["aggro", "flank"], 603: ["mid", "cover"],
  701: ["back", "zone"], 702: ["mid", "zone"], 703: ["mid", "zone"], 800: ["aggro", "kill"], 801: ["aggro", "flank"], 802: ["aggro", "flank"],
};
/** The kits played another way than the first one: the sub and the special change the job. */
const KITS: Record<number, [Role, Style]> = {
  21: ["mid", "paint"], 22: ["mid", "zone"], 51: ["aggro", "flank"], 81: ["mid", "kill"], 82: ["mid", "kill"], 231: ["aggro", "flank"], 252: ["back", "zone"], 261: ["aggro", "kill"], 301: ["mid", "kill"], 1001: ["aggro", "kill"], 1011: ["aggro", "flank"],
  1121: ["mid", "zone"], 2051: ["mid", "kill"], 3031: ["mid", "zone"], 5002: ["aggro", "kill"], 5012: ["aggro", "flank"], 5021: ["mid", "kill"], 5032: ["aggro", "flank"], 6021: ["mid", "cover"], 6031: ["aggro", "cover"], 7022: ["aggro", "flank"], 7031: ["back", "far"], 8012: ["aggro", "kill"], 8021: ["aggro", "kill"],
};
const jobOf = (n: number | null) => (n === null ? undefined : KITS[n] ?? MAINS[Math.floor(n / 10)]);

export const mainOf = (weaponId: string): number | null => {
  const n = weaponNumber(weaponId);
  return n === null ? null : Math.floor(n / 10);
};
/** How a weapon is usually played in its role; null for one that came after this list. */
export const weaponStyle = (weaponId: string): Style | null => jobOf(weaponNumber(weaponId))?.[1] ?? null;
/** What a weapon is usually for. One that came after this list goes by its range. */
export function weaponRole(weaponId: string, info: WeaponInfo): Role | null {
  const n = weaponNumber(weaponId), known = jobOf(n)?.[0];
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
