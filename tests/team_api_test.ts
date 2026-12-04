import { assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";

const PORT = 47321;
async function demo() {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  return app;
}
const get = (path: string) => new Request(`http://127.0.0.1:${PORT}${path}`, { headers: { host: `127.0.0.1:${PORT}` } });
const post = (path: string, body: unknown) =>
  new Request(`http://127.0.0.1:${PORT}${path}`, {
    method: "POST",
    headers: { host: `127.0.0.1:${PORT}`, origin: `http://127.0.0.1:${PORT}`, "x-splats": "1", "content-type": "application/json" },
    body: JSON.stringify(body),
  });

Deno.test("team endpoint finds the demo scrims", async () => {
  const app = await demo();
  const t = await (await handle(get("/api/team"), app, PORT)).json();
  // newest first: BO7 4-3 against team A, BO3 2-1 against team B, BO5 3-2 against team A
  assertEquals(t.sets.map((s: { wins: number; losses: number; format: string }) => [s.wins, s.losses, s.format]), [[4, 3, "BO7"], [2, 1, "BO3"], [3, 2, "BO5"]]);
  assertEquals(t.opponents.length, 2);
  assertEquals(t.opponents.find((o: { sets: string[] }) => o.sets.length === 2).setWins, 2);
  assertEquals(t.roster[0].isSelf, true);
  assertEquals(t.roster.length, 5); // you, 3 regulars, 1 sub
  assertEquals(t.totals.sets, { wins: 3, losses: 0, draws: 0 });
  assertEquals(typeof t.roster[0].weapons[0].weaponImg, "object"); // null in the demo: no images
  app.close();
});

Deno.test("set report and team names", async () => {
  const app = await demo();
  const t = await (await handle(get("/api/team"), app, PORT)).json();
  const r = await (await handle(get(`/api/team/sets/${encodeURIComponent(t.sets[2].id)}`), app, PORT)).json();
  assertEquals([r.matches.length, r.players.length, r.wins, r.losses], [5, 8, 3, 2]);
  assertEquals(typeof r.matches[0].stageName, "string");
  assertEquals((await handle(get("/api/team/sets/nope"), app, PORT)).status, 404);
  const opp = t.sets[0].opponent.id;
  assertEquals((await handle(post("/api/team/opponents", { id: opp, name: "Kraken" }), app, PORT)).status, 200);
  assertEquals((await handle(post("/api/team/name", { name: "BlackHole" }), app, PORT)).status, 200);
  const t2 = await (await handle(get("/api/team"), app, PORT)).json();
  assertEquals([t2.sets[0].opponent.name, t2.sets[2].opponent.name, t2.sets[1].opponent.name], ["Kraken", "Kraken", null]);
  assertEquals(t2.name, "BlackHole");
  assertEquals((await handle(post("/api/team/opponents", { id: "nobody", name: "X" }), app, PORT)).status, 404);
  app.close();
});
