import { assertEquals } from "./_assert.ts";
import { courseRows, hourRows, takeaways, tone } from "../app/ui/js/fatigue_rows.js";
import { winRate } from "../app/analyze/stats.ts";

const wr = (w: number, l: number) => winRate([...Array(w).fill({ outcome: "win" }), ...Array(l).fill({ outcome: "loss" })]);
const b = (label: string, w: number, l: number) => ({ label, wr: wr(w, l), small: w + l < 10, form: null });

Deno.test("over the session: 11 match ranks become 5 rows that each hold enough matches", () => {
  const byIndex = [b("1", 20, 22), b("2", 22, 19), b("3", 23, 17), b("4", 15, 20), b("5", 16, 17), b("6", 19, 13),
    b("7", 11, 18), b("8", 12, 10), b("9", 14, 8), b("10", 10, 9), b("10+", 131, 91)];
  const rows = courseRows(byIndex);
  assertEquals(rows.map((r) => r.label), [{ one: 1 }, { from: 2, to: 3 }, { from: 4, to: 6 }, { from: 7, to: 10 }, { from: 11 }]);
  assertEquals(rows.map((r) => [r.wr.wins, r.wr.losses]), [[20, 22], [45, 36], [50, 50], [47, 45], [131, 91]]);
  assertEquals(courseRows([b("1", 3, 2), b("2", 0, 0)]).map((r) => r.wr.n), [5], "empty groups are left out");
});

Deno.test("hours: the evening and the night follow each other, hours under 10 matches are grouped", () => {
  const byHour = [b("0", 13, 9), b("1", 2, 1), b("8", 1, 2), b("10", 8, 6), b("13", 4, 1), b("18", 8, 7), b("21", 45, 56), b("23", 57, 28)];
  const rows: { label: string; wr: { wins: number; losses: number } }[] = hourRows(byHour);
  assertEquals(rows.map((r) => r.label), ["10", "18", "21", "23", "0", "other"]);
  assertEquals([rows[5].wr.wins, rows[5].wr.losses], [7, 4], "1 h, 8 h and 13 h together");
  assertEquals(hourRows([...byHour.slice(0, 1), b("10", 8, 6), b("18", 8, 7), b("13", 1, 0)]).map((r: { label: string }) => r.label), ["10", "18", "0"],
    "the other hours together hold 1 match: no row for them");
  // Few matches everywhere: the hours with 3 matches or more, as before, nothing grouped.
  assertEquals(hourRows([b("20", 2, 2), b("21", 1, 1), b("9", 3, 0)]).map((r: { label: string }) => r.label), ["9", "20"]);
});

Deno.test("colours: the side of your average, solid only when sure, grey under 10 matches", () => {
  assertEquals(tone(wr(57, 28), 0.55), { dir: "up", sure: true, few: false });
  assertEquals(tone(wr(8, 3), 0.55), { dir: "up", sure: false, few: false });
  assertEquals(tone(wr(45, 56), 0.55), { dir: "down", sure: true, few: false });
  assertEquals(tone(wr(3, 2), 0.55), { dir: null, sure: false, few: true });
  assertEquals(tone(wr(11, 9), null), { dir: null, sure: false, few: false });
});

Deno.test("each block's lines worth reading: its best and its worst sure gaps, by wins at stake, or nothing", () => {
  // 21 h weighs a little more than 23 h, but both are shown: the best slot and the worst one.
  const rows = [b("21", 45, 56), b("22", 72, 62), b("23", 57, 28), b("12", 11, 4), b("20", 26, 30)];
  assertEquals(takeaways(rows, 0.55).map((x: { row: { label: string }; verdict: string }) => [x.row.label, x.verdict]), [["23", "better"], ["21", "worse"]]);
  assertEquals(takeaways([b("1", 20, 22), b("2", 22, 19)], 0.55), [], "nothing sure");
  assertEquals(takeaways([b("lun", 36, 47), b("dim", 94, 62)], 0.55).map((x: { row: { label: string } }) => x.row.label), ["lun"], "only a worse one");
});
