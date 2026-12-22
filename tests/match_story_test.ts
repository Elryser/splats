import { assertEquals } from "./_assert.ts";
import { matchStory } from "../app/analyze/match_story.ts";
import { lossProfile } from "../app/analyze/loss_profile.ts";
import type { NormalizedMatch, NormalizedPlayer } from "../app/types.ts";
import { row } from "./fixtures/rows.ts";

function player(team: NormalizedPlayer["team"], k: number, a: number, d: number, extra: Partial<NormalizedPlayer> = {}): NormalizedPlayer {
  return {
    team, isSelf: false, uid: null, name: "P", nameId: "1", byname: null, weaponId: "W2", weaponName: "W2", subId: null, subName: "",
    specialId: null, specialName: null, kills: k, assists: a, deaths: d, specials: 3, paint: 900, gear: null, nameplate: null,
    crown: false, ...extra,
  } as NormalizedPlayer;
}

function match(players: NormalizedPlayer[], extra: Partial<NormalizedMatch> = {}): NormalizedMatch {
  return {
    accountId: "a", key: "m-now", lang: "fr-FR", playedAt: "2026-12-12T20:00:00Z", mode: "x", rule: "zones", stageId: "S1",
    stageName: "Stage", stageImage: null, judgement: "LOSE", outcome: "loss", knockout: "loss", durationSec: 161, myScore: 37,
    theirScore: 100, myPaintRatio: null, players, ...extra,
  } as NormalizedMatch;
}

// 20 matches with weapon W on Zones, 5 min each: 4 deaths, 7 kills + assists, 3 specials, 1000 paint (with a little spread).
const history = Array.from({ length: 20 }, (_, i) =>
  row(new Date(Date.UTC(2026, 11, 1, 18, i * 6)).toISOString(), i % 2 ? "win" : "loss", {
    kills: 5 + (i % 3) - 1, assists: 2, deaths: 4 + (i % 3) - 1, specials: 3 + (i % 2), paint: 1000 + (i % 3) * 40,
  }));

const me = (k: number, a: number, d: number, sp: number, paint = 1000) => player("mine", k, a, d, { isSelf: true, weaponId: "W", specials: sp, paint });

Deno.test("a match told against your usual with the same weapon on the same rule, at equal duration", () => {
  // 161 s instead of 300: usual deaths there = 4 * 161/300 = 2.1; this match: 7.
  const m = match([me(3, 1, 7, 1, 540), player("mine", 2, 1, 6), player("other1", 6, 2, 2), player("other1", 7, 1, 3)]);
  const s = matchStory(m, history, 38);
  assertEquals(s.grade, 3.8);
  assertEquals(s.base, { n: 20, sameRule: true });
  assertEquals(s.finish, { outcome: "loss", ko: "loss", atSec: 161, my: 37, their: 100 });
  const you = s.lines.filter((l) => l.kind === "you");
  assertEquals(you.length <= 2, true);
  assertEquals(you[0], { kind: "you", stat: "deaths", value: 7, usual: 2.1, good: false });
  assertEquals(s.lines.find((l) => l.kind === "team"), { kind: "team", stat: "deaths", mine: 13, theirs: 5, good: false });
});

Deno.test("a win with stats under your usual: carried; a loss above it: not your fault", () => {
  const win = matchStory(match([me(1, 0, 6, 1)], { outcome: "win", judgement: "WIN", knockout: null, durationSec: 300 }), history, 31);
  assertEquals(win.verdict, "carried");
  const loss = matchStory(match([me(9, 4, 2, 5)], { knockout: null, durationSec: 300 }), history, 68);
  assertEquals(loss.verdict, "unlucky");
  assertEquals(matchStory(match([me(5, 2, 4, 3)]), history, 50).verdict, null);
});

Deno.test("not enough matches with the weapon: no comparison, the match itself still told", () => {
  const m = match([me(3, 1, 7, 1), player("other1", 6, 2, 2, { crown: true }), player("other1", null as unknown as number, 0, 0)]);
  const s = matchStory(m, history.slice(0, 9), null);
  assertEquals([s.grade, s.base], [null, null]);
  assertEquals(s.lines.filter((l) => l.kind === "you"), []);
  assertEquals(s.lines.find((l) => l.kind === "crowns"), { kind: "crowns", against: 1, with: 0 });
  assertEquals(s.lines.find((l) => l.kind === "disconnected"), { kind: "disconnected", n: 1 });
});

Deno.test("few matches on this rule: the weapon on every rule", () => {
  const other = history.slice(0, 12).map((r) => ({ ...r, rule: "tower" as const }));
  const s = matchStory(match([me(3, 1, 7, 1)]), [...other, ...history.slice(12)], 40);
  assertEquals(s.base, { n: 20, sameRule: false });
});

const at = (i: number) => new Date(Date.UTC(2026, 11, 1, 18, i * 6)).toISOString();

Deno.test("how you lose: fast and late knockouts, close and wide losses on time, by rule and by map", () => {
  const rows = [
    row(at(0), "loss", { rule: "tower", knockout: "loss", durationSec: 150, myScore: 20, theirScore: 100 }),
    row(at(1), "loss", { rule: "tower", knockout: "loss", durationSec: 170, myScore: 35, theirScore: 100 }),
    row(at(2), "loss", { rule: "tower", knockout: "loss", durationSec: 260, myScore: 70, theirScore: 100 }),
    row(at(3), "loss", { rule: "tower", knockout: null, durationSec: 300, myScore: 52, theirScore: 60 }),
    row(at(4), "loss", { rule: "clams", knockout: null, durationSec: 300, myScore: 30, theirScore: 75, stageId: "S2", stageName: "Two" }),
    row(at(5), "win", { rule: "tower", knockout: "win", durationSec: 120 }),
    row(at(6), "loss", { rule: "turf", knockout: null }), // Turf War is left out
    row(at(7), "loss", { rule: "zones", knockout: null, myScore: null, theirScore: null }), // no score: left out
  ];
  const p = lossProfile(rows);
  assertEquals(p.byRule.map((r) => [r.rule, r.n, r.koFast, r.koLate, r.timeClose, r.timeWide]), [
    ["tower", 4, 2, 1, 1, 0],
    ["clams", 1, 0, 0, 0, 1],
  ]);
  assertEquals(p.total.n, 5);
  assertEquals(p.byStage.map((s) => [s.stageId, s.n, s.koFast]), [["S1", 4, 2], ["S2", 1, 0]]);
  // The headline needs 5 losses on the rule: not yet.
  assertEquals(p.headline, null);
});

Deno.test("the headline names the rule where most losses are fast knockouts", () => {
  const rows = [
    ...[0, 1, 2, 3].map((i) => row(at(i), "loss", { rule: "tower", knockout: "loss", durationSec: 140 + i, myScore: 10, theirScore: 100 })),
    row(at(4), "loss", { rule: "tower", knockout: null, myScore: 50, theirScore: 58 }),
    row(at(5), "loss", { rule: "zones", knockout: null, myScore: 50, theirScore: 58 }),
  ];
  assertEquals(lossProfile(rows).headline, { rule: "tower", kind: "koFast", n: 4, of: 5 });
});

Deno.test("the moment of each knockout taken, and how many losses went to time (1.4)", () => {
  const rows = [
    row("2026-10-20T20:00:00Z", "loss", { knockout: "loss", durationSec: 95 }),
    row("2026-10-20T20:10:00Z", "loss", { knockout: "loss", durationSec: 210 }),
    row("2026-10-20T20:20:00Z", "loss", { knockout: null, myScore: 40, theirScore: 50 }),
    row("2026-10-20T20:30:00Z", "win", { knockout: "win", durationSec: 120 }),
    row("2026-10-20T20:40:00Z", "loss", { rule: "turf", durationSec: 180 }),
  ];
  const p = lossProfile(rows);
  assertEquals([p.koAt, p.onTime], [[95, 210], 1]);
});
