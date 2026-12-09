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
const send = (method: string, path: string, body?: unknown) =>
  new Request(`http://127.0.0.1:${PORT}${path}`, {
    method,
    headers: { host: `127.0.0.1:${PORT}`, origin: `http://127.0.0.1:${PORT}`, "x-splats": "1", "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

Deno.test("Anarchy page: the Series history paged, the one in progress, and no rank total until one is known", async () => {
  const app = await demo();
  const a = await (await handle(get("/api/anarchy?limit=2"), app, PORT)).json();
  assertEquals(a.items.length <= 2 && a.total >= a.items.length, true);
  assertEquals("current" in a && a.start === null, true);
  assertEquals(Array.isArray(a.ranks) && a.ranks.includes("S+0"), true);
  app.close();
});

Deno.test("your rank and points: saved for this account, the total counts from there, marked as calculated", async () => {
  const app = await demo();
  const r = await handle(send("POST", "/api/anarchy/start", { rank: "S+3", points: 1500 }), app, PORT);
  assertEquals(r.status, 200);
  const a = await (await handle(get("/api/anarchy"), app, PORT)).json();
  assertEquals([a.start.rank, a.start.points, a.progress.rank, a.progress.points, a.progress.from], ["S+3", 1500, "S+3", 1500, "input"]);
  assertEquals((await handle(send("POST", "/api/anarchy/start", { rank: "S+99", points: 1 }), app, PORT)).status, 400);
  assertEquals((await handle(send("POST", "/api/anarchy/start", { rank: "S+3", points: -5 }), app, PORT)).status, 400);
  const out = await handle(send("POST", "/api/anarchy/start", { rank: "S+3", points: 2000 }), app, PORT);
  assertEquals([out.status, await out.json()], [400, { code: "out_of_range", lo: 1350, hi: 1700 }], "S+3 runs from 1350 to 1700");
  assertEquals((await handle(send("DELETE", "/api/anarchy/start"), app, PORT)).status, 200);
  assertEquals((await (await handle(get("/api/anarchy"), app, PORT)).json()).start, null);
  app.close();
});
