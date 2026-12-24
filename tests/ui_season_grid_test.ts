import { assertEquals } from "./_assert.ts";
import { bestDay, seasonGrid } from "../app/ui/js/season_grid.js";

const day = (date: string, wins = 0, losses = 0) => ({ date, n: wins + losses, wins, losses, rate: wins + losses ? wins / (wins + losses) : null });

Deno.test("the season as a grid: Monday on top, one column per week, the months where they start", () => {
  const days = Array.from({ length: 35 }, (_, i) => day(new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10))); // from Tuesday December 1
  const g = seasonGrid(days, 0.5, "2026-12-22");
  assertEquals([g.cells[0].row, g.cells[0].col, g.cells[6].row, g.cells[6].col], [1, 0, 0, 1]);
  assertEquals(g.weeks, 6);
  assertEquals(g.months.map((m: { col: number; date: string }) => [m.col, m.date]), [[0, "2026-12-01"], [4, "2027-01-01"]]);
  assertEquals(g.cells.find((c: { date: string }) => c.date === "2026-12-23")!.future, true);
  assertEquals(g.cells.find((c: { date: string }) => c.date === "2026-12-22")!.future, false);
});

Deno.test("a day's square grows with its matches and takes the colour of its win %", () => {
  const g = seasonGrid([day("2026-12-01", 22, 10), day("2026-12-02", 1, 1), day("2026-12-03"), day("2026-12-04", 9, 11), day("2026-12-05", 3, 9)], 0.55, "2026-12-22");
  assertEquals(g.cells.map((c: { tone: string[] }) => c.tone.join(" ")), ["up solid", "few", "none", "mid", "down"]);
  assertEquals(g.cells[0].size > g.cells[1].size, true);
  assertEquals([g.cells[0].size, g.cells[2].size], [1, 0]);
});

Deno.test("the evening to open first: the best sure one, else the one with the most wins over losses", () => {
  assertEquals(bestDay([day("a", 18, 4), day("b", 12, 10)], 0.55)?.date, "a");
  assertEquals(bestDay([day("a", 5, 4), day("b", 7, 3)], 0.55)?.date, "b");
  assertEquals(bestDay([day("a")], 0.55), null);
});
