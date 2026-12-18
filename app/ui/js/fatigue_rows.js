// The rows of the Sessions page's "Fatigue et tilt" card (1.3.27): match ranks grouped into a few rows that hold
// enough matches, hours from the morning to the night with the quiet ones grouped, the colour of a bar, and the one
// line worth reading in each block. Pure, so it is tested (tests/ui_fatigue_rows_test.ts).
import { relVerdict, sumWr } from "./reliability.js";

/** Matches under which a bar is not judged (the 10 of every page). */
const SURE_MIN = 10;
/** Under this many matches a bar is not even drawn. */
const SHOWN_MIN = 3;

/** Match ranks of a session, grouped: the 1st, 2nd-3rd, 4th-6th, 7th-10th, 11th and later. */
const COURSE = [{ one: 1, of: ["1"] }, { from: 2, to: 3, of: ["2", "3"] }, { from: 4, to: 6, of: ["4", "5", "6"] },
  { from: 7, to: 10, of: ["7", "8", "9", "10"] }, { from: 11, of: ["10+"] }];

/** The win % over the session in 5 rows instead of 11; groups without a match are left out. */
export function courseRows(byIndex) {
  return COURSE.map(({ of, ...label }) => ({ label, wr: sumWr(of.map((l) => byIndex.find((x) => x.label === l)?.wr)) }))
    .filter((r) => r.wr.n > 0);
}

/** 6 h first: the evening runs into the night (21 h, 22 h, 23 h, 0 h, 1 h). */
const hourOrder = (label) => (Number(label) + 18) % 24;

/**
 * The hours with SURE_MIN matches or more, from 6 h on, and the others together in one "other" row (when they hold
 * SHOWN_MIN matches at least). With fewer
 * than 3 such hours (a new account), the hours with SHOWN_MIN matches or more, nothing grouped.
 */
export function hourRows(byHour) {
  const byTime = (a, b) => hourOrder(a.label) - hourOrder(b.label);
  const solid = byHour.filter((b) => b.wr.n >= SURE_MIN).sort(byTime);
  if (solid.length < 3) return byHour.filter((b) => b.wr.n >= SHOWN_MIN).sort(byTime);
  const other = sumWr(byHour.filter((b) => b.wr.n > 0 && b.wr.n < SURE_MIN).map((b) => b.wr));
  return other.n >= SHOWN_MIN ? [...solid, { label: "other", wr: other }] : solid;
}

/** A bar's colour: which side of your average it is on, solid only when the gap is sure, grey under 10 matches. */
export function tone(wr, overall) {
  const few = !(wr.n >= SURE_MIN);
  const dir = few || overall == null || wr.rate == null || wr.rate === overall ? null : wr.rate > overall ? "up" : "down";
  const v = relVerdict(wr, overall);
  return { dir, sure: v === "better" || v === "worse", few };
}

/**
 * The block's lines worth reading: its best sure gap above your average and its worst below, each the one that
 * weighs the most wins ((rate − average) × matches); none when nothing is sure.
 */
export function takeaways(rows, overall) {
  const best = { better: null, worse: null };
  for (const row of rows) {
    const verdict = relVerdict(row.wr, overall);
    if (verdict !== "better" && verdict !== "worse") continue;
    const weight = Math.abs(row.wr.rate - overall) * row.wr.n;
    if (!best[verdict] || weight > best[verdict].weight) best[verdict] = { row, verdict, weight };
  }
  return [best.better, best.worse].filter(Boolean).map(({ row, verdict }) => ({ row, verdict }));
}
