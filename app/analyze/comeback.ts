// "You're back" (1.9.4): opened after some days without a match, before playing again. What changed meanwhile, how the first
// matches usually go after a break, and a soft place to start. Counts only: a break is measured on this player's own habits.
import type { MatchRow, Rule } from "../types.ts";
import type { RotationSlot } from "../schedules/schedules.ts";
import type { Patch } from "./patches.ts";
import type { Snapshot } from "./top500.ts";
import { rotationAdvice } from "./rotation_advice.ts";
import { seasonOf } from "./seasons.ts";
import { winRate } from "./stats.ts";

const HOUR = 3600_000, DAY = 24 * HOUR;
/** Two evenings are this far apart at least. */
const EVENING = 12 * HOUR;
const MIN_DAYS = 5, MIN_MATCHES = 30, HABITS = 30;

const byTime = (rows: MatchRow[]) => [...rows].sort((a, b) => a.playedAt.localeCompare(b.playedAt));
const waits = (rows: MatchRow[]) => rows.map((r, i) => ({ at: i, ms: i ? Date.parse(r.playedAt) - Date.parse(rows[i - 1].playedAt) : 0 })).filter((g) => g.ms >= EVENING);

/** How long without a match is a break for this player: five days, or three times the usual wait between two evenings. */
function breakOf(gaps: { ms: number }[]): number {
  const l = gaps.slice(-HABITS).map((g) => g.ms).sort((a, b) => a - b);
  return Math.max(MIN_DAYS * DAY, 3 * (l[Math.floor(l.length / 2)] ?? 0));
}

export function away(all: MatchRow[], now: Date): { days: number; lastAt: string } | null {
  if (all.length < MIN_MATCHES) return null;
  const rows = byTime(all), lastAt = rows.at(-1)!.playedAt, ms = now.getTime() - Date.parse(lastAt);
  return ms >= breakOf(waits(rows)) ? { days: Math.floor(ms / DAY), lastAt } : null;
}

export type Settling = { breaks: number; level: number; blocks: { from: number; to: number; n: number; rate: number }[]; after: number | null };
const BLOCK = 5, BLOCKS = 3, BREAKS_MIN = 3, LEVEL = 50, NEAR = 0.05;

/** The first matches after each past break, five by five and all breaks together, next to the 50 matches before them. */
export function settling(all: MatchRow[]): Settling | null {
  const rows = byTime(all.filter((r) => r.outcome === "win" || r.outcome === "loss")), gaps = waits(rows), long = breakOf(gaps);
  const at = gaps.filter((g) => g.ms >= long).map((g) => g.at), before: MatchRow[] = [], blocks: MatchRow[][] = Array.from({ length: BLOCKS }, () => []);
  let breaks = 0;
  at.forEach((i, k) => {
    const to = at[k + 1] ?? rows.length;
    if (i < LEVEL / 2 || to - i < BLOCK * BLOCKS) return;
    breaks++;
    before.push(...rows.slice(Math.max(0, i - LEVEL), i));
    blocks.forEach((b, j) => b.push(...rows.slice(i + j * BLOCK, i + (j + 1) * BLOCK)));
  });
  if (breaks < BREAKS_MIN) return null;
  const level = winRate(before).rate!, out = blocks.map((b, j) => ({ from: j * BLOCK + 1, to: (j + 1) * BLOCK, n: b.length, rate: winRate(b).rate! }));
  const back = out.findIndex((b) => b.rate >= level - NEAR);
  return { breaks, level, blocks: out, after: back < 0 ? null : back * BLOCK };
}

export type Start = { mode: RotationSlot["mode"]; rule: Rule; start: string; end: string; stages: { id: string; name: string }[]; wins: number; losses: number; on: "maps" | "rule" };
const RECENT = 200, AHEAD = 18 * HOUR, LEFT = 30 * 60_000, ON_RULE = 12;

/** Among the rotations of the coming hours, the one whose rule (and maps) this player wins the most, in the mode with the least at stake. */
export function bestStart(all: MatchRow[], slots: RotationSlot[], now: Date): Start | null {
  const rows = byTime(all).slice(-RECENT), n = (...m: string[]) => rows.filter((r) => m.includes(r.mode)).length;
  const mode: RotationSlot["mode"] = n("x", "anarchy_open", "anarchy_series") >= n("turf") ? "anarchy_open" : "turf";
  const played = new Map<number, number>();
  for (const r of rows) {
    const h = new Date(r.playedAt).getHours();
    played.set(h, (played.get(h) ?? 0) + 1);
  }
  const mine = (s: RotationSlot) => {
    for (let t = Math.max(Date.parse(s.start), now.getTime()); t < Date.parse(s.end); t += HOUR) if ((played.get(new Date(t).getHours()) ?? 0) >= rows.length * 0.03) return true;
    return false;
  };
  const soon = slots.filter((s) => s.mode === mode && Date.parse(s.end) - now.getTime() >= LEFT && Date.parse(s.start) - now.getTime() <= AHEAD);
  const record = (rule: Rule, stage?: string) => {
    const wr = winRate(all.filter((r) => r.rule === rule && r.mode !== "private" && (!stage || r.stageId === stage)));
    return { w: wr.wins, l: wr.losses };
  };
  const rated = (soon.some(mine) ? soon.filter(mine) : soon).flatMap((s) => {
    const rule = record(s.rule), a = rotationAdvice(s.stages.map((x) => record(s.rule, x.id)), rule);
    const on = a.n >= 8 ? { wins: a.w, losses: a.l, on: "maps" as const } : rule.w + rule.l >= ON_RULE ? { wins: rule.w, losses: rule.l, on: "rule" as const } : null;
    return on ? [{ s, on, score: (on.wins + 5) / (on.wins + on.losses + 10) }] : [];
  }).sort((a, b) => b.score - a.score || a.s.start.localeCompare(b.s.start));
  const best = rated[0];
  return best ? { mode: best.s.mode, rule: best.s.rule, start: best.s.start, end: best.s.end, stages: best.s.stages.map(({ id, name }) => ({ id, name })), ...best.on } : null;
}

export type Since = { kind: "patch"; version: string; date: string } | { kind: "season"; id: string } | { kind: "top500"; rule: Rule; delta: number } | { kind: "rising"; weapons: string[] };

/** What moved since `last`: a patch, a season, the power of the 500th in the player's best rule, the weapons that rise in the Top 500. */
export function since(last: string, now: Date, d: { patches: Patch[]; top500: { rule: Rule; snaps: Snapshot[] } | null; rising: string[] }): Since[] {
  const out: Since[] = [], day = last.slice(0, 10), today = now.toISOString().slice(0, 10);
  for (const p of d.patches) if (p.date > day && p.date <= today) out.push({ kind: "patch", version: p.version, date: p.date });
  const season = seasonOf(now), other = season.id !== seasonOf(new Date(last)).id;
  if (other) out.push({ kind: "season", id: season.id });
  const snaps = d.top500?.snaps ?? [], a = snaps.filter((s) => s.date <= day).at(-1), b = snaps.filter((s) => s.date > day).at(-1);
  if (!other && a && b && Math.round(b.power - a.power)) out.push({ kind: "top500", rule: d.top500!.rule, delta: Math.round(b.power - a.power) });
  if (d.rising.length) out.push({ kind: "rising", weapons: d.rising });
  return out;
}
