// The week's challenges, the season's achievements and mastery (1.9.1).
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { candidates, type Challenge, drawChallenges, progressOf, swapChallenge } from "../app/analyze/challenges.ts";
import { SEASON_ACH, SEASON_GROUPS, seasonAch, seasonBase, seasonTier } from "../app/analyze/season_ach.ts";
import { mapCell, mapMastery, weaponMastery } from "../app/analyze/mastery.ts";
import { type DefiState, roll, seasonWeeks } from "../app/coach/challenges.ts";
import { seasonById } from "../app/analyze/seasons.ts";
import type { AchInput } from "../app/analyze/achievements.ts";
import type { TeamRow } from "../app/analyze/performance.ts";
import type { MatchRow } from "../app/types.ts";
import { row } from "./fixtures/rows.ts";

const WEEK = new Date(2026, 11, 21), NOW = new Date(2026, 11, 23, 12);
const when = (d: number, min = 0) => new Date(2026, 11, d, 18, min).toISOString();
/** Forty matches before the week: strong on S1, weak on S2, always the same weapon. */
const past = () =>
  Array.from({ length: 40 }, (_, i) => row(when(1 + Math.floor(i / 3), (i % 3) * 8), i % 4 ? (i % 2 ? "win" : "loss") : "loss", {
    stageId: i % 4 ? "S1" : "S2", stageName: i % 4 ? "Haut" : "Bas", rule: i % 3 ? "zones" : "clams", specials: i % 5, deaths: 2 + i % 6, kills: i % 9, set: null,
  }));
const foe = (r: MatchRow, weaponId: string): TeamRow => ({
  key: r.key, outcome: r.outcome, rule: r.rule, mode: r.mode, durationSec: 300, playedAt: r.playedAt, team: "other1", isSelf: false, uid: "x", name: "x", nameId: null, weaponId, weaponName: weaponId, specialId: null, specialName: null,
  kills: 1, assists: 0, deaths: 1, specials: 0, paint: 0,
});
const input = (rows: MatchRow[], now = NOW, more: Partial<AchInput> = {}): AchInput => ({ rows, team: [], now, gapMin: 20, medals: new Map(), reviews: {}, journal: [], xpGoals: {}, goals: [], game: {}, ...more });

Deno.test("three challenges, one per slot, from the player's own matches", () => {
  const rows = past(), l = drawChallenges({ rows, team: rows.map((r) => foe(r, "Z")), week: WEEK });
  assertEquals(l.map((c) => c.slot), ["weak", "better", "fun"]);
  assertEquals([l[0].kind, l[0].ref, l[0].name], ["map", "S2", "Bas"], "the map with the fewest wins");
  assert(l[0].why! < 0.1 && l[0].n >= 2);
  assertEquals(drawChallenges({ rows, team: [], week: WEEK }), drawChallenges({ rows: [...rows].reverse(), team: [], week: WEEK }), "the same matches draw the same week");
  const later = [...rows, row(when(22), "win", { stageId: "S2" })];
  assertEquals(drawChallenges({ rows: later, team: [], week: WEEK }).map((c) => c.id), drawChallenges({ rows, team: [], week: WEEK }).map((c) => c.id), "nothing after Monday is looked at");
});

Deno.test("the number asked for is reached about one match in three, never out of reach", () => {
  const rows = past(), { better } = candidates({ rows, team: [], week: WEEK });
  for (const c of better) {
    const v = rows.map((r) => (c.kind === "deaths" ? r.deaths! <= c.min! : c.kind === "specials" ? r.specials! >= c.min! : c.kind === "ka" ? r.kills! + r.assists! >= c.min! : r.paint >= c.min!)).filter(Boolean).length / rows.length;
    assert(v >= 0.08 && v <= 0.35, `${c.id}: ${v}`);
  }
  assert(better.some((c) => c.kind === "specials") && better.some((c) => c.kind === "deaths"));
  assert(!better.some((c) => c.kind === "paint"), "always the same ink: nothing above it to ask");
});

Deno.test("a new player gets three challenges too, and next week's are other ones", () => {
  const first = drawChallenges({ rows: [], team: [], week: WEEK });
  assertEquals([first.length, new Set(first.map((c) => c.kind)).size], [3, 3]);
  const rows = past(), a = drawChallenges({ rows, team: [], week: WEEK }), b = drawChallenges({ rows, team: [], week: new Date(2026, 11, 28) }, a);
  assert(b.every((c) => !a.some((x) => x.id === c.id)), JSON.stringify([a.map((c) => c.id), b.map((c) => c.id)]));
});

Deno.test("progress: wins on the map, weapons, right after a defeat, the 4 modes, with the match that did it", () => {
  const w = [
    row(when(21), "loss", { stageId: "S2" }), row(when(21, 8), "win", { stageId: "S2", weaponId: "A" }), row(when(21, 16), "win", { stageId: "S1", weaponId: "B", rule: "tower", knockout: "win" }),
    row(when(22), "win", { stageId: "S2", rule: "rainmaker", deaths: 1 }), row(when(22, 8), "win", { stageId: "S2", rule: "clams", mode: "private" }),
  ];
  const p = (c: Partial<Challenge>) => progressOf({ id: "x", slot: "fun", kind: "map", n: 2, ...c } as Challenge, w, [foe(w[1], "Z"), foe(w[2], "Q")]);
  assertEquals(p({ kind: "map", ref: "S2" }), { value: 2, at: w[3].playedAt, key: w[3].key }, "the private battle does not count");
  assertEquals([p({ kind: "weapons" }).value, p({ kind: "after" }).value, p({ kind: "ko" }).value, p({ kind: "modes", n: 4 }).value, p({ kind: "foe", ref: "Z" }).value], [2, 1, 1, 3, 1]);
  assertEquals([p({ kind: "deaths", min: 1 }).value, p({ kind: "weapon", ref: "A" }).value], [1, 2]);
});

Deno.test("a swap gives another kind, not one that is done already", () => {
  const rows = past(), cur = drawChallenges({ rows, team: [], week: WEEK }), c = swapChallenge({ rows, team: [], week: WEEK }, cur, 2)!;
  assert(c.kind !== cur[2].kind && !cur.some((x) => x.kind === c.kind));
  const d = swapChallenge({ rows, team: [], week: WEEK }, cur, 2, (x) => x.kind === c.kind)!;
  assert(d.kind !== c.kind);
});

Deno.test("Monday: the week before is counted, three other challenges come; a new season leaves its badge", () => {
  const rows = past(), s = roll(null, input(rows));
  assertEquals([s.week, s.since, s.swapped, s.season.id], ["2026-12-21", "2026-12-21", false, "2026-chill"]);
  const map = s.items.find((c) => c.kind === "map")!, won = Array.from({ length: map.n }, (_, i) => row(when(24, i * 8), "win", { stageId: "S2" }));
  const next = roll({ ...s, swapped: true }, input([...rows, ...won], new Date(2026, 11, 28, 9)));
  assertEquals([next.week, next.full["2026-12-21"] >= 1, next.swapped, next.got], ["2026-12-28", true, false, {}]);
  assert(next.items.every((c) => !s.items.some((x) => x.id === c.id)));
  assertEquals(roll(next, input(rows, new Date(2026, 11, 23))).week, "2026-12-28", "a clock set back changes nothing");
  const spring: DefiState = { ...next, season: { id: "2026-chill", got: { wins50: "x", maps10: "x" } } };
  const after = roll(spring, input(rows, new Date(2027, 2, 2, 12)));
  assertEquals([after.season.id, after.season.got], ["2027-fresh", {}]);
  assert(after.past["2026-chill"] >= 2, "what was kept stays, even if the matches no longer say so");
});

Deno.test("a season has 13 or 14 weeks, each in one season only", () => {
  const ids = ["2026-fresh", "2026-sizzle", "2026-drizzle", "2026-chill"].flatMap((id) => seasonWeeks(seasonById(id)!));
  assertEquals([ids.length, new Set(ids).size], [53, 53]);
  assertEquals(seasonWeeks(seasonById("2026-chill")!).slice(0, 1), ["2026-11-30"]);
});

Deno.test("season: 30 achievements in 3 groups, only its own matches count", () => {
  assertEquals([SEASON_ACH.length, new Set(SEASON_ACH.map((x) => x.id)).size, SEASON_GROUPS.map((g) => SEASON_ACH.filter((x) => x.group === g).length)], [30, 30, [10, 10, 10]]);
  assertEquals([9, 10, 20, 29, 30].map(seasonTier), [null, "b", "a", "a", "o"]);
  const chill = seasonById("2026-chill")!, old = Array.from({ length: 60 }, (_, i) => row(new Date(Date.UTC(2026, 9, 1 + i % 28, 18, i)).toISOString(), "win", { deaths: 6, stageId: `O${i}` }));
  const x = (rule: MatchRow["rule"], d: number, before: number | null, after: number | null, placement = false) => row(when(d), "win", { rule, xpBefore: before, xpAfter: after, stageId: `S${d}`, set: { wins: 1, losses: 0, maxWins: 3, maxLosses: 3, placement } });
  const mine = [x("zones", 2, null, null, true), x("zones", 3, null, 2000, true), x("zones", 4, 2000, 2030), x("zones", 5, 2030, 2110), x("tower", 6, null, 1900, true), ...Array.from({ length: 50 }, (_, i) => row(when(8 + i % 10, i), "loss", { deaths: 4, mode: "turf", rule: "turf" }))];
  const it = new Map(seasonAch(seasonBase(input([...old, ...mine], new Date(2026, 11, 20))), chill, 4).map((a) => [a.id, a]));
  assertEquals([it.get("place")!.value, it.get("xp100")!.done, it.get("up2")!.value, it.get("wins50")!.value], [2, true, 1, 5]);
  assertEquals([it.get("maps10")!.value, it.get("week4")!.done, it.get("week8")!.value], [5, true, 4]);
  assertEquals([it.get("fewer")!.done, it.get("fewer")!.value], [true, 1], "from 6 deaths to about 4");
});

Deno.test("mastery: wins for a weapon, a rate over enough matches for a map", () => {
  const w = weaponMastery([row(when(1), "win", { weaponId: "A", weaponName: "A" }), row(when(1, 8), "win", { weaponId: "B", weaponName: "B" })], [{ id: "A", name: "A", win: 612 }, { id: "C", name: "C", win: 0 }]);
  assertEquals(w.map((x) => [x.id, x.wins, x.tier, x.next?.tier ?? null, x.pct]), [["A", 612, "o", "d", 61], ["B", 1, null, "b", 4]]);
  const c = (wins: number, n: number) => mapCell("zones", wins, n).tier;
  assertEquals([c(4, 4), c(5, 30), c(10, 20), c(9, 19), c(17, 30), c(24, 40), c(25, 39)], [null, "b", "a", "b", "o", "d", "o"]);
  assertEquals(mapCell("zones", 24, 40).next, null);
  const m = mapMastery([row(when(1), "win"), row(when(2), "loss", { mode: "private" }), row(when(3), "win", { rule: "turf", mode: "turf" })]);
  assertEquals([m.length, m[0].cells.map((x) => x.n)], [1, [1, 0, 0, 0]]);
});
