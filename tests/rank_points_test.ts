import { assertEquals } from "./_assert.ts";
import { anarchyPointsOf, goalPlan, type RankProgress, rankProgress, rankProjection, rankRange } from "../app/analyze/rank_points.ts";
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
    series(0, 1, { anarchyRank: "S+10", outcome: "loss" }), series(0, 2, { anarchyRank: "S+10", outcome: "loss" }),
    series(0, 3, { anarchyRank: "S+10", outcome: "loss", seriesEnd: end({ state: "FAILED", rankAfter: "S+10", points: -40 }) }),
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

// 1.3.11: a new season resets the rank, and SPLATS applies it itself (S+10 and up → S+0, S+0 to S+9 → S, below S+
// two ranks under the best one reached), at 300 points, so a value entered once carries from season to season.
const nov = (d: number, h = 12) => new Date(Date.UTC(2026, 10, d, h)).toISOString(); // Drizzle 2026 (Sept–Nov)
const dec = (d: number, h = 12) => new Date(Date.UTC(2026, 11, d, h)).toISOString(); // Chill 2026 (Dec–Feb)
const open = (iso: string, rank: string | null, delta: number) =>
  row(iso, "win", { mode: "anarchy_open", anarchyRank: rank, anarchyPointsDelta: delta });

Deno.test("season reset: S+12 at the end of a season is S+0 at 300 points in the next, with no new input", () => {
  const p = rankProgress([], { rank: "S+12", points: 1100, at: nov(20) }, now)!;
  assertEquals([p.rank, p.points, p.from, p.since], ["S+0", 300, "reset", dec(1, 0)]);
});

Deno.test("season reset: under S+10 you go back to S at 300 points", () => {
  const p = rankProgress([open(nov(21), "S+4", 30)], { rank: "S+4", points: 1800, at: nov(20) }, now)!;
  assertEquals([p.rank, p.points, p.from], ["S", 300, "reset"]);
});

Deno.test("season reset: below S+, two ranks under the best rank reached (A+ → A-)", () => {
  const p = rankProgress([], { rank: "A+", points: 900, at: nov(20) }, now)!;
  assertEquals([p.rank, p.points], ["A-", 300]);
});

Deno.test("season reset: the rank SplatNet gives on the season's first match wins over the rule (X top players → S+0)", () => {
  const rows = [open(nov(21), "S+4", 10), open(dec(3), "S+0", 8)];
  const p = rankProgress(rows, { rank: "S+4", points: 1800, at: nov(20) }, now)!;
  assertEquals([p.rank, p.points, p.from], ["S+0", 308, "reset"]);
});

Deno.test("season reset: with a previous season stored, the new season's first match is a starting point by itself", () => {
  const rows = [open(nov(21), "S+3", 10), open(dec(3), "S", 5), open(dec(4), "S", 7)];
  const p = rankProgress(rows, null, now)!;
  assertEquals([p.rank, p.points, p.from, p.since], ["S", 312, "reset", dec(1, 0)]);
});

Deno.test("season reset: without the rank on the first match, the rule applies in the middle of the count", () => {
  const rows = [open(nov(21), "S+3", 50), open(dec(2), null, 10)];
  const p = rankProgress(rows, { rank: "S+3", points: 1600, at: nov(20) }, now)!;
  assertEquals([p.rank, p.points], ["S", 310]);
});

Deno.test("season reset: two seasons in a row (S+12 → S+0 → S)", () => {
  const p = rankProgress([], { rank: "S+12", points: 1100, at: new Date(Date.UTC(2026, 6, 10)).toISOString() }, now)!; // Sizzle
  assertEquals([p.rank, p.points], ["S", 300]);
});

Deno.test("season reset: a value you enter after the reset wins", () => {
  const p = rankProgress([], { rank: "S+1", points: 700, at: dec(2) }, now)!;
  assertEquals([p.rank, p.points, p.from], ["S+1", 700, "input"]);
});

Deno.test("no value, no promotion and no earlier season stored: nothing to count from", () => {
  assertEquals(rankProgress([open(dec(3), "S+3", 5)], null, now), null);
});

// 1.3.10 fix: outside a promotion rank, reaching the top of the range moves you up at once (S+3 → S+4), with no
// promotion series; SplatNet's rank on a match is the one before it, so the last match does not say so.
Deno.test("reaching the top of a rank that needs no promotion moves you up at once, points kept (Open)", () => {
  t = 0;
  const start = { rank: "S+3", points: 1650, at: new Date(Date.UTC(2026, 11, 3) - 60_000).toISOString() };
  const rows = [row(at(), "win", { mode: "anarchy_open", anarchyRank: "S+3", anarchyPointsDelta: 55 })];
  const p = rankProgress(rows, start, now)!;
  assertEquals([p.rank, p.points, p.lo, p.hi, p.promoReady], ["S+4", 1705, 1700, 2050, false]);
});

Deno.test("the same at the end of a Series that SplatNet reports with the rank it started at", () => {
  t = 0;
  const start = { rank: "S+3", points: 1600, at: new Date(Date.UTC(2026, 11, 3) - 60_000).toISOString() };
  const rows = [
    series(1, 0, { anarchyRank: "S+3" }), series(2, 0, { anarchyRank: "S+3" }), series(3, 0, { anarchyRank: "S+3" }),
    series(4, 0, { anarchyRank: "S+3" }), series(5, 0, { anarchyRank: "S+3", seriesEnd: end({ rankAfter: "S+3", points: 285 }) }),
  ];
  const p = rankProgress(rows, start, now)!;
  assertEquals([p.rank, p.points], ["S+4", 1600 - 180 + 285]);
});

Deno.test("a promotion rank does not move up by points: S+9 at its top waits for its promotion series", () => {
  t = 0;
  const start = { rank: "S+9", points: 3700, at: new Date(Date.UTC(2026, 11, 3) - 60_000).toISOString() };
  const rows = [row(at(), "win", { mode: "anarchy_open", anarchyRank: "S+9", anarchyPointsDelta: 150 })];
  const p = rankProgress(rows, start, now)!;
  assertEquals([p.rank, p.points, p.promoReady], ["S+9", 3850, true]);
});

Deno.test("season reset: a count stopped by a missing match starts again at the next season (300 points)", () => {
  const rows = [open(nov(21), "S+11", 10), row(nov(22), "win", { mode: "anarchy_open", anarchyRank: "S+11", anarchyPointsDelta: null }),
    open(nov(23), "S+12", 6)];
  const p = rankProgress(rows, { rank: "S+11", points: 700, at: nov(20) }, now)!;
  assertEquals([p.rank, p.points, p.from, p.stopped], ["S+0", 300, "reset", null]);
  // In the same season, it still says where it stopped, with the values from before.
  const q = rankProgress(rows, { rank: "S+11", points: 700, at: nov(20) }, new Date(Date.UTC(2026, 10, 25)))!;
  assertEquals([q.rank, q.points, q.stopped?.at], ["S+11", 710, nov(22)]);
});

Deno.test("season reset: a first stored match above S+0 is not the season's first (a reset never gives more)", () => {
  const rows = [open(nov(21), "S+3", 10), open(dec(5), "S+3", 5)];
  assertEquals(rankProgress(rows, null, now), null);
  // With a count running, matches were missed since the reset: it stops there and says so, instead of guessing.
  const p = rankProgress(rows, { rank: "S+3", points: 1500, at: nov(20) }, now)!;
  assertEquals([p.rank, p.points, p.stopped?.at], ["S", 300, dec(5)]);
});

// 1.3.11: the count checks itself against the rank SplatNet shows on each match (the rank before it).
Deno.test("SplatNet moves you up one rank the count had not reached: it resets to the bottom of that rank, estimated", () => {
  const rows = [open(dec(3), "S+3", 10), open(dec(4), "S+4", 10)];
  const p = rankProgress(rows, { rank: "S+3", points: 1400, at: dec(2) }, now)!;
  assertEquals([p.rank, p.points, p.stopped, p.estimated], ["S+4", 1710, null, { at: dec(4), rank: "S+4" }]);
});

Deno.test("the same when a Series ends one rank above the count", () => {
  const s3 = (w: number, extra: Partial<MatchRow> = {}) => series(w, 0, { anarchyRank: "S+3", ...extra });
  t = 0;
  const rows = [s3(1), s3(2), s3(3), s3(4), s3(5, { seriesEnd: end({ rankAfter: "S+4", points: 250 }) })];
  const p = rankProgress(rows, { rank: "S+3", points: 1300, at: dec(2) }, now)!;
  assertEquals([p.rank, p.points, p.estimated?.rank], ["S+4", 1700, "S+4"]);
});

Deno.test("SplatNet several ranks above the count (matches missed): it stops and says so, values from before", () => {
  const rows = [open(dec(3), "S+2", 10), open(dec(4), "S+23", 10), open(dec(5), "S+23", 8)];
  const p = rankProgress(rows, { rank: "S+2", points: 1100, at: dec(2) }, now)!;
  assertEquals([p.rank, p.points, p.stopped], ["S+2", 1110, { reason: "mismatch", at: dec(4), seen: "S+23" }]);
});

Deno.test("SplatNet under the count (the value was too high): it stops and says so", () => {
  const rows = [open(dec(3), "S+3", 60), open(dec(4), "S+3", 10)];
  const p = rankProgress(rows, { rank: "S+3", points: 1680, at: dec(2) }, now)!;
  assertEquals([p.rank, p.points, p.stopped?.reason, p.stopped?.seen], ["S+4", 1740, "mismatch", "S+3"]);
});

Deno.test("after a stop, the next promotion won starts the count again, exact", () => {
  const rows = [open(dec(3), "S+2", 10), open(dec(4), "S+23", 10),
    series(1, 0, { anarchyRank: "S+29", playedAt: dec(6, 10) }),
    series(3, 0, { anarchyRank: "S+29", playedAt: dec(6, 11), set: { wins: 3, losses: 0, maxWins: 3, maxLosses: 3, placement: false },
      seriesEnd: end({ promo: true, rankUp: true, rankAfter: "S+30", points: 0 }) }),
    open(dec(7), "S+30", 12)];
  const p = rankProgress(rows, { rank: "S+2", points: 1100, at: dec(2) }, now)!;
  assertEquals([p.rank, p.points, p.from, p.stopped, p.estimated], ["S+30", 312, "promotion", null, null]);
});

// 1.3.11: battles missed between two syncs (recorded by the sync) and a rank reset done in the game.
Deno.test("battles missed between two syncs stop the count where they were missed", () => {
  const rows = [open(dec(3), "S+3", 10), open(dec(6), "S+3", 5)];
  const gaps = [{ from: dec(3), to: dec(6) }];
  const p = rankProgress(rows, { rank: "S+3", points: 1400, at: dec(2) }, now, gaps)!;
  assertEquals([p.points, p.stopped], [1410, { reason: "gap", at: dec(6), seen: null }]);
});

Deno.test("a gap before the starting point does not matter", () => {
  const rows = [open(dec(3), "S+3", 10), open(dec(6), "S+3", 5), open(dec(8), "S+3", 7)];
  const p = rankProgress(rows, { rank: "S+3", points: 1400, at: dec(7) }, now, [{ from: dec(3), to: dec(6) }])!;
  assertEquals([p.points, p.stopped], [1407, null]);
});

Deno.test("a gap across a season change: the new season's first stored match is not a starting point", () => {
  const rows = [open(nov(21), "S+3", 10), open(dec(3), "S", 5)];
  assertEquals(rankProgress(rows, null, now, [{ from: nov(21), to: dec(3) }]), null);
});

Deno.test("a rank lower on SplatNet than on the match before, in the same season: a rank reset done in the game", () => {
  const rows = [open(dec(3), "S+5", 10), open(dec(4), "S+1", 5)];
  const p = rankProgress(rows, { rank: "S+5", points: 2100, at: dec(2) }, now)!;
  assertEquals([p.rank, p.points, p.stopped], ["S+5", 2110, { reason: "manual", at: dec(4), seen: "S+1" }]);
});


// 1.3.11: how many Series won (or Open wins) the rest of the rank takes, from what yours earn.
const prog = (rank: string, points: number, extra: Partial<RankProgress> = {}): RankProgress => {
  const r = rankRange(rank)!;
  return { rank, points, lo: r.lo, hi: r.hi, promoReady: false, from: "input", since: dec(1), asOf: dec(9), stopped: null, estimated: null, ...extra };
};
const wonSeries = (pts: number) => {
  const rows = [1, 2, 3, 4].map((w) => series(w, 0, { anarchyRank: "S+4" }));
  return [...rows, series(5, 0, { anarchyRank: "S+4", seriesEnd: end({ rankAfter: "S+4", points: pts }) })];
};
const openWins = (n: number, d: number) => Array.from({ length: n }, () => row(at(), "win", { mode: "anarchy_open", anarchyRank: "S+4", anarchyPointsDelta: d }));

Deno.test("projection: Series won needed (their average earnings minus the entry cost) and Open wins needed", () => {
  t = 0;
  const rows = [...wonSeries(280), ...wonSeries(300), ...wonSeries(320), ...openWins(5, 10)];
  assertEquals(rankProjection(rows, prog("S+4", 1800)), { target: "S+5", series: 3, open: 25, seriesNet: 120, openWin: 10 });
});

Deno.test("projection: on a promotion rank the target is the promotion series", () => {
  t = 0;
  const rows = [...wonSeries(300), ...wonSeries(300), ...wonSeries(300)];
  assertEquals(rankProjection(rows, prog("S+9", 3700))?.target, null);
});

Deno.test("projection: none without enough history, while the count waits, or once the promotion can be played", () => {
  t = 0;
  const rows = [...wonSeries(300), ...openWins(4, 10)];
  assertEquals(rankProjection(rows, prog("S+4", 1800)), null);
  const enough = [...wonSeries(300), ...wonSeries(300), ...wonSeries(300)];
  assertEquals(rankProjection(enough, prog("S+4", 1800, { stopped: { reason: "gap", at: dec(5), seen: null } })), null);
  assertEquals(rankProjection(enough, prog("S+9", 3800, { promoReady: true })), null);
});

Deno.test("projection: Series that earn less than they cost give no Series count", () => {
  t = 0;
  const rows = [...wonSeries(150), ...wonSeries(160), ...wonSeries(170), ...openWins(5, 12)];
  assertEquals(rankProjection(rows, prog("S+4", 1990)), { target: "S+5", series: null, open: 5, seriesNet: -20, openWin: 12 });
});

// 1.3.11: the season's points curve, the points of a session, and the plan to a rank goal.
Deno.test("trail: the count after each match, with the starting point and the season reset", () => {
  const rows = [open(nov(21), "S+3", 50), open(dec(3), "S", 5), open(dec(4), "S", 7)];
  const p = rankProgress(rows, { rank: "S+3", points: 1600, at: nov(20) }, now)!;
  assertEquals(p.trail, [
    { at: dec(1, 0), points: 300, rank: "S" }, { at: dec(3), points: 305, rank: "S" }, { at: dec(4), points: 312, rank: "S" },
  ]);
});

Deno.test("session points: Open points, a Series' entry cost at its first match and SplatNet's points at its end", () => {
  t = 0;
  const s4 = (w: number, l: number, extra: Partial<MatchRow> = {}) => series(w, l, { anarchyRank: "S+4", ...extra });
  const rows = [s4(1, 0), s4(2, 0), s4(3, 0), s4(4, 0), s4(5, 0, { seriesEnd: end({ rankAfter: "S+4", points: 300 }) }), open(dec(3), "S+4", 9)];
  assertEquals(anarchyPointsOf(rows), { net: -180 + 300 + 9, complete: true });
  // A Series begun before the session: only its end counts; a match without its points makes the total partial.
  assertEquals(anarchyPointsOf(rows.slice(2, 5)), { net: 300, complete: true });
  assertEquals(anarchyPointsOf([...rows, open(dec(4), "S+4", null as unknown as number)]), { net: 129, complete: false });
  assertEquals(anarchyPointsOf([row(dec(3), "win")]), null);
});

Deno.test("goal plan: points to gain across ranks, promotions on the way, Series won needed and the pace to the season end", () => {
  const p = prog("S+7", 2800); // S+7: 2750–3100; S+8: 3100–3450; S+9 (promotion): 3450–3800; then S+10 from 300
  const pr = { target: "S+8", series: 3, open: 30, seriesNet: 120, openWin: 10 };
  const g = goalPlan(p, pr, "S+11", now)!;
  // 300 (to S+8) + 350 (S+8) + 350 (S+9, up to its promotion) + 350 (S+10) = 1350 points, 1 promotion.
  assertEquals([g.points, g.promotions, g.series, g.open, g.days], [1350, 1, 12 + 1, 135, 82]); // 9 Dec → 1 Mar
  assertEquals(goalPlan(p, pr, "S+7", now), null); // already there
  assertEquals(goalPlan(p, null, "S+11", now)?.series, null); // no history: points and promotions only
});

