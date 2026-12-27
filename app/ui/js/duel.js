// The match page as a duel (1.4): how much of the band each team holds, and the players of each team from the most
// to the least on one scale. Pure, so it is tested (tests/ui_duel_test.ts); views/duel.js draws it.

/** What the face-to-face can compare. */
export const METRICS = ["ka", "deaths", "specials", "paint"];

/** A side never gets thinner than this: its score has to fit. */
const MIN_SIDE = 0.22;

/** The two scores as they are written: points, or in Turf War (1.9.4) the share of the ground with a decimal; null when SplatNet has none. */
export function scoresOf({ myScore = null, theirScore = null, myPaintRatio = null, theirPaintRatio = null }) {
  if (myScore != null || theirScore != null) return [myScore, theirScore].map((v) => (v == null ? null : { v, unit: "" }));
  return [myPaintRatio, theirPaintRatio].map((v) => (v == null ? null : { v: Math.round(v * 1000) / 10, unit: "%" }));
}

/** [mine, theirs], adding up to 1: the share of the score or of the ground, or only who won when the match has none. */
export function territory({ myScore, theirScore, myPaintRatio = null, theirPaintRatio = null, outcome }) {
  const [a, b] = myScore == null ? [myPaintRatio, theirPaintRatio] : [myScore, theirScore];
  let mine = outcome === "win" ? 0.62 : outcome === "loss" ? 0.38 : 0.5;
  if (a != null && b != null && a + b > 0) mine = a / (a + b);
  mine = Math.round(Math.min(1 - MIN_SIDE, Math.max(MIN_SIDE, mine)) * 1000) / 1000;
  return [mine, Math.round((1 - mine) * 1000) / 1000];
}

/** A player's figure; null when they left before the end (SplatNet gives no stats then). */
function valueOf(p, metric) {
  if (p.kills == null) return null;
  return metric === "ka" ? p.kills + (p.assists ?? 0) : p[metric] ?? 0;
}

/** Each team that has players, sorted by the metric, with its total; `width` is 1 for the match's highest figure. */
export function duelSides(players, metric) {
  const max = Math.max(1, ...players.map((p) => valueOf(p, metric) ?? 0));
  const sides = ["mine", "other1", "other2"].map((team) => {
    const list = players.filter((p) => p.team === team).map((p) => {
      const value = valueOf(p, metric);
      return { p, value, width: (value ?? 0) / max };
    }).sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
    return { team, players: list, total: list.reduce((a, q) => a + (q.value ?? 0), 0) };
  }).filter((s) => s.players.length);
  return { sides, max };
}
