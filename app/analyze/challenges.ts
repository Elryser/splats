// The week's three challenges (1.9.1), drawn every Monday from the player's own matches: a weak spot, one notch above
// the usual, and one to change habits. Pure: app/coach/challenges.ts keeps them and says when one is done.
import type { MatchRow, Rule } from "../types.ts";
import { RANKED_RULES } from "../types.ts";
import type { TeamRow } from "./performance.ts";
import { winRate } from "./stats.ts";
import { xSetList } from "./set_stakes.ts";
import { put } from "./group.ts";

export const SLOTS = ["weak", "better", "fun"] as const;
export type Slot = typeof SLOTS[number];
export const KINDS = ["map", "rule", "sets", "foe", "specials", "ka", "deaths", "paint", "weapon", "weapons", "maps", "ko", "after", "modes"] as const;
export type Kind = typeof KINDS[number];
export type Challenge = {
  /** The kind and what it is about: the same challenge does not come back two weeks in a row. */
  id: string;
  slot: Slot;
  kind: Kind;
  /** How many times. */
  n: number;
  /** What a match must reach ("4 specials"), for the numbers of a match. */
  min?: number;
  /** The map, the rule or the weapon, with its name when it was drawn. */
  ref?: string;
  name?: string;
  /** Why this one: a rate from 0 to 1, a power, an average or a count, as the kind says. */
  why?: number;
};
export type ChallengeInput = {
  /** Every match, any order. */
  rows: MatchRow[];
  /** The players of the matches, for the weapon that beats you most. */
  team: TeamRow[];
  /** Monday 00:00 of the week they are for: nothing after it is looked at. */
  week: Date;
};

const DAY = 86_400_000;
const MIN_ROWS = 20, MIN_SPOT = 8;
/** A match should reach the number asked about once in three. */
const SHARE = 0.35;
const open = (r: MatchRow) => r.mode !== "private" && (r.outcome === "win" || r.outcome === "loss");
const real = (r: MatchRow) => r.durationSec >= 60 && r.kills != null && r.deaths != null;
const ranked = (r: Rule) => (RANKED_RULES as Rule[]).includes(r);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
export type MatchStat = "specials" | "ka" | "deaths" | "paint";
export const STAT_KINDS: MatchStat[] = ["specials", "deaths", "ka", "paint"];
export const statOf = (r: MatchRow, k: MatchStat) => (k === "ka" ? (r.kills ?? 0) + (r.assists ?? 0) : k === "deaths" ? r.deaths ?? 0 : k === "specials" ? r.specials ?? 0 : r.paint);

/** Everything that could be asked this week, the best of each slot first. */
export function candidates(d: ChallengeInput): Record<Slot, Challenge[]> {
  const end = d.week.getTime(), age = (r: MatchRow) => end - Date.parse(r.playedAt);
  const past = d.rows.filter((r) => open(r) && age(r) > 0).sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const recent = past.filter((r) => age(r) <= 90 * DAY), base = recent.length >= MIN_ROWS ? recent : past.slice(-100);
  // The size follows how much you play: about a week of ordinary play, never a second job.
  const perWeek = past.filter((r) => age(r) <= 28 * DAY).length / 4, size = perWeek < 15 ? 0 : perWeek < 60 ? 1 : 2;
  const by = (a: number, b: number, c: number) => [a, b, c][size];
  const weak: Challenge[] = [], better: Challenge[] = [], fun: Challenge[] = [];
  const add = (l: Challenge[], c: Omit<Challenge, "id" | "slot">, slot: Slot) => l.push({ id: [c.kind, c.ref ?? c.min].filter((x) => x != null).join(":"), slot, ...c });

  if (base.length >= MIN_ROWS) {
    const avg = winRate(base).rate!;
    const groups = (key: (r: MatchRow) => string, list = base) => {
      const g = new Map<string, MatchRow[]>();
      for (const r of list) put(g, key(r), r);
      return [...g].map(([id, ms]) => ({ id, ms, wr: winRate(ms) })).filter((x) => x.wr.n >= MIN_SPOT && x.wr.rate! < avg - 0.03).sort((a, b) => a.wr.rate! - b.wr.rate!);
    };
    const maps = groups((r) => r.stageId).slice(0, 3).map((x): Omit<Challenge, "id" | "slot"> => ({ kind: "map", n: by(2, 3, 5), ref: x.id, name: x.ms[x.ms.length - 1].stageName, why: x.wr.rate! }));
    // The mode with the lowest X Power when X is played, else the ranked mode you win least.
    const sets = xSetList(past.filter((r) => age(r) <= 45 * DAY)).filter((s) => s.won != null && s.after != null), power = new Map<string, number>();
    for (const s of sets) power.set(s.rule, s.after!);
    const low = [...power].sort((a, b) => a[1] - b[1]);
    const modes: Omit<Challenge, "id" | "slot">[] = low.length >= 2
      ? low.slice(0, 2).map(([rule, xp]) => ({ kind: "sets", n: by(1, 2, 3), ref: rule, why: xp }))
      : groups((r) => r.rule, base.filter((r) => ranked(r.rule))).slice(0, 2).map((x) => ({ kind: "rule", n: by(3, 5, 8), ref: x.id, why: x.wr.rate! }));
    const lost = new Map<string, { n: number; name: string }>(), lostKeys = new Set(base.filter((r) => r.outcome === "loss").map((r) => r.key)), told = new Set<string>();
    for (const p of d.team) {
      if (p.team === "mine" || !lostKeys.has(p.key) || told.has(`${p.key}|${p.weaponId}`)) continue;
      told.add(`${p.key}|${p.weaponId}`);
      const x = lost.get(p.weaponId) ?? { n: 0, name: p.weaponName };
      x.n++;
      lost.set(p.weaponId, x);
    }
    const foe = [...lost].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))[0];
    for (const c of [maps[0], modes[0], foe && foe[1].n >= 5 ? { kind: "foe" as const, n: by(2, 4, 6), ref: foe[0], name: foe[1].name, why: foe[1].n } : null, maps[1], modes[1], maps[2]]) if (c) add(weak, c, "weak");

    // One notch above: the number you reach about once in three matches.
    const last = base.filter(real).slice(-100);
    for (const kind of last.length >= MIN_ROWS ? STAT_KINDS : []) {
      const v = last.map((r) => statOf(r, kind)), step = kind === "paint" ? 50 : 1, down = kind === "deaths", avgV = mean(v);
      const share = (x: number) => v.filter((y) => (down ? y <= x : y >= x)).length / v.length;
      let min = down ? Math.floor(avgV) : Math.ceil(avgV / step) * step;
      while (share(min) > SHARE) min += down ? -1 : step;
      const part = share(min);
      if (min < 1 || part < 0.08) continue; // out of reach for a week
      add(better, { kind, n: clamp(perWeek * part * 0.6, 2, 8), min, why: Math.round(avgV * 10) / 10 }, "better");
    }
    const per = new Map<string, { n: number; name: string }>();
    for (const r of base) per.set(r.weaponId, { n: (per.get(r.weaponId)?.n ?? 0) + 1, name: r.weaponName });
    const main = [...per].sort((a, b) => b[1].n - a[1].n)[0];
    if (main[1].n / base.length >= 0.6) add(fun, { kind: "weapon", n: by(2, 3, 5), ref: main[0], name: main[1].name, why: main[1].n / base.length }, "fun");
    // How you do right after a defeat, in the same session.
    const next = past.slice(1).filter((r, i) => past[i].outcome === "loss" && Date.parse(r.playedAt) - Date.parse(past[i].playedAt) < 40 * 60_000 && age(r) <= 90 * DAY);
    add(fun, { kind: "after", n: by(2, 4, 6), ...(next.length >= MIN_SPOT ? { why: winRate(next).rate! } : {}) }, "fun");
  }
  add(fun, { kind: "maps", n: by(4, 6, 9) }, "fun");
  if (past.some((r) => ranked(r.rule))) add(fun, { kind: "ko", n: by(1, 3, 5) }, "fun");
  add(fun, { kind: "weapons", n: by(2, 3, 4) }, "fun");
  if (!past.length || past.some((r) => ranked(r.rule))) add(fun, { kind: "modes", n: 4 }, "fun");
  return { weak, better, fun };
}

/** A week's number, to turn the choices round (1970-01-05 was a Monday). */
const weekNo = (d: Date) => Math.round((d.getTime() - d.getTimezoneOffset() * 60_000) / (7 * DAY));

/** Three challenges, one per slot when it can be; `last`: those of the week before, which stay away; `skip`: done already. */
export function drawChallenges(d: ChallengeInput, last: Challenge[] = [], skip: (c: Challenge) => boolean = () => false): Challenge[] {
  const all = candidates(d), no = weekNo(d.week), out: Challenge[] = [];
  const fresh = (c: Challenge) => !skip(c) && !last.some((x) => x.id === c.id) && !out.some((x) => x.kind === c.kind);
  for (const slot of SLOTS) {
    const l = all[slot].filter(fresh), other = l.filter((c) => !last.some((x) => x.kind === c.kind));
    // The weak spots come from the worst; the rest takes turns.
    const from = other.length ? other : l, c = slot === "weak" ? from[0] : from[no % Math.max(1, from.length)];
    if (c) out.push(c);
  }
  // Not enough matches yet for a weak spot or an average: the others fill the week.
  for (const c of [...all.fun, ...all.better, ...all.weak]) if (out.length < 3 && fresh(c)) out.push(c);
  return out.slice(0, 3);
}

/** What takes the place of challenge `i`; null when nothing else can be asked. */
export function swapChallenge(d: ChallengeInput, cur: Challenge[], i: number, skip: (c: Challenge) => boolean = () => false): Challenge | null {
  const all = candidates(d), gone = cur[i];
  if (!gone) return null;
  const ok = (c: Challenge) => !skip(c) && c.id !== gone.id && c.kind !== gone.kind && !cur.some((x, k) => k !== i && x.kind === c.kind);
  return [...all[gone.slot], ...SLOTS.filter((s) => s !== gone.slot).flatMap((s) => all[s])].find(ok) ?? null;
}

/** How far it is, and the match that did it. `rows`: the week's matches; `team`: their players. */
export function progressOf(c: Challenge, rows: MatchRow[], team: TeamRow[] = []): { value: number; at: string | null; key: string | null } {
  const ms = rows.filter(open).sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  let value = 0, at: string | null = null, key: string | null = null;
  const up = (r: MatchRow | { playedAt: string; key: string }, v = value + 1) => {
    value = v;
    if (value >= c.n && !at) at = r.playedAt, key = r.key;
  };
  const seen = new Set<string>(), won = ms.filter((r) => r.outcome === "win");
  if (c.kind === "map") won.filter((r) => r.stageId === c.ref).forEach((r) => up(r));
  if (c.kind === "rule") won.filter((r) => r.rule === c.ref).forEach((r) => up(r));
  if (c.kind === "sets") for (const s of xSetList(ms)) if (s.won && !s.placement && s.rule === c.ref) up({ playedAt: s.at, key: s.matches[s.matches.length - 1].key });
  if (c.kind === "foe") {
    const foes = new Set(team.filter((p) => p.team !== "mine" && p.weaponId === c.ref).map((p) => p.key));
    won.filter((r) => foes.has(r.key)).forEach((r) => up(r));
  }
  if ((STAT_KINDS as string[]).includes(c.kind)) {
    const k = c.kind as MatchStat;
    ms.filter((r) => real(r) && (k === "deaths" ? statOf(r, k) <= c.min! : statOf(r, k) >= c.min!)).forEach((r) => up(r));
  }
  if (c.kind === "weapon") won.filter((r) => r.weaponId !== c.ref).forEach((r) => up(r));
  if (c.kind === "ko") won.filter((r) => r.knockout === "win").forEach((r) => up(r));
  if (c.kind === "after") ms.forEach((r, i) => r.outcome === "win" && ms[i - 1]?.outcome === "loss" && up(r));
  const apart = c.kind === "maps" ? (r: MatchRow) => r.stageId : c.kind === "weapons" ? (r: MatchRow) => r.weaponId : c.kind === "modes" ? (r: MatchRow) => (ranked(r.rule) ? r.rule : null) : null;
  if (apart) for (const r of won) {
    const id = apart(r);
    if (id && !seen.has(id)) up(r, seen.add(id).size);
  }
  return { value: Math.min(value, c.n), at, key };
}
