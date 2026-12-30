import { assertEquals } from "./_assert.ts";
import { cleanCauses, cleanCue, deathSummary, type DeathReviews, readDeaths, toReview } from "../app/analyze/deaths.ts";
import { cleanMark, dayOf, markPeriods, readMarks } from "../app/analyze/marks.ts";
import { cleanTrial, inTrial, matchesNeeded, meanGap, readTrials, startTrial, stopTrial, trialReport } from "../app/analyze/trials.ts";
import { row } from "./fixtures/rows.ts";

const at = (d: number, h = 12) => new Date(2026, 11, d, h).toISOString();

Deno.test("only known causes are kept, never more than the match's deaths", () => {
  assertEquals(cleanCauses(["place", "nope", "duel", "rush"], 2), ["place", "duel"]);
  assertEquals(cleanCauses(["trade", "revenge"], 3), ["trade", "revenge"]); // 1.9.9
  assertEquals([cleanCauses("place", 3), cleanCauses(null, 3), cleanCauses(["place"], 0)], [[], [], []]);
  assertEquals([readDeaths("{bad"), readDeaths(null), readDeaths("[1]")], [{}, {}, {}]);
  assertEquals([cleanCue("  a \n b "), cleanCue(4), cleanCue("x".repeat(200)).length], ["a b", "", 120]);
});

Deno.test("what comes back: counts by cause, in wins and in losses, and no conclusion before 10 matches", () => {
  const rows = Array.from({ length: 10 }, (_, i) => row(at(1 + i), i < 6 ? "loss" : "win"));
  const rv: DeathReviews = {};
  rows.forEach((r, i) => (rv[r.key] = { c: i < 6 ? ["place", "place", "duel"] : ["duel", "unknown"], at: r.playedAt }));
  const s = deathSummary(rows, rv);
  assertEquals([s.matches, s.need, s.deaths, s.loss, s.win], [10, 0, 26, 18, 8]);
  assertEquals(s.causes.map((c) => [c.id, c.n, c.loss, c.win]), [["place", 12, 12, 0], ["duel", 10, 6, 4], ["unknown", 4, 0, 4]]);
  assertEquals([s.top?.id, s.top?.sure], ["place", false]); // 12 against 10: ahead, but chance could do it
  const nine = deathSummary(rows.slice(1), rv);
  assertEquals([nine.need, nine.top], [1, null]);
  // Two causes level: none is named.
  const even: DeathReviews = Object.fromEntries(rows.map((r) => [r.key, { c: ["place", "duel"], at: r.playedAt }]));
  assertEquals(deathSummary(rows, even).top, null);
});

Deno.test("matches to review: the one started first, then losses with a replay, then losses, then wins", () => {
  const win = row(at(9), "win"), loss = row(at(8), "loss"), replay = row(at(7), "loss", { replayCode: "ABCD" }), started = row(at(2), "win", { deaths: 3 });
  const done = row(at(6), "loss", { deaths: 1 }), clean = row(at(5), "win", { deaths: 0 });
  const list = toReview([win, loss, replay, started, done, clean], { [started.key]: { c: ["duel"], at: "a" }, [done.key]: { c: ["duel"], at: "a" } });
  assertEquals(list.map((m) => m.key), [started.key, replay.key, loss.key, win.key]);
  assertEquals(list[0].reviewed, 1);
  // 1.9.5: a loss whose recording was read comes before the others, its deaths play by themselves.
  assertEquals(toReview([win, loss, replay, started], { [started.key]: { c: ["duel"], at: "a" } }, new Set([loss.key, win.key])).map((m) => m.key), [started.key, loss.key, replay.key, win.key]);
});

Deno.test("a mark is a name and a day that has come", () => {
  const now = new Date(2026, 11, 22, 14);
  assertEquals(cleanMark({ name: "  Nouvelle   sensi ", at: "2026-12-22" }, now), { name: "Nouvelle sensi", at: "2026-12-22" });
  assertEquals([cleanMark({ name: "", at: "2026-12-01" }, now), cleanMark({ name: "a", at: "2026-12-23" }, now), cleanMark({ name: "a", at: "2026-02-31" }, now), cleanMark({ name: "a", at: "hier" }, now)], [null, null, null, null]);
  assertEquals(dayOf(now), "2026-12-22");
  assertEquals(readMarks("nope"), []);
});

Deno.test("each mark compares the stretch before it with the one after, up to its neighbours", () => {
  const rows = [
    ...Array.from({ length: 10 }, (_, i) => row(at(1, i + 1), i < 4 ? "win" : "loss")), // before: 4/10
    ...Array.from({ length: 10 }, (_, i) => row(at(5, i + 1), i < 7 ? "win" : "loss")), // first mark's own day: after
    ...Array.from({ length: 10 }, (_, i) => row(at(9, i + 1), i < 5 ? "win" : "loss")),
    row(new Date(2026, 7, 1).toISOString(), "win"), // more than 90 days before the first mark
    row(at(6), "loss", { outcome: "excluded" }),
  ];
  const d = markPeriods(rows, [{ id: "b", name: "Sans fil", at: "2026-12-08" }, { id: "a", name: "Sensi", at: "2026-12-05" }], new Date(2026, 11, 22));
  assertEquals(d.periods.map((p) => [p.wr.wins, p.wr.n]), [[4, 10], [7, 10], [5, 10]]);
  assertEquals(d.marks.map((m) => [m.name, m.before.rate, m.after.rate]), [["Sensi", 0.4, 0.7], ["Sans fil", 0.7, 0.5]]);
  assertEquals([d.n, d.points.length], [30, 11]);
  assertEquals(d.marks[0].t, new Date(2026, 11, 5).toISOString());
});

Deno.test("two marks on the same day share the same before and after; no mark, nothing to draw", () => {
  const rows = [row(at(1), "win"), row(at(9), "loss")];
  const d = markPeriods(rows, [{ id: "a", name: "A", at: "2026-12-05" }, { id: "b", name: "B", at: "2026-12-05" }], new Date(2026, 11, 22));
  assertEquals(d.marks.map((m) => [m.before.n, m.after.n]), [[1, 1], [1, 1]]);
  assertEquals(d.periods[1].names, ["A", "B"]);
  assertEquals(markPeriods(rows, [], new Date()).periods, []);
});

Deno.test("a trial marks the matches of its weapon and mode, between its start and its end", () => {
  const t = { id: "1", name: "Réticule", from: at(10), to: at(12), group: "anarchy", weaponId: "W" };
  assertEquals(inTrial(t, row(at(11), "win", { mode: "anarchy_open" })), true);
  assertEquals([row(at(9), "win", { mode: "anarchy_open" }), row(at(13), "win", { mode: "anarchy_open" }), row(at(11), "win"), row(at(11), "win", { mode: "anarchy_series", weaponId: "Z" })].map((m) => inTrial(t, m)), [false, false, false, false]);
  assertEquals(inTrial({ ...t, to: null, group: null, weaponId: null }, row(at(20), "win")), true);
  assertEquals([cleanTrial({ name: " " }), cleanTrial({ name: "a", group: "toString", weaponId: 3 })], [null, { name: "a", group: null, weaponId: null }]);
});

Deno.test("one trial at a time: a new one ends the one that ran", () => {
  const a = startTrial([], { name: "A", group: "x", weaponId: null }, new Date(at(1)), "a");
  const b = startTrial(a, { name: "B", group: null, weaponId: null }, new Date(at(3)), "b");
  assertEquals(b.map((t) => [t.id, t.from, t.to]), [["a", at(1), at(3)], ["b", at(3), null]]);
  assertEquals(stopTrial(b, new Date(at(5))).map((t) => t.to), [at(3), at(5)]);
  assertEquals(readTrials("{"), []);
});

Deno.test("with and without: a clear gap is sure, a small one is not, and the matches it needs are said", () => {
  const before = Array.from({ length: 40 }, (_, i) => row(at(1, i % 20), i % 2 ? "win" : "loss", { kills: 5 + (i % 3), assists: 0, deaths: 6 }));
  const during = Array.from({ length: 20 }, (_, i) => row(at(15, i), i < 12 ? "win" : "loss", { kills: 10 + (i % 3), assists: 0, deaths: i % 2 ? 5 : 7 }));
  const r = trialReport([...before, ...during], { id: "1", name: "R", from: at(10), to: null, group: "x", weaponId: null });
  assertEquals([r.n, r.with.n, r.without.n, r.last.length], [20, 20, 40, 12]);
  assertEquals(r.stats.map((s) => [s.stat, s.verdict]), [["ka", "better"], ["deaths", "unsure"], ["specials", "unsure"]]);
  assertEquals(r.needed, matchesNeeded(0.6, 0.5));
  assertEquals([matchesNeeded(0.6, 0.5), matchesNeeded(0.51, 0.5)], [100, null]);
  assertEquals([meanGap([], [1]).few, meanGap([1, 2], [1, 2]).few], [true, true]);
});
