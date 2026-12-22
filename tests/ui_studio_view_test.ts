import { assertEquals } from "./_assert.ts";
import { chapterLines, drawMaps, mapGroups, nextGame, stamp, tooClose, tooDark, turnRule } from "../app/ui/js/studio_view.js";

// 1.6: the studio's page.
Deno.test("the chapters, ready for YouTube: in order, never closer than ten seconds", () => {
  assertEquals([stamp(0), stamp(65_900), stamp(3_725_000)], ["0:00", "1:05", "1:02:05"]);
  const c = [{ ms: 0, n: "Début" }, { ms: 182_400, n: "Map 1" }, { ms: 182_900, n: "trop près" }, { ms: 61_000, n: "avant" }];
  assertEquals(chapterLines(c, (x: { n: string }) => x.n), ["0:00 Début", "1:01 avant", "3:02 Map 1"]);
  // On air straight in play: the first line is the map, not a start nobody needs.
  assertEquals(chapterLines([{ ms: 0, kind: "start", n: "Début" }, { ms: 900, kind: "map", n: "Map 1" }], (x: { n: string }) => x.n), ["0:00 Map 1"]);
});

Deno.test("two team colours too close, or too dark for the panels, are told", () => {
  assertEquals([tooClose("#4F7BFF", "#FFC23D"), tooClose("#4F7BFF", "#5B8CFF"), tooDark("#101840"), tooDark("#4F7BFF")], [false, true, true, false]);
});

Deno.test("maps drawn from the tournament's list: the rules in turn, no map twice while another is left", () => {
  const rules = ["zones", "tower", "rainmaker", "clams"], pool = ["zones|s1", "zones|s2", "tower|s1", "tower|s3", "rainmaker|s4", "clams|s5"];
  const g = drawMaps(pool, 5, rules, () => 0);
  assertEquals([g.map((x: { rule: string }) => x.rule), g.map((x: { stageId: string }) => x.stageId)], [["zones", "tower", "rainmaker", "clams", "zones"], ["s1", "s3", "s4", "s5", "s2"]]);
  assertEquals([drawMaps([], 5, rules), drawMaps(["zones|s1"], 3, rules, () => 0.9).length], [[], 3]);
});

Deno.test("choosing the maps in pictures: the tournament's first, the next rule in turn, then the next map still empty", () => {
  const stages = ["s1", "s2", "s3"].map((id) => ({ id })), rules = ["zones", "tower", "rainmaker", "clams"];
  const ids = (l: { id: string }[]) => l.map((x) => x.id), g = mapGroups(stages, ["zones|s2", "tower|s1"], "zones");
  assertEquals([ids(g.pool), ids(g.rest), ids(mapGroups(stages, ["zones|s2"], "clams").pool), ids(mapGroups(stages, ["zones|s2"], "clams").rest)], [["s2"], ["s1", "s3"], [], ["s1", "s2", "s3"]]);
  const games = [{ rule: "clams", stageId: "s1" }, { rule: null, stageId: null }, { rule: "tower", stageId: "s2" }, { rule: null, stageId: null }];
  assertEquals([turnRule(games, 0, rules), turnRule(games, 1, rules), turnRule(games, 3, rules)], ["zones", "zones", "rainmaker"]);
  assertEquals([nextGame(games, 1), nextGame(games, 3), nextGame(games.map((x) => ({ ...x, stageId: "s" })), 0)], [3, 1, null]);
});

Deno.test("every screen the look tab can show has a name", async () => {
  const src = await Deno.readTextFile(new URL("../app/ui/js/views/studio_look.js", import.meta.url)), names = JSON.parse(/VIEW_NAMES = (\{[^}]*\})/.exec(src)![1].replace(/(\w+):/g, '"$1":')) as Record<string, string>;
  const fr = JSON.parse(await Deno.readTextFile(new URL("../app/ui/i18n/fr.json", import.meta.url))).studio as Record<string, string>;
  const { VIEWS } = await import("../app/ui/js/onair_view.js");
  assertEquals(Object.values(VIEWS as Record<string, string[]>).flat().filter((v) => !fr[names[v] ?? `scene_${v}`]), []);
});
