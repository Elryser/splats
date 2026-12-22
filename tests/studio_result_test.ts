import { assert_, assertEquals } from "./_assert.ts";
import { generateFixtures } from "./fixtures/gen.ts";
import { normalizeVs } from "../app/collect/normalize.ts";
import type { VsInfo } from "../app/collect/source.ts";
import { firstSide, packResult, type Result, resultOf, unpackResults, watchedResult } from "../app/studio/result.ts";
import { emptyShow, fillFromMatch, fillFromResult, giveGame, patchShow, score, setScene, type Show, undoGame } from "../app/studio/show.ts";

// 1.8: a caster who only watches the room: the result comes from a player, or from SplatNet if it lists the battle.
const T0 = new Date("2026-12-22T20:00:00.000Z");
const who = (names: string[]) => names.map((name, i) => ({ name, nameId: `000${i}`, weaponId: `W${i}`, weaponName: `Arme ${i}`, kills: 10 - i, assists: i, deaths: 3 + i, specials: 2, crown: i === 0 }));
const A = ["Ana", "Bo", "Cy", "Di"], B = ["Eli", "Fay", "Gus", "Hal"];
const result = (over: Partial<Result> = {}): Result => ({ key: "20261222T200200_1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed", playedAt: "2026-12-22T20:02:00.000Z", rule: "zones", stageId: "s1", sec: 245, ko: false, winner: 1, score: [61, 100], teams: [who(A), who(B)], ...over });
const set = (over: Record<string, unknown> = {}): Show =>
  setScene(patchShow(emptyShow(), { bo: 5, own: "a", watch: true, games: [["zones", "s1"], ["tower", "s2"], ["rainmaker", "s3"], ["clams", "s4"], ["zones", "s5"]].map(([rule, stageId]) => ({ rule, stageId })), ...over }), "live", T0);
const privates = () => [...generateFixtures(42).battles.values()].filter((b) => b.detail.vsMode.mode === "PRIVATE");

Deno.test("a player's private battle becomes a line to paste, and comes back the same", async () => {
  const m = normalizeVs(privates()[0], "acc"), r = resultOf(m)!, text = await packResult(r);
  assertEquals([r.key, r.rule, r.stageId, r.teams.map((t) => t.length)], [m.key, m.rule, m.stageId, [4, 4]]);
  assertEquals(await unpackResults(`Manta Maria, 100 – 61\n${text}\nbravo !`), [r]);
  assert_(text.length < 900, `${text.length} characters`); // two or three fit in a message of Discord
  // Discord's code marks and line breaks around it change nothing; two results in one text give two.
  const other = result();
  assertEquals((await unpackResults(`\`${text}\`   ${await packResult(other)}`)).map((x) => x.key), [r.key, other.key]);
});

Deno.test("what is pasted is never trusted", async () => {
  assertEquals([await unpackResults(""), await unpackResults("salut"), await unpackResults("SPLATS1:abc"), await unpackResults(`SPLATS1:${"A".repeat(90_000)}`)], [[], [], [], []]);
  const bad = await packResult({ ...result(), rule: "chess" as "zones", stageId: "x".repeat(999), sec: -5, score: [Number.NaN, 1e9], teams: [[...who(A), ...who(B), ...who(A)], who(["<b>x</b>".repeat(20)])] });
  assertEquals(await unpackResults(bad), []); // an unknown rule: not one of ours
  const [r] = await unpackResults(await packResult({ ...result(), stageId: "x".repeat(999), sec: -5, score: [-4, 1e9], teams: [[...who(A), ...who(B)], who(["y".repeat(99)])] }));
  assertEquals([r.stageId.length, r.sec, r.score, r.teams[0].length, r.teams[1][0].name.length], [80, null, [null, null], 4, 24]);
});

Deno.test("whose team is it: the names already known say it, or nobody does", () => {
  const r = result();
  assertEquals(firstSide(r, { a: ["ana", "Bo"], b: [] }), "a");
  assertEquals(firstSide(r, { a: ["Eli", "Gus", "Zed"], b: ["Cy"] }), "b");
  assertEquals([firstSide(r, { a: [], b: [] }), firstSide(r, { a: ["Ana"], b: [] }), firstSide(r, { a: ["Ana", "Eli"], b: [] })], [null, null, null]);
});

Deno.test("a result fills the map in play, players included; the same one never twice", () => {
  let s = fillFromResult(set(), result(), "a")!;
  assertEquals([s.games[0].winner, s.games[0].a, s.games[0].b, s.games[0].sec, score(s)], ["b", 61, 100, 245, { a: 0, b: 1 }]);
  assertEquals([s.games[0].players!.filter((p) => p.side === "a").map((p) => p.name), s.games[0].players!.length], [A, 8]);
  assertEquals(fillFromResult(s, result(), "a"), null);
  // Another player of the room sends the same battle: SplatNet may date it a second later.
  assertEquals(fillFromResult(s, result({ key: "20261222T200201_ffffffff-bbfd-4b2d-9b5d-ab8dfbbd4bed", playedAt: "2026-12-22T20:02:01.000Z" }), "b"), null);
  assertEquals(undoGame(s, "b").games[0].players, null);
  // Given by hand first: the result is that map. Sent by the other team: the scores turn round.
  s = fillFromResult(giveGame(set(), "a", new Date("2026-12-22T20:08:00.000Z")), result(), "b")!;
  assertEquals([score(s), s.games[0].a, s.games[0].b, s.games[1].winner], [{ a: 1, b: 0 }, 100, 61, null]);
});

Deno.test("watching: your own battles never fill the set of someone else", () => {
  const facts = { key: "k", playedAt: "2026-12-22T20:02:00.000Z", rule: "zones" as const, stageId: "s1", outcome: "win" as const, knockout: null, myScore: 100, theirScore: 3, durationSec: 200 };
  assertEquals([fillFromMatch(set(), facts), fillFromMatch(set({ watch: false }), facts)?.games[0].winner], [null, "a"]);
});

Deno.test("a battle listed by SplatNet to someone who only watched gives the same kind of result", () => {
  const info = structuredClone(privates().find((b) => b.detail.judgement === "WIN")!) as VsInfo;
  assertEquals(watchedResult(info), null); // the account plays: an ordinary match
  for (const t of [info.detail.myTeam, ...info.detail.otherTeams]) for (const p of t.players) p.isMyself = false;
  const r = watchedResult(info)!;
  assertEquals([r.winner, r.teams.map((t) => t.length), r.score[0]], [0, [4, 4], info.detail.myTeam.result!.score]);
});
