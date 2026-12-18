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

Deno.test("analysis endpoint answers with every block", async () => {
  const app = await demo();
  const a = await (await handle(get("/api/analysis?group=x"), app, PORT)).json();
  assertEquals(a.performance.n > 60, true);
  assertEquals(typeof a.performance.perMin.kills, "number");
  assertEquals(a.factors.enough, true);
  assertEquals(a.factors.factors.length, 5);
  assertEquals(a.matchups.enemies.length > 0 && typeof a.matchups.enemies[0].weaponName === "string", true);
  assertEquals(a.comps.long.theirs.map((b: { label: string }) => b.label), ["0", "1", "2+"]);
  assertEquals(a.comps.n > 0, true, "the demo's weapons have their game ranges");
  assertEquals(typeof a.comps.specials[0].specialImg === "string" || a.comps.specials[0].specialImg === null, true);
  assertEquals(Array.isArray(a.recurring) && Array.isArray(a.patches), true);
  app.close();
});

Deno.test("builds endpoint lists the weapon's builds, the others, the effects, the curve and the tags", async () => {
  const app = await demo();
  const m = await (await handle(get("/api/matches?limit=1"), app, PORT)).json();
  await handle(post("/api/journal", { target: `match:${m.items[0].key}`, tag: "drop zone" }), app, PORT);
  const d = await (await handle(get("/api/builds"), app, PORT)).json();
  assertEquals(d.view, "builds");
  assertEquals(d.weapon.id, d.weapons[0].id, "the most played weapon by default");
  assertEquals(d.builds.length > 0 && typeof d.builds[0].abilities[0].ap === "number", true);
  assertEquals(typeof d.builds[0].stats.specials.verdict, "string");
  assertEquals(d.others.n > 0 && d.others.groups.length > 0, true);
  assertEquals(Array.isArray(d.effects) && d.effects.length > 0, true);
  assertEquals(d.curve.points.length > 0 && typeof d.curve.points[0].xp === "number", true);
  assertEquals(d.tags.map((t: { tag: string }) => t.tag), ["drop zone"]);
  // 1.3.24: A and B come pre-filled (the usual build against the one being tried, else the next most worn).
  assertEquals(d.usualId, d.builds[0].id);
  assertEquals(typeof d.currentId, "string");
  assertEquals([d.picked.a, d.picked.b], [d.usualId, d.trial ? d.trial.id : d.builds[1].id]);
  assertEquals(d.compare.diff.length > 0, true);
  assertEquals(typeof d.builds[0].recent[0].stageName, "string", "the matches of a build name their stage");
  assertEquals(typeof d.others.you.wr.n, "number", "your own line among the other players");
  const [a, b] = d.builds;
  const c = await (await handle(get(`/api/builds?a=${encodeURIComponent(b.id)}&b=${encodeURIComponent(a.id)}`), app, PORT)).json();
  assertEquals([c.picked.a, c.picked.b], [b.id, a.id]);
  assertEquals(c.compare.diff.length > 0 && typeof c.compare.stats.deaths.verdict === "string", true);
  const none = await (await handle(get("/api/builds?a=&b="), app, PORT)).json();
  assertEquals([none.picked.a, none.picked.b, none.compare], [null, null, null], "a choice cleared stays cleared");
  const w = await (await handle(get("/api/builds?view=weapons"), app, PORT)).json();
  assertEquals(w.view === "weapons" && w.rows.length === w.weapons.length, true);
  assertEquals(w.picked.a, w.weapons[0].id, "weapon vs weapon starts on your most played weapon");
  // A weapon with no match under the page's filters is shown as such, not swapped for the most played one.
  const other = await (await handle(get("/api/builds?group=x&weaponId=V2VhcG9uLTQwMDA%3D"), app, PORT)).json();
  assertEquals([other.weapon.id, other.missing, other.builds.length], ["V2VhcG9uLTQwMDA=", true, 0]);
  const t = await (await handle(get("/api/builds/trial"), app, PORT)).json();
  assertEquals("trial" in t, true);
  app.close();
});

Deno.test("goals are saved per account and projected", async () => {
  const app = await demo();
  assertEquals((await handle(post("/api/goals", { zones: 2600, tower: 99999 }), app, PORT)).status, 200);
  const g = await (await handle(get("/api/goals"), app, PORT)).json();
  assertEquals(g.goals, { zones: 2600 });
  assertEquals(g.rules.zones.goal, 2600);
  assertEquals("projection" in g.rules.zones, true);
  assertEquals(g.rules.tower.goal, null);
  app.close();
});

Deno.test("patches are saved in settings and filter the analysis", async () => {
  const app = await demo();
  assertEquals(app.settings().patches.map((p) => p.version), ["12.0.0"]);
  const s = await (await handle(post("/api/settings", { patches: [{ version: "12.1.0", date: "2099-01-01" }, { version: "12.0.0", date: "2026-11-17" }] }), app, PORT)).json();
  assertEquals(s.patches.map((p: { version: string }) => p.version), ["12.0.0", "12.1.0"]);
  const future = await (await handle(get("/api/analysis?patch=12.1.0"), app, PORT)).json();
  assertEquals(future.performance.n, 0);
  app.close();
});

Deno.test("the patch filter also cuts the map heat grid and the match list", async () => {
  const app = await demo();
  await handle(post("/api/settings", { patches: [{ version: "12.0.0", date: "2026-11-17" }, { version: "99.0.0", date: "2099-01-01" }] }), app, PORT);
  const all = await (await handle(get("/api/matches?limit=500"), app, PORT)).json();
  const future = await (await handle(get("/api/matches?limit=500&patch=99.0.0"), app, PORT)).json();
  assertEquals(all.items.length > 0 && future.items.length === 0, true);
  const heat = await (await handle(get("/api/heatmap?patch=99.0.0"), app, PORT)).json();
  assertEquals(heat.rows.length, 0);
  app.close();
});

Deno.test("À retenir: three findings at most, one per kind, with names, and what unlocks soon", async () => {
  const app = await demo();
  const d = await (await handle(get("/api/insights?group=all"), app, PORT)).json();
  assertEquals(d.n > 100, true);
  assertEquals(d.findings.length <= 3, true);
  assertEquals(new Set(d.findings.map((f: { kind: string }) => f.kind)).size, d.findings.length, "one per kind");
  for (const f of d.findings) {
    assertEquals(["better", "worse", "unsure"].includes(f.verdict) && f.wr.n >= 10 && typeof f.impact === "number" && typeof f.ref === "number", true);
    if (f.kind === "map") assertEquals(typeof f.stageName === "string" && typeof f.rule === "string", true);
    if (f.kind === "enemy") assertEquals(typeof f.weaponName === "string", true);
  }
  assertEquals(Array.isArray(d.soon), true);
  const t = await (await handle(get("/api/builds/trial"), app, PORT)).json();
  assertEquals(t.trial.usualWins + t.trial.usualLosses > 0, true, "the trial carries the usual build's record");
});
