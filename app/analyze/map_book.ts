// The player's book of maps (1.9.5): the weapon they chose for each map, mode by mode, and a few words they want to read again just
// before playing there. One small text per account; it goes in the backups.
import type { Repo } from "../db/repo.ts";
import type { MatchRow, Rule } from "../types.ts";
import type { RotationSlot } from "../schedules/schedules.ts";
import type { Alert } from "../coach/stoploss.ts";
import type { AppLang } from "../lang.ts";
import { modeName, msg, ruleName } from "../coach/messages.ts";
import { type RotationWeapon, weaponsForRotation } from "./rotation_weapons.ts";
import { put } from "./group.ts";
import { type WinRate, winRate } from "./stats.ts";
import { SMALL_SAMPLE } from "../config.ts";

/** `plan`: "zones|<map>" → weapon. `notes`: "zones|<map>", or "*|<map>" for every mode, → text. */
export type Book = { plan: Record<string, string>; notes: Record<string, string> };
export const BOOK_RULES: Rule[] = ["zones", "tower", "rainmaker", "clams", "turf"];
export const MAX_NOTE = 240;
const bookKey = (acc: string) => `mapBook:${acc}`;
const ID = /^[\w+/=-]{1,80}$/;

export function readBook(repo: Repo, acc: string): Book {
  const texts = (v: unknown, ok: (k: string, x: string) => boolean) => Object.fromEntries(Object.entries(v && typeof v === "object" ? v : {}).filter(([k, x]) => typeof x === "string" && ok(k, x)).slice(0, 600)) as Record<string, string>;
  try {
    const v = JSON.parse(repo.getMeta(bookKey(acc)) ?? "{}");
    return { plan: texts(v?.plan, (_, x) => ID.test(x)), notes: texts(v?.notes, (_, x) => !!x) };
  } catch {
    return { plan: {}, notes: {} };
  }
}
const save = (repo: Repo, acc: string, b: Book) => repo.setMeta(bookKey(acc), JSON.stringify(b));

const isRule = (v: unknown): v is Rule => BOOK_RULES.includes(v as Rule);
const isId = (v: unknown): v is string => typeof v === "string" && ID.test(v);

/** Chooses a weapon for a map in a mode; null takes it back. false when something is not one. */
export function choosePick(repo: Repo, acc: string, rule: unknown, stageId: unknown, weaponId: unknown): boolean {
  if (!isRule(rule) || !isId(stageId) || (weaponId !== null && !isId(weaponId))) return false;
  const b = readBook(repo, acc), k = `${rule}|${stageId}`;
  if (weaponId === null) delete b.plan[k];
  else b.plan[k] = weaponId;
  save(repo, acc, b);
  return true;
}
/** Your weapons on one map, the best first: those really played there, from this many matches. */
const PLAYED = 5;
const onMap = (rows: MatchRow[], rule: Rule, stageId: string): { played: RotationWeapon[]; all: RotationWeapon[] } => {
  const all = weaponsForRotation(rows, rule, [stageId], 99);
  return { all, played: all.filter((w) => w.n >= PLAYED) };
};
/** Every map of a mode without a choice gets the weapon that does best there, or best in the mode when none was played there enough;
 * those chosen by hand stay. How many were filled. */
export function fillPlan(repo: Repo, acc: string, rule: unknown, rows: MatchRow[], stages: string[]): number {
  if (!isRule(rule)) return 0;
  const b = readBook(repo, acc);
  let n = 0;
  for (const s of stages) {
    const k = `${rule}|${s}`, w = b.plan[k] ? null : onMap(rows, rule, s), best = w && (w.played[0] ?? w.all[0]);
    if (!best) continue;
    b.plan[k] = best.weaponId;
    n++;
  }
  if (n) save(repo, acc, b);
  return n;
}
export function clearPlan(repo: Repo, acc: string, rule: unknown) {
  if (!isRule(rule)) return;
  const b = readBook(repo, acc);
  for (const k of Object.keys(b.plan)) if (k.startsWith(`${rule}|`)) delete b.plan[k];
  save(repo, acc, b);
}
/** Writes what the player wants to remember of a map, in one mode or in all of them (null); an empty text removes it. */
export function writeNote(repo: Repo, acc: string, rule: unknown, stageId: unknown, text: unknown): boolean {
  if ((rule !== null && !isRule(rule)) || !isId(stageId) || typeof text !== "string") return false;
  const b = readBook(repo, acc), k = `${rule ?? "*"}|${stageId}`, clean = text.replace(/\r/g, "").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_NOTE);
  if (clean) b.notes[k] = clean;
  else delete b.notes[k];
  save(repo, acc, b);
  return true;
}

/** What the book says of a map in a mode: the weapon, and the notes, the general one first. */
export const pageOf = (b: Book, rule: string, stageId: string): { pick: string | null; notes: string[] } => ({
  pick: b.plan[`${rule}|${stageId}`] ?? null, notes: [b.notes[`*|${stageId}`], b.notes[`${rule}|${stageId}`]].filter((x): x is string => !!x),
});

/** Your weapons (columns, the most played first) on every map (rows) in one mode. */
export type WeaponMap = {
  weapons: { weaponId: string; weaponName: string; wr: WinRate }[];
  rows: { stageId: string; n: number; best: string | null; cells: { wr: WinRate; low: boolean }[] }[];
};
export function weaponMap(rows: MatchRow[], rule: Rule, stages: string[], top = 8): WeaponMap {
  const own = rows.filter((r) => r.rule === rule && (r.outcome === "win" || r.outcome === "loss")), byWeapon = new Map<string, MatchRow[]>(), byStage = new Map<string, MatchRow[]>();
  for (const r of own) {
    put(byWeapon, r.weaponId, r);
    put(byStage, r.stageId, r);
  }
  const weapons = [...byWeapon].sort((a, b) => b[1].length - a[1].length).slice(0, top).map(([weaponId, ms]) => ({ weaponId, weaponName: ms.at(-1)!.weaponName, wr: winRate(ms) }));
  const out = [...new Set([...byStage.keys(), ...stages])].map((stageId) => {
    // One weapon is the best of a map only when another was played there as well.
    const ms = byStage.get(stageId) ?? [], there = ms.length ? onMap(rows, rule, stageId).played : [];
    return {
      stageId, n: ms.length, best: there.length > 1 ? there[0].weaponId : null,
      cells: weapons.map((w) => {
        const wr = winRate(ms.filter((r) => r.weaponId === w.weaponId));
        return { wr, low: wr.n < SMALL_SAMPLE };
      }),
    };
  });
  return { weapons, rows: out.sort((a, b) => b.n - a.n) };
}

/** A rotation is starting in the mode being played, and the player has words about its maps: they come back now. */
const WINDOW_MS = 10 * 60_000, PLAYING_MS = 45 * 60_000;
export function noteAlerts(b: Book, slots: RotationSlot[], last: Pick<MatchRow, "mode" | "playedAt"> | null, now: Date, lang: AppLang, said: string[] = []): Alert[] {
  const t = now.getTime();
  if (!last || t - Date.parse(last.playedAt) > PLAYING_MS) return [];
  return slots.filter((s) => s.mode === last.mode && Date.parse(s.start) <= t && t < Date.parse(s.start) + WINDOW_MS && !said.includes(`rotation:${s.mode}:${s.rule}:${s.start}`)).flatMap((s) => {
    const body = noteLines(b, s);
    return body ? [{ key: `mapnotes:${s.mode}:${s.rule}:${s.start}`, title: msg(lang, "rotationTitle", { mode: modeName(lang, s.mode), rule: ruleName(lang, s.rule) }), body }] : [];
  });
}
/** The notes of a rotation's maps, one line each; "" when there is none. */
export const noteLines = (b: Book, s: Pick<RotationSlot, "rule" | "stages">) =>
  s.stages.flatMap((st) => {
    const { notes } = pageOf(b, s.rule, st.id);
    return notes.length ? [`${st.name} : ${notes.join(" ").replace(/\s+/g, " ")}`] : [];
  }).join("\n");
