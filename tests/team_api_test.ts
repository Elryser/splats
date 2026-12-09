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
  const t2 = await (await handle(get("/api/team"), app, PORT)).json();
  assertEquals([t2.sets[0].opponent.name, t2.sets[2].opponent.name, t2.sets[1].opponent.name], ["Kraken", "Kraken", null]);
  assertEquals((await handle(post("/api/team/opponents", { id: "nobody", name: "X" }), app, PORT)).status, 404);
  app.close();
});

Deno.test("teams are created from the roster and filter the team page", async () => {
  const app = await demo();
  const all = await (await handle(get("/api/team"), app, PORT)).json();
  assertEquals(all.teams, []);
  const regulars = all.roster.filter((p: { isSelf: boolean; matches: number }) => !p.isSelf && p.matches >= 11).map((p: { id: string }) => p.id);
  assertEquals((await handle(post("/api/teams", { name: "", members: regulars }), app, PORT)).status, 400);
  const res = await handle(post("/api/teams", { name: "BlackHole", event: "Splatdiamond", members: regulars }), app, PORT);
  assertEquals(res.status, 200);
  const { id } = await res.json();
  const other = await (await handle(post("/api/teams", { name: "Mix", members: ["nobody-1", "nobody-2"] }), app, PORT)).json();
  const t = await (await handle(get(`/api/team?team=${id}`), app, PORT)).json();
  assertEquals([t.team.name, t.team.event, t.team.members.length], ["BlackHole", "Splatdiamond", 3]);
  assertEquals(t.team.members.map((m: { name: string }) => m.name).sort(), ["Kaito", "Mira", "Nox"]);
  assertEquals(t.sets.length, 3);
  assertEquals(t.teams.find((x: { id: number }) => x.id === id).sets, 3);
  assertEquals((await (await handle(get(`/api/team?team=${other.id}`), app, PORT)).json()).sets.length, 0);
  // edit, then delete
  await handle(new Request(`http://127.0.0.1:${PORT}/api/teams/${id}`, {
    method: "PUT", headers: { host: `127.0.0.1:${PORT}`, origin: `http://127.0.0.1:${PORT}`, "x-splats": "1", "content-type": "application/json" },
    body: JSON.stringify({ name: "BlackHole", event: "EBTV", members: regulars.slice(0, 2) }),
  }), app, PORT);
  assertEquals((await (await handle(get(`/api/team?team=${id}`), app, PORT)).json()).team.event, "EBTV");
  const del = await handle(new Request(`http://127.0.0.1:${PORT}/api/teams/${other.id}`, {
    method: "DELETE", headers: { host: `127.0.0.1:${PORT}`, origin: `http://127.0.0.1:${PORT}`, "x-splats": "1" },
  }), app, PORT);
  assertEquals(del.status, 200);
  assertEquals((await (await handle(get("/api/team"), app, PORT)).json()).teams.length, 1);
  assertEquals((await handle(get("/api/team?team=999"), app, PORT)).status, 404);
  app.close();
});

Deno.test("team roster: you, the starters, then the subs you marked, nobody else", async () => {
  const app = await demo();
  type P = { id: string; isSelf: boolean; matches: number; sub?: boolean };
  const all = await (await handle(get("/api/team"), app, PORT)).json();
  const regulars = all.roster.filter((p: P) => !p.isSelf && p.matches >= 11).map((p: P) => p.id);
  const sub = all.roster.find((p: P) => !p.isSelf && p.matches < 11).id;
  const { id } = await (await handle(post("/api/teams", { name: "BlackHole", members: regulars }), app, PORT)).json();
  const t = await (await handle(get(`/api/team?team=${id}`), app, PORT)).json();
  assertEquals(t.roster.length, 4);
  assertEquals(t.roster.some((p: P) => p.id === sub), false);
  const { id: id2 } = await (await handle(post("/api/teams", { name: "BH + sub", members: [...regulars, sub], subs: [sub] }), app, PORT)).json();
  const t2 = await (await handle(get(`/api/team?team=${id2}`), app, PORT)).json();
  assertEquals(t2.team.members.find((m: P) => m.id === sub).sub, true);
  assertEquals(t2.roster.map((p: P) => [p.isSelf, p.sub === true]), [[true, false], [false, false], [false, false], [false, false], [false, true]]);
  app.close();
});

Deno.test("opponent sheet: their weapons, your maps against them and how each of your players fares", async () => {
  const app = await demo();
  const t = await (await handle(get("/api/team"), app, PORT)).json();
  const opp = t.opponents.find((o: { sets: string[] }) => o.sets.length === 2);
  const r = await handle(get(`/api/team/opponents/${encodeURIComponent(opp.id)}`), app, PORT);
  assertEquals(r.status, 200);
  const s = await r.json();
  const total = opp.matchWins + opp.matchLosses;
  assertEquals([s.name, s.sets.length, s.matches.wins + s.matches.losses], [null, 2, total]);
  assertEquals(s.weapons.length > 0 && s.weapons[0].n >= s.weapons.at(-1).n, true, "most played first");
  assertEquals(s.maps.reduce((a: number, m: { wr: { n: number } }) => a + m.wr.n, 0), total);
  assertEquals(s.players.find((p: { isSelf: boolean }) => p.isSelf).wr.n, total);
  assertEquals(s.players[0].perMin.kills >= 0, true);
  assertEquals((await handle(get("/api/team/opponents/nobody"), app, PORT)).status, 404);
  app.close();
});

const cellsN = (hm: { rows: { cells: { wr: { n: number } }[] }[] }) => hm.rows.reduce((a, r) => a + r.cells.reduce((b, c) => b + c.wr.n, 0), 0);

Deno.test("the Maps tab of a team counts only that team's matches", async () => {
  const app = await demo();
  const all = await (await handle(get("/api/team"), app, PORT)).json();
  const regulars = all.roster.filter((p: { isSelf: boolean; matches: number }) => !p.isSelf && p.matches >= 11).map((p: { id: string }) => p.id);
  const bh = await (await handle(post("/api/teams", { name: "BlackHole", members: regulars }), app, PORT)).json();
  const mix = await (await handle(post("/api/teams", { name: "Mix", members: ["nobody-1"] }), app, PORT)).json();
  const allMaps = await (await handle(get("/api/heatmap?group=private"), app, PORT)).json();
  const bhMaps = await (await handle(get(`/api/heatmap?group=private&team=${bh.id}`), app, PORT)).json();
  const mixMaps = await (await handle(get(`/api/heatmap?group=private&team=${mix.id}`), app, PORT)).json();
  assertEquals([cellsN(bhMaps), cellsN(mixMaps)], [15, 0]); // the 3 demo sets: 7 + 3 + 5 matches
  assertEquals(cellsN(allMaps) >= 15, true);
  assertEquals((await handle(get("/api/heatmap?group=private&team=999"), app, PORT)).status, 404);
  app.close();
});

Deno.test("a set's matches carry their replay code and how long it still works", async () => {
  const app = await demo();
  const t = await (await handle(get("/api/team"), app, PORT)).json();
  const s = await (await handle(get(`/api/team/sets/${encodeURIComponent(t.sets[0].id)}`), app, PORT)).json();
  assertEquals(s.matches[0].replay, null);
  app.repo.setReplay(app.accountId!, s.matches[0].key, "RAAAABBBBCCCCDDDD", new Date());
  const s2 = await (await handle(get(`/api/team/sets/${encodeURIComponent(t.sets[0].id)}`), app, PORT)).json();
  assertEquals([s2.matches[0].replayCode, s2.matches[0].replay.state], ["RAAAABBBBCCCCDDDD", "ok"]);
  app.close();
});

Deno.test("team compos and a per-mode roster: the mode filter narrows the roster and the compos, not the sets", async () => {
  const app = await demo();
  type C = { stageName: string; long: number; short: number; charger: boolean; wr: { n: number }; enough: boolean };
  const t = await (await handle(get("/api/team"), app, PORT)).json();
  assertEquals(t.comps.length > 0, true);
  assertEquals(t.comps.every((c: C) => typeof c.stageName === "string" && typeof c.charger === "boolean" && typeof c.enough === "boolean"), true);
  assertEquals(t.comps.reduce((a: number, c: C) => a + c.wr.n, 0) <= t.roster[0].matches, true);
  assertEquals(t.rules.length > 1, true);
  const rule = t.rules[0];
  const r = await (await handle(get(`/api/team?rule=${rule}`), app, PORT)).json();
  assertEquals(r.rule, rule);
  assertEquals(r.sets.length, t.sets.length);
  assertEquals(r.roster[0].matches < t.roster[0].matches, true);
  assertEquals(r.comps.reduce((a: number, c: C) => a + c.wr.n, 0) <= r.roster[0].matches, true);
  assertEquals((await (await handle(get("/api/team?rule=nope"), app, PORT)).json()).rule, null);
  app.close();
});

Deno.test("a set's page names your team when the set is one of its sets", async () => {
  const app = await demo();
  const all = await (await handle(get("/api/team"), app, PORT)).json();
  const setUrl = `/api/team/sets/${encodeURIComponent(all.sets[0].id)}`;
  assertEquals((await (await handle(get(setUrl), app, PORT)).json()).team, null);
  const regulars = all.roster.filter((p: { isSelf: boolean; matches: number }) => !p.isSelf && p.matches >= 11).map((p: { id: string }) => p.id);
  const bh = await (await handle(post("/api/teams", { name: "BlackHole", members: regulars }), app, PORT)).json();
  assertEquals((await (await handle(get(setUrl), app, PORT)).json()).team, { id: bh.id, name: "BlackHole" });
  app.close();
});
