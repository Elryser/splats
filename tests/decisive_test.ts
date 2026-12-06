import { assertEquals } from "./_assert.ts";
import { buildDecisive, setKind } from "../app/analyze/decisive.ts";
import { row } from "./fixtures/rows.ts";
import type { MatchRow } from "../app/types.ts";

let i = 0;
const at = () => new Date(Date.UTC(2026, 10, 1, 12, i++ * 6)).toISOString();
/** A match of an X set (3/3) or a Series set (5/3), with the counts after it. */
const x = (o: "win" | "loss", wins: number, losses: number, placement = false): MatchRow =>
  row(at(), o, { mode: "x", set: { wins, losses, maxWins: 3, maxLosses: 3, placement } });
const series = (o: "win" | "loss", wins: number, losses: number): MatchRow =>
  row(at(), o, { mode: "anarchy_series", set: { wins, losses, maxWins: 5, maxLosses: 3, placement: false } });

Deno.test("each set match knows what was at stake before it", () => {
  assertEquals(setKind(x("win", 1, 0)), "other");
  assertEquals(setKind(x("win", 3, 0)), "matchPoint", "2-0 before: one win from the set");
  assertEquals(setKind(x("loss", 1, 3)), "elimination", "1-2 before: one loss from losing it");
  assertEquals(setKind(x("win", 3, 2)), "final", "2-2 before");
  assertEquals(setKind(series("win", 5, 2)), "final", "4-2 before in Series");
  assertEquals(setKind(series("loss", 4, 2)), "matchPoint", "4-1 before");
  assertEquals(setKind(x("win", 1, 0, true)), null, "placement");
  assertEquals(setKind(row(at(), "win")), null, "no set");
});

Deno.test("X and Series: win % by stake, and how the sets ended", () => {
  const rows = [
    x("win", 1, 0), x("win", 2, 0), x("win", 3, 0), // 3-0
    x("loss", 0, 1), x("win", 1, 1), x("loss", 1, 2), x("win", 2, 2), x("loss", 2, 3), // 2-3
    series("win", 1, 0), series("loss", 1, 1),
  ];
  const [dx, ds] = buildDecisive(rows);
  assertEquals(dx.mode, "x");
  assertEquals([dx.kinds.matchPoint.n, dx.kinds.matchPoint.wins], [1, 1]);
  assertEquals([dx.kinds.elimination.n, dx.kinds.elimination.wins], [1, 1], "1-2: won");
  assertEquals([dx.kinds.final.n, dx.kinds.final.wins], [1, 0], "2-2: lost");
  assertEquals(dx.kinds.other.n, 5);
  assertEquals(dx.sets, [{ result: "3-0", n: 1 }, { result: "2-3", n: 1 }]);
  assertEquals([dx.setsWon, dx.setsLost], [1, 1]);
  assertEquals([ds.mode, ds.kinds.other.n, ds.setsWon + ds.setsLost], ["anarchy_series", 2, 0]);
});
