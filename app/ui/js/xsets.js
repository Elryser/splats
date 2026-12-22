// Match X by sets (1.4): a rule's gauge from the season's start to your goal, and the curve with one point per set.
// Pure, so it is tested (tests/ui_xsets_test.ts); views/xsets.js draws them.

/** null when the rule has no X Power yet. Without a goal, the gauge fills up to the season's peak. */
export function gauge({ start, now, peak, goal }) {
  if (now == null) return null;
  const from = start ?? now, to = goal ?? Math.max(peak ?? now, now);
  const fill = to > from ? Math.min(1, Math.max(0, (now - from) / (to - from))) : now >= to ? 1 : 0;
  return { from, to, kind: goal != null ? "goal" : "peak", fill: Math.round(fill * 1000) / 1000, reached: goal != null && now >= goal };
}

/** The finished sets as a curve: values[0] is the power before the first one. null under two sets. */
export function setCurve(sets, goal) {
  const done = sets.filter((s) => s.won != null && s.after != null && !s.placement);
  if (done.length < 2) return null;
  const values = [done[0].before ?? done[0].after, ...done.map((s) => s.after)];
  const min = Math.min(...values), max = Math.max(...values), range = Math.max(20, max - min);
  // A goal far above would flatten the curve: it is then written, not drawn.
  const goalShown = goal != null && goal <= max + range && goal >= min - range;
  const lo = Math.min(min, goalShown ? goal : min), hi = Math.max(max, goalShown ? goal : max), pad = (hi - lo || 20) * 0.08;
  let peak = 0;
  done.forEach((s, i) => {
    if (s.after > done[peak].after) peak = i;
  });
  return { values, points: done.map((s, i) => ({ set: s, i: i + 1 })), peak, lo: lo - pad, hi: hi + pad, goalShown };
}

/** Round steps (5, 10, 20, 25, 50, 100…) giving 3 to 6 labels between lo and hi. */
export function niceTicks(lo, hi) {
  const raw = (hi - lo) / 5, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? 10 * mag;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}
