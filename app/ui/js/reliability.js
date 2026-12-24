// One way to colour a win % and to say how sure it is, on every page. Since 1.9.3 these are two things. The colour is the
// win % itself: green from 50 %, orange from 40 %, red under. "Sure" is about the gap with your usual rate, and is said
// with words or an outline: from SURE_MIN matches on, when chance hardly explains it, counting how many win rates the
// page looked at. Under REL_MIN matches nothing is judged, and the figure stays grey.

/** Matches under which a win % is not judged (and not shown big). */
export const REL_MIN = 10;
/** Matches under which a gap is a trend at most (1.9.3): 7 wins out of 10 happen to anyone. */
export const SURE_MIN = 30;
/** How often "sure" may be wrong: for one win %, or for all those a list calls sure. */
const ERROR = 0.05;

/** The level of a win %, as it is written: 49.6 % reads 50 %. */
export function level(rate) {
  const p = Math.round(rate * 100);
  return p >= 50 ? "up" : p >= 40 ? "mid" : "down";
}

/** The three levels, the best first: the order of the legends (`rel.up`, `rel.mid`, `rel.down`). */
export const LEVELS = ["up", "mid", "down"];

/** The colour of a win %, whatever the number of matches. */
export const rateClass = (rate) => (rate == null ? "" : `lv ${level(rate)}`);

/** The colour of a win %, grey under REL_MIN matches. */
export const levelClass = (wr) => (!(wr?.n >= REL_MIN) || wr.rate == null ? "few" : rateClass(wr.rate));

/** How often chance alone gives a gap as large as this one (0 to 1): the test the 95 % interval is drawn from. */
export function chance(wr, ref) {
  const sd = Math.sqrt((ref * (1 - ref)) / wr.n), gap = Math.abs(wr.rate - ref);
  if (!(sd > 0)) return gap > 0 ? 0 : 1;
  // Twice the normal tail (Numerical Recipes' erfc, relative error under 1.2e-7 everywhere: tiny ones are compared too).
  const x = gap / sd / Math.SQRT2, u = 1 / (1 + x / 2);
  return Math.min(1, u * Math.exp(-x * x - 1.26551223 + u * (1.00002368 + u * (0.37409196 + u * (0.09678418 + u * (-0.18628806 +
    u * (0.27886807 + u * (-1.13520398 + u * (1.48851587 + u * (-0.82215223 + u * 0.17087277))))))))));
}

/** The gap, in standard deviations, that chance reaches with this probability: the edge of a funnel. */
export function zOf(p) {
  let lo = 0, hi = 12;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (chance({ n: 1, rate: 0.5 + mid / 2 }, 0.5) > p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * What `chance` must not exceed for a win % of this list to be sure (Benjamini and Hochberg): among all those called
 * sure, one in 20 at most is luck, however long the list. Win rates under SURE_MIN matches are not candidates.
 * @param {[{ n: number, rate: number | null } | null | undefined, number | null | undefined][]} pairs each with its reference
 */
export function sureCut(pairs) {
  const p = pairs.filter(([wr, ref]) => wr && wr.n >= SURE_MIN && wr.rate != null && ref != null).map(([wr, ref]) => chance(wr, ref)).sort((a, b) => a - b);
  for (let i = p.length; i > 0; i--) if (p[i - 1] <= (ERROR * i) / p.length) return (ERROR * i) / p.length;
  return ERROR / Math.max(1, p.length);
}

/** The same for win rates that all compare with one reference. */
export const cutOf = (list, ref) => sureCut(list.map((wr) => [wr, ref]));

/**
 * "few" under REL_MIN matches; "better" or "worse" when the gap with the reference (your usual rate) is sure;
 * "unsure" otherwise (or with no reference).
 * @param {{ n: number, rate?: number | null } | null | undefined} wr
 * @param {number | null | undefined} ref
 * @param {number} cut what the list it belongs to asks for (sureCut, cutOf); alone, 5 %
 */
export function relVerdict(wr, ref, cut = ERROR) {
  if (!wr || !(wr.n >= REL_MIN)) return "few";
  if (ref == null || wr.rate == null || wr.n < SURE_MIN || chance(wr, ref) > cut) return "unsure";
  return wr.rate > ref ? "better" : wr.rate < ref ? "worse" : "unsure";
}

/**
 * One choice or one period against another (with or without, before or after): both are measured, so both count in what
 * chance explains, and both need SURE_MIN matches to be sure.
 */
export function pairVerdict(a, b, cut = ERROR) {
  if (!a || !b || !(a.n >= REL_MIN) || !(b.n >= REL_MIN)) return "few";
  if (a.n < SURE_MIN || b.n < SURE_MIN) return "unsure";
  const both = (a.rate * a.n + b.rate * b.n) / (a.n + b.n), gap = a.rate - b.rate;
  if (!gap || chance({ n: (a.n * b.n) / (a.n + b.n), rate: both + gap }, both) > cut) return "unsure";
  return gap > 0 ? "better" : "worse";
}

export const isSure = (v) => v === "better" || v === "worse";

/** The i18n key of a verdict's words. */
export const relKey = (v) => `rel.${v}`;

/** The class of a gap between two periods or two choices (not of a win %): coloured only when sure. */
export const relClass = (v) => (v === "better" ? "pos" : v === "worse" ? "neg" : v === "few" ? "few" : "");

/** Wilson score interval at 95 %, as on the server (app/analyze/stats.ts). */
function wilson(wins, n, z = 1.96) {
  if (n === 0) return { lo: 0, hi: 1 };
  const p = wins / n, z2 = z * z, denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { lo: Math.max(0, center - margin), hi: Math.min(1, center + margin) };
}

/** Several win rates added up (missing ones skipped), with their interval. */
export function sumWr(list) {
  let wins = 0, losses = 0;
  for (const w of list) {
    if (!w) continue;
    wins += w.wins;
    losses += w.losses;
  }
  const n = wins + losses;
  return { wins, losses, n, rate: n ? wins / n : null, ci: wilson(wins, n) };
}

/** Under this gap with your usual rate, a win % that is not sure reads "as usual" rather than "not yet sure". */
const USUAL_GAP = 0.05;

/** The words of a win % against your usual rate: the verdict's, or "as usual" for a small gap that is not sure, or "a
 * trend" for a larger one that has too few matches yet. */
export function relWordKey(wr, ref, cut = ERROR) {
  const v = relVerdict(wr, ref, cut);
  if (v !== "unsure" || ref == null || wr.rate == null) return relKey(v);
  if (Math.abs(wr.rate - ref) < USUAL_GAP) return "rel.usual";
  return wr.n < SURE_MIN ? "rel.trend" : "rel.unsure";
}
