import { assertEquals } from "./_assert.ts";
import { anarchySeries } from "../app/analyze/anarchy_series.ts";
import { row } from "./fixtures/rows.ts";
import type { MatchRow, SeriesEnd } from "../app/types.ts";

let t = 0;
const m = (wins: number, losses: number, extra: Partial<MatchRow> = {}) =>
  row(new Date(Date.UTC(2026, 11, 1) + 600_000 * t++).toISOString(), "win", {
    mode: "anarchy_series", anarchyRank: "S+0",
    set: { wins, losses, maxWins: 5, maxLosses: 3, placement: false }, ...extra,
  });
const end = (e: Partial<SeriesEnd>): SeriesEnd => ({ state: "SUCCEEDED", promo: false, rankUp: false, rankAfter: "S+0", points: 120, ...e });

Deno.test("Series rebuilt from the set positions: result, points and rank from SplatNet, newest first, the one in progress apart", () => {
  t = 0;
  const rows = [
    m(0, 1, { outcome: "loss" }), m(1, 1), m(2, 1), m(3, 1), m(4, 1),
    m(5, 1, { seriesEnd: end({ points: 120 }) }),
    m(0, 1, { outcome: "loss", anarchyRank: "S+0" }), m(0, 2, { outcome: "loss" }),
    m(0, 3, { outcome: "loss", seriesEnd: end({ state: "FAILED", points: -36 }) }),
    m(1, 0), m(2, 0), // in progress
    row(new Date(Date.UTC(2026, 11, 2)).toISOString(), "win", { mode: "anarchy_open" }),
  ];
  const s = anarchySeries(rows);
  assertEquals(s.items.map((x) => [x.wins, x.losses, x.won, x.points, x.whole]), [[0, 3, false, -36, true], [5, 1, true, 120, true]]);
  assertEquals(s.items[1].keys.length, 6);
  assertEquals([s.current?.wins, s.current?.losses, s.current?.won], [2, 0, null]);
});

Deno.test("a promotion series: flagged, and the rank it reached; unknown values stay null, never guessed", () => {
  t = 0;
  const rows = [
    m(1, 0, { anarchyRank: "S+9" }), m(2, 0), m(3, 0), m(4, 0),
    m(5, 0, { seriesEnd: end({ promo: true, rankUp: true, rankAfter: "S+10", points: 0 }) }),
    m(3, 1, { anarchyRank: "S+10" }), m(4, 1), // first matches not stored: a partial series
    m(5, 1), // closed, but SplatNet's group was still in progress when fetched
  ];
  const s = anarchySeries(rows);
  assertEquals(s.items[1], { ...s.items[1], promo: true, rankBefore: "S+9", rankAfter: "S+10", rankUp: true, won: true });
  assertEquals([s.items[0].whole, s.items[0].won, s.items[0].points, s.items[0].rankAfter], [false, true, null, null]);
  assertEquals(s.current, null);
});

Deno.test("matches missing between two Series never merge them: a position going back starts a new one", () => {
  t = 0;
  const rows = [m(1, 0), m(2, 0), m(3, 0), /* missing */ m(2, 1), m(3, 1)];
  const s = anarchySeries(rows);
  assertEquals(s.items.length, 0);
  assertEquals([s.current?.wins, s.current?.losses, s.current?.whole, s.current?.keys.length], [3, 1, false, 2]);
});
