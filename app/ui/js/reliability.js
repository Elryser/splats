// One way to say how sure a win % is, on every page (1.3.25), with the words of Builds: under REL_MIN matches
// nothing is judged; with enough, a win % is "sure" when your usual rate lies outside its 95 % interval (the bar
// drawn next to it), and only then does it get a colour.

/** Matches under which a win % is not judged (and not shown big). */
export const REL_MIN = 10;

/**
 * "few" under REL_MIN matches, "better" or "worse" when the reference (your usual rate) is outside the 95 %
 * interval, "unsure" otherwise (or with no reference).
 * @param {{ n: number, ci?: { lo: number, hi: number } } | null | undefined} wr
 * @param {number | null | undefined} ref
 */
export function relVerdict(wr, ref) {
  if (!wr || !(wr.n >= REL_MIN)) return "few";
  if (ref == null || !wr.ci) return "unsure";
  if (wr.ci.lo > ref) return "better";
  if (wr.ci.hi < ref) return "worse";
  return "unsure";
}

/** The i18n key of a verdict's words. */
export const relKey = (v) => `rel.${v}`;

/** The class of a verdict: colour only when sure. */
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

/** The words of a win % against your usual rate: the verdict's, or "as usual" for a small gap that is not sure. */
export function relWordKey(wr, ref) {
  const v = relVerdict(wr, ref);
  if (v === "unsure" && ref != null && wr.rate != null && Math.abs(wr.rate - ref) < USUAL_GAP) return "rel.usual";
  return relKey(v);
}
