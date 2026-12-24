// The rows of the Sessions page's "Fatigue et tilt" card (1.3.27): match ranks grouped into a few rows that hold
// enough matches, hours from the morning to the night with the quiet ones grouped, the colour of a bar, and the one
// line worth reading in each block. Since 1.3.28 also the ink clock's 24 hours and its centre, the strip of what is
// sure and the scale of the session curve. Pure, so it is tested (tests/ui_fatigue_rows_test.ts).
import { cutOf, isSure, level, relVerdict, SURE_MIN as SOLID_MIN, sumWr } from "./reliability.js";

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

/**
 * How a win % is drawn (1.9.3): its level gives the colour (green, orange, red), pale under 30 matches, grey under 10;
 * `verdict` says whether the gap with your average is sure, for a list whose threshold is `cut` (reliability.js).
 */
export function tone(wr, overall, cut) {
  const few = !(wr.n >= SURE_MIN) || wr.rate == null, verdict = relVerdict(wr, overall, cut);
  return { level: few ? null : level(wr.rate), solid: wr.n >= SOLID_MIN, sure: isSure(verdict), verdict, few };
}

/** What every win % of the card compares with at once: how much each gap must stand out to be sure. */
export const cardCut = (lists, overall) => cutOf(lists.flat().map((r) => r.wr), overall);

/**
 * The block's lines worth reading: its best sure gap above your average and its worst below, each the one that
 * weighs the most wins ((rate − average) × matches); none when nothing is sure.
 */
export function takeaways(rows, overall, cut) {
  const best = { better: null, worse: null };
  for (const row of rows) {
    const verdict = relVerdict(row.wr, overall, cut);
    if (!isSure(verdict)) continue;
    const weight = Math.abs(row.wr.rate - overall) * row.wr.n;
    if (!best[verdict] || weight > best[verdict].weight) best[verdict] = { row, verdict, weight };
  }
  return [best.better, best.worse].filter(Boolean).map(({ row, verdict }) => ({ row, verdict }));
}

/**
 * The 24 hours of the ink clock (1.3.28), 0 h to 23 h: "none" without a match, "few" under SURE_MIN matches,
 * "judged" otherwise, with how sure the gap with your average is.
 */
export function clockHours(byHour, overall, cut) {
  return Array.from({ length: 24 }, (_, h) => {
    const wr = byHour.find((b) => Number(b.label) === h)?.wr ?? sumWr([]);
    const k = tone(wr, overall, cut);
    return { h, wr, kind: !(wr.n > 0) ? "none" : k.few ? "few" : "judged", verdict: k.verdict, sure: k.sure };
  });
}

/** What the clock's centre says before you point at an hour: the sure hour above your average that weighs the
 * most wins, else your average. */
export function clockCentre(hours, overall) {
  let best = null;
  for (const x of hours) {
    if (x.kind !== "judged" || x.verdict !== "better") continue;
    const weight = (x.wr.rate - overall) * x.wr.n;
    if (!best || weight > best.weight) best = { h: x.h, weight };
  }
  return best ? { kind: "best", h: best.h } : { kind: "avg" };
}

/**
 * The "Sûr" strip (1.3.28): the sure gaps of the card's blocks (sections of { kind, rows }), those above your average
 * first, each side by wins at stake, at most `max`. A group of quiet hours is not a slot, so it is left out.
 */
export function sureList(sections, overall, cut, max = 6) {
  const found = [];
  for (const { kind, rows } of sections) {
    for (const row of rows) {
      if (kind === "hour" && row.label === "other") continue;
      const verdict = relVerdict(row.wr, overall, cut);
      if (isSure(verdict)) {
        found.push({ kind, label: row.label, wr: row.wr, verdict, weight: Math.abs(row.wr.rate - overall) * row.wr.n });
      }
    }
  }
  const side = (v) => found.filter((x) => x.verdict === v).sort((a, b) => b.weight - a.weight);
  return [...side("better"), ...side("worse")].slice(0, max).map(({ kind, label, wr, verdict }) => ({ kind, label, wr, verdict }));
}

/** Rounded to the hundredth, so 5-point steps compare equal. */
const hundredth = (x) => Math.round(x * 100) / 100;

/**
 * The y range of the session curve (1.3.28): 5-point steps that hold every row's interval and your average, at
 * least 20 points tall, within 0-100 %.
 */
export function courseScale(rows, overall) {
  const vals = rows.flatMap((r) => (r.wr.n > 0 ? [r.wr.ci.lo, r.wr.ci.hi] : []));
  if (overall != null) vals.push(overall);
  if (!vals.length) return { lo: 0, hi: 1 };
  let lo = Math.floor(Math.min(...vals) * 20 + 1e-9) / 20, hi = Math.ceil(Math.max(...vals) * 20 - 1e-9) / 20;
  if (hi - lo < 0.2) {
    const mid = (lo + hi) / 2;
    lo = mid - 0.1;
    hi = mid + 0.1;
  }
  if (hi > 1) [lo, hi] = [lo - (hi - 1), 1];
  if (lo < 0) [lo, hi] = [0, Math.min(1, hi - lo)];
  return { lo: hundredth(lo), hi: hundredth(hi) };
}

/** The hours written around the clock (1.3.29): every third one and the sure ones; a sure hour takes the place of a
 * neighbour, so two labels never touch, even long ones ("오후 11시" next to "오전 12시"). */
export function dialHours(hours) {
  const sure = new Set(hours.filter((x) => x.kind === "judged" && x.sure).map((x) => x.h));
  return hours.filter((x) => sure.has(x.h) || (x.h % 3 === 0 && !sure.has((x.h + 23) % 24) && !sure.has((x.h + 1) % 24))).map((x) => x.h);
}
