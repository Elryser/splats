import { assertEquals } from "./_assert.ts";
import { flagRows, markChart, markGap, markVerdict } from "../app/ui/js/mark_chart.js";
import { winRate } from "../app/analyze/stats.ts";

const wr = (w: number, l: number) => winRate([...Array(w).fill({ outcome: "win" }), ...Array(l).fill({ outcome: "loss" })]);
const day = (d: number) => new Date(Date.UTC(2026, 11, d)).toISOString();

Deno.test("a mark is judged against the stretch before it: both sides are measured, so both count", () => {
  const m = (a: [number, number], b: [number, number]) => ({ before: wr(...a), after: wr(...b) });
  assertEquals([markVerdict(m([104, 100], [157, 79])), markVerdict(m([104, 100], [137, 99])), markVerdict(m([35, 29], [36, 22])), markVerdict(m([5, 2], [36, 22])), markVerdict(m([50, 50], [10, 40])), markVerdict(m([18, 2], [10, 40]))], ["better", "unsure", "unsure", "few", "worse", "unsure"]);
  assertEquals([markGap(m([104, 100], [137, 99])), markGap(m([1, 1], [0, 0]))], [7, null]);
});

Deno.test("flags that would touch go on separate rows, and none leaves the plot", () => {
  const f = flagRows([{ name: "Nouvelle sensi", x: 0.4 }, { name: "DNS japonais", x: 0.45 }, { name: "Sans fil", x: 0.99 }], 960);
  assertEquals(f.map((x: { row: number }) => x.row), [0, 1, 0]);
  assertEquals(f.every((x: { left: number }) => x.left >= 0 && x.left <= 1), true);
  assertEquals(f[2].left < 0.99, true);
});

Deno.test("the chart spans the whole time; stretches without a match draw nothing", () => {
  const c = markChart({
    from: day(1), to: day(21), points: [{ at: day(6), rate: 0.5 }, { at: day(21), rate: 0.75 }],
    periods: [{ from: day(1), to: day(11), wr: wr(5, 5) }, { from: day(11), to: day(16), wr: wr(0, 0) }, { from: day(16), to: null, wr: wr(6, 2) }],
    marks: [{ id: "a", name: "A", t: day(11) }, { id: "b", name: "B", t: day(16) }],
  })!;
  assertEquals(c.flags.map((f: { x: number }) => f.x), [0.5, 0.75]);
  assertEquals(c.segs.map((s: { x0: number; x1: number }) => [s.x0, s.x1]), [[0, 0.5], [0.75, 1]]);
  assertEquals([c.line[0][0], c.line[1][0]], [0.25, 1]);
  assertEquals(c.line.every((p: number[]) => p[1] >= 0 && p[1] <= 1), true);
  assertEquals(markChart({ marks: [] }), null);
});
