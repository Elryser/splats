// Fatigue and tilt: win % by match number in the session, after losses in a row, by hour, by weekday,
// and by days off before the session (spec §4.2 screen 3). Every bucket carries n and the Wilson interval.
import type { MatchRow } from "../types.ts";
import { buildSessions } from "./sessions.ts";
import { type WinRate, winRate } from "./stats.ts";
import { SMALL_SAMPLE } from "../config.ts";
import { put } from "./group.ts";

/** form: average form score (50 = usual level) of the bucket's scored matches, or null. */
export type Bucket = { label: string; wr: WinRate; small: boolean; form: number | null };
/**
 * The first WARMUP matches of each session against the rest. verdict: "cold" when you win clearly less and do
 * not play as well (or no form is known), "unlucky" when you win less but play as well, "fine" otherwise.
 */
export type Warmup = {
  first: WinRate;
  rest: WinRate;
  firstForm: number | null;
  restForm: number | null;
  verdict: "cold" | "unlucky" | "fine";
};
/** The ideal length, with the win % once warmed up (level) and from the match after it on (after). */
export type Ideal = { length: number; level: number; after: number };
export type Fatigue = {
  byIndex: Bucket[];
  afterLosses: Bucket[];
  byHour: Bucket[];
  byWeekday: Bucket[];
  byRest: Bucket[];
  /**
   * 1.3.15: the match after a loss, in the same session: "direct" when you requeued at once (less than
   * PAUSE_MIN minutes after the loss ended), "pause" after a break of PAUSE_MIN minutes or more.
   */
  afterLossPause: Bucket[];
  overall: WinRate;
  /** Matches per session after which the win % drops; null when unknown. */
  idealLength: number | null;
  ideal: Ideal | null;
  /** At least three match numbers have enough matches to judge. */
  enough: boolean;
  /** null until the first matches of sessions are numerous enough to judge. */
  warmup: Warmup | null;
  /** Hours (0-23, local) clearly above the overall win %, with enough matches, best first (at most 3). */
  bestHours: string[];
};

export const WARMUP = 2;
/** Minutes between the end of a lost match and the start of the next one that make a break. */
export const PAUSE_MIN = 5;
const HOUR_MARGIN = 0.05;

const MARGIN = 0.05;
/** Form points the first matches must lose to count as playing worse (an average of ~70 matches moves ~2). */
const FORM_GAP = 3;

function avgForm(rows: MatchRow[], scores: Map<string, number>): number | null {
  const xs = rows.map((r) => scores.get(r.key)).filter((v): v is number => v !== undefined);
  return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
}

function buckets(groups: Map<string, MatchRow[]>, order: string[], scores: Map<string, number>): Bucket[] {
  return order.filter((l) => groups.has(l)).map((label) => {
    const rows = groups.get(label)!;
    const wr = winRate(rows);
    return { label, wr, small: wr.n < SMALL_SAMPLE, form: avgForm(rows, scores) };
  });
}

function push(m: Map<string, MatchRow[]>, k: string, r: MatchRow) {
  put(m, k, r);
}

/**
 * Matches per session after which the win % drops, or null. The level is the win % once warmed up (from match
 * WARMUP + 1), so a cold start hides nothing. The drop is the first match number k after it where both that
 * match and the rest of the session (k and later, 10+ included) fall clearly below that level, each with enough
 * matches: one bad match number in the middle is no drop when the matches after it hold.
 */
function dropAfterWarmup(idx: Map<string, MatchRow[]>): Ideal | null {
  const at = (i: number) => idx.get(i > 10 ? "10+" : String(i)) ?? [];
  const from = (k: number) => Array.from({ length: 11 - k + 1 }, (_, j) => at(k + j)).flat(); // k .. 10, then 10+
  const level = winRate(from(WARMUP + 1)).rate;
  if (level == null) return null;
  for (let k = WARMUP + 2; k <= 10; k++) {
    const here = winRate(at(k)), rest = winRate(from(k));
    if (here.n < SMALL_SAMPLE || rest.n < SMALL_SAMPLE) continue;
    if ((here.rate ?? 0) < level - MARGIN && (rest.rate ?? 0) < level - MARGIN) return { length: k - 1, level, after: rest.rate! };
  }
  return null;
}

function warmupOf(first: WinRate, rest: WinRate, firstForm: number | null, restForm: number | null): Warmup {
  const losesMore = (first.rate ?? 0) < (rest.rate ?? 0) - MARGIN;
  const playsAsWell = firstForm != null && restForm != null && firstForm > restForm - FORM_GAP;
  const verdict = !losesMore ? "fine" : playsAsWell ? "unlucky" : "cold";
  return { first, rest, firstForm, restForm, verdict };
}

export function buildFatigue(rows: MatchRow[], gapMin: number, scores: Map<string, number> = new Map()): Fatigue {
  const sessions = buildSessions(rows, gapMin, new Date(0)).reverse(); // oldest first
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const idx = new Map<string, MatchRow[]>(), after = new Map<string, MatchRow[]>();
  const hour = new Map<string, MatchRow[]>(), day = new Map<string, MatchRow[]>(), rest = new Map<string, MatchRow[]>();
  const warm: MatchRow[] = [], later: MatchRow[] = [];
  const pause = new Map<string, MatchRow[]>();
  let prevEnd: number | null = null;
  for (const s of sessions) {
    const ms = s.keys.map((k) => byKey.get(k)!);
    let restLabel: string | null = null;
    if (prevEnd != null) {
      const days = Math.floor((Date.parse(s.start) - prevEnd) / 86_400_000);
      restLabel = days <= 0 ? "0" : days === 1 ? "1" : days <= 3 ? "2-3" : "4+";
    }
    let lossesBefore = 0;
    ms.forEach((m, i) => {
      const prev = ms[i - 1];
      if (prev?.outcome === "loss") {
        const gapMin = (Date.parse(m.playedAt) - (Date.parse(prev.playedAt) + prev.durationSec * 1000)) / 60_000;
        push(pause, gapMin < PAUSE_MIN ? "direct" : "pause", m);
      }
      push(idx, i + 1 > 10 ? "10+" : String(i + 1), m);
      (i < WARMUP ? warm : later).push(m);
      push(after, lossesBefore >= 3 ? "3+" : String(lossesBefore), m);
      const d = new Date(m.playedAt);
      push(hour, String(d.getHours()), m);
      push(day, String(d.getDay()), m);
      if (restLabel) push(rest, restLabel, m);
      if (m.outcome === "loss") lossesBefore++;
      else if (m.outcome === "win") lossesBefore = 0;
    });
    prevEnd = Date.parse(s.end);
  }
  const overall = winRate(rows);
  const byIndex = buckets(idx, [...Array.from({ length: 10 }, (_, i) => String(i + 1)), "10+"], scores);
  const judged = byIndex.filter((b) => b.label !== "10+" && b.wr.n >= SMALL_SAMPLE);
  const enough = judged.length >= 3;
  const ideal = enough ? dropAfterWarmup(idx) : null;
  const byHour = buckets(hour, Array.from({ length: 24 }, (_, h) => String(h)), scores);
  const first = winRate(warm), restWr = winRate(later);
  const bestHours = overall.rate == null ? [] : byHour
    .filter((b) => !b.small && (b.wr.rate ?? 0) >= overall.rate! + HOUR_MARGIN)
    .sort((a, b) => (b.wr.rate ?? 0) - (a.wr.rate ?? 0))
    .slice(0, 3).map((b) => b.label);
  return {
    byIndex,
    afterLosses: buckets(after, ["0", "1", "2", "3+"], scores),
    byHour,
    byWeekday: buckets(day, ["1", "2", "3", "4", "5", "6", "0"], scores),
    byRest: buckets(rest, ["0", "1", "2-3", "4+"], scores),
    afterLossPause: buckets(pause, ["direct", "pause"], scores),
    overall,
    idealLength: ideal?.length ?? null,
    ideal,
    enough,
    warmup: first.n >= SMALL_SAMPLE && restWr.n >= SMALL_SAMPLE
      ? warmupOf(first, restWr, avgForm(warm, scores), avgForm(later, scores))
      : null,
    bestHours,
  };
}

/** What a break after a loss does for you: both sides with enough matches, and the break clearly better. */
export function pauseGain(f: Fatigue): { direct: number; pause: number; nDirect: number; nPause: number } | null {
  const d = f.afterLossPause.find((b) => b.label === "direct"), p = f.afterLossPause.find((b) => b.label === "pause");
  if (!d || !p || d.small || p.small || d.wr.rate == null || p.wr.rate == null) return null;
  if (p.wr.rate < d.wr.rate + MARGIN) return null;
  return { direct: d.wr.rate, pause: p.wr.rate, nDirect: d.wr.n, nPause: p.wr.n };
}
