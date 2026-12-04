// Win factors (spec §8): logistic regression of the result on standardized per-minute stats,
// 95 % interval by bootstrap, hidden under 60 matches.
import { byMatch, perMinute, type TeamRow } from "./performance.ts";

export const MIN_MATCHES = 60;
const STATS = ["kills", "assists", "deaths", "specials", "paint"] as const;
type Stat = typeof STATS[number];

function fit(X: number[][], y: number[], iters = 400, lr = 0.3): number[] {
  const k = X[0].length;
  const w = new Array(k + 1).fill(0);
  for (let it = 0; it < iters; it++) {
    const g = new Array(k + 1).fill(0);
    for (let i = 0; i < X.length; i++) {
      let z = w[0];
      for (let j = 0; j < k; j++) z += w[j + 1] * X[i][j];
      const err = 1 / (1 + Math.exp(-z)) - y[i];
      g[0] += err;
      for (let j = 0; j < k; j++) g[j + 1] += err * X[i][j];
    }
    for (let j = 0; j <= k; j++) w[j] -= (lr * g[j]) / X.length + (j ? 0.001 * w[j] : 0);
  }
  return w.slice(1);
}

/** Small deterministic PRNG so the bootstrap gives the same answer for the same data. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

export function winFactors(rows: TeamRow[], seed = 1, resamples = 200) {
  const ms = byMatch(rows).filter((m) => m.self.outcome === "win" || m.self.outcome === "loss");
  const n = ms.length;
  if (n < MIN_MATCHES) return { n, enough: false, factors: [] as { stat: Stat; coef: number; lo: number; hi: number }[] };
  const raw = ms.map((m) => perMinute(m.self));
  const mean = STATS.map((s) => raw.reduce((a, r) => a + r[s], 0) / n);
  const sd = STATS.map((s, j) => Math.sqrt(raw.reduce((a, r) => a + (r[s] - mean[j]) ** 2, 0) / n) || 1);
  const X = raw.map((r) => STATS.map((s, j) => (r[s] - mean[j]) / sd[j]));
  const y = ms.map((m) => (m.self.outcome === "win" ? 1 : 0));
  const coef = fit(X, y);
  const rand = rng(seed);
  const boots: number[][] = [];
  for (let b = 0; b < resamples; b++) {
    const idx = Array.from({ length: n }, () => Math.floor(rand() * n));
    boots.push(fit(idx.map((i) => X[i]), idx.map((i) => y[i]), 150));
  }
  const factors = STATS.map((stat, j) => {
    const vals = boots.map((b) => b[j]).sort((a, b) => a - b);
    return { stat, coef: coef[j], lo: vals[Math.floor(0.025 * resamples)], hi: vals[Math.ceil(0.975 * resamples) - 1] };
  }).sort((a, b) => Math.abs(b.coef) - Math.abs(a.coef));
  return { n, enough: true, factors };
}
