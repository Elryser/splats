// What becomes of an achievement once reached (1.9): kept for good, and announced once. Never at the first count,
// after a long absence, a restored backup or an update that brings new ones: those are told together, in the page,
// without a notification or a sound.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import { type Achievement, achievements, type AchInput, LINES, POINTS, type Tier, TIERS } from "../analyze/achievements.ts";
import { awardDict } from "../analyze/medals.ts";
import { deathsKey, readDeaths } from "../analyze/deaths.ts";
import { goalsOf } from "../analyze/analysis_api.ts";
import { storedWeaponRecords } from "../analyze/weapon_records.ts";
import type { RawStageRecord } from "../collect/records.ts";
import { type Dict, dict, fill } from "../i18n_server.ts";
import { type AppLang, uiLang } from "../lang.ts";
import { goalHistory } from "./coach_api.ts";

/** Rules rewritten from the ground up: everything is counted again, silently. */
const RULES = 1;
/** A match older than this was not just played. */
export const RECENT_MS = 90 * 60_000;
/** More at once is a catch-up, not an evening of play. */
export const MAX_LOUD = 5, MAX_NEW_MATCHES = 12;

export type AchState = {
  rules: number;
  /** Achievement id → when it was reached, "" when it was before SPLATS. */
  got: Record<string, string>;
  /** The achievements that existed at the last count. */
  known: string[];
  /** Reached and not seen on the page yet. */
  unseen: string[];
  /** To be told in the page, without a sound; `first`: the first count. */
  quiet: { n: number; first: boolean } | null;
};
export const achKey = (acc: string) => `ach:${acc}`;

export function readAch(repo: Repo, acc: string): AchState | null {
  try {
    const v = JSON.parse(repo.getMeta(achKey(acc)) ?? "null");
    return v && v.rules === RULES && v.got && Array.isArray(v.known) ? { rules: RULES, got: v.got, known: v.known, unseen: v.unseen ?? [], quiet: v.quiet ?? null } : null;
  } catch {
    return null;
  }
}
const save = (repo: Repo, acc: string, s: AchState) => repo.setMeta(achKey(acc), JSON.stringify(s));

/** The count after `cur`: what is new, and whether it is said aloud. `matches`: how many have just come in. */
export function settle(cur: AchState | null, list: Achievement[], now: Date, matches: number): { state: AchState; loud: Achievement[] } {
  const got = { ...cur?.got }, fresh = list.filter((a) => a.done && got[a.id] === undefined);
  for (const a of fresh) got[a.id] = a.at ?? (cur?.known.includes(a.id) ? now.toISOString() : "");
  const known = list.map((a) => a.id);
  if (!cur) return { state: { rules: RULES, got, known, unseen: [], quiet: fresh.length ? { n: fresh.length, first: true } : null }, loud: [] };
  if (!fresh.length) return { state: { ...cur, known }, loud: [] };
  const recent = fresh.some((a) => now.getTime() - Date.parse(got[a.id] || "1970-01-01") < RECENT_MS);
  const loud = recent && fresh.length <= MAX_LOUD && matches <= MAX_NEW_MATCHES && fresh.every((a) => cur.known.includes(a.id));
  return {
    state: {
      ...cur, got, known, unseen: [...cur.unseen, ...fresh.map((a) => a.id)],
      quiet: loud ? cur.quiet : { n: (cur.quiet?.n ?? 0) + fresh.length, first: cur.quiet?.first ?? false },
    },
    loud: loud ? fresh : [],
  };
}

/** Everything the rules need, read from the database. */
export function achInput(repo: Repo, acc: string, gapMin: number, now = new Date()): AchInput {
  const p = repo.getProfile(acc), weapons = storedWeaponRecords(repo, acc).records;
  let places: string[] = [];
  try {
    const v = JSON.parse(repo.getMeta(`stageRecords:${acc}`) ?? "null");
    places = ((v?.records ?? []) as RawStageRecord[]).flatMap((r) => Object.entries(r.rates ?? {}).filter(([, x]) => (x ?? 0) > 0).map(([rule]) => `${r.id}|${rule}`));
  } catch { /* unreadable: SPLATS's own matches alone */ }
  return {
    rows: repo.allMatches({ accountId: acc }), team: repo.teamRows({ accountId: acc }), now, gapMin,
    medals: awardDict(repo.awardTables()),
    reviews: readDeaths(repo.getMeta(deathsKey(acc))), journal: repo.journal(acc), xpGoals: goalsOf(repo, acc), goals: goalHistory(repo, acc),
    game: {
      wins: p?.winCountTotal, rankMax: p?.udemaeMax, xMax: p?.xMax,
      seriesPower: Math.max(0, p?.extras?.weaponPower?.max ?? 0, ...weapons.map((w) => w.powerMax ?? 0)),
      weapons: weapons.map((w) => ({ id: w.id, win: w.win })), places,
      badges: p?.extras?.badges.length ?? 0, stars: weapons.map((w) => w.level),
    },
  };
}

/** Counts again; `matches`: how many new ones (0: a review, a goal, a session that has just ended). */
export function countAch(repo: Repo, acc: string, gapMin: number, matches: number, now = new Date(), input = achInput(repo, acc, gapMin, now)): Achievement[] {
  if (!input.rows.length) return []; // before the first sync there is nothing to call a first count
  const { state, loud } = settle(readAch(repo, acc), achievements(input), now, matches);
  save(repo, acc, state);
  return loud;
}

export function seenAch(repo: Repo, acc: string): void {
  const s = readAch(repo, acc);
  if (s && (s.unseen.length || s.quiet)) save(repo, acc, { ...s, unseen: [], quiet: null });
}

// ---------------------------------------------------------------- in words
/** "1200" → "1 200" in the reader's language. */
const number = (v: string | number, lang: AppLang) => (typeof v === "number" ? v.toLocaleString(lang) : v);
type Words = { n: Record<string, Record<Tier, string>>; s: Record<string, Partial<Record<Tier, string>>>; d: Record<string, string> };

export function achText(a: Pick<Achievement, "line" | "tier" | "say">, lang: AppLang, d: Dict = dict(lang)): { name: string; desc: string } {
  const w = (d as unknown as { ach: Words }).ach;
  const own = w.s[a.line]?.[a.tier] ?? (a.say === 1 ? w.d[`${a.line}One`] : undefined) ?? w.d[a.line] ?? "";
  return { name: w.n[a.line][a.tier], desc: fill(own, { n: number(a.say, lang) }) };
}
/** Decimals as they are written there: "4×1,6k". */
export const achMark = (mark: string, lang: AppLang) => (/^(fr|de|es|it|nl|ru)$/.test(uiLang(lang)) && lang !== "es-MX" ? mark.replace(/(\d)\.(\d)/g, "$1,$2") : mark);
export const pointsOf = (l: { tier: Tier }[]) => l.reduce((a, x) => a + POINTS[x.tier], 0);
/** The highest of a group: it gives the sound and the badge. */
export const topOf = <T extends { tier: Tier }>(l: T[]): T => [...l].sort((a, b) => TIERS.indexOf(b.tier) - TIERS.indexOf(a.tier))[0];

/** One notification for a group, however many. Its key carries the ids: the page draws the badge from them. */
export function achAlert(loud: Achievement[], lang: AppLang, now = new Date()) {
  const d = dict(lang), w = (d as unknown as { ach: Record<string, string> }).ach, all = loud.map((a) => achText(a, lang, d));
  const pts = fill(w.plus, { n: pointsOf(loud) });
  return {
    key: `ach:${now.toISOString()}:${loud.map((a) => a.id).join(",")}`,
    title: loud.length === 1 ? fill(w.notifyOne, { name: all[0].name }) : fill(w.notifyMany, { n: loud.length }),
    body: `${loud.length === 1 ? all[0].desc : all.map((x) => x.name).join(", ")} (${pts})`,
  };
}

/** The badge and the words of a group, for the page and for the stream. */
export function achCard(ids: string[], lang: AppLang) {
  const d = dict(lang), w = (d as unknown as { ach: Record<string, string> }).ach;
  const list = ids.map((id) => {
    const [l, tier] = id.split("."), x = LINES.find((y) => y.id === l), i = TIERS.indexOf(tier as Tier);
    return x && i >= 0 ? { line: x.id, fam: x.fam, tier: tier as Tier, mark: x.fam === "secret" ? "!" : achMark(x.marks[i], lang), say: x.say?.[i] ?? x.targets[i] } : null;
  }).filter((x) => x !== null);
  if (!list.length) return null;
  const top = topOf(list), words = list.map((x) => achText(x, lang, d)), pts = fill(w.plus, { n: pointsOf(list) });
  return list.length === 1
    ? { n: 1, fam: top.fam, tier: top.tier, mark: top.mark, over: w.unlocked, ...words[0], pts }
    : { n: list.length, fam: "places" as const, tier: top.tier, mark: String(list.length), over: null, name: fill(w.notifyMany, { n: list.length }), desc: words.map((x) => x.name).join(", "), pts };
}

// ---------------------------------------------------------------- the page
export function achPayload(repo: Repo, acc: string, loc: Localizer, gapMin: number, lang: AppLang, now = new Date()) {
  const input = achInput(repo, acc, gapMin, now), list = achievements(input);
  let state = readAch(repo, acc);
  if (input.rows.length && (!state || list.some((a) => a.done && state!.got[a.id] === undefined && !state!.known.includes(a.id)))) {
    save(repo, acc, state = settle(state, list, now, 0).state);
  }
  const byKey = new Map(input.rows.map((r) => [r.key, r])), got = state?.got ?? {}, d = dict(lang);
  const items = list.map((a) => {
    const done = a.done || got[a.id] !== undefined, at = got[a.id] ?? a.at ?? "", hidden = a.fam === "secret" && !done;
    const m = done && a.key ? byKey.get(a.key) : null;
    const base = { tier: a.tier, fam: a.fam, pts: POINTS[a.tier], done, pct: done ? 100 : a.pct, value: a.value, max: a.max };
    if (hidden) return { ...base, id: `secret.${a.line}.${a.tier}`, line: a.line, mark: "?", name: null, desc: null, at: null, isNew: false, match: null };
    return {
      ...base, id: a.id, line: a.line, mark: a.fam === "secret" ? "!" : achMark(a.mark, lang), ...achText(a, lang, d), at: done ? at || null : null, isNew: !!state?.unseen.includes(a.id),
      match: m ? { key: m.key, rule: m.rule, weapon: loc.name("weapon", m.weaponId, m.weaponName), stage: loc.name("stage", m.stageId, m.stageName) } : null,
    };
  });
  // The mode that still lacks power, for "in the 4 modes".
  const peak = (rule: "zones" | "tower" | "rainmaker" | "clams") => Math.max(input.game.xMax?.[rule]?.power ?? 0, ...input.rows.filter((r) => r.mode === "x" && r.rule === rule).map((r) => Math.max(r.xpBefore ?? 0, r.xpAfter ?? 0)));
  const low = (["zones", "tower", "rainmaker", "clams"] as const).map((rule) => ({ rule, xp: peak(rule) })).sort((a, b) => a.xp - b.xp)[0];
  const done = items.filter((a) => a.done);
  return {
    items, points: pointsOf(done), pointsMax: pointsOf(items), done: done.length, total: items.length,
    tiers: TIERS.map((t) => ({ tier: t, done: done.filter((a) => a.tier === t).length, all: items.filter((a) => a.tier === t).length })),
    low: low.xp ? low : null, quiet: state?.quiet ?? null,
  };
}
