import { assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { handle, startServer } from "../app/server/server.ts";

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

Deno.test("demo overview responds", async () => {
  const app = await demo();
  const r = await handle(get("/api/overview"), app, PORT);
  assertEquals(r.status, 200);
  const j = await r.json();
  assertEquals(j.rules.length, 4);
  assertEquals(j.lastMatches.length, 8);
});

Deno.test("matches list, filters and match detail", async () => {
  const app = await demo();
  const list = await (await handle(get("/api/matches?modes=x&rules=zones&limit=5"), app, PORT)).json();
  assertEquals(list.items.length, 5);
  assertEquals(list.items.every((m: { mode: string; rule: string }) => m.mode === "x" && m.rule === "zones"), true);
  const detail = await handle(get(`/api/matches/${list.items[0].key}`), app, PORT);
  assertEquals((await detail.json()).players.length, 8);
  assertEquals((await handle(get("/api/matches/nope"), app, PORT)).status, 404);
  const anarchy = await (await handle(get("/api/matches?group=anarchy&limit=500"), app, PORT)).json();
  assertEquals(anarchy.total, 70);
  // 1.4: one half of a mode, from the filter bar: `modes` wins over the group it comes with.
  const series = await (await handle(get("/api/matches?group=anarchy&modes=anarchy_series&limit=500"), app, PORT)).json();
  assertEquals(series.items.every((m: { mode: string }) => m.mode === "anarchy_series"), true);
  assertEquals(series.total > 0 && series.total < anarchy.total, true);
});

Deno.test("heatmap, xp and mmr entry", async () => {
  const app = await demo();
  assertEquals((await (await handle(get("/api/heatmap?group=x"), app, PORT)).json()).rules.length, 4);
  const xp = await (await handle(get("/api/xp?rule=zones"), app, PORT)).json();
  const key = xp.points[0].key;
  assertEquals((await handle(post(`/api/matches/${key}/mmr`, { value: 2118 }), app, PORT)).status, 200);
  assertEquals((await handle(post(`/api/matches/${key}/mmr`, { value: 50 }), app, PORT)).status, 400);
  const xp2 = await (await handle(get("/api/xp?rule=zones"), app, PORT)).json();
  assertEquals(xp2.mmr[0].value, 2118);
});

Deno.test("bad login link gives bad_link", async () => {
  const app = await demo();
  await handle(post("/api/setup/consent", {}), app, PORT);
  await (await handle(post("/api/setup/login/start", {}), app, PORT)).body?.cancel();
  const r = await handle(post("/api/setup/login/finish", { callbackUrl: "https://x" }), app, PORT);
  assertEquals(r.status, 400);
  assertEquals((await r.json()).code, "bad_link");
});

Deno.test("login needs consent first", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  const r = await handle(post("/api/setup/login/start", {}), app, PORT);
  assertEquals(r.status, 409);
  assertEquals((await r.json()).code, "consent_required");
});

Deno.test("status never contains tokens", async () => {
  const app = await demo();
  const text = await (await handle(get("/api/status"), app, PORT)).text();
  assertEquals(/token/i.test(text), false);
  assertEquals(JSON.parse(text).demo, true);
});

Deno.test("settings persist and write the autostart flag", async () => {
  const app = await demo();
  const r = await handle(post("/api/settings", { syncIntervalMin: 99, autostart: true, lang: "en" }), app, PORT);
  assertEquals(r.status, 200);
  const s = await (await handle(get("/api/settings"), app, PORT)).json();
  assertEquals([s.syncIntervalMin, s.autostart, s.lang], [15, true, "en-US"]);
  assertEquals((await Deno.readTextFile(`${app.paths.run}/autostart`)).trim(), "1");
});

// 1.3.18: the colours of SPLATS: black by default, the former purple on request; unknown values keep the choice.
Deno.test("the theme: black by default, purple on request", async () => {
  const app = await demo();
  assertEquals((await (await handle(get("/api/settings"), app, PORT)).json()).theme, "black");
  assertEquals((await handle(post("/api/settings", { theme: "purple" }), app, PORT)).status, 200);
  assertEquals((await (await handle(get("/api/settings"), app, PORT)).json()).theme, "purple");
  await handle(post("/api/settings", { theme: "rainbow" }), app, PORT);
  assertEquals((await (await handle(get("/api/settings"), app, PORT)).json()).theme, "purple");
});

// 1.6: more backgrounds, and the pair of colours for a win and a loss, with one for colour blindness.
Deno.test("the colours of a win and a loss: the usual ones by default, the colour-blind pair on request", async () => {
  const app = await demo();
  const now = async () => (({ theme, colors }) => [theme, colors])(await (await handle(get("/api/settings"), app, PORT)).json());
  assertEquals(await now(), ["black", "lime"]);
  await handle(post("/api/settings", { theme: "night", colors: "safe" }), app, PORT);
  assertEquals(await now(), ["night", "safe"]);
  await handle(post("/api/settings", { colors: "infrared" }), app, PORT);
  assertEquals(await now(), ["night", "safe"]);
});

// 1.3.14: the launcher and the installer share two choices with the engine through files in the run folder:
// start with Windows (run/autostart) and how SPLATS opens (run/window: its own window, or the browser).
Deno.test("settings read the launcher's files: start with Windows and how SPLATS opens", async () => {
  const app = await demo();
  let s = await (await handle(get("/api/settings"), app, PORT)).json();
  assertEquals([s.autostart, s.autostartChosen, s.window], [false, false, "app"]); // nothing chosen yet: its own window
  await Deno.writeTextFile(`${app.paths.run}/autostart`, "1\n"); // the installer, or the tray menu
  await Deno.writeTextFile(`${app.paths.run}/window`, "browser\n");
  s = await (await handle(get("/api/settings"), app, PORT)).json();
  assertEquals([s.autostart, s.autostartChosen, s.window], [true, true, "browser"]);
});

Deno.test("saving how SPLATS opens writes the launcher's file", async () => {
  const app = await demo();
  assertEquals((await handle(post("/api/settings", { window: "browser" }), app, PORT)).status, 200);
  assertEquals((await Deno.readTextFile(`${app.paths.run}/window`)).trim(), "browser");
  await handle(post("/api/settings", { window: "nonsense" }), app, PORT);
  assertEquals((await Deno.readTextFile(`${app.paths.run}/window`)).trim(), "browser"); // unknown values keep the choice
  await handle(post("/api/settings", { window: "app" }), app, PORT);
  assertEquals((await (await handle(get("/api/settings"), app, PORT)).json()).window, "app");
});

Deno.test("static UI and path traversal", async () => {
  const app = await demo();
  const r = await handle(get("/"), app, PORT);
  assertEquals(r.status, 200);
  assertEquals(r.headers.get("content-type")?.startsWith("text/html"), true);
  await r.body?.cancel();
  assertEquals((await handle(get("/../deno.json"), app, PORT)).status, 404);
  assertEquals((await handle(get("/%2e%2e/deno.json"), app, PORT)).status, 404);
});

Deno.test("port fallback", async () => {
  const app = await demo();
  const base = 48321;
  const blocker = Deno.listen({ hostname: "127.0.0.1", port: base });
  const srv = await startServer({ app, basePort: base });
  try {
    assertEquals(srv.port, base + 1);
    assertEquals((await Deno.readTextFile(`${app.paths.run}/port`)).trim(), String(base + 1));
  } finally {
    blocker.close();
    await srv.close();
  }
});

Deno.test("demo data ends near today and carries a few MMR entries", async () => {
  const app = await demo();
  const newest = app.repo.listMatches({ accountId: "demo" }, { limit: 1, offset: 0 })[0];
  assertEquals(Date.now() - Date.parse(newest.playedAt) < 2 * 86400_000, true);
  assertEquals(app.repo.mmrPoints("demo").length >= 4, true);
});

Deno.test("re-login replaces the running sync service", async () => {
  const app = await demo();
  const before = app.sync;
  await handle(post("/api/setup/consent", {}), app, PORT);
  await (await handle(post("/api/setup/login/start", {}), app, PORT)).body?.cancel();
  const r = await handle(post("/api/setup/login/finish", { callbackUrl: "npf71b963c1b7b6d119://auth#session_token_code=x" }), app, PORT);
  assertEquals(r.status, 200);
  assertEquals(app.sync !== null && app.sync !== before, true);
  app.sync!.stop();
});

Deno.test("schedules endpoint answers from cache while a refresh hangs", async () => {
  const { Schedules } = await import("../app/schedules/schedules.ts");
  const app = await demo();
  const good = new Schedules(app.paths.cache, app.schedules["fetchJson" as keyof typeof app.schedules] as never, "fr-FR");
  await good.refresh(0);
  app.schedules = new Schedules(app.paths.cache, () => new Promise(() => {}), "fr-FR");
  const res = await Promise.race([
    handle(get("/api/schedules"), app, PORT),
    new Promise<Response>((_, rej) => setTimeout(() => rej(new Error("blocked")), 1500)),
  ]);
  assertEquals(res.status, 200);
  assertEquals((await res.json()).nextX.length >= 0, true);
});

Deno.test("api schedules adds win rates per stage and rule", async () => {
  const app = await demo();
  const j = await (await handle(get("/api/schedules"), app, PORT)).json();
  assertEquals(j.slots.length > 0, true);
  assertEquals(j.slots.some((s: { mode: string }) => s.mode === "challenge"), true);
  const st = j.current.find((s: { mode: string }) => s.mode === "x").stages[0];
  assertEquals(typeof st.n, "number");
  assertEquals(st.n === st.w + st.l, true);
  const played = j.slots.flatMap((s: { stages: { n: number }[] }) => s.stages).filter((x: { n: number }) => x.n > 0);
  assertEquals(played.length > 0, true);
  app.close();
});

Deno.test("profile endpoint answers for the demo account", async () => {
  const app = await demo();
  const p = await (await handle(get("/api/profile"), app, PORT)).json();
  assertEquals([p.name, p.wins, p.trophies.open.gold, p.udemae], ["Demo", 3120, 18, "S+12"]);
  assertEquals(p.rules.length, 4);
  app.close();
});

Deno.test("players, player detail and weapons endpoints", async () => {
  const app = await demo();
  const hits = await (await handle(get("/api/players?q=ka"), app, PORT)).json();
  assertEquals(hits.length > 0, true);
  const d = await (await handle(get(`/api/players/${encodeURIComponent(hits[0].id)}`), app, PORT)).json();
  assertEquals(d.name, hits[0].name);
  assertEquals((await handle(get("/api/players/nobody"), app, PORT)).status, 404);
  const ws = await (await handle(get("/api/weapons"), app, PORT)).json();
  assertEquals(ws[0].name, ".52 Gal");
  const list = await (await handle(get("/api/matches?limit=1"), app, PORT)).json();
  assertEquals("stageImg" in list.items[0] && "weaponImg" in list.items[0], true);
  app.close();
});

Deno.test("api schedules suggests your weapons for the current rotations", async () => {
  const app = await demo();
  const j = await (await handle(get("/api/schedules"), app, PORT)).json();
  for (const s of j.current) assertEquals(Array.isArray(s.weapons), true);
  const x = j.current.find((s: { mode: string }) => s.mode === "x");
  assertEquals(x.weapons.length > 0, true);
  assertEquals(typeof x.weapons[0].weaponName, "string");
  assertEquals("weaponImg" in x.weapons[0], true);
  app.close();
});

// 1.3.18: event themes can be turned off; on by default.
Deno.test("event themes: on by default, can be turned off", async () => {
  const app = await demo();
  assertEquals((await (await handle(get("/api/settings"), app, PORT)).json()).eventThemes, true);
  await handle(post("/api/settings", { eventThemes: false }), app, PORT);
  assertEquals((await (await handle(get("/api/settings"), app, PORT)).json()).eventThemes, false);
});
