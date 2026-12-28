// The maps of a scrim (1.9.5): SPLATS draws them, fairly or on what the team does worst, never twice the same map and never twice the
// same mode in a row; then, map after map, it ranks what is left. Pure (tests/ui_set_draw_test.ts).
import { prepVerdict, prepWeight } from "./set_prep.js";

export const DRAWS = ["fair", "weak"], SIZES = [3, 5, 7, 9, 11, 13];
export const keyOf = (c) => `${c.rule}|${c.stageId}`;
/** Matches a win % is pulled towards the average by: three losses do not make a weak point of a map. */
const PULL = 4;

/** Every map and mode that may come up: those of the tournament, else all of them, with the team's record on each. */
export function poolOf({ maps, cells, stages, rules }) {
  const none = { wr: { n: 0, wins: 0, losses: 0, rate: null }, vs: { wins: 0, losses: 0 } }, by = new Map(cells.map((c) => [keyOf(c), c]));
  return maps.length ? cells : rules.flatMap((rule) => stages.map((s) => by.get(`${rule}|${s.stageId}`) ?? { ...none, ...s, rule }));
}

/** How likely a map is drawn on the weak points: the lower the team's win % there, the more. One never played counts as average. */
const weak = (c, avg) => Math.max(0.03, 0.95 - (c.wr.wins + PULL * avg) / (c.wr.wins + c.wr.losses + PULL)) ** 3;
function among(list, weight, rnd) {
  const sum = list.reduce((a, c) => a + weight(c), 0);
  let x = rnd() * sum;
  return list.find((c) => (x -= weight(c)) < 0) ?? list.at(-1);
}

/**
 * @param {any[]} pool @param {number} n
 * @param {{ kind?: string, avg?: number | null, rnd?: () => number, keep?: (string | null)[] }} [o] `keep`: the lines that stay as they are, by key
 * @returns {string[]} "rule|stageId", in order; shorter when the pool is too small
 */
export function drawMaps(pool, n, { kind = "fair", avg = 0.5, rnd = Math.random, keep = [] } = {}) {
  const by = new Map(pool.map((c) => [keyOf(c), c])), out = Array.from({ length: n }, (_, i) => by.get(keep[i]) ?? null), stage = (c) => c?.stageId;
  for (let i = 0; i < n; i++) {
    if (out[i]) continue;
    const stages = new Set(out.map(stage)), keys = new Set(out.filter(Boolean).map(keyOf)), near = new Set([out[i - 1]?.rule, out[i + 1]?.rule]);
    const fresh = pool.filter((c) => !keys.has(keyOf(c)));
    // A new map in another mode than its neighbours; then, when the pool runs out, a map again, or a mode again, but never both alike.
    const can = [(c) => !stages.has(c.stageId) && !near.has(c.rule), (c) => !near.has(c.rule), () => true].map((f) => fresh.filter(f)).find((l) => l.length);
    if (!can) break;
    // The modes come up as often as each other, give or take one on the weak points.
    const count = (r) => out.filter((c) => c?.rule === r).length, least = Math.min(...can.map((c) => count(c.rule))), room = kind === "weak" ? 1 : 0, turn = can.filter((c) => count(c.rule) <= least + room);
    if (kind === "weak") out[i] = among(turn, (c) => weak(c, avg ?? 0.5), rnd);
    else {
      const rules = [...new Set(turn.map((c) => c.rule))], rule = rules[Math.floor(rnd() * rules.length)];
      out[i] = among(turn.filter((c) => c.rule === rule), () => 1, rnd);
    }
  }
  return out.filter(Boolean).map(keyOf);
}

/** Where the scrim is: each line with what became of it, by hand or from the matches played since, and the score. */
export function runOf(run) {
  const left = [...run.played ?? []];
  const lines = run.list.map((k) => {
    const i = left.findIndex((p) => p.key === k), p = i < 0 ? null : left.splice(i, 1)[0], hand = run.done?.[k] ?? null;
    return { key: k, outcome: hand ?? p?.outcome ?? null, match: p?.match ?? null, byHand: !!hand };
  });
  // Maps played that were not drawn count in the score as well.
  const all = [...lines.map((l) => l.outcome), ...left.map((p) => p.outcome)], n = (o) => all.filter((x) => x === o).length;
  return { lines, others: left, wins: n("win"), losses: n("loss"), next: lines.findIndex((l) => !l.outcome) };
}

/** What is left once these maps are played: what to ask for, the best first, and what to refuse, the worst first. */
export function leftToPlay(pool, played, avg) {
  const gone = new Set(played), stages = new Set([...gone].map((k) => k.slice(k.indexOf("|") + 1)));
  const left = pool.filter((c) => !gone.has(keyOf(c)) && !stages.has(c.stageId)).map((c) => ({ ...c, verdict: prepVerdict(c), weight: prepWeight(c, avg) })).sort((a, b) => b.weight - a.weight);
  const seen = left.filter((c) => c.wr.n || c.vs.wins + c.vs.losses);
  return { n: left.length, ask: seen.filter((c) => c.weight > 0).slice(0, 4), avoid: seen.filter((c) => c.weight < 0).reverse().slice(0, 3) };
}
