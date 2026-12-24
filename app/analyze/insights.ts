// À retenir (1.3.25): the few findings that matter most under the Analysis filters, taken from what SPLATS
// already computes (maps, weapons faced, sessions, the build on trial). Each one has its win % against your usual
// rate, the wins it moved (impact), how sure it is (the rule of every page, ui/js/reliability.js: from 30 matches, and
// counting everything that was compared: some 160 win rates for a regular player) and, through its kind, the page
// that explains it. "Soon" lists what is not unlocked yet.
import type { Rule } from "../types.ts";
import { type WinRate, wilson } from "./stats.ts";
import type { Heatmap } from "./heatmap.ts";
import type { Bucket, Fatigue } from "./fatigue.ts";
import { WARMUP } from "./fatigue.ts";
import { MIN_MATCHES as FACTORS_MIN } from "./factors.ts";
import { relVerdict, sureCut } from "../ui/js/reliability.js";

export type Kind = "map" | "enemy" | "tilt" | "length" | "warmup" | "trial";
export type Verdict = "better" | "worse" | "unsure";
export type Finding = {
  id: string;
  kind: Kind;
  wr: WinRate;
  /** Your usual win % it is compared with. */
  ref: number;
  verdict: Verdict;
  /** Wins gained (+) or lost (−) against the usual rate over these matches: (rate − ref) × n. */
  impact: number;
  stageId?: string;
  stageName?: string;
  rule?: Rule;
  weaponId?: string;
  weaponName?: string;
  /** "length": matches per session before the drop. */
  length?: number;
  /** "warmup": the first matches of a session. */
  first?: number;
};
export type TrialIn = { n: number; wins: number; losses: number; usualWins: number; usualLosses: number };
export type Soon = { id: "factors" | "trial"; have: number; need: number; sessions: number | null };

/** Under this, nothing is judged (the same 10 as every page). */
export const REL_MIN = 10;
/** Map × rule cells and weapons faced are many: each needs this many matches to be a finding. */
export const FAMILY_MIN = 20;
/** Smaller gaps with the usual rate are habits, not findings. */
export const MIN_GAP = 0.05;
/** A finding that is not sure yet only fills in with this gap (and FAMILY_MIN matches). */
export const UNSURE_GAP = 0.08;
export const MAX_FINDINGS = 3;

const rateOf = (w: number, l: number): WinRate => {
  const n = w + l;
  return { wins: w, losses: l, n, rate: n ? w / n : null, ci: wilson(w, n) };
};
const sum = (list: (WinRate | undefined)[]) =>
  rateOf(list.reduce((a, x) => a + (x?.wins ?? 0), 0), list.reduce((a, x) => a + (x?.losses ?? 0), 0));

/** A finding when there are enough matches; its verdict waits for all the others (candidates). */
function finding(base: Omit<Finding, "verdict" | "impact" | "ref" | "wr">, wr: WinRate, ref: number | null, min: number): Finding | null {
  if (ref == null || wr.rate == null || wr.n < min) return null;
  return { ...base, wr, ref, verdict: "unsure", impact: (wr.rate - ref) * wr.n };
}

/** Every candidate finding, in no order. */
export function candidates(input: {
  heat: Heatmap;
  enemies: { weaponId: string; weaponName: string; n?: number; wr: WinRate }[];
  overall: WinRate;
  fatigue: Pick<Fatigue, "afterLosses" | "byIndex" | "overall" | "ideal" | "warmup">;
  trial: TrialIn | null;
}): Finding[] {
  const out: (Finding | null)[] = [];
  // Maps: each cell against your win % in its rule, all maps together.
  for (const rule of input.heat.rules) {
    const cells = input.heat.rows.map((row) => ({ row, cell: row.cells.find((c) => c.rule === rule) })).filter((x) => x.cell);
    const ref = sum(cells.map((x) => x.cell!.wr)).rate;
    for (const { row, cell } of cells) {
      out.push(finding({ id: `map:${row.stageId}:${rule}`, kind: "map", stageId: row.stageId, stageName: row.stageName, rule }, cell!.wr, ref, FAMILY_MIN));
    }
  }
  // Weapons faced: against your overall win %.
  for (const e of input.enemies) {
    out.push(finding({ id: `enemy:${e.weaponId}`, kind: "enemy", weaponId: e.weaponId, weaponName: e.weaponName }, e.wr, input.overall.rate, FAMILY_MIN));
  }
  const fat = input.fatigue;
  // After 2 losses in a row or more, in the same session.
  const at = (list: Bucket[], label: string) => list.find((b) => b.label === label)?.wr;
  out.push(finding({ id: "tilt", kind: "tilt" }, sum([at(fat.afterLosses, "2"), at(fat.afterLosses, "3+")]), fat.overall.rate, REL_MIN));
  // The drop after N matches in a session: the matches after it against the level once warmed up.
  if (fat.ideal) {
    const n = fat.ideal.length;
    const later = fat.byIndex.filter((b) => b.label === "10+" || Number(b.label) > n).map((b) => b.wr);
    out.push(finding({ id: "length", kind: "length", length: n }, sum(later), fat.ideal.level, REL_MIN));
  }
  // The first matches of a session against the rest.
  if (fat.warmup) out.push(finding({ id: "warmup", kind: "warmup", first: WARMUP }, fat.warmup.first, fat.warmup.rest.rate, REL_MIN));
  // The build on trial against the usual one: never sure before its 30 matches, as in Builds.
  const tr = input.trial;
  if (tr) out.push(finding({ id: "trial", kind: "trial" }, rateOf(tr.wins, tr.losses), rateOf(tr.usualWins, tr.usualLosses).rate, REL_MIN));
  // Small gaps count among the comparisons: they were looked at too. They are only left out afterwards.
  const all = out.filter((x): x is Finding => x !== null);
  // One threshold per page a finding leads to, so that it is as sure here as over there.
  const page = (f: Finding) => (f.kind === "map" || f.kind === "enemy" ? f.kind : "sessions");
  const cut = Object.fromEntries(["map", "enemy", "sessions"].map((p) => [p, sureCut(all.filter((f) => page(f) === p).map((f) => [f.wr, f.ref]))]));
  return all.filter((f) => Math.abs((f.wr.rate ?? 0) - f.ref) >= MIN_GAP)
    .map((f) => ({ ...f, verdict: f.kind === "trial" ? "unsure" : relVerdict(f.wr, f.ref, cut[page(f)]) as Verdict }));
}

/**
 * At most `max` findings, one per kind: the sure ones first, most wins at stake first; then, only when sure
 * ones are missing, those not sure yet with FAMILY_MIN matches and an UNSURE_GAP gap.
 */
export function pick(all: Finding[], max = MAX_FINDINGS): Finding[] {
  const byImpact = (a: Finding, b: Finding) => Math.abs(b.impact) - Math.abs(a.impact);
  const sure = all.filter((f) => f.verdict !== "unsure").sort(byImpact);
  const unsure = all.filter((f) => f.verdict === "unsure" && f.wr.n >= FAMILY_MIN && Math.abs((f.wr.rate ?? 0) - f.ref) >= UNSURE_GAP).sort(byImpact);
  const out: Finding[] = [];
  for (const f of [...sure, ...unsure]) {
    if (out.length >= max) break;
    if (!out.some((x) => x.kind === f.kind)) out.push(f);
  }
  return out;
}

/** What is not unlocked yet: matches left and, at your pace, about how many sessions. */
export function soonList(input: { factorsN: number; trial: { n: number; target: number } | null; perSession: number | null }): Soon[] {
  const sessions = (left: number) => (input.perSession && input.perSession > 0 ? Math.ceil(left / input.perSession) : null);
  const out: Soon[] = [];
  if (input.factorsN < FACTORS_MIN) out.push({ id: "factors", have: input.factorsN, need: FACTORS_MIN, sessions: sessions(FACTORS_MIN - input.factorsN) });
  if (input.trial && input.trial.n < input.trial.target) {
    out.push({ id: "trial", have: input.trial.n, need: input.trial.target, sessions: sessions(input.trial.target - input.trial.n) });
  }
  return out;
}
