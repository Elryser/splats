// The game's own badges (1.9.1): the ones you have (SplatNet gives them), how many there are in each family (the game's
// table, downloaded with the names) and the nearest ones, when SPLATS can tell how far you are. Pure.
import type { Rule } from "../types.ts";
import { RANKED_RULES } from "../types.ts";
import { weaponNumber } from "./weapon_class.ts";

export const BADGE_FAMILIES = ["weapons", "specials", "battles", "fest", "salmon", "story", "cards", "shops"] as const;
export type BadgeFamily = typeof BADGE_FAMILIES[number];
/** One badge of the game's table: its number, its category and its two numbers. */
export type BadgeDef = { id: number; cat: string; a: number; b: number; name: string };

const FAMILY: Record<string, BadgeFamily> = {
  WeaponLevel: "weapons", VariousWeaponLevel: "weapons", WinCount_WeaponSp: "specials",
  WinCount: "battles", PlayerRank: "battles", Udemae: "battles", ChallengeWinStreak: "battles", XRank: "battles", XRank_Revised: "battles", XPower: "battles", WinCount_HighXPower: "battles", EventMatch: "battles",
  WinCount_Tcl: "fest", Fest10xBattle: "fest", FestRankMax: "fest",
  Mission: "story", Achievement_Sdodr: "story", TipColorComplete_Sdodr: "story",
  NawaBattlerRank: "cards", NawaBattlerCardNum: "cards", NawaBattlerWinAllNpcLevel3: "cards", HammerHostTournament: "cards",
};
export const familyOf = (cat: string): BadgeFamily => FAMILY[cat] ?? (cat.startsWith("Coop") || cat === "TotalKumaPoint" ? "salmon" : "shops");

/** The rows of the game's table (Leanny/splat3, BadgeInfo.json). */
export function readBadgeTable(rows: unknown): BadgeDef[] {
  const out: BadgeDef[] = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!Number.isInteger(r?.Id) || typeof r.Category !== "string" || typeof r.Name !== "string") continue;
    out.push({ id: r.Id, cat: r.Category, a: Number(r.Sub1_Int) || 0, b: Number(r.Sub2_Int) || 0, name: r.Name });
  }
  return out;
}

/** A badge's picture: its name in the store, and where the game's tables come from too (Leanny/splat3). */
export const badgeKey = (name: string) => `badge/${name}.png`;
export const badgeAddress = (name: string) => `https://raw.githubusercontent.com/Leanny/splat3/main/images/badge/Badge_${name}.png`;

/** "QmFkZ2UtMTAwMDUwNg==" → 1000506. */
export function badgeNumber(id: string): number | null {
  try {
    const m = /^Badge-(\d+)$/.exec(atob(id));
    return m ? Number(m[1]) : null;
  } catch {
    return null;
  }
}

export type Division = "ATLANTIC" | "PACIFIC";
/** The division of a badge that exists once in each. */
export const divisionOf = (b: BadgeDef): Division | null => (/_Atlantic_/.test(b.name) ? "ATLANTIC" : /_Pacific_/.test(b.name) ? "PACIFIC" : null);
/** The same step in both divisions has the same name but for that. */
export const stepOf = (b: BadgeDef) => b.name.replace(/_(Atlantic|Pacific)_/, "_");
/** Which of two steps is the harder one: a better place, more wins. */
const HARDER: Record<string, (b: BadgeDef) => number> = { XRank_Revised: (b) => -b.b, WinCount_HighXPower: (b) => b.b, XPower: () => 0 };

/**
 * What can be had, with what you have. The X badges exist once per division, but each step is only given once: in the
 * division where you first reach it. With "top 30,000" from one, neither the other's nor an easier one can still come;
 * the next steps can, from either. The three old ones without a division (XRank) were replaced by those.
 */
export function reachable(table: BadgeDef[], owned: Set<number>): BadgeDef[] {
  const best = new Map<string, number>(), revised = table.some((b) => b.cat === "XRank_Revised");
  for (const b of table) if (owned.has(b.id) && HARDER[b.cat]) best.set(b.cat, Math.max(best.get(b.cat) ?? -Infinity, HARDER[b.cat](b)));
  return table.filter((b) => owned.has(b.id) || !(b.cat === "XRank" ? revised : HARDER[b.cat] && best.has(b.cat) && HARDER[b.cat](b) <= best.get(b.cat)!));
}

/** Points from one star to the next, as far as they are known. */
const STAR_POINTS: Record<number, number> = { 4: 100_000, 5: 1_000_000 };
/** How far the next star is, in hundredths; null when the way there is not known. */
export const starPct = (star: number, left: number) => (STAR_POINTS[star] ? Math.max(0, Math.min(99, Math.floor((1 - left / STAR_POINTS[star]) * 100))) : null);
export type NearBadge =
  & { /** The badge's name in the game's table: its picture. */ badge: string }
  & (
    | { kind: "star"; weapon: string; star: number; left: number; pct: number | null }
    | { kind: "stars4"; n: number; have: number; pct: number }
    | { kind: "level"; n: number; have: number; pct: number }
    | { kind: "top"; n: number; rank: number; rule: Rule; pct: number }
    | { kind: "power"; n: number; have: number; rule: Rule; pct: number }
  );
export type BadgeState = {
  level: number | null;
  weapons: { id: string; level: number; expToLevelUp: number | null }[];
  /** Best power and place ever, and the place now, per rule. */
  xMax: Partial<Record<Rule, { power?: number | null; rank?: number | null }>>;
  rankNow: Partial<Record<Rule, number | null>>;
};

/** The nearest badges, the closest first; of a badge that exists in both divisions, yours. */
export function nearBadges(table: BadgeDef[], owned: Set<number>, s: BadgeState, division: Division = "ATLANTIC", max = 6): NearBadge[] {
  const todo = table.filter((b) => !owned.has(b.id)), of = (cat: string) => todo.filter((b) => b.cat === cat).sort((a, b) => Number(divisionOf(b) === division) - Number(divisionOf(a) === division));
  const out: { b: NearBadge; near: number }[] = [];
  const stars = new Map(of("WeaponLevel").map((b) => [`${b.a}|${b.b}`, b.name])), mine: { b: NearBadge; near: number }[] = [];
  for (const w of s.weapons) {
    const n = weaponNumber(w.id), star = w.level + 1;
    if (n == null || star < 4 || star > 10 || !w.expToLevelUp || !stars.has(`${n}|${star}`)) continue;
    const pct = starPct(star, w.expToLevelUp);
    mine.push({ b: { kind: "star", badge: stars.get(`${n}|${star}`)!, weapon: w.id, star, left: w.expToLevelUp, pct }, near: pct ?? Math.max(0, 1 - w.expToLevelUp / 1_000_000) * 100 });
  }
  const have4 = s.weapons.filter((w) => w.level >= 4).length, next = <T extends { a: number }>(l: T[], v: number) => l.filter((x) => x.a > v).sort((a, b) => a.a - b.a)[0];
  const many = next(of("VariousWeaponLevel"), have4);
  if (many && have4) out.push({ b: { kind: "stars4", badge: many.name, n: many.a, have: have4, pct: Math.floor(have4 / many.a * 100) }, near: have4 / many.a * 100 });
  const lv = s.level == null ? null : next(of("PlayerRank"), s.level);
  if (lv) out.push({ b: { kind: "level", badge: lv.name, n: lv.a, have: s.level!, pct: Math.floor(s.level! / lv.a * 100) }, near: s.level! / lv.a * 100 });
  // The best place, now or ever, of the four modes.
  const ranks = RANKED_RULES.map((rule) => ({ rule, rank: Math.min(s.rankNow[rule] ?? Infinity, s.xMax[rule]?.rank ?? Infinity) })).sort((a, b) => a.rank - b.rank);
  const top = of("XRank_Revised").filter((b) => b.b < ranks[0].rank).sort((a, b) => b.b - a.b)[0];
  if (top && Number.isFinite(ranks[0].rank)) out.push({ b: { kind: "top", badge: top.name, n: top.b, rank: ranks[0].rank, rule: ranks[0].rule, pct: Math.floor(top.b / ranks[0].rank * 100) }, near: top.b / ranks[0].rank * 100 });
  const powers = RANKED_RULES.map((rule) => ({ rule, xp: s.xMax[rule]?.power ?? 0 })).sort((a, b) => b.xp - a.xp)[0];
  const power = of("XPower")[0];
  if (power && powers.xp >= 1500 && powers.xp < 2000) {
    const pct = Math.floor((powers.xp - 1500) / 5);
    out.push({ b: { kind: "power", badge: power.name, n: 2000, have: powers.xp, rule: powers.rule, pct }, near: pct });
  }
  // The stars of a hundred weapons would hide the rest: they fill what the others leave, three at least.
  const others = out.sort((a, b) => b.near - a.near).slice(0, max - 3);
  return [...others, ...mine.sort((a, b) => b.near - a.near).slice(0, max - others.length)].sort((a, b) => b.near - a.near).map((x) => x.b);
}

export type FamilyCount = { id: BadgeFamily; have: number; all: number };
export function familyCounts(table: BadgeDef[], owned: Set<number>): FamilyCount[] {
  return BADGE_FAMILIES.map((id) => {
    const l = table.filter((b) => familyOf(b.cat) === id);
    const have = l.filter((b) => owned.has(b.id)).length;
    // A step still open in both divisions is one badge to win.
    return { id, have, all: have + new Set(l.filter((b) => !owned.has(b.id)).map(stepOf)).size };
  });
}

/** Text of the game with a name to put in: "[group=0004 type=0001 params=…] : 30 victoires remportées". */
const HOLE = /\[group=[^\]]*\]/g;

/**
 * One sentence per badge, in the game's own words for this language. The weapons' stars are left out: there are more
 * than a thousand, and SPLATS writes them itself.
 */
export function badgeTexts(text: Record<string, Record<string, string>>, table: BadgeDef[], specials: { Id: number; __RowId: string }[]): Record<string, string> {
  const msg = text["CommonMsg/Badge/BadgeMsg"] ?? {}, sp = new Map(specials.map((x) => [x.Id, x.__RowId])), out: Record<string, string> = {};
  const names = { enemy: text["CommonMsg/Coop/CoopEnemy"] ?? {}, stage: text["CommonMsg/Coop/CoopStageName"] ?? {}, brand: text["CommonMsg/Gear/GearBrandName"] ?? {}, special: text["CommonMsg/Weapon/WeaponName_Special"] ?? {} };
  for (const b of table) {
    if (b.cat === "WeaponLevel") continue;
    const lv = /_Lv\d+$/.exec(b.name)?.[0] ?? "", s = msg[b.name] ?? msg[b.cat + lv];
    if (typeof s !== "string" || !s) continue;
    const mid = b.name.slice(b.cat.length + 1, b.name.length - lv.length);
    const name = b.cat === "GearTotalRarity" ? names.brand[mid] : b.cat === "WinCount_WeaponSp" ? names.special[sp.get(b.a) ?? mid] ?? names.special[mid] : names.enemy[mid] ?? names.stage[mid];
    const full = s.replace(HOLE, name ?? "").replace(/^[\s:：]+/, "").replace(/\s*\n\s*/g, " ").trim();
    if (full) out[b.id] = full;
  }
  return out;
}
