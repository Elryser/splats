import { assertEquals } from "./_assert.ts";
import { pickReviews } from "../app/coach/review.ts";
import { buildSessions } from "../app/analyze/sessions.ts";
import { row } from "./fixtures/rows.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";

const NOW = new Date("2026-12-04T08:00:00Z");
const rows = [
  row("2026-12-03T20:00:00Z", "loss", { myScore: 10, theirScore: 90, deaths: 3 }),
  row("2026-12-03T20:06:00Z", "loss", { myScore: 48, theirScore: 52, deaths: 4 }),
  row("2026-12-03T20:12:00Z", "win", { deaths: 12 }),
  row("2026-12-03T20:18:00Z", "loss", { knockout: "loss", myScore: 0, theirScore: 100, deaths: 6 }),
];

Deno.test("reviews pick a close loss, the most deaths and a KO", () => {
  const [s] = buildSessions(rows, 20, NOW);
  const picks = pickReviews(s, rows);
  assertEquals(picks, [
    { key: rows[1].key, reason: "close_loss" },
    { key: rows[2].key, reason: "most_deaths" },
    { key: rows[3].key, reason: "ko_suffered" },
  ]);
});

Deno.test("reviews never repeat a match", () => {
  const one = [row("2026-12-03T20:00:00Z", "loss", { knockout: "loss", myScore: 0, theirScore: 100, deaths: 9 })];
  const [s] = buildSessions(one, 20, NOW);
  assertEquals(pickReviews(s, one).map((p) => p.key), [one[0].key]);
});

const PORT = 47321;
const req = (path: string, init: RequestInit = {}) =>
  new Request(`http://127.0.0.1:${PORT}${path}`, {
    ...init,
    headers: { host: `127.0.0.1:${PORT}`, origin: `http://127.0.0.1:${PORT}`, "x-splats": "1", "content-type": "application/json" },
  });

Deno.test("journal refuses a match of another account", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const r = await handle(req("/api/journal", { method: "POST", body: JSON.stringify({ target: "match:19990101T000000_x", feel: "heavy" }) }), app, PORT);
  assertEquals(r.status, 404);
  await r.body?.cancel();
  app.close();
});

Deno.test("journal summary crosses feel with win rate", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const list = await (await handle(req("/api/matches?limit=4"), app, PORT)).json();
  for (const m of list.items) {
    const r = await handle(req("/api/journal", { method: "POST", body: JSON.stringify({ target: `match:${m.key}`, feel: "smooth", tag: "duo" }) }), app, PORT);
    assertEquals(r.status, 200);
    await r.body?.cancel();
  }
  const sum = await (await handle(req("/api/journal/summary"), app, PORT)).json();
  const smooth = sum.feel.find((f: { label: string }) => f.label === "smooth");
  assertEquals(smooth.wr.wins + smooth.wr.losses + (smooth.excluded ?? 0) <= 4, true);
  assertEquals(sum.tags.find((f: { label: string }) => f.label === "duo") !== undefined, true);
  const sessions = await (await handle(req("/api/sessions?limit=3"), app, PORT)).json();
  assertEquals(sessions.length, 3);
  const one = await (await handle(req(`/api/sessions/${sessions[0].id}`), app, PORT)).json();
  assertEquals(one.session.id, sessions[0].id);
  assertEquals(one.matches.length, sessions[0].keys.length);
  assertEquals(Array.isArray(one.reviews), true);
  app.close();
});
