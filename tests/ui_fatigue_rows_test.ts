import { assertEquals } from "./_assert.ts";
import { cardCut, clockCentre, clockHours, courseRows, courseScale, dialHours, hourRows, sureList, takeaways, tone } from "../app/ui/js/fatigue_rows.js";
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

Deno.test("colours: the level of the win %, solid from 30 matches, grey under 10; sure is another matter", () => {
  assertEquals(tone(wr(57, 28), 0.55), { level: "up", solid: true, sure: true, verdict: "better", few: false });
  assertEquals(tone(wr(8, 3), 0.55), { level: "up", solid: false, sure: false, verdict: "unsure", few: false });
  assertEquals(tone(wr(45, 56), 0.55), { level: "mid", solid: true, sure: true, verdict: "worse", few: false });
  assertEquals(tone(wr(3, 2), 0.55), { level: null, solid: false, sure: false, verdict: "few", few: true });
  assertEquals(tone(wr(11, 9), null), { level: "up", solid: false, sure: false, verdict: "unsure", few: false });
  assertEquals(tone(wr(50, 50), 0.6).level, "up", "50 % is green, whatever your average");
});

Deno.test("the card asks more of each gap, since it looks at them all at once (1.9.3)", () => {
  const hours = Array.from({ length: 24 }, (_, i) => b(String(i), 30, 26)), odd = b("x", 45, 56);
  assertEquals([tone(odd.wr, 0.55).sure, tone(odd.wr, 0.55, cardCut([hours, [odd]], 0.55)).sure], [true, false]);
});

Deno.test("each block's lines worth reading: its best and its worst sure gaps, by wins at stake, or nothing", () => {
  // 21 h weighs a little more than 23 h, but both are shown: the best slot and the worst one.
  const rows = [b("21", 45, 56), b("22", 72, 62), b("23", 57, 28), b("12", 11, 4), b("20", 26, 30)];
  assertEquals(takeaways(rows, 0.55).map((x: { row: { label: string }; verdict: string }) => [x.row.label, x.verdict]), [["23", "better"], ["21", "worse"]]);
  assertEquals(takeaways([b("1", 20, 22), b("2", 22, 19)], 0.55), [], "nothing sure");
  assertEquals(takeaways([b("lun", 36, 47), b("dim", 94, 62)], 0.55).map((x: { row: { label: string } }) => x.row.label), ["lun"], "only a worse one");
});

type ClockHour = { h: number; kind: string; verdict: string; sure: boolean; wr: { n: number } };

Deno.test("ink clock: 24 hours in order, empty, under 10 matches or judged against your average", () => {
  const byHour = [b("0", 13, 9), b("1", 2, 1), b("21", 45, 56), b("22", 72, 62), b("23", 57, 28), b("5", 0, 0)];
  const hours: ClockHour[] = clockHours(byHour, 0.55);
  assertEquals(hours.map((x) => x.h), Array.from({ length: 24 }, (_, i) => i));
  assertEquals([hours[5].kind, hours[7].kind, hours[7].wr.n], ["none", "none", 0], "no match, or no bucket at all");
  assertEquals([hours[1].kind, hours[1].verdict], ["few", "few"]);
  assertEquals([hours[23].kind, hours[23].verdict, hours[23].sure], ["judged", "better", true]);
  assertEquals([hours[21].kind, hours[21].verdict, hours[21].sure], ["judged", "worse", true]);
  assertEquals([hours[22].verdict, hours[22].sure], ["unsure", false], "54 % on 134 matches: below, not sure");
});

Deno.test("ink clock centre: your best sure hour, else your average", () => {
  const hours = clockHours([b("21", 45, 56), b("22", 72, 62), b("23", 57, 28), b("12", 11, 4)], 0.55);
  assertEquals(clockCentre(hours, 0.55), { kind: "best", h: 23 });
  assertEquals(clockCentre(clockHours([b("21", 45, 56), b("12", 11, 4)], 0.55), 0.55), { kind: "avg" }, "only a worse hour is sure");
  assertEquals(clockCentre(clockHours([], 0.55), 0.55), { kind: "avg" });
});

Deno.test("the Sûr strip: the sure gaps of every block, above your average first, by wins at stake", () => {
  const list: { kind: string; label: string; verdict: string }[] = sureList([
    { kind: "hour", rows: [b("21", 45, 56), b("22", 72, 62), b("23", 57, 28), b("other", 27, 20)] },
    { kind: "day", rows: [b("1", 36, 47), b("0", 94, 62)] },
    { kind: "course", rows: [b("x", 20, 22)] },
  ], 0.55);
  assertEquals(list.map((x) => [x.kind, x.label, x.verdict]), [["hour", "23", "better"], ["hour", "21", "worse"], ["day", "1", "worse"]]);
  assertEquals(sureList([{ kind: "hour", rows: [b("other", 90, 10)] }], 0.55), [], "a group of quiet hours is not one slot");
  assertEquals(sureList([{ kind: "day", rows: [b("0", 90, 30), b("1", 36, 47), b("2", 80, 20)] }], 0.55, undefined, 2).map((x: { label: string }) => x.label), ["2", "0"],
    "at most max, the strongest kept");
});

Deno.test("the session curve's scale: 5-point steps holding every interval and your average, 20 points tall at least", () => {
  const rows = courseRows([b("1", 20, 22), b("2", 22, 19), b("3", 23, 17), b("4", 15, 20), b("5", 16, 17), b("6", 19, 13),
    b("7", 11, 18), b("8", 12, 10), b("9", 14, 8), b("10", 10, 9), b("10+", 131, 91)]);
  assertEquals(courseScale(rows, 0.55), { lo: 0.3, hi: 0.7 });
  assertEquals(courseScale([{ label: {}, wr: wr(5000, 5000) }], 0.5), { lo: 0.4, hi: 0.6 }, "a tight interval still gets 20 points");
  assertEquals(courseScale([{ label: {}, wr: wr(10, 0) }], 0.9), { lo: 0.7, hi: 1 }, "never above 100 %");
});

Deno.test("ink clock dial: every third hour and the sure ones, which take the place of a neighbour", () => {
  const hours = clockHours([b("21", 45, 56), b("22", 72, 62), b("23", 57, 28)], 0.55);
  assertEquals(dialHours(hours), [3, 6, 9, 12, 15, 18, 21, 23], "23 h is sure: 0 h next to it is not written");
  assertEquals(dialHours(clockHours([], 0.55)), [0, 3, 6, 9, 12, 15, 18, 21]);
});
