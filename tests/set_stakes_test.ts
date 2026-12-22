import { assertEquals } from "./_assert.ts";
import { setStakes, xSetList } from "../app/analyze/set_stakes.ts";
import { row } from "./fixtures/rows.ts";
import type { MatchRow } from "../app/types.ts";

/** One X set: the outcomes in order, the X Power before it and how much it moved at the end. Each set gets its own hour. */
let hour = 8;
function xset(day: string, pattern: string, xp: number, delta: number, extra: Partial<MatchRow> = {}): MatchRow[] {
  let w = 0, l = 0;
  const hh = String(hour++ % 24).padStart(2, "0");
  return [...pattern].map((c, i) => {
    if (c === "W") w++;
    else l++;
    const last = i === pattern.length - 1;
    return row(`${day}T${hh}:${String(10 + i * 7).padStart(2, "0")}:00Z`, c === "W" ? "win" : "loss", {
      mode: "x", xpBefore: xp, xpAfter: last ? xp + delta : xp,
      set: { wins: w, losses: l, maxWins: 3, maxLosses: 3, placement: false }, ...extra,
    });
  });
}

// Chill Season 2026 starts on December 1: December 9-10 is its week 1, February 3 its week 9.
const early = [
  ...xset("2026-12-09", "WWW", 2400, 30), ...xset("2026-12-09", "WWW", 2430, 32), ...xset("2026-12-10", "WWW", 2462, 28),
  ...xset("2026-12-10", "LLL", 2490, -26), ...xset("2026-12-10", "LLL", 2464, -28), ...xset("2026-12-10", "LLL", 2436, -30),
];
const late = [...xset("2027-02-03", "WWW", 2500, 12), ...xset("2027-02-03", "WWW", 2512, 14)];

Deno.test("set stakes: the XP each score brought at the same moment of the season", () => {
  const s = setStakes([...early, ...late], new Date("2026-12-10T22:00:00Z"));
  assertEquals(s.week, 1);
  const s30 = s.scores.find((x) => x.score === "3-0")!;
  assertEquals([s30.xp, s30.n, s30.from], [30, 3, "moment"]);
  assertEquals(s.scores.map((x) => x.score), ["3-0", "3-1", "3-2", "2-3", "1-3", "0-3"]);
  assertEquals(s.scores.find((x) => x.score === "0-3")!.xp, -28);
  assertEquals(s.scores.find((x) => x.score === "3-1")!.n, 0);
});

Deno.test("set stakes: under 3 sets at that moment, every set of that score", () => {
  const s = setStakes([...early, ...late], new Date("2027-02-03T22:00:00Z"));
  assertEquals(s.week, 9);
  const s30 = s.scores.find((x) => x.score === "3-0")!;
  assertEquals([s30.xp, s30.n, s30.from], [28, 5, "all"]);
});

Deno.test("set stakes: the share of sets to win to climb, from the average gain and loss", () => {
  const s = setStakes(early, new Date("2026-12-10T22:00:00Z"));
  assertEquals(Math.round(s.breakEven! * 1000), 483); // 28 / (30 + 28)
  assertEquals([s.won, s.lost], [3, 3]);
});

Deno.test("set stakes: placement and unfinished sets are left out, a set must start at its first match", () => {
  const placement = xset("2026-12-09", "WWW", 2000, 400).map((r) => ({ ...r, set: { ...r.set!, placement: true } }));
  const unfinished = xset("2026-12-10", "WW", 2400, 0);
  const headless = xset("2026-12-10", "WWW", 2400, 30).slice(1); // its first match is missing
  const s = setStakes([...placement, ...unfinished, ...headless], new Date("2026-12-10T22:00:00Z"));
  assertEquals(s.scores.every((x) => x.n === 0), true);
  assertEquals(s.breakEven, null);
});

Deno.test("the list of sets keeps each one with its matches, its X Power before and after (1.4)", () => {
  const list = xSetList([...xset("2026-12-09", "WLWW", 2400, 26), ...xset("2026-12-10", "LLWL", 2426, -20)]);
  assertEquals(list.map((s) => [s.score, s.won, s.before, s.after, s.xp, s.whole]), [["3-1", true, 2400, 2426, 26, true], ["1-3", false, 2426, 2406, -20, true]]);
  assertEquals(list[0].matches.map((m) => m.outcome), ["win", "loss", "win", "win"]);
  assertEquals(list[0].at > list[0].start, true);
});

Deno.test("a set still going has no result, a set whose matches are missing says so", () => {
  const going = xSetList(xset("2026-12-10", "WL", 2400, 0));
  assertEquals([going[0].score, going[0].won, going[0].whole], ["1-1", null, true]);
  const headless = xSetList(xset("2026-12-10", "WWW", 2400, 30).slice(1));
  assertEquals([headless[0].score, headless[0].won, headless[0].whole], ["3-0", true, false]);
  // The end of a set is missing, the next one starts: the first stays in the list, without a result.
  const cut = xSetList([...xset("2026-12-09", "WWW", 2400, 30).slice(0, 2), ...xset("2026-12-10", "LLL", 2430, -28)]);
  assertEquals(cut.map((s) => [s.score, s.won]), [["2-0", null], ["0-3", false]]);
});
