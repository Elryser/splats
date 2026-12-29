// The matches watched (1.9.5): somebody else's, in a recording or through OBS. They have the same film, notes and views as a match of
// the history; what SplatNet tells of the others is read on the picture here: the weapons from the icons, the mode from the counters.
import type { App } from "../app.ts";
import type { Repo, Seat } from "../db/repo.ts";
import type { MatchRow, Rule } from "../types.ts";
import { type Film, left, thrown } from "../ui/js/vision/facts.js";
import { type Role, ROLES } from "../analyze/roles.ts";
import { weaponNumber } from "../analyze/weapon_class.ts";
import { stageNo } from "../ui/js/plans.js";
import { cleanTags, type Pic } from "./pic.ts";
import { digest, teamOf } from "./store.ts";
import { withReplay } from "../analyze/replay_status.ts";
import type { Localizer } from "../lexicon/localize.ts";

/** The set a match watched belongs to: two teams, always in the same order; `flip` when the first one is on the right in this film. */
export type SetOf = { id: string; a: string; b: string; flip: boolean };
/** `stage`: the map, told by a view from above or chosen by whoever watches. `tags`: the names as the game wrote them, and `auto` the places whose name comes from there. */
export type Watched = { title: string; rule: Rule; outcome: "win" | "loss" | "draw"; duration: number; weapons: (string | null)[]; names: string[]; who: number; roles: (Role | null)[]; video: { id: string; start: number; /** the match was left before its end (1.9.6) */ cut?: true; /** the recording is through the eyes of the one followed */ eyes?: true; /** the recording leaves out a part of the match (1.9.7): what it holds of it, as the views have it */ segs?: [number, number, number][] } | null; set: SetOf | null; stage: string | null; tags: (Pic | null)[]; auto: number[]; /** the three main abilities of each, read on the opened map */ gear: ((string | null)[] | null)[] };
/** What the rest of the film's code asks of a match, whether it is in the history or not. */
export type Subject = Pick<MatchRow, "key" | "rule" | "outcome" | "durationSec" | "playedAt" | "stageId" | "stageName"> & { own: boolean; watched: Watched | null };

const RULES: Rule[] = ["turf", "zones", "tower", "rainmaker", "clams"];
export const isWatched = (key: string) => key.startsWith("w-");
/** The mode the counters point at; the line is the same in two modes, and Tower Control is the one said unless a goal or a carrier was seen. */
export const ruleOf = (kind: unknown, turf: boolean): Rule => (turf ? "turf" : kind === "rail" ? "tower" : kind === "rainmaker" ? "rainmaker" : kind === "clams" ? "clams" : "zones");

export const word = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\p{Cc}/gu, " ").trim().slice(0, max) : "");
export const SET_ID = /^[\w-]{8,40}$/;
function cleanSet(raw: unknown): SetOf | null {
  const r = raw as Record<string, unknown> | null;
  return r && typeof r === "object" && typeof r.id === "string" && SET_ID.test(r.id) ? { id: r.id, a: word(r.a, 40), b: word(r.b, 40), flip: r.flip === true } : null;
}
/** The stretches of a recording that was cut in the middle of the match; nothing for one that holds all of it in one piece. */
function cutIn(raw: unknown, len: number): { segs?: [number, number, number][] } {
  const segs = (Array.isArray(raw) ? raw.slice(0, 60) : []).flatMap((s) => {
    const l = Array.isArray(s) ? s.slice(0, 3) : [], [a, b, m] = l;
    return l.length === 3 && l.every((x) => typeof x === "number" && Number.isFinite(x)) && a >= 0 && b - a >= 1 && b < 400_000 && m >= -30 && m <= len + 30 ? [l.map((x) => Math.round(x * 100) / 100) as [number, number, number]] : [];
  });
  return segs.length > 1 ? { segs } : {};
}
/** What a page or the live reading says of a match watched, in its bounds; null when it is not one. */
export function cleanWatched(raw: unknown): Watched | null {
  const r = raw as Record<string, unknown> | null, v = r?.video as Record<string, unknown> | null | undefined;
  if (!r || typeof r.duration !== "number" || !(r.duration >= 20 && r.duration <= 900) || !Array.isArray(r.weapons) || r.weapons.length !== 8) return null;
  return {
    title: word(r.title, 80), rule: RULES.includes(r.rule as Rule) ? r.rule as Rule : "zones", outcome: r.outcome === "win" || r.outcome === "loss" ? r.outcome : "draw", duration: Math.round(r.duration * 10) / 10,
    weapons: r.weapons.map((w) => (typeof w === "string" && weaponNumber(w) !== null ? w : null)), names: Array.from({ length: 8 }, (_, k) => word((r.names as unknown[] | undefined)?.[k], 24)),
    roles: Array.from({ length: 8 }, (_, k) => (ROLES.includes((r.roles as Role[] | undefined)?.[k] as Role) ? (r.roles as Role[])[k] : null)),
    who: Number.isInteger(r.who) && (r.who as number) >= 0 && (r.who as number) < 8 ? r.who as number : 0,
    video: v && typeof v.id === "string" && /^[0-9a-f]{18}$/.test(v.id) && typeof v.start === "number" && Number.isFinite(v.start) ? { id: v.id, start: Math.round(v.start * 100) / 100, ...(v.eyes === true ? { eyes: true as const } : {}), ...(v.cut === true ? { cut: true as const } : {}), ...cutIn(v.segs, r.duration) } : null,
    set: cleanSet(r.set), stage: stageNo(r.stage as string) === null ? null : r.stage as string,
    gear: Array.from({ length: 8 }, (_, k) => {
      const l = (r.gear as unknown[] | undefined)?.[k], three = Array.isArray(l) ? [0, 1, 2].map((i) => (typeof l[i] === "string" && /^[\w=+/ .-]{1,90}$/.test(l[i]) ? l[i] as string : null)) : [];
      return three.some(Boolean) ? three : null;
    }),
    tags: cleanTags(r.tags), auto: Array.isArray(r.auto) ? [...new Set(r.auto.filter((k) => Number.isInteger(k) && k >= 0 && k < 8) as number[])] : [],
  };
}
/** Who won, from the counters: nobody says it otherwise. */
export function outcomeOf(film: Film): "win" | "loss" | "draw" {
  const a = left(film, 0, film.len), b = left(film, 1, film.len);
  return a === null || b === null || a === b ? "draw" : a < b ? "win" : "loss";
}

/** The judges have shown who won a match kept a moment before (1.9.7): 0 for the four on the left. */
export function settled(app: App, acc: string, key: string, won: 0 | 1) {
  const w = cleanWatched(app.repo.watched(acc, key)[0]?.info), kept = app.repo.film(acc, key), outcome = won ? "loss" : "win";
  if (!w || !kept || w.outcome === outcome) return;
  const film = kept.film as Film, seats = watchedSeats(w, film);
  w.outcome = outcome;
  app.repo.saveWatched(acc, key, w);
  app.repo.saveFilm(acc, key, kept.via, film, digest(film, w.who, outcome, seats, teamOf(app.repo, acc, w.rule, seats, w.roles)), "");
}

/** The eight of a match watched: the four on the left are "yours" for the page, and the one followed is the one it speaks to. */
export function watchedSeats(w: Watched, film: Film | null): Seat[] {
  return Array.from({ length: 8 }, (_, k) => ({
    ord: k, team: k < 4 ? "mine" : "other1", isSelf: k === w.who, uid: null, name: w.names[k], weaponId: w.weapons[k] ?? "", weaponName: "", specialId: null, specialName: null,
    kills: null, assists: null, deaths: film ? film.down[k].length : null, specials: film ? thrown(film, k) : null,
  }));
}

/** A match of the history, or one that was watched. */
export function subject(app: App, acc: string, key: string): Subject | null {
  if (!isWatched(key)) {
    const m = app.repo.getMatch(acc, key);
    return m ? { key: m.key, rule: m.rule, outcome: m.outcome, durationSec: m.durationSec, playedAt: m.playedAt, stageId: m.stageId, stageName: m.stageName, own: true, watched: null } : null;
  }
  const r = app.repo.watched(acc, key)[0], w = r && cleanWatched(r.info);
  return w ? { key, rule: w.rule, outcome: w.outcome as MatchRow["outcome"], durationSec: w.duration, playedAt: r.at, stageId: w.stage ?? "", stageName: w.title, own: false, watched: w } : null;
}
/** A match of the history as it is named where it is recognised, with its replay code when it has one. */
export function recognised(app: App, m: MatchRow, loc: Localizer) {
  const { replayCode, replay } = withReplay(m, app.settings().patches);
  return { key: m.key, playedAt: m.playedAt, rule: m.rule, stage: loc.name("stage", m.stageId, m.stageName), outcome: m.outcome, duration: m.durationSec, replayCode, replay };
}
export const seatsOf = (repo: Repo, acc: string, s: Subject): Seat[] => (s.watched ? watchedSeats(s.watched, repo.film(acc, s.key)?.film as Film | null) : repo.seats(acc, s.key));
