// What 1.9.6 keeps of a recording: the way of whoever films, for each player, and a file chosen on the PC with no folder to give.
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { join } from "node:path";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { cleanSpots, cleanTrail } from "../app/film/store.ts";
import { findFile } from "../app/film/videos.ts";
import { livesOf, packed } from "../app/ui/js/vision/trail.js";

const PORT = 47331;
async function open() {
  const dataDir = await Deno.makeTempDir(), app = await createApp({ dataDir, demo: true, startTimers: false });
  await app.sync!.runOnce();
  const call = async (path: string, body?: unknown, method = body === undefined ? "GET" : "POST", readOnly = false) => {
    const r = await handle(new Request(`http://127.0.0.1:${PORT}${path}`, { method, headers: { host: `127.0.0.1:${PORT}`, "x-splats": "1", "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), app, PORT, { readOnly });
    return { status: r.status, body: r.headers.get("content-type")?.includes("json") ? await r.json() : await r.arrayBuffer() };
  };
  return { app, call };
}
const WAY = [[0, 938, 3104, 358, 45, 4, 1200, 3100, 2, 30], [300, 2000, 2500, 90, 60, 304, 2100, 2600, 80, 70]];

Deno.test("a way on the plan is kept in its bounds", () => {
  assertEquals(cleanTrail(WAY, 300), WAY);
  // As far off as half the stage: it is kept as said, or it would look as if it were known.
  const lost = packed([[{ t: 1, x: 200, y: 300, look: 0, wide: 210.04 }, { t: 2, x: 210, y: 300, look: 0, wide: 215 }]]);
  assertEquals([lost[0][4], cleanTrail(lost, 300)], [2100, lost]);
  for (const bad of [null, [[1, 2, 3]], [[0, 1, 2, 3, 4, 5]], [[0, 1, 2, 3, 4, 1, 1.5, 2, 3, 4]], [[0, 1, 2, 3, 4, 99999, 1, 2, 3, 4]], [[0, 1, 2, 400, 4, 1, 1, 2, 3, 4]], Array(121).fill(WAY[0])]) assertEquals(cleanTrail(bad, 300), null);
});

Deno.test("what the opened map showed of the others is kept in its bounds as well (1.9.8)", () => {
  // When, who (the player, or somebody of the side of the places 0 to 3 or of the other), where in tenths, and whether they fell there.
  const seen = [[120, 3, 2500, 3300, 0], [134, -2, 5000, 2800, 0], [200, 5, 4750, 2500, 1]];
  assertEquals(cleanSpots(seen, 300), seen);
  assertEquals(cleanSpots([], 300), []);
  for (const bad of [null, [[1, 2, 3, 4]], [[1, 8, 3, 4, 0]], [[1, -3, 3, 4, 0]], [[1, 2, 3, 4, 2]], [[4000, 2, 3, 4, 0]], [[1.5, 2, 3, 4, 0]], [[1, 2, 99999, 4, 0]], Array(1201).fill(seen[0])]) assertEquals(cleanSpots(bad, 300), null);
});

Deno.test("the lives of a place, between its falls", () => {
  assertEquals(livesOf({ len: 180, down: [[[10, 18], [19, 27], [100, 108]]] }, 0), [[0, 10], [27, 100], [108, 180]]);
  assertEquals(livesOf({ len: 60, down: [[]] }, 0), [[0, 60]]);
});

Deno.test("the ways of a match: one for each player, gone when its film is read again or dropped", async () => {
  const { app, call } = await open(), m = app.repo.allMatches({ accountId: app.accountId! }).findLast((x) => x.mode === "x")!, path = `/api/film/${m.key}`, seats = (await call(path)).body.players as { ord: number; team: string }[];
  assertEquals((await call(`${path}/trail`, { who: 0, trail: WAY })).status, 400, "no film, no way");
  const film = { v: 1, len: m.durationSec, who: [...seats.filter((s) => s.team === "us"), ...seats.filter((s) => s.team === "them")].map((s) => s.ord), sure: [true, true], down: Array(8).fill([]), ready: Array(8).fill([]), counts: null, hold: [[], []], blind: [], ink: [null, null], check: { seen: 2, of: 2, off: 0, covered: 1 } };
  assertEquals((await call(path, { film })).body.trails, {});
  assertEquals((await call(`${path}/trail`, { who: 2, trail: WAY })).body.trails, { 2: WAY });
  assertEquals((await call(`${path}/trail`, { who: 5, trail: WAY.slice(1) })).body.trails, { 2: WAY, 5: WAY.slice(1) });
  assertEquals([(await call(`${path}/trail`, { who: 9, trail: WAY })).status, (await call(`${path}/trail`, { who: 1, trail: [[1]] })).status, (await call(`${path}/trail`, { who: 1, trail: WAY }, "POST", true)).status], [400, 400, 403]);
  assertEquals((await call(path)).body.trails, { 2: WAY, 5: WAY.slice(1) });
  // With who that recording showed on the opened map (1.9.8).
  const seen = [[120, 3, 2500, 3300, 0], [200, 5, 4750, 2500, 1]];
  assertEquals((await call(`${path}/trail`, { who: 2, trail: WAY, seen })).body.trails, { 2: WAY, 5: WAY.slice(1), s2: seen });
  assertEquals((await call(`${path}/trail`, { who: 2, trail: WAY, seen: [[1]] })).status, 400);
  assertEquals((await call(path, { film })).body.trails, {});
  await call(`${path}/trail`, { who: 2, trail: WAY });
  // The same film, once the player's own eyes are known: nobody has moved.
  const eyes = (await call(path, { film: { ...film, eyes: { gauge: [[0, 0], [10, 50]], kills: [[12, 4]] } } })).body;
  assertEquals([eyes.trails, eyes.film.eyes.kills], [{ 2: WAY }, [[12, 4]]]);
  await call(path, undefined, "DELETE");
  assertEquals(app.repo.trails(app.accountId!, m.key), {});
});

Deno.test("a file chosen on the PC is found by its name and its size, wherever it is; nothing given by the page is a path", async () => {
  const { call } = await open(), dir = await Deno.makeTempDir(), home = Deno.env.get("HOME"), deep = join(dir, "Downloads", "splat", "soir");
  await Deno.mkdir(deep, { recursive: true });
  await Deno.mkdir(join(dir, "AppData"), { recursive: true });
  await Deno.writeFile(join(deep, "finale.mp4"), new Uint8Array(3210));
  await Deno.writeFile(join(dir, "AppData", "cache.mp4"), new Uint8Array(77));
  assertEquals(await findFile([dir], "finale.mp4", 3210), join(deep, "finale.mp4"));
  for (const [name, size] of [["finale.mp4", 3211], ["../finale.mp4", 3210], [join(deep, "finale.mp4"), 3210], ["cache.mp4", 77], ["finale.exe", 3210], ["", 0]] as const) assertEquals(await findFile([dir], name, size), null);
  Deno.env.set("HOME", dir), Deno.env.set("USERPROFILE", dir);
  try {
    const got = (await call("/api/videos/find", { name: "finale.mp4", size: 3210 })).body.file;
    assertEquals([got.name, got.size], ["finale.mp4", 3210]);
    assertEquals((await call(`/api/videos/${got.id}`)).status, 200);
    // Known from then on, with no folder looked at.
    assertEquals((await call("/api/videos/list")).body.files.map((f: { id: string }) => f.id), [got.id]);
    assertEquals((await call("/api/videos")).body.on, false);
    assertEquals([(await call("/api/videos/find", { name: "autre.mp4", size: 1 })).body, (await call("/api/videos/find", { name: 3 })).status], [{ file: null }, 400]);
    assertEquals((await call("/api/videos/find", { name: "finale.mp4", size: 3210 }, "POST", true)).status, 403);
  } finally {
    if (home) Deno.env.set("HOME", home);
    Deno.env.delete("USERPROFILE");
  }
  assert(true);
  await Deno.remove(dir, { recursive: true });
});
