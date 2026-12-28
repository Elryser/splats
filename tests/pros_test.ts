// The players and the teams watched (1.9.5): their matches gathered under a name, whatever their side, next to one's own.
import { assert_, assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import type { Span } from "../app/ui/js/vision/facts.js";

const id = (n: number) => btoa(`Weapon-${n}`), LEFT = [50, 80, 2010, 60].map(id), RIGHT = [40, 4010, 7010, 0].map(id);
const names = (o: Record<number, string>) => Array.from({ length: 8 }, (_, k) => o[k] ?? "");
/** A match where the eyes are those of the first on the left, who falls twice; the fourth on the right falls five times. */
const film = () => {
  const down: Span[][] = Array.from({ length: 8 }, () => []);
  down[0] = [[60, 68], [200, 208]];
  down[7] = [30, 80, 130, 180, 230].map((t) => [t, t + 8] as Span);
  const ready: Span[][] = Array.from({ length: 8 }, () => []);
  ready[0] = [[40, 44], [100, 103], [150, 152], [240, 243]];
  return { v: 1, len: 300, who: [0, 1, 2, 3, 4, 5, 6, 7], sure: [true, true], down, ready, counts: [[[0, 100], [100, 40]], [[0, 100], [250, 90]]], hold: [[], []], blind: [], ink: [null, null], check: { seen: 0, of: 0, off: 0, covered: 1 }, eyes: { gauge: [[5, 10]], kills: [[30, 7], [80, 7], [130, 7], [180, 7]] } };
};

Deno.test("a pro's matches make one page, on either side of the strip, with their figures next to yours", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const call = async (path: string, body?: unknown, readOnly = false) => {
    const r = await handle(new Request(`http://127.0.0.1:47391${path}`, { method: body ? "POST" : "GET", headers: { host: "127.0.0.1:47391", ...(body ? { "x-splats": "1", "content-type": "application/json", origin: "http://127.0.0.1:47391" } : {}) }, body: body ? JSON.stringify(body) : undefined }), app, 47391, { readOnly });
    return { status: r.status, body: await r.json() };
  };
  const save = async (over: Record<string, unknown>) => (await call("/api/watched", { title: "VOD", duration: 300, weapons: [...LEFT, ...RIGHT], who: 0, kind: "box", film: film(), ...over })).body.key as string;
  assertEquals((await call("/api/pros")).body, { players: [], teams: [] });

  await save({ names: names({ 0: "Léa", 7: "Max" }) });
  await save({ names: names({ 0: "lea !" }) });
  const nobody = await save({});
  const list = (await call("/api/pros")).body.players;
  // As written the last time.
  assertEquals(list.map((p: { name: string; matches: number; wins: number }) => `${p.name} ${p.matches} ${p.wins}`).sort(), ["Max 1 0", "lea ! 2 2"]);
  // Whoever has a name is found on their page; the others stay in the list of the matches watched.
  assertEquals((await call("/api/watched")).body.items.map((x: { key: string }) => x.key), [nobody]);

  const lea = (await call("/api/pros/player?name=LEA")).body;
  assertEquals([lea.matches, lea.wins, lea.weapons.length, lea.weapons[0].n, lea.list.length], [2, 2, 1, 2, 2]);
  assertEquals([lea.rates.deaths, lea.rates.kills, lea.rates.specials, lea.rates.held], [2, 4, 4, 3]);
  assertEquals([lea.list[0].kills, lea.list[0].deaths, lea.list[0].outcome], [4, 2, "win"]);
  assert_(lea.you && lea.you.matches >= 10 && ["weapon", "role", "all"].includes(lea.you.kind) && lea.you.rates.deaths > 0, JSON.stringify(lea.you));
  assert_(lea.gaps.every((g: { a: number; b: number; up: boolean }) => g.up === g.a > g.b));

  // Somebody on the right: their match is lost, and their own eyes were not seen.
  const max = (await call("/api/pros/player?name=max")).body;
  assertEquals([max.wins, max.losses, max.rates.deaths, max.rates.kills, max.list[0].outcome], [0, 1, 5, null, "loss"]);
  assertEquals((await call("/api/pros/player?name=nobody")).status, 404);

  // The player followed changes place: the name goes with them. A name written better changes everywhere.
  const key = await save({ names: names({ 0: "Tom" }) });
  await call(`/api/watched/${key}`, { who: 2 });
  assertEquals((await call(`/api/film/${key}`)).body.players.map((p: { name: string }) => p.name), names({ 2: "Tom" }));
  assertEquals((await call("/api/pros/rename", { kind: "player", from: "lea", to: "Lea" })).body, { changed: 2 });
  assertEquals((await call("/api/pros/player?name=lea")).body.name, "Lea");
  assertEquals((await call("/api/pros/rename", { kind: "player", from: "lea", to: "x" }, true)).status, 403);

  // A team over two sets, first in one and second in the other, next to its opponents together.
  const set = (sid: string, a: string, b: string) => ({ id: sid, a, b, flip: false });
  await save({ set: set("s-11111111", "Blue", "Red") });
  await save({ set: set("s-22222222", "Green", "BLUE") });
  const team = (await call("/api/pros/team?name=blue")).body;
  assertEquals([team.sets, team.matches.length, team.score, team.teams.map((x: { films: number }) => x.films)], [2, 2, [1, 1], [2, 2]]);
  assertEquals(team.matches.map((m: { against: string }) => m.against).sort(), ["Green", "Red"]);
  app.close();
});
