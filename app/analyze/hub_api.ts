// What the pages of 1.9.1 ask for: mastery, the game's badges, the forecast of the session and the ghost.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import type { MatchRow, Rule } from "../types.ts";
import type { AppLang } from "../lang.ts";
import { type Dict, dict } from "../i18n_server.ts";
import { storedWeaponRecords } from "./weapon_records.ts";
import { MAP_BRONZE, MAP_STEPS, mapMastery, WEAPON_WINS, weaponMastery } from "./mastery.ts";
import { type BadgeDef, type BadgeFamily, BADGE_FAMILIES, badgeNumber, familyCounts, familyOf, nearBadges, reachable } from "./game_badges.ts";
import { forecast, type ForecastContext } from "./forecast.ts";
import { ghosts } from "./ghost.ts";
import type { Season } from "./seasons.ts";

const img = (key: string | null | undefined) => (key ? `/img/${key}` : null);

export function masteryPayload(repo: Repo, acc: string, loc: Localizer) {
  const rows = repo.allMatches({ accountId: acc });
  return {
    weapons: weaponMastery(rows, storedWeaponRecords(repo, acc).records).map((w) => ({ ...w, name: loc.name("weapon", w.id, w.name), img: loc.img("weapon", w.id) })),
    maps: mapMastery(rows).map((m) => ({ ...m, name: loc.name("stage", m.id, m.name) })),
    rules: { weapons: WEAPON_WINS.map(([tier, at]) => ({ tier, at })), maps: { bronze: MAP_BRONZE, steps: MAP_STEPS } },
  };
}

export function badgeTable(repo: Repo): BadgeDef[] {
  try {
    const v = JSON.parse(repo.getMeta("badgeInfo") ?? "null")?.table;
    return Array.isArray(v) ? v.map(([id, cat, a, b, name]: [number, string, number, number, string]) => ({ id, cat, a, b, name })) : [];
  } catch {
    return [];
  }
}
function badgeWords(repo: Repo, lang: AppLang): Record<string, string> {
  try {
    return JSON.parse(repo.getMeta(`badgeText:${lang}`) ?? "null")?.text ?? {};
  } catch {
    return {};
  }
}

export function badgesPayload(repo: Repo, acc: string, loc: Localizer, region: "ATLANTIC" | "PACIFIC") {
  const p = repo.getProfile(acc), mine = p?.extras?.badges ?? [], owned = new Set(mine.map((b) => badgeNumber(b.id)).filter((n): n is number => n != null));
  const table = reachable(badgeTable(repo), region, owned), weapons = storedWeaponRecords(repo, acc).records;
  const near = nearBadges(table, owned, { level: repo.getAccount(acc)?.level ?? null, weapons, xMax: p?.xMax ?? {}, rankNow: p?.extras?.xRankNow ?? {} });
  const families = familyCounts(table, owned);
  return {
    have: mine.length, all: table.length, weapons: families.find((f) => f.id === "weapons")!.all, families,
    near: near.map((n) => (n.kind === "star" ? { ...n, name: loc.name("weapon", n.weapon, weapons.find((w) => w.id === n.weapon)?.name ?? "") } : n)),
    /** Without the game's table: the badges as SplatNet gives them. */
    mine: table.length ? null : mine.map((b) => ({ img: img(b.img), text: b.desc })),
  };
}

/** One family: the badges you have, with their pictures, and the words of those you lack; for weapons, star by star. */
export function badgeFamilyPayload(repo: Repo, acc: string, lang: AppLang, region: "ATLANTIC" | "PACIFIC", family: string) {
  const id = BADGE_FAMILIES.find((f) => f === family) as BadgeFamily | undefined;
  if (!id) return null;
  const mine = new Map((repo.getProfile(acc)?.extras?.badges ?? []).map((b) => [badgeNumber(b.id), b])), owned = new Set([...mine.keys()].filter((n): n is number => n != null));
  const list = reachable(badgeTable(repo), region, owned).filter((b) => familyOf(b.cat) === id), words = badgeWords(repo, lang);
  const have = list.filter((b) => owned.has(b.id)), stars = list.filter((b) => b.cat === "WeaponLevel");
  return {
    id,
    have: have.map((b) => ({ img: img(mine.get(b.id)?.img), text: words[b.id] ?? mine.get(b.id)?.desc ?? null })),
    missing: list.filter((b) => !owned.has(b.id) && b.cat !== "WeaponLevel" && words[b.id]).map((b) => words[b.id]),
    stars: id !== "weapons" ? null : [...new Set(stars.map((b) => b.b))].sort((a, b) => a - b).map((star) => ({ star, have: stars.filter((b) => b.b === star && owned.has(b.id)).length, all: stars.filter((b) => b.b === star).length })),
  };
}

const RECENT = 60 * 86_400_000;
/** What you would play now: your usual mode and weapon, on the rotation under way. */
export function usualContext(rows: MatchRow[], ruleNow: (group: ForecastContext["group"]) => Rule | null, now: Date): ForecastContext | null {
  const l = rows.filter((r) => r.mode !== "private" && r.mode !== "fest" && now.getTime() - Date.parse(r.playedAt) < RECENT);
  const most = <T>(v: T[]): T | null => [...v.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<T, number>())].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const group = most(l.map((r): ForecastContext["group"] => (r.mode === "x" ? "x" : r.mode.startsWith("anarchy") ? "anarchy" : "turf"))), weaponId = most(l.map((r) => r.weaponId)), rule = group && ruleNow(group);
  return group && weaponId && rule ? { group, rule, weaponId } : null;
}

export function forecastPayload(rows: MatchRow[], gapMin: number, now: Date, next: ForecastContext | null, loc: Localizer, lang: AppLang) {
  const f = forecast(rows, gapMin, now, next), d = dict(lang), name = (id: string) => loc.name("weapon", id, rows.findLast((r) => r.weaponId === id)?.weaponName ?? "");
  const what = (c: ForecastContext) => `${d.modes[c.group]}, ${d.rules[c.rule]}, ${name(c.weaponId)}`;
  return {
    next: f.next ? { call: f.next.call, what: what(f.next.context) } : null, live: f.live ? { call: f.live.call, n: f.live.n, wins: f.live.wins, what: what(f.live.context) } : null,
    judged: f.judged.slice(-26), sessions: f.judged.length, you: f.you, splats: f.splats, off: f.off, need: f.need,
  };
}

export function ghostPayload(rows: MatchRow[], now: Date, lang: AppLang) {
  const d: Dict = dict(lang), g = ghosts(rows, now), name = (s: { name: string; year: number }) => `${d.season[s.name.toLowerCase() as Lowercase<Season["name"]>]} ${s.year}`;
  return { ...g, season: { ...g.season, name: name(g.season) }, rules: g.rules.map((r) => ({ ...r, from: r.from ? { id: r.from.id, name: name(r.from) } : null })) };
}
