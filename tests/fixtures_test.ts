import { assertEquals } from "./_assert.ts";
import { generateFixtures } from "./fixtures/gen.ts";

const tsUuid = (id: string) => atob(id).replace(/^.*?:\w+:/, "");
const sameMatch = (a: string, b: string) => tsUuid(a) === tsUuid(b);

Deno.test("fixtures are deterministic and cover edge cases", () => {
  const a = generateFixtures(42), b = generateFixtures(42);
  assertEquals(JSON.stringify([...a.battles.keys()]), JSON.stringify([...b.battles.keys()]));
  const details = [...a.battles.values()].map((v) => v.detail);
  assertEquals(details.length, 260);
  assertEquals(details.filter((d) => d.judgement === "EXEMPTED_LOSE").length, 2);
  assertEquals(details.filter((d) => d.judgement === "DEEMED_LOSE").length, 2);
  assertEquals(details.filter((d) => d.judgement === "DRAW").length, 1);
  assertEquals(details.filter((d) => d.duration < 60).length, 1);
  assertEquals(details.filter((d) => [d.myTeam, ...d.otherTeams].some((t) => t.players.some((p) => p.result === null))).length, 1);
  assertEquals(a.lists.latest.filter((id) => a.lists.x.some((x) => x !== id && sameMatch(x, id))).length >= 5, true);
  assertEquals(details.filter((d) => d.vsMode.mode === "X_MATCH").length, 140);
  assertEquals(details.filter((d) => d.vsRule.rule === "TRI_COLOR").length, 5);
  assertEquals(a.replays.length, 2);
  assertEquals([...a.battles.values()].some((v) => v.groupInfo?.xMatchMeasurement?.isInitial === true), true);
});

Deno.test("fixtures can be anchored to another start date", () => {
  const start = Date.UTC(2027, 0, 1, 18);
  const fx = generateFixtures(42, start);
  const times = [...fx.battles.values()].map((v) => Date.parse(v.detail.playedTime));
  assertEquals(Math.min(...times) >= start, true);
  assertEquals(Math.max(...times) < start + 47 * 86400_000, true);
});
