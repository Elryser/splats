// Achievements (1.9): what each line counts, when, and what is announced.
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { ACH_IDS, type Achievement, achievements, type AchInput, FAMILIES, LINES, POINTS, TIERS } from "../app/analyze/achievements.ts";
import { type AchState, settle } from "../app/coach/achievements.ts";
import type { TeamRow } from "../app/analyze/performance.ts";
import type { MatchRow } from "../app/types.ts";
import { row } from "./fixtures/rows.ts";

const NOW = new Date("2026-12-22T21:00:00Z");
const at = (min: number, day = 1, month = 11) => new Date(Date.UTC(2026, month - 1, day, 10, min)).toISOString();
const input = (rows: MatchRow[], more: Partial<AchInput> = {}): AchInput => ({ rows, team: [], now: NOW, gapMin: 20, medals: new Map(), reviews: {}, journal: [], xpGoals: {}, goals: [], game: {}, ...more });
const run = (rows: MatchRow[], more: Partial<AchInput> = {}) => new Map(achievements(input(rows, more)).map((a) => [a.id, a]));
const player = (r: MatchRow, over: Partial<TeamRow> = {}): TeamRow => ({
  key: r.key, outcome: r.outcome, rule: r.rule, mode: r.mode, durationSec: r.durationSec, playedAt: r.playedAt, team: "mine", isSelf: false, uid: null, name: "x", nameId: null,
  weaponId: "W", weaponName: "W", specialId: null, specialName: null, kills: 5, assists: 0, deaths: 5, specials: 0, paint: 0, ...over,
});
const eight = (r: MatchRow, foes = "e", self: Partial<TeamRow> = {}, foe: Partial<TeamRow> = {}) => [
  player(r, { isSelf: true, uid: "me", ...self }), ...["a", "b", "c"].map((u) => player(r, { uid: u })), ...[1, 2, 3, 4].map((i) => player(r, { team: "other1", uid: `${foes}${i}`, ...foe })),
];

Deno.test("412 achievements: 103 per tier, ids once, every line in a family, each step above the one before", () => {
  assertEquals([LINES.length, ACH_IDS.length, new Set(ACH_IDS).size], [103, 412, 412]);
  const list = achievements(input([]));
  for (const t of TIERS) assertEquals(list.filter((a) => a.tier === t).length, 103);
  assertEquals(list.reduce((a, x) => a + POINTS[x.tier], 0), 17510);
  assert(LINES.every((l) => FAMILIES.includes(l.fam)));
  assert(list.every((a) => !a.done && a.value === 0 && a.pct === 0), "nothing without a match");
});

Deno.test("best of a match: each step at the match that reached it, disconnections left out", () => {
  const rows = [row(at(0), "win", { kills: 11 }), row(at(8), "loss", { kills: 21, paint: 1696 }), row(at(16), "win", { kills: 40, outcome: "excluded" })];
  const a = run(rows);
  assertEquals([a.get("kills.b")!.at, a.get("kills.a")!.at, a.get("kills.o")!.key], [rows[0].playedAt, rows[1].playedAt, rows[1].key]);
  assertEquals([a.get("kills.d")!.done, a.get("kills.d")!.value, a.get("kills.d")!.pct], [false, 21, 84]);
  assertEquals([a.get("paint.o")!.pct, a.get("paint.o")!.done], [99, false], "4 points short: 99 %, never 100");
});

Deno.test("1.9.9, what adds up: totals, wins per mode, right after a defeat, close or in overtime", () => {
  const rows = [
    row(at(0), "loss", { mode: "anarchy_open", kills: 700, deaths: 9 }), row(at(8), "win", { mode: "anarchy_open", kills: 400, deaths: 2, anarchyPointsDelta: 8, myScore: 51, theirScore: 49, durationSec: 330 }),
    row(at(16), "win", { mode: "anarchy_open", rule: "tower", anarchyPointsDelta: 10, knockout: "win", kills: 4, deaths: 3, durationSec: 120 }), row(at(24), "win", { mode: "turf", rule: "turf", stageId: "S2", deaths: 6, myScore: 50, theirScore: 49, paint: 1500 }),
  ];
  const v = (id: string, a = run(rows)) => a.get(id)!.value;
  assertEquals([run(rows).get("sumk.b")!.key, v("sump.b"), v("openw.b"), v("turfw.b"), v("zonesw.b"), v("towerw.b")], [rows[1].key, 4500, 2, 1, 1, 1]);
  assertEquals([v("back.b"), v("same.b"), v("close.b"), v("over.b"), v("kos.b"), v("few.b")], [1, 1, 1, 1, 1, 1], "Turf War has no close score nor overtime");
  assertEquals([v("openrun.b"), v("rankpts.b"), v("calm.b"), v("tenk.b"), v("ratio.b"), v("days.b"), v("stagew.b")], [2, 18, 2, 2, 2, 1, 2]);
});

Deno.test("1.9.9, X: days, the four modes in a day, a record beaten, not the first number", () => {
  const x = (rule: MatchRow["rule"], xp: number, min: number, day = 1) => row(at(min, day), "win", { rule, xpBefore: xp - 10, xpAfter: xp });
  const a = run([x("zones", 2000, 0), x("tower", 1900, 8), x("clams", 1900, 16), x("rainmaker", 1900, 24), x("zones", 2020, 0, 2), x("zones", 2010, 8, 2)]), v = (id: string) => a.get(id)!.value;
  assertEquals([v("xmodes.b"), v("xpnew.b"), v("xdays.b"), v("xwins.b")], [1, 1, 2, 6]);
});

Deno.test("1.9.9, sessions: first, last, ahead, strong, unbeaten; the best of the 8, faces, mates, private sets swept", () => {
  const s = (day: number, res: string) => [...res].map((c, i) => row(at(i * 6, day), c === "w" ? "win" : "loss"));
  const a = run([...s(3, "www"), ...s(4, "wwwwl"), ...s(5, "lww"), ...s(6, "ww")]), v = (id: string) => a.get(id)!.value;
  assertEquals([v("wstart.b"), v("wend.b"), v("posi.b"), v("strong.b"), v("unbeaten.b")], [2, 2, 3, 1, 1], "two matches are no session");
  const p = [0, 8, 16].map((m) => row(at(m), "win", { mode: "private" })), b = run(p, { team: p.flatMap((r) => eight(r, "e", { kills: 9, paint: 5, specials: 0, specialId: "sp" })) }), n = (id: string) => b.get(id)!.value;
  assertEquals([n("topk.b"), n("topp.b"), n("tops.b"), n("mate.b"), n("faces.b"), n("spec.b"), n("foew.b")], [3, 3, 0, 3, 4, 1, 1]);
  assertEquals([n("privw.b"), n("setsw.b"), n("swept.b")], [3, 1, 1]);
});

Deno.test("gold medals add up for both steps", () => {
  const gold = [1, 2, 3].map((i) => ({ name: `m${i}`, gold: true })), a = run([row(at(0), "win", { awards: gold }), row(at(8), "loss", { awards: gold.slice(1) })]);
  assertEquals([a.get("medals.a")!.done, a.get("medals.o")!.value, a.get("medals.d")!.value], [true, 5, 5]);
});

Deno.test("wins without dying, by KO, and the secret ones", () => {
  const rows = [
    row(at(0), "win", { deaths: 0, kills: 16 }), row(at(8), "win", { deaths: 0, kills: 0, knockout: "win", durationSec: 85 }), row(at(16), "win", { deaths: 15 }),
    row(at(24), "loss", { deaths: 0 }), row(at(32), "loss", { knockout: "loss", myScore: 0, theirScore: 100 }), row(at(40), "win", { knockout: "win", durationSec: 170 }),
  ];
  const a = run(rows), done = (id: string) => a.get(id)!.done;
  assertEquals([done("alive.o"), a.get("alive.d")!.value], [true, 2], "a defeat without dying does not count");
  assertEquals(["b", "a", "o", "d"].map((t) => done(`ko.${t}`)), [true, true, true, false]);
  assertEquals([done("s1.a"), done("s1.o"), done("s2.a"), done("s2.o"), done("s2.d")], [true, true, true, true, true]);
});

Deno.test("X Power: progress starts from the step before, and the 4 modes add up", () => {
  const x = (rule: MatchRow["rule"], xp: number, min: number) => row(at(min), "win", { rule, xpBefore: xp - 10, xpAfter: xp });
  const a = run([x("zones", 2017.5, 0), x("clams", 1983, 8), x("tower", 1977.7, 16), x("rainmaker", 1796.1, 24)]);
  assertEquals([a.get("xp.a")!.done, a.get("xp.o")!.pct, a.get("xp.d")!.pct], [true, 8, 0]);
  assertEquals([a.get("x4.b")!.done, a.get("x4.a")!.value, a.get("x4.a")!.pct, a.get("x4.o")!.value], [true, 3, 99, 1]);
});

Deno.test("X sets: 3-0, a set turned round from 0-2, decisive matches, sets in a row", () => {
  const set = (day: number, res: string) => {
    let w = 0, l = 0;
    return [...res].map((c, i) => row(at(i * 7, day), c === "w" ? "win" : "loss", { set: { wins: c === "w" ? ++w : w, losses: c === "l" ? ++l : l, maxWins: 3, maxLosses: 3, placement: false } }));
  };
  const a = run([...set(1, "www"), ...set(2, "llwww"), ...set(3, "lwwlw"), ...set(4, "lll")]);
  const v = (id: string) => a.get(id)!.value;
  assertEquals([v("clean.a"), v("comeback.b"), v("comeback.a"), v("comeback.o"), v("decisive.a"), v("setrun.o")], [1, 1, 1, 1, 2, 3]);
});

Deno.test("sessions: streaks, a bad start turned round, stopping after two defeats, only once over", () => {
  const s = (day: number, res: string, now?: Date) => [...res].map((c, i) => row(now ? new Date(now.getTime() - (res.length - i) * 6 * 60_000).toISOString() : at(i * 6, day), c === "w" ? "win" : "loss"));
  const a = run([...s(1, "wwwll"), ...s(2, "lllwwww"), ...s(3, "wwwwww")]);
  const v = (id: string) => a.get(id)!.value;
  assertEquals([v("streak.a"), v("stop.a"), v("rebound.b"), v("rebound.o"), v("net.a"), v("green.a")], [6, 1, 1, 1, 6, 3]);
  assertEquals(run(s(1, "wll", NOW)).get("stop.b")!.done, false, "still playing: nobody stopped");
});

Deno.test("private sets: format, comeback, same mates, best of the 8, a debt paid; the last one waits for its end", () => {
  const scrim = (day: number, res: string, self = 5) => [...res].map((c, i) => row(at(i * 8, day), c === "w" ? "win" : "loss", { mode: "private", kills: self }));
  const lost = scrim(1, "ll"), back = scrim(2, "llwww", 9), team = [...lost, ...back].flatMap((r) => eight(r, "e", { kills: r.kills }));
  const a = run([...lost, ...back], { team }), done = (id: string) => a.get(id)!.done;
  assertEquals([a.get("scrims.a")!.value, a.get("crew.b")!.value, a.get("mvp.a")!.value], [2, 2, 1]);
  assertEquals(["bo.b", "bo.a", "bo.o", "fight.b", "fight.a", "fight.o", "s3.o"].map(done), [false, true, false, true, true, true, true]);
  const live = run([...lost, ...back], { team, now: new Date(Date.parse(back[4].playedAt) + 6 * 60_000) });
  assertEquals(live.get("bo.a")!.done, false, "3-2 so far: the set may go on");
});

Deno.test("Top 500 players, the weapon that beats you, and a weak map taken back", () => {
  const w = row(at(0), "win"), a = run([w], { team: eight(w, "e", {}, { crown: true }) });
  assertEquals([a.get("crown.b")!.done, a.get("crown.a")!.done, a.get("s1.d")!.done], [true, true, true]);
  const many: MatchRow[] = [], add = (stageId: string, res: string) => [...res].forEach((c) => many.push(row(new Date(Date.UTC(2026, 9, 1) + many.length * 3600_000).toISOString(), c === "w" ? "win" : "loss", { stageId })));
  add("A", "wwwwwwwwwwwwwwwwwwww".repeat(2)), add("B", "llllllllllll"), add("B", "wwwwwwwwwwww");
  const b = run(many, { team: many.flatMap((r) => eight(r, "e", {}, { weaponId: "N" })) });
  assertEquals([b.get("revenge.b")!.done, b.get("revenge.a")!.value, b.get("home.b")!.done], [true, 1, true]);
  assertEquals(b.get("nemesis.d")!.value, 52, "12 defeats against it, 52 wins");
});

Deno.test("what Nintendo knows counts too, without a date", () => {
  const W = (n: number) => btoa(`Weapon-${n}`);
  const a = run([row(at(0), "win", { weaponId: W(50) })], {
    game: { wins: 1600, rankMax: "S+12", xMax: { zones: { power: 2210, rank: 480 } }, weapons: [{ id: W(50), win: 210 }, { id: W(1010), win: 25 }, { id: W(2010), win: 3 }], places: ["S1|zones", "S2|turf"] },
  });
  const g = (id: string) => [a.get(id)!.done, a.get(id)!.at];
  assertEquals([g("wins.o"), g("rank.o"), g("xp.o"), g("summit.d"), g("main.a"), g("classes.b")], Array(6).fill([true, null]));
  assertEquals([a.get("rank.d")!.value, a.get("maps.b")!.value, a.get("maps.d")!.value, a.get("classes.d")!.value], [12, 2, 1, 2]);
});

Deno.test("the game's badges and the stars of the weapons", () => {
  const a = run([], { game: { badges: 236, stars: [10, 5, 7, 4, 0] } }), v = (id: string) => [a.get(id)!.value, a.get(id)!.done];
  assertEquals([v("badges.a"), v("badges.o"), v("stars5.b"), v("stars5.a"), v("stars10.b"), v("stars10.a")], [[150, true], [236, false], [1, true], [3, false], [1, true], [1, false]]);
});

Deno.test("reviews, notes, weeks in a row, a season above the last", () => {
  const reviews = Object.fromEntries([1, 2, 3].map((i) => [`k${i}`, { c: ["duel" as const], at: at(i) }]));
  const x = (day: number, month: number, xp: number) => row(at(0, day, month), "win", { xpBefore: xp, xpAfter: xp });
  const a = run([x(3, 8, 1800), x(10, 8, 1800), x(17, 8, 1810), x(24, 8, 1850), x(20, 10, 1900), x(5, 12, 1950)], { reviews, journal: [{ target: "match:k1", at: at(1) }, { target: "session:s", at: at(1) }] });
  assertEquals([a.get("review.a")!.value, a.get("progress.b")!.value, a.get("weeks.b")!.done], [3, 1, true]);
  assertEquals([a.get("progress.a")!.done, a.get("progress.a")!.at], [true, at(0, 5, 12)], "autumn above summer, told at the first match of winter");
  assertEquals(a.get("summit.o")!.done, true);
});

// ---------------------------------------------------------------- announcing
const fake = (ids: string[], done: string[], when: string | null = NOW.toISOString()): Achievement[] => ids.map((id) => ({ id, line: id, fam: "feats", tier: "b", mark: "1", say: 1, value: 1, max: 1, pct: 100, done: done.includes(id), at: when, key: null }));
const IDS = ["a", "b", "c", "d", "e", "f", "g"];
const base = (got: string[] = []): AchState => ({ rules: 1, got: Object.fromEntries(got.map((g) => [g, ""])), known: IDS, unseen: [], quiet: null });

Deno.test("the first count says nothing aloud, whatever it finds", () => {
  const { state, loud } = settle(null, fake(IDS, IDS), NOW, 3);
  assertEquals([loud.length, state.quiet, state.unseen], [0, { n: 7, first: true }, []]);
});

Deno.test("just played: said once, never again", () => {
  const one = settle(base(["a"]), fake(IDS, ["a", "b"]), NOW, 1);
  assertEquals([one.loud.map((x) => x.id), one.state.quiet, one.state.unseen], [["b"], null, ["b"]]);
  assertEquals(settle(one.state, fake(IDS, ["a", "b"]), NOW, 1).loud, []);
});

Deno.test("silent: hours ago, too many at once, a pile of matches, or achievements an update has just brought", () => {
  const old = new Date(NOW.getTime() - 3 * 3600_000).toISOString();
  assertEquals(settle(base(), fake(IDS, ["a"], old), NOW, 2).loud, []);
  assertEquals(settle(base(), fake(IDS, IDS), NOW, 2).loud, []);
  assertEquals(settle(base(), fake(IDS, ["a"]), NOW, 40).loud, []);
  const { loud, state } = settle({ ...base(), known: ["a"] }, fake(IDS, ["b"]), NOW, 1);
  assertEquals([loud, state.quiet, state.known], [[], { n: 1, first: false }, IDS]);
});

Deno.test("kept for good: a number that goes down takes nothing back", () => {
  assertEquals(Object.keys(settle(base(["a"]), fake(IDS, []), NOW, 1).state.got), ["a"]);
});
