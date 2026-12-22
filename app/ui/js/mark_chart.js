// Where to draw the marks (1.5): the rolling curve over real time, each stretch's average, and the flags, on several
// rows when two names would touch. Pure, in shares of the plot (tests/ui_mark_chart_test.ts).
import { relVerdict } from "./reliability.js";

const REL_MIN = 10;

/** What a mark brought: "better", "worse", "unsure", or "few" when either side has under 10 matches. */
export const markVerdict = (m) => (m.before.n < REL_MIN || m.after.n < REL_MIN ? "few" : relVerdict(m.after, m.before.rate));

/** The gap in points, as the figures shown round it; null when a side has no match. */
export const markGap = (m) => (m.before.rate == null || m.after.rate == null ? null : Math.round(m.after.rate * 100) - Math.round(m.before.rate * 100));

/** Flags on rows: a flag starts at its mark, or ends there when it would leave the plot. `width`: the plot in px. */
export function flagRows(marks, width) {
  const ends = [];
  return marks.map((m, i) => {
    const w = (Math.min(24, m.name.length) * 8.4 + 26) / width, left = m.x + w > 1 ? Math.max(0, 1 - w) : m.x;
    let row = ends.findIndex((e) => e + 6 / width <= left);
    if (row < 0) row = ends.length;
    ends[row] = left + w;
    return { ...m, i, left, row };
  });
}

/** null without a mark. x and y are shares (0-1), y from the top. */
export function markChart(d, width = 960) {
  if (!d?.marks.length) return null;
  const t0 = Date.parse(d.from), t1 = Math.max(t0 + 1, Date.parse(d.to));
  const X = (iso) => Math.min(1, Math.max(0, (Date.parse(iso) - t0) / (t1 - t0)));
  const rates = [...d.points.map((p) => p.rate), ...d.periods.filter((p) => p.wr.n).map((p) => p.wr.rate)];
  const lo = Math.max(0, Math.floor(Math.min(0.4, ...rates) * 10) / 10), hi = Math.min(1, Math.ceil(Math.max(0.6, ...rates) * 10) / 10);
  const Y = (r) => (hi - r) / (hi - lo);
  const step = hi - lo > 0.5 ? 0.2 : 0.1;
  const flags = flagRows(d.marks.map((m) => ({ id: m.id, name: m.name, x: X(m.t) })), width);
  return {
    ticks: Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step).filter((v) => v <= hi + 1e-9).map((v) => ({ v, y: Y(v) })),
    line: d.points.map((p) => [X(p.at), Y(p.rate)]),
    segs: d.periods.filter((p) => p.wr.n).map((p) => ({ x0: X(p.from), x1: p.to ? X(p.to) : 1, y: Y(p.wr.rate), rate: p.wr.rate, n: p.wr.n })),
    flags,
    rows: Math.max(1, ...flags.map((f) => f.row + 1)),
  };
}
