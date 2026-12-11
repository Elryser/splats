import { assertEquals } from "./_assert.ts";
import { type PointsLine, pointsBy, type Promotion, promotions, seasonSummaries } from "../app/analyze/anarchy_insights.ts";
import { row } from "./fixtures/rows.ts";
import type { MatchRow, Rule, SeriesEnd } from "../app/types.ts";

// 1.3.11: where Anarchy points come from (per rule, per weapon), promotion attempts and past seasons.
const now = new Date(Date.UTC(2026, 11, 20)); // Chill 2026
let m = 0;
const at = (month = 11, day = 5) => new Date(Date.UTC(2026, month, day, 10) + 600_000 * m++).toISOString();
const end = (e: Partial<SeriesEnd>): SeriesEnd => ({ state: "SUCCEEDED", promo: false, rankUp: false, rankAfter: "S+4", points: 300, ...e });

/** A whole Series: `wins` then `losses` matches, the last one carrying SplatNet's end. */
function series(rule: Rule, weaponId: string, wins: number, losses: number, e: Partial<SeriesEnd>, rank = "S+4", month = 11, max = [5, 3]) {
  const out: MatchRow[] = [];
  let w = 0, l = 0;
  const seq = [...Array(wins).fill("win"), ...Array(losses).fill("loss")] as ("win" | "loss")[];
  seq.forEach((o, i) => {
    if (o === "win") w++;
    else l++;
    out.push(row(at(month), o, {
      mode: "anarchy_series", rule, weaponId, weaponName: weaponId, anarchyRank: rank,
      set: { wins: w, losses: l, maxWins: max[0], maxLosses: max[1], placement: false },
      seriesEnd: i === seq.length - 1 ? end({ rankAfter: rank, ...e }) : null,
    }));
  });
  return out;
}
const open = (rule: Rule, weaponId: string, delta: number, month = 11) =>
  row(at(month), delta > 0 ? "win" : "loss", { mode: "anarchy_open", rule, weaponId, weaponName: weaponId, anarchyRank: "S+4", anarchyPointsDelta: delta });

Deno.test("points by rule: each Series (SplatNet's points minus its entry cost) and each Open match, this season", () => {
  m = 0;
  const rows = [
    ...series("zones", "A", 5, 1, { points: 300 }), // +120 net
    ...series("zones", "A", 2, 3, { state: "FAILED", points: 40 }), // -140 net
    ...series("clams", "B", 5, 0, { points: 340 }), // +160 net
    open("zones", "A", 10), open("clams", "B", -8),
    open("tower", "A", 12, 10), // last season: out
  ];
  assertEquals(pointsBy(rows, "rule", now), [
    { id: "clams", name: "clams", series: { n: 1, net: 160 }, open: { n: 1, net: -8 } },
    { id: "zones", name: "zones", series: { n: 2, net: -20 }, open: { n: 1, net: 10 } },
  ]);
  assertEquals(pointsBy(rows, "weapon", now).map((x: PointsLine) => [x.id, x.series.net + x.open.net]), [["B", 152], ["A", -10]]);
});

Deno.test("points by rule: promotion series and Series without SplatNet's points are left out", () => {
  m = 0;
  const rows = [
    ...series("zones", "A", 3, 0, { promo: true, rankUp: true, rankAfter: "S+10", points: 0 }, "S+9", 11, [3, 3]),
    ...series("zones", "A", 5, 0, { points: null }),
  ];
  assertEquals(pointsBy(rows, "rule", now), []);
});

Deno.test("promotions: attempts per rank, newest first, with whether one succeeded", () => {
  m = 0;
  const rows = [
    ...series("zones", "A", 1, 3, { state: "FAILED", promo: true, rankUp: false, rankAfter: "S+9", points: 0 }, "S+9", 11, [3, 3]),
    ...series("zones", "A", 3, 1, { promo: true, rankUp: true, rankAfter: "S+10", points: 0 }, "S+9", 11, [3, 3]),
    ...series("clams", "A", 3, 0, { promo: true, rankUp: true, rankAfter: "S+20", points: 0 }, "S+19", 11, [3, 3]),
  ];
  const p = promotions(rows);
  assertEquals(p.map((x: Promotion) => [x.from, x.to, x.tries, x.won]), [["S+19", "S+20", 1, true], ["S+9", "S+10", 2, true]]);
});

Deno.test("past seasons: best rank, net points, Series won, best rule; the current season is not one", () => {
  m = 0;
  const rows = [
    ...series("zones", "A", 5, 0, { points: 300 }, "S+4", 10), // Drizzle: +120
    ...series("clams", "A", 2, 3, { state: "FAILED", points: 40 }, "S+6", 9), // Drizzle: -140
    open("clams", "A", 12, 9),
    ...series("zones", "A", 5, 0, { points: 300 }), // Chill (current): out
  ];
  assertEquals(seasonSummaries(rows, now), [{
    id: "2026-drizzle", name: "Drizzle", year: 2026, rankMax: "S+6", net: -8, seriesWon: 1, seriesTotal: 2, matches: 11,
    bestRule: { rule: "zones", net: 120 },
  }]);
});
