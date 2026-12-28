// The plans of the maps (1.9.5): where the tower is for a counter, where each player is at any second, and the boards that are kept.
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { planIndex, putAt, rangeOn, stageIdOf, stageNo, towerAt, whereAt } from "../app/ui/js/plans.js";
import { turned } from "../app/ui/js/plan_view.js";
import { cleanBoard } from "../app/film/boards.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";

const near = (a: number[] | undefined, b: number[], by = 0.05) => assert(!!a && Math.hypot(a[0] - b[0], a[1] - b[1]) <= by, `${JSON.stringify(a)} instead of ${JSON.stringify(b)}`);

type XY = [number, number];
type Mode = { states: string[]; base: XY[]; zones?: XY[][]; path?: XY[][]; stops?: [number, number, number][]; start?: XY; gates?: [number, number, number][]; goals?: XY[]; baskets?: XY[] };
type Entry = { line: number; box: [number, number, number, number]; rules: Record<string, Mode> };

Deno.test("a stage's number is read from the game's id, and back", () => {
  assertEquals(stageNo(btoa("VsStage-14")), 14);
  assertEquals(stageNo(stageIdOf(26)), 26);
  for (const no of [null, undefined, "", "???", btoa("CoopStage-1")]) assertEquals(stageNo(no as string), null);
});

Deno.test("the tower moves with the counter and waits at its checkpoints", () => {
  // 100 units to the right with a corner, a checkpoint in the middle that costs ten points.
  const tower = { path: [[[0, 0], [50, 0], [50, 50]], [[0, 0], [-50, 0], [-50, -50]]], stops: [[1, 60, 50]] as [number, number, number][] };
  near(towerAt(tower, 0, 100), [0, 0]);
  near(towerAt(tower, 0, 80), [25, 0]);
  for (const n of [60, 55, 50]) near(towerAt(tower, 0, n), [50, 0]);
  near(towerAt(tower, 0, 25), [50, 25]);
  near(towerAt(tower, 0, 0), [50, 50]);
  near(towerAt(tower, 1, 25), [-50, -25]);
});

Deno.test("a player put by hand goes from one place to the next, starts at home, and is where they fell while they are down", () => {
  const film = { len: 100, down: [[[40, 48]], [], [], [], [], [], [], []] as [number, number][][] }, home: [number, number] = [0, 0];
  const puts: [number, number, number, number][] = [[10, 0, 100, 0], [30, 0, 100, 100], [60, 0, 50, 50]];
  const at = (t: number, k = 0) => whereAt(film, puts, k, t, home);
  near([at(0)!.x, at(0)!.y], [0, 0]);
  near([at(5)!.x, at(5)!.y], [50, 0]); // on the way to the first place
  near([at(20)!.x, at(20)!.y], [100, 50]);
  assertEquals(at(20)!.sure, true);
  assertEquals(at(38)!.sure, false); // nothing new for eight seconds
  near([at(44)!.x, at(44)!.y], [100, 100]);
  assertEquals(at(44)!.down, true);
  near([at(48)!.x, at(48)!.y], [0, 0]); // back at the start
  near([at(54)!.x, at(54)!.y], [25, 25]);
  assertEquals(at(80)!.sure, false);
});

Deno.test("somebody nobody saw is not on the map: not even at the start after each return, which only blinked", () => {
  const film = { len: 100, down: [[[40, 48], [70, 78]], [], [], [], [], [], [], []] as [number, number][][] };
  for (let t = 0; t <= 100; t += 0.5) assertEquals(whereAt(film, [], 0, t, [0, 0]), null);
  // A life with nothing known stays empty between two that have something.
  const puts: [number, number, number, number][] = [[10, 0, 5, 5], [90, 0, 7, 7]];
  assertEquals([whereAt(film, puts, 0, 50, [0, 0]), whereAt(film, puts, 0, 69, [0, 0]), whereAt(film, puts, 0, 72, [0, 0])], [null, null, null]);
});

Deno.test("places read on the opened map: where they were seen, then an old news until the next one, and never a way made up", () => {
  const film = { len: 100, down: [[[40, 48]], [], [], [], [], [], [], []] as [number, number][][] };
  const puts: [number, number, number, number, number][] = [[10, 0, 100, 0, 1], [11, 0, 104, 0, 1], [30, 0, 0, 0, 1]], at = (t: number) => whereAt(film, puts, 0, t, [0, 0]);
  assertEquals(at(9), null); // before it was seen, nobody knows
  near([at(10.5)!.x, at(10.5)!.y], [102, 0]); // the map stays open: the way is known
  assertEquals([at(12)!.sure, at(20)!.sure, at(20)!.x], [true, false, 104]); // it stays where it was last seen, as an old news
  near([at(30)!.x, at(30)!.y], [0, 0]);
  // Seen ten seconds before the fall: where they fell is not known.
  assertEquals(at(44), null);
  const late = whereAt(film, [...puts, [38.5, 0, 9, 9, 1]], 0, 44, [0, 0]);
  assertEquals([late!.x, late!.down], [9, true]);
});

Deno.test("a place put again at the same moment takes the first one's", () => {
  const a = putAt(putAt([], [10, 2, 1, 1]), [5, 2, 0, 0]);
  assertEquals(a, [[5, 2, 0, 0], [10, 2, 1, 1]]);
  assertEquals(putAt(a, [10.3, 2, 9, 9]), [[5, 2, 0, 0], [10.3, 2, 9, 9]]);
  assertEquals(putAt(a, [10, 3, 9, 9]).length, 3);
});

Deno.test("a range is drawn to scale: one line of the practice range is five units of the game", () => {
  assertEquals(rangeOn({ line: 20 }, 10), 40);
  assertEquals(rangeOn({ line: 20 }, null), null);
});

Deno.test("the map turns by quarters around its middle, and comes back", () => {
  for (const q of [0, 1, 2, 3]) near(turned(turned([30, 10], [20, 20], q), [20, 20], -q), [30, 10]);
  near(turned([30, 20], [20, 20], 1), [20, 30]);
});

Deno.test("every plan the index speaks of is there, with the shapes and the objective of its mode", async () => {
  const dir = new URL("../app/ui/plans/", import.meta.url), index = JSON.parse(await Deno.readTextFile(new URL("index.json", dir)));
  assertEquals(Object.keys(index).map(Number).sort((a, b) => a - b), [...Array(24).keys()].map((i) => i + 1).concat(26));
  let n = 0;
  for (const [no, e] of Object.entries(index) as [string, Entry][]) {
    assert(e.line > 14 && e.line < 30, `scale of ${no}`);
    const [x, y, w, h] = e.box, inside = ([a, b]: number[], by = 2) => a >= x - by && a <= x + w + by && b >= y - by && b <= y + h + by;
    assertEquals(Object.keys(e.rules).sort(), ["clams", "rainmaker", "tower", "turf", "zones"]);
    for (const [rule, r] of Object.entries(e.rules)) {
      assert(r.states.length >= 1 && r.base.length === 2 && r.base.every((q) => inside(q)), `starts of ${no} ${rule}`);
      assert(r.base[0][0] < r.base[1][0], `the first start of ${no} ${rule} is the one on the left`);
      for (const s of r.states) {
        const d = JSON.parse(await Deno.readTextFile(new URL(`${no}-${rule}${s ? `-${s}` : ""}.json`, dir)));
        assert(d.f?.length > 200 && d.e?.length > 200, `shapes of ${no} ${rule} ${s}`);
        for (const v of Object.values(d) as string[]) assert(!v || /^[MmLlHhVvCcZz0-9 .-]+$/.test(v), `odd path in ${no} ${rule}`);
        n++;
      }
    }
    const zones = e.rules.zones.zones!, t = { path: e.rules.tower.path!, stops: e.rules.tower.stops! }, fish = e.rules.rainmaker, clams = e.rules.clams.baskets!;
    assert(zones.length >= 1 && zones.flat().every((q) => inside(q)), `zones of ${no}`);
    for (const side of [0, 1]) for (const left of [100, 70, 40, 10, 0]) assert(inside(towerAt(t, side, left)), `tower of ${no}`);
    assert(towerAt(t, 0, 0)[0] > towerAt(t, 1, 0)[0] || no === "24", `the first way of the tower of ${no} goes to the right`);
    assert(t.stops.every(([i, a, b], j) => i < t.path[0].length && a > b && (!j || a < t.stops[j - 1][2])), `checkpoints of ${no}`);
    assert(fish.goals?.length === 2 && fish.gates!.length >= 2 && inside(fish.start!), `gates of ${no}`);
    assert(clams.length === 2 && clams.every((q) => inside(q)), `baskets of ${no}`);
  }
  const files = [...Deno.readDirSync(dir)].map((f) => f.name);
  assertEquals(files.filter((f) => f.endsWith(".json") && f !== "index.json").length, n, "no plan that nothing shows");
  assert(files.includes("LICENSE.txt"));
  assert((await Deno.readTextFile(new URL("LICENSE.txt", dir))).includes("Sunfish"));
});

Deno.test("a board is kept in its bounds", () => {
  const w = btoa("Weapon-50"), b = cleanBoard({ stage: 3, rule: "zones", turn: 2, ours: 1, name: "  Retake\n2  ", weapons: [w, "nope"], steps: [{ sec: 4, pos: [[10.04, 20], null, ["a", 2]], text: "go" }, { sec: -1 }], puts: [[12, 1, 5, 6], [3, 0, 1, 2], [1, 9, 1, 1], ["x", 0, 0, 0]], more: "no" })!;
  assertEquals([b.stage, b.rule, b.state, b.turn, b.ours, b.name], [3, "zones", "", 2, 1, "Retake 2"]);
  assertEquals(b.weapons, [w, null, null, null, null, null, null, null]);
  assertEquals(b.steps.map((s) => [s.sec, s.pos.length, s.text]), [[4, 8, "go"], [3, 8, ""]]);
  assertEquals(b.steps[0].pos.slice(0, 3), [[10, 20], null, null]);
  assertEquals(b.puts, [[3, 0, 1, 2], [12, 1, 5, 6]]);
  assertEquals("more" in b, false);
  for (const bad of [null, {}, { stage: 0, rule: "zones" }, { stage: 3, rule: "salmon" }]) assertEquals(cleanBoard(bad), null);
  assertEquals(typeof planIndex, "function");
});

Deno.test("boards are kept, listed, changed and dropped; a phone only looks; the map of a match watched is said once", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const call = async (path: string, method = "GET", body?: unknown, readOnly = false) => {
    const r = await handle(new Request(`http://127.0.0.1:47391${path}`, { method, headers: { host: "127.0.0.1:47391", ...(method === "GET" ? {} : { "x-splats": "1", "content-type": "application/json", origin: "http://127.0.0.1:47391" }) }, body: body ? JSON.stringify(body) : undefined }), app, 47391, { readOnly });
    return { status: r.status, body: await r.json() };
  };
  const first = (await call("/api/boards")).body;
  assertEquals(first.boards, []);
  assert(first.stages.length >= 20 && first.stages.every((s: { id: string; name: string }) => stageNo(s.id) && s.name));

  const board = { stage: 14, rule: "zones", state: "two", name: "Retake", weapons: [], steps: [{ sec: 0, pos: [[100, 200]] }, { sec: 2, pos: [[150, 200]] }], puts: [] };
  const made = (await call("/api/boards/new", "POST", board)).body;
  assert(/^b-/.test(made.id));
  assertEquals((await call(`/api/boards/${made.id}`)).body.steps.length, 2);
  await call(`/api/boards/${made.id}`, "POST", { ...board, name: "Retake 2" });
  assertEquals((await call("/api/boards")).body.boards.map((b: { name: string; stage: number; steps: number }) => [b.name, b.stage, b.steps]), [["Retake 2", 14, 2]]);
  assertEquals((await call(`/api/boards/${made.id}`, "POST", board, true)).status, 403);
  assertEquals((await call("/api/boards/new", "POST", { stage: 14, rule: "salmon" })).status, 400);

  // The places of a film: no board yet is no fault, and it is not one of the plays.
  assertEquals((await call("/api/boards/m-20261227T203729_abc")).body, null);
  await call("/api/boards/m-20261227T203729_abc", "POST", { ...board, steps: [], puts: [[12, 0, 5, 5]] });
  assertEquals((await call("/api/boards/m-20261227T203729_abc")).body.puts, [[12, 0, 5, 5]]);
  assertEquals((await call("/api/boards")).body.boards.length, 1);
  assertEquals([(await call(`/api/boards/${made.id}`, "DELETE")).body.ok, (await call(`/api/boards/${made.id}`)).status], [true, 404]);

  // A match watched: the picture does not tell its map, whoever watches does.
  const film = { v: 1, len: 300, who: [0, 1, 2, 3, 4, 5, 6, 7], sure: [true, true], down: Array(8).fill([]), ready: Array(8).fill([]), counts: [[[0, 100], [100, 60]], [[0, 100]]], hold: [[], []], blind: [], ink: [null, null], check: { seen: 0, of: 0, off: 0, covered: 1 } };
  const w = (await call("/api/watched", "POST", { title: "Cup", duration: 300, weapons: [50, 80, 2010, 60, 40, 4010, 7010, 0].map((n) => btoa(`Weapon-${n}`)), who: 0, kind: "box", film })).body.key;
  assertEquals((await call(`/api/film/${w}`)).body.stageId, null);
  await call(`/api/watched/${w}`, "POST", { stage: "nope" });
  assertEquals((await call(`/api/film/${w}`)).body.stageId, null);
  await call(`/api/watched/${w}`, "POST", { stage: stageIdOf(7) });
  await call(`/api/watched/${w}`, "POST", { title: "Cup 2" });
  assertEquals((await call(`/api/film/${w}`)).body.stageId, stageIdOf(7));
  await app.close?.();
});
