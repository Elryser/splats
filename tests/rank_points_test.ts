import { assertEquals } from "./_assert.ts";
import { rankProgress, rankRange } from "../app/analyze/rank_points.ts";
import { row } from "./fixtures/rows.ts";
import type { MatchRow, SeriesEnd } from "../app/types.ts";

let t = 0;
const at = () => new Date(Date.UTC(2026, 11, 3) + 600_000 * t++).toISOString();
const series = (w: number, l: number, extra: Partial<MatchRow> = {}) =>
  row(at(), l && w < 5 && l <= 3 && extra.outcome !== "win" ? "loss" : "win", {
    mode: "anarchy_series", anarchyRank: "S+0", set: { wins: w, losses: l, maxWins: 5, maxLosses: 3, placement: false }, ...extra,
  });
const end = (e: Partial<SeriesEnd>): SeriesEnd => ({ state: "SUCCEEDED", promo: false, rankUp: false, rankAfter: "S+0", points: 120, ...e });
const now = new Date(Date.UTC(2026, 11, 9));

Deno.test("rank ranges: S+ levels of 350 points from 300, promotion every tenth; S+50 has no ceiling", () => {
  assertEquals(rankRange("S+0"), { lo: 300, hi: 650, charge: 180, promo: false });
  assertEquals(rankRange("S+9"), { lo: 3450, hi: 3800, charge: 180, promo: true });
  assertEquals(rankRange("A+"), { lo: 800, hi: 1100, charge: 130, promo: true });
  assertEquals(rankRange("Z"), null);
});

Deno.test("from your own value: each Series costs its entry at its first match and adds what SplatNet says it earned", () => {
  t = 0;
  const start = { rank: "S+0", points: 400, at: new Date(Date.UTC(2026, 11, 3) - 60_000).toISOString() };
  const rows = [
    series(1, 0), series(2, 0), series(3, 0), series(4, 0), series(5, 0, { seriesEnd: end({ points: 200 }) }),
    row(at(), "win", { mode: "anarchy_open", anarchyRank: "S+0", anarchyPointsDelta: 8 }),
  ];
  const p = rankProgress(rows, start, now)!;
  assertEquals([p.rank, p.points, p.from, p.stopped], ["S+0", 400 - 180 + 200 + 8, "input", null]);
  assertEquals([p.lo, p.hi], [300, 650]);
});

Deno.test("a promotion won sets the value by itself: the bottom of the new rank, no input needed", () => {
  t = 0;
  const rows = [
    series(1, 0, { anarchyRank: "S+9" }), series(2, 0), series(3, 0), series(4, 0),
    series(5, 0, { seriesEnd: end({ promo: true, rankUp: true, rankAfter: "S+10", points: 0 }) }),
    series(0, 1, { anarchyRank: "S+10", outcome: "loss" }), series(0, 2, { outcome: "loss" }),
    series(0, 3, { outcome: "loss", seriesEnd: end({ state: "FAILED", rankAfter: "S+10", points: -40 }) }),
  ];
  const p = rankProgress(rows, null, now)!;
  assertEquals([p.rank, p.points, p.from], ["S+10", 300 - 180 - 40, "promotion"]);
});

Deno.test("a Series whose points SplatNet did not give stops the count there: it says so instead of guessing", () => {
  t = 0;
  const start = { rank: "S+0", points: 400, at: new Date(Date.UTC(2026, 11, 3) - 60_000).toISOString() };
  const rows = [series(1, 0), series(2, 0), series(3, 0), series(4, 0), series(5, 0)];
  const p = rankProgress(rows, start, now)!;
  assertEquals([p.points, p.stopped?.reason], [400 - 180, "missing"]);
});

Deno.test("a new season resets ranks: an older value or promotion is not carried over", () => {
  t = 0;
  const start = { rank: "S+0", points: 400, at: new Date(Date.UTC(2026, 10, 20)).toISOString() }; // Drizzle season
  assertEquals(rankProgress([], start, now), null);
  assertEquals(rankProgress([], { ...start, at: new Date(Date.UTC(2026, 11, 2)).toISOString() }, now)?.points, 400);
});
