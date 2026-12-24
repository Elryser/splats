// The week's challenges and the season's achievements, kept (1.9.1): drawn once, counted after each match, announced once.
// Like the achievements, nothing is said the first time, after a long absence or for old matches coming in.
import type { Repo } from "../db/repo.ts";
import type { Localizer } from "../lexicon/localize.ts";
import type { AppLang } from "../lang.ts";
import type { MatchRow } from "../types.ts";
import { type Dict, dict, fill } from "../i18n_server.ts";
import { type Challenge, type ChallengeInput, drawChallenges, type Kind, progressOf, swapChallenge } from "../analyze/challenges.ts";
import { SEASON_ACH, SEASON_GROUPS, SEASON_TIERS, seasonAch, seasonBase, type SeasonItem, type SeasonTier, seasonTier } from "../analyze/season_ach.ts";
import { type AchInput, type Family } from "../analyze/achievements.ts";
import { weekStart } from "../analyze/weekly.ts";
import { type Season, seasonById, seasonOf } from "../analyze/seasons.ts";
import { achInput, achMark, MAX_NEW_MATCHES, RECENT_MS } from "./achievements.ts";

const DAY = 86_400_000;
export type DefiState = {
  v: 1;
  /** The first week SPLATS drew challenges for, and the current one: their Mondays ("2026-12-21"). */
  since: string;
  week: string;
  items: Challenge[];
  /** One challenge can be changed each week. */
  swapped: boolean;
  /** Done this week: challenge id → when. */
  got: Record<string, string>;
  /** Monday → how many were done that week. */
  full: Record<string, number>;
  season: { id: string; got: Record<string, string> };
  /** Past seasons: how many of the 30. */
  past: Record<string, number>;
};
export const defiKey = (acc: string) => `defis:${acc}`;
const dayId = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dayOf = (id: string) => {
  const [y, m, d] = id.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export function readDefis(repo: Repo, acc: string): DefiState | null {
  try {
    const v = JSON.parse(repo.getMeta(defiKey(acc)) ?? "null");
    return v && v.v === 1 && Array.isArray(v.items) && v.got && v.full && v.season?.got && v.past ? v : null;
  } catch {
    return null;
  }
}
const save = (repo: Repo, acc: string, s: DefiState) => repo.setMeta(defiKey(acc), JSON.stringify(s));

const inWeek = (rows: MatchRow[], from: Date) => {
  const a = from.toISOString(), b = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7).toISOString();
  return rows.filter((r) => r.playedAt >= a && r.playedAt < b);
};
const input = (d: AchInput, week: Date): ChallengeInput => ({ rows: d.rows, team: d.team, week });
/** The Mondays of a season: a week belongs to the season its Sunday is in. The game's dates are read as local days. */
export function seasonWeeks(season: Season): string[] {
  const local = (d: Date) => new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()), end = local(season.end), out: string[] = [];
  for (let k = weekStart(local(season.start)); new Date(k.getFullYear(), k.getMonth(), k.getDate() + 6) < end; k = new Date(k.getFullYear(), k.getMonth(), k.getDate() + 7)) out.push(dayId(k));
  return out;
}
const weeksIn = (s: DefiState, season: Season) => seasonWeeks(season).filter((id) => (s.full[id] ?? 0) >= 3).length;

/** The state for `now`: a new week draws its challenges, a new season starts from zero and leaves its badge. */
export function roll(cur: DefiState | null, d: AchInput): DefiState {
  const { now } = d, monday = weekStart(now), week = dayId(monday), season = seasonOf(now);
  const rows = inWeek(d.rows, monday);
  // Drawn in the middle of a week (the first time): nothing that is done already.
  const draw = (last: Challenge[]) => drawChallenges(input(d, monday), last, (c) => progressOf(c, rows, d.team).value >= c.n);
  if (!cur) return { v: 1, since: week, week, items: draw([]), swapped: false, got: {}, full: {}, season: { id: season.id, got: {} }, past: {} };
  let s = cur;
  if (week > s.week) {
    const then = dayOf(s.week), done = countWeek(s, d, then);
    s = { ...s, full: { ...s.full, [s.week]: Object.keys(done).length }, week, items: drawChallenges(input(d, monday), s.items), swapped: false, got: {} };
  }
  if (season.id !== s.season.id) {
    const old = seasonById(s.season.id);
    // Its last matches may have come in since.
    const late = old ? seasonAch(seasonBase(d), old, weeksIn(s, old)).filter((x) => x.done).map((x) => x.id) : [];
    s = { ...s, past: { ...s.past, [s.season.id]: new Set([...Object.keys(s.season.got), ...late]).size }, season: { id: season.id, got: {} } };
  }
  return s;
}
/** What is done in the week of the state, those already kept included. */
function countWeek(s: DefiState, d: AchInput, monday: Date): Record<string, string> {
  const rows = inWeek(d.rows, monday), got = { ...s.got };
  for (const c of s.items) {
    const p = progressOf(c, rows, d.team);
    if (p.value >= c.n && !got[c.id]) got[c.id] = p.at ?? d.now.toISOString();
  }
  return got;
}

export type DefiNews = {
  challenges: Challenge[];
  /** The three are done. */
  week: boolean;
  season: SeasonItem[];
  tier: SeasonTier | null;
  /** One step away from the end, after a match that brought it closer. */
  near: Challenge[];
};
const NOTHING: DefiNews = { challenges: [], week: false, season: [], tier: null, near: [] };

/** Counts again after `matches` new ones; what is worth telling now. */
export function countDefis(repo: Repo, acc: string, gapMin: number, matches: number, now = new Date(), d = achInput(repo, acc, gapMin, now)): DefiNews {
  if (!d.rows.length) return NOTHING;
  const was = readDefis(repo, acc), s = roll(was, d), got = countWeek(s, d, dayOf(s.week));
  const fresh = s.items.filter((c) => got[c.id] && !s.got[c.id]);
  const next: DefiState = { ...s, got, full: { ...s.full, [s.week]: s.items.filter((c) => got[c.id]).length } };
  const season = seasonOf(now), items = seasonAch(seasonBase(d), season, weeksIn(next, season));
  const up = items.filter((x) => x.done && !next.season.got[x.id]), before = Object.keys(next.season.got).length;
  next.season = { id: season.id, got: { ...next.season.got, ...Object.fromEntries(up.map((x) => [x.id, now.toISOString()])) } };
  save(repo, acc, next);
  const last = d.rows.reduce((a, r) => (r.playedAt > a ? r.playedAt : a), "");
  if (!was || was.season.id !== season.id || matches > MAX_NEW_MATCHES || now.getTime() - Date.parse(last) > RECENT_MS || up.length > 5) return NOTHING;
  const after = before + up.length, tier = seasonTier(after), rows = inWeek(d.rows, dayOf(s.week)), latest = rows.reduce((a, r) => (r.playedAt > a ? r.playedAt : a), "");
  const near = matches ? s.items.filter((c) => c.n > 1 && !got[c.id] && progressOf(c, rows, d.team).value === c.n - 1 && progressOf(c, rows.filter((r) => r.playedAt < latest), d.team).value === c.n - 2) : [];
  return { challenges: fresh, week: !!fresh.length && s.items.every((c) => got[c.id]), season: up, tier: tier !== seasonTier(before) ? tier : null, near };
}

/** What would come in place of challenge number `i`: none for someone who plays too few modes. */
function replacement(s: DefiState, d: AchInput, i: number): Challenge | null {
  const rows = inWeek(d.rows, dayOf(s.week));
  return swapChallenge(input(d, dayOf(s.week)), s.items, i, (x) => progressOf(x, rows, d.team).value >= x.n);
}

/** Another challenge in place of number `i`, once a week. */
export function swapDefi(repo: Repo, acc: string, i: number, gapMin: number, now = new Date()): boolean {
  const d = achInput(repo, acc, gapMin, now), s = roll(readDefis(repo, acc), d), old = s.items[i];
  if (s.swapped || !old || s.got[old.id]) return false;
  const c = replacement(s, d, i);
  if (!c) return false;
  save(repo, acc, { ...s, swapped: true, items: s.items.map((x, k) => (k === i ? c : x)) });
  return true;
}

// ---------------------------------------------------------------- in words
type Words = { one: Record<string, string>; many: Record<string, string>; why: Record<string, string>; sa: Record<string, string> } & Record<string, string>;
const words = (d: Dict) => (d as unknown as { defi: Words }).defi;
const FAMS: Record<Kind, Family> = {
  map: "places", rule: "x", sets: "x", foe: "revenge", specials: "feats", ka: "feats", deaths: "feats", paint: "feats", weapon: "places", weapons: "places", maps: "places", ko: "feats", after: "sessions", modes: "places",
};
const isRule = (k: Kind) => k === "rule" || k === "sets";
export type NameOf = Pick<Localizer, "name">;

/** "Win 3 matches on Banlieue Balibot", and why this one. */
export function defiText(c: Challenge, lang: AppLang, loc: NameOf | null, d: Dict = dict(lang)): { name: string; why: string | null; mark: string } {
  const w = words(d), num = (v: number, dec = 0) => v.toLocaleString(lang, { maximumFractionDigits: dec });
  const ref = !c.ref ? "" : isRule(c.kind) ? d.rules[c.ref as keyof typeof d.rules] ?? c.ref : loc ? loc.name(c.kind === "map" ? "stage" : "weapon", c.ref, c.name ?? "") : c.name ?? "";
  const vars = { n: num(c.n), name: ref, m: num(c.min ?? 0) }, s = (c.n === 1 && w.one[c.kind]) || w.many[c.kind];
  const pct = (v: number) => num(Math.round(v * 100));
  const v = c.why == null ? "" : ["map", "rule", "weapon", "after"].includes(c.kind) ? pct(c.why) : num(c.why, 1);
  const why = c.why == null ? null : w.why[c.min != null ? "avg" : c.kind];
  const mark = c.min != null ? (c.kind === "deaths" ? `≤${c.min}` : c.kind === "specials" ? `${c.min} SP` : String(c.min)) : c.kind === "modes" ? "4/4" : c.kind === "ko" ? "KO" : String(c.n);
  return { name: fill(s, vars), why: why ? fill(why, { v, name: ref }) : null, mark };
}
export const seasonName = (s: Season, d: Dict) => `${d.season[s.name.toLowerCase() as "chill"]} ${s.year}`;
export const saText = (x: { id: string }, d: Dict) => words(d).sa[x.id];

/** One notification for challenges, one for the season. */
export function defiAlerts(news: DefiNews, lang: AppLang, loc: NameOf | null, now = new Date()): { key: string; title: string; body: string; tier: "b" | "a" | "o" }[] {
  const d = dict(lang), w = words(d), out: ReturnType<typeof defiAlerts> = [], at = now.toISOString();
  if (news.challenges.length) {
    const names = news.challenges.map((c) => defiText(c, lang, loc, d).name).join(", ");
    out.push(news.week
      ? { key: `defi:${at}:week`, title: w.notifyWeek, body: names, tier: "o" }
      : { key: `defi:${at}:${news.challenges.map((c) => c.id).join(",")}`, title: w.notify, body: names, tier: "a" });
  }
  if (news.season.length) {
    const names = news.season.map((x) => saText(x, d)).join(", ");
    out.push(news.tier
      ? { key: `sa:${at}:${news.tier}`, title: fill(w.notifyTier, { tier: (d as unknown as { ach: { tier: Record<string, string> } }).ach.tier[news.tier], n: SEASON_TIERS[news.tier] }), body: names, tier: news.tier }
      : { key: `sa:${at}:${news.season.map((x) => x.id).join(",")}`, title: w.notifySeason, body: names, tier: "b" });
  }
  return out;
}

// ---------------------------------------------------------------- the pages
/** The state, drawn on first sight without a word. */
function current(repo: Repo, acc: string, gapMin: number, now: Date) {
  const d = achInput(repo, acc, gapMin, now), was = readDefis(repo, acc), s = roll(was, d);
  if (d.rows.length && JSON.stringify(was) !== JSON.stringify(s)) save(repo, acc, s);
  return { d, s };
}

export function weekPayload(repo: Repo, acc: string, loc: Localizer, gapMin: number, lang: AppLang, now = new Date()) {
  const { d, s } = current(repo, acc, gapMin, now), monday = dayOf(s.week), rows = inWeek(d.rows, monday), t = dict(lang), byKey = new Map(rows.map((r) => [r.key, r]));
  const season = seasonOf(now), today = Math.min(6, Math.max(0, Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - monday.getTime()) / DAY)));
  const items = s.items.map((c, i) => {
    const p = progressOf(c, rows, d.team), done = p.value >= c.n || !!s.got[c.id], m = p.key ? byKey.get(p.key) : null;
    return { id: c.id, kind: c.kind, fam: FAMS[c.kind], ...defiText(c, lang, loc, t), value: done ? c.n : p.value, max: c.n, pct: done ? 100 : Math.floor(p.value / c.n * 100), done, at: done ? s.got[c.id] ?? p.at : null, match: done && m ? m.key : null, swap: !done && !s.swapped && !!replacement(s, d, i) };
  });
  // The season week by week; the one that ends in the next season is shown with that one.
  const at = seasonWeeks(season).includes(s.week) ? season : seasonOf(new Date(season.end.getTime() + DAY));
  const weeks = seasonWeeks(at).map((id, i) => ({ n: i + 1, week: id, done: id === s.week ? items.filter((x) => x.done).length : s.full[id] ?? 0, now: id === s.week, before: id < s.since }));
  return {
    week: s.week, to: dayId(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6)), today, left: 7 - today, items, played: rows.length,
    canSwap: !s.swapped, weeks, season: seasonName(season, t), empty: !d.rows.length,
  };
}

export function seasonPayload(repo: Repo, acc: string, gapMin: number, lang: AppLang, now = new Date()) {
  const { d, s } = current(repo, acc, gapMin, now), t = dict(lang), season = seasonOf(now), base = seasonBase(d);
  const items = seasonAch(base, season, weeksIn(s, season)).map((x) => {
    const done = x.done || !!s.season.got[x.id];
    return { id: x.id, group: x.group, fam: x.fam, mark: achMark(x.mark, lang), name: saText(x, t), value: done ? x.max : x.value, max: x.max, pct: done ? 100 : x.pct, done };
  });
  // Past seasons are counted from the matches SPLATS has: they had no challenges yet.
  const ids = new Set(base.rows.map((r) => seasonOf(new Date(r.playedAt)).id)), past = [];
  for (const id of new Set([...ids, ...Object.keys(s.past)])) {
    const x = seasonById(id);
    if (!x || x.id === season.id || x.start > season.start) continue;
    const n = s.past[id] ?? seasonAch(base, x, 0).filter((y) => y.done).length;
    if (n) past.push({ id, name: seasonName(x, t), n, tier: seasonTier(n), start: x.start.toISOString() });
  }
  const done = items.filter((x) => x.done).length;
  return {
    id: season.id, name: seasonName(season, t), day: Math.floor((now.getTime() - season.start.getTime()) / DAY) + 1, days: Math.round((season.end.getTime() - season.start.getTime()) / DAY), end: season.end.toISOString(),
    done, total: SEASON_ACH.length, tier: seasonTier(done), tiers: (["b", "a", "o"] as const).map((x) => ({ tier: x, at: SEASON_TIERS[x] })),
    groups: SEASON_GROUPS.map((g) => ({ id: g, items: items.filter((x) => x.group === g) })), past: past.sort((a, b) => b.start.localeCompare(a.start)).slice(0, 8),
  };
}

/** How many of a week's challenges were done, for the week's review; null when SPLATS had drawn none. */
export function weekDone(repo: Repo, acc: string, monday: Date): { done: number; all: number } | null {
  const s = readDefis(repo, acc), id = dayId(monday);
  if (!s || id < s.since || id > s.week) return null;
  return { done: s.full[id] ?? 0, all: 3 };
}
