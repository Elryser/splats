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

Deno.test("profile: total wins apart from the trophies, badges and X ranks", async () => {
  const app = await demo();
  const p = await (await handle(get("/api/profile"), app, PORT)).json();
  assertEquals(p.wins, 3120);
  assertEquals(p.trophies.open, { attend: 412, gold: 18, silver: 77, bronze: 160 });
  assertEquals(p.trophies.challenge.gold, 1);
  assertEquals(p.badges.count > 100, true);
  assertEquals(p.weaponPower, { measured: 2, max: 2241.7 });
  const zones = p.rules.find((r: { rule: string }) => r.rule === "zones");
  assertEquals([zones.rankNow, zones.xpMaxDate], [4821, "2026-07-19T21:04:00Z"]);
  assertEquals(p.xSeasons.length, 2);
  app.close();
});

Deno.test("weapons: SplatNet records with SPLATS win %, and one weapon's detail", async () => {
  const app = await demo();
  const w = await (await handle(get("/api/weapon-records"), app, PORT)).json();
  assertEquals(w.records[0].level, 10);
  assertEquals(w.records[0].win, 2840);
  assertEquals(w.records[0].tracked.matches > 0, true);
  assertEquals(w.categories.length > 1, true);
  const id = w.records[0].id;
  const d = await (await handle(get(`/api/weapon-records/${encodeURIComponent(id)}`), app, PORT)).json();
  assertEquals(d.record.powerMax, 2241.7);
  assertEquals(d.tracked.matches, w.records[0].tracked.matches);
  assertEquals(typeof d.tracked.perf.perMin.kills, "number");
  assertEquals(d.tracked.byRule.length > 0, true);
  assertEquals((await handle(get("/api/weapon-records/nope"), app, PORT)).status, 404);
  app.close();
});

Deno.test("stage records: Nintendo's rates per rule, kept apart", async () => {
  const app = await demo();
  const s = await (await handle(get("/api/stage-records"), app, PORT)).json();
  assertEquals(s.rules, ["turf", "zones", "tower", "rainmaker", "clams"]);
  assertEquals(s.rows.length, 25);
  assertEquals(typeof s.rows[0].rates.zones, "number");
  assertEquals(typeof s.at, "string");
  app.close();
});

Deno.test("X Ranking follows the chosen division and pages by 100", async () => {
  const app = await demo();
  const a = await (await handle(get("/api/xranking?rule=zones&page=1"), app, PORT)).json();
  assertEquals(a.division, "ATLANTIC");
  assertEquals(a.ranking.entries.length, 100);
  assertEquals(a.ranking.entries[0].rank, 1);
  assertEquals(a.me.rankNow, 4821);
  await handle(post("/api/settings", { xRegion: "PACIFIC" }), app, PORT);
  const p = await (await handle(get("/api/xranking?rule=zones&page=2"), app, PORT)).json();
  assertEquals(p.division, "PACIFIC");
  assertEquals(p.ranking.entries[0].rank, 101);
  assertEquals((await handle(get("/api/xranking?rule=turf"), app, PORT)).status, 400);
  assertEquals((await handle(get("/api/xranking?rule=zones&page=9"), app, PORT)).status, 400);
  app.close();
});

Deno.test("Deep Cut route: icons always, lines only from the stored game text", async () => {
  const app = await demo();
  const empty = await (await handle(get("/api/deepcut"), app, PORT)).json();
  assertEquals(Object.keys(empty.icons).sort(), ["bigman", "frye", "shiver"]);
  assertEquals(empty.talks, []);
  app.repo.setMeta(`news:${app.settings().lang}`, JSON.stringify({ at: "x", news: { challenge: { "000": "Hello", "001": "Bye" } } }));
  const sch = await (await handle(get("/api/schedules"), app, PORT)).json();
  const challengeOn = sch.current.some((s: { mode: string }) => s.mode === "challenge");
  const d = await (await handle(get("/api/deepcut"), app, PORT)).json();
  assertEquals(d.talks.some((t: { kind: string }) => t.kind === "challenge"), challengeOn);
  app.close();
});

Deno.test("top 500: the 500th player's power, your gap, a daily history, and the weapons of the top 500", async () => {
  const { createApp } = await import("../app/app.ts");
  const { handle } = await import("../app/server/server.ts");
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const get = (p: string) => new Request(`http://127.0.0.1:47321${p}`, { headers: { host: "127.0.0.1:47321" } });
  try {
    const g = await (await handle(get("/api/top500?rule=zones"), app, 47321)).json();
    assertEquals(typeof g.power500, "number");
    assertEquals(g.history.length, 1);
    assertEquals(g.gap, g.mine == null ? null : Math.round((g.power500 - g.mine) * 10) / 10);
    const m = await (await handle(get("/api/top500/meta?rule=zones"), app, 47321)).json();
    assertEquals(m.total, 500);
    assertEquals(m.weapons[0].n >= m.weapons[1].n, true);
    // The demo carries a count a week older (1.3.15: weapons on the rise), from the same season.
    assertEquals(m.previous?.sameSeason, true);
    assertEquals((await handle(get("/api/top500?rule=bogus"), app, 47321)).status, 400);
  } finally {
    app.close();
  }
});

Deno.test("personal records endpoint lists the demo's records with their match", async () => {
  const { createApp } = await import("../app/app.ts");
  const { handle } = await import("../app/server/server.ts");
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  try {
    const r = await (await handle(new Request("http://127.0.0.1:47321/api/records", { headers: { host: "127.0.0.1:47321" } }), app, 47321)).json();
    const kills = r.find((x: { id: string }) => x.id === "kills");
    assertEquals(typeof kills.value, "number");
    assertEquals(app.repo.hasMatch(app.accountId!, kills.key), true);
    assertEquals(r.some((x: { id: string }) => x.id.startsWith("xp:")), true);
  } finally {
    app.close();
  }
});

Deno.test("weekly review endpoint: this week and the weeks before", async () => {
  const { createApp } = await import("../app/app.ts");
  const { handle } = await import("../app/server/server.ts");
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const get = (p: string) => new Request(`http://127.0.0.1:47321${p}`, { headers: { host: "127.0.0.1:47321" } });
  try {
    const w0 = await (await handle(get("/api/week"), app, 47321)).json();
    const w1 = await (await handle(get("/api/week?offset=1"), app, 47321)).json();
    assertEquals([w0.offset, w1.offset], [0, 1]);
    assertEquals(Date.parse(w1.to) < Date.parse(w0.from), true);
    assertEquals(Array.isArray(w0.maps.best) && Array.isArray(w0.records), true);
    assertEquals((await (await handle(get("/api/week?offset=-4"), app, 47321)).json()).offset, 0);
    const m = await (await handle(get("/api/week?period=month"), app, 47321)).json();
    const d = await (await handle(get("/api/week?period=day&offset=1"), app, 47321)).json();
    assertEquals([m.period, d.period, w0.period], ["month", "day", "week"]);
    assertEquals(m.calendar.length >= 28 && d.calendar === null, true);
    assertEquals((await (await handle(get("/api/week?period=decade"), app, 47321)).json()).period, "week");
  } finally {
    app.close();
  }
});

Deno.test("weapon detail: you against the same weapon in your lobbies", async () => {
  const app = await demo();
  const w = await (await handle(get("/api/weapon-records"), app, PORT)).json();
  const played = w.records.find((r: { tracked: { matches: number } }) => r.tracked.matches >= 10);
  const d = await (await handle(get(`/api/weapon-records/${encodeURIComponent(played.id)}`), app, PORT)).json();
  assertEquals(["weapon", "class"].includes(d.benchmark.basis), true);
  assertEquals(d.benchmark.me.n > 0 && d.benchmark.others.n > 0, true);
  assertEquals(typeof d.benchmark.me.ka, "number");
  app.close();
});

Deno.test("session goals: up to 3 per match, read back with suggestions, cleared; not applied to sessions played before", async () => {
  const app = await demo();
  const g0 = await (await handle(get("/api/goal"), app, PORT)).json();
  assertEquals(g0.goals, []);
  assertEquals(typeof g0.suggest.deaths.avg, "number");
  assertEquals((await handle(post("/api/goal", { goals: [{ stat: "deaths", target: "nope" }] }), app, PORT)).status, 400);
  const four = ["deaths", "ka", "specials", "paint"].map((stat) => ({ stat, target: 3 }));
  assertEquals((await handle(post("/api/goal", { goals: four }), app, PORT)).status, 400);
  const two = [{ stat: "deaths", target: 3.5 }, { stat: "specials", target: "2,5" }];
  assertEquals((await handle(post("/api/goal", { goals: two }), app, PORT)).status, 200);
  const g1 = await (await handle(get("/api/goal"), app, PORT)).json();
  assertEquals(g1.goals.map((g: { stat: string; target: number; unit: string }) => [g.stat, g.target, g.unit]), [["deaths", 3.5, "match"], ["specials", 2.5, "match"]]);
  const [last] = await (await handle(get("/api/sessions?limit=1"), app, PORT)).json();
  const d = await (await handle(get(`/api/sessions/${last.id}`), app, PORT)).json();
  assertEquals(d.goals, []);
  await handle(post("/api/goal", { goals: [] }), app, PORT);
  assertEquals((await (await handle(get("/api/goal"), app, PORT)).json()).goals, []);
  app.close();
});

Deno.test("1.2 additions: friends with your record, Best Nine with its history, solo vs duo (the lobby check is gone in 1.3.7)", async () => {
  const app = await demo();
  const f = await (await handle(get("/api/friends"), app, PORT)).json();
  assertEquals(f.friends.map((x: { name: string; state: string }) => [x.name, x.state]), [["Kaito", "playing"], ["Mira", "matching"], ["Pip", "coop"], ["Yuzu", "online"], ["Nox", "offline"]]);
  assertEquals(f.friends[0].mode, "x");
  const b = await (await handle(get("/api/best-nine"), app, PORT)).json();
  assertEquals(b.nine.length > 0, true);
  assertEquals(b.history.length, b.total == null ? 0 : 1);
  assertEquals(b.nine[0].power >= (b.nine.at(-1)?.power ?? 0), true);
  const d = await (await handle(get("/api/duo"), app, PORT)).json();
  assertEquals(d.since, "2026-12-01T00:00:00Z");
  assertEquals(typeof d.solo.matches, "number");
  const sessions = await (await handle(get("/api/sessions"), app, PORT)).json();
  const s = await (await handle(get(`/api/sessions/${sessions[0].id}`), app, PORT)).json();
  assertEquals("lobby" in s, false);
  app.close();
});

Deno.test("friends: the bell keeps a friend in the watch list, shown back with the list", async () => {
  const app = await demo();
  const r = await (await handle(post("/api/friends/watch", { id: "f1", on: true }), app, PORT)).json();
  assertEquals(r.watched, ["f1"]);
  const f = await (await handle(get("/api/friends"), app, PORT)).json();
  assertEquals(f.friends.filter((x: { watched: boolean }) => x.watched).map((x: { name: string }) => x.name), ["Kaito"]);
  const off = await (await handle(post("/api/friends/watch", { id: "f1", on: false }), app, PORT)).json();
  assertEquals(off.watched, []);
  app.close();
});

Deno.test("Match X: both divisions' top 500 with your place, weapon tops, past cuts, meta of both", async () => {
  const app = await demo();
  for (const region of ["ATLANTIC", "PACIFIC"]) {
    const r = await (await handle(get(`/api/top500?rule=zones&region=${region}&place=1`), app, PORT)).json();
    assertEquals(r.region, region);
    assertEquals(typeof r.power500, "number");
    assertEquals(r.place && ("rank" in r.place), true);
    assertEquals(r.mine_division, region === "ATLANTIC");
  }
  const w = await (await handle(get("/api/top500/weapons?rule=zones&region=PACIFIC"), app, PORT)).json();
  assertEquals(w.entries.length > 10, true);
  assertEquals(new Set(w.entries.map((e: { weaponId: string }) => e.weaponId)).size, w.entries.length); // one per weapon
  let past = await (await handle(get("/api/top500/past?rule=zones&region=ATLANTIC"), app, PORT)).json();
  for (let i = 0; i < 20 && past.pending; i++) {
    await new Promise((r) => setTimeout(r, 50));
    past = await (await handle(get("/api/top500/past?rule=zones&region=ATLANTIC"), app, PORT)).json();
  }
  assertEquals(past.seasons.length, 3);
  assertEquals(past.seasons.every((s: { power500: number }) => typeof s.power500 === "number"), true);
  const both = await (await handle(get("/api/top500/meta?rule=zones&region=both"), app, PORT)).json();
  assertEquals([both.region, both.total], ["both", 1000]);
  assertEquals((await handle(get("/api/top500?rule=zones&region=both"), app, PORT)).status, 400);
  app.close();
});

Deno.test("stop-loss sound: own WAV or MP3 kept, anything else refused, back to SPLATS's chime, test on the PC", async () => {
  const app = await demo();
  assertEquals(await (await handle(get("/api/sound"), app, PORT)).json(), { custom: null, name: null });
  const wav = new Uint8Array([...new TextEncoder().encode("RIFF"), 4, 0, 0, 0, ...new TextEncoder().encode("WAVE")]);
  const up = (bytes: Uint8Array, name: string) =>
    handle(new Request(`http://127.0.0.1:${PORT}/api/sound?name=${encodeURIComponent(name)}`, {
      method: "POST", headers: { host: `127.0.0.1:${PORT}`, origin: `http://127.0.0.1:${PORT}`, "x-splats": "1" }, body: bytes as Uint8Array<ArrayBuffer>,
    }), app, PORT);
  const r = await up(wav, "gong.wav");
  assertEquals(await r.json(), { custom: "wav", name: "gong.wav" });
  const bad = await up(new TextEncoder().encode("<html>"), "x.mp3");
  assertEquals([bad.status, (await bad.json()).code], [400, "sound_invalid"]);
  assertEquals((await (await handle(get("/api/sound"), app, PORT)).json()).custom, "wav"); // the refused file changed nothing
  const t = await handle(post("/api/sound/test", {}), app, PORT);
  assertEquals(t.status, 200);
  const del = await handle(new Request(`http://127.0.0.1:${PORT}/api/sound`, {
    method: "DELETE", headers: { host: `127.0.0.1:${PORT}`, origin: `http://127.0.0.1:${PORT}`, "x-splats": "1" },
  }), app, PORT);
  assertEquals(await del.json(), { custom: null, name: null });
  assertEquals((await (await handle(get("/api/settings"), app, PORT)).json()).lossSound, true); // on by default
  app.close();
});

Deno.test("sessions by page: offset and the total when asked, a plain list otherwise", async () => {
  const app = await demo();
  const all = await (await handle(get("/api/sessions?limit=200"), app, PORT)).json();
  const p = await (await handle(get("/api/sessions?limit=10&offset=10&total=1"), app, PORT)).json();
  assertEquals(p.total, all.length);
  assertEquals(p.items.map((s: { id: string }) => s.id), all.slice(10, 20).map((s: { id: string }) => s.id));
  assertEquals(Array.isArray(await (await handle(get("/api/sessions?limit=3"), app, PORT)).json()), true);
  app.close();
});

Deno.test("medals reach the history, a match, the analysis and a session (1.3.7)", async () => {
  const app = await demo();
  const list = await (await handle(get("/api/matches?limit=500"), app, PORT)).json();
  const withKo = list.items.find((m: { medals: { firstKo: boolean } }) => m.medals.firstKo);
  assertEquals(!!withKo, true);
  assertEquals(list.items.some((m: { medals: { objective: boolean } }) => m.medals.objective), true);
  const one = await (await handle(get(`/api/matches/${withKo.key}`), app, PORT)).json();
  assertEquals(one.awards.some((a: { kind: string; name: string }) => a.kind === "firstKo" && a.name === "Prix de la 1re victime"), true);
  const a = await (await handle(get("/api/analysis"), app, PORT)).json();
  assertEquals(a.medals.firstKo.n > 0, true);
  assertEquals(a.medals.objective.length > 0, true);
  const sessions = await (await handle(get("/api/sessions"), app, PORT)).json();
  const s = await (await handle(get(`/api/sessions/${sessions[0].id}`), app, PORT)).json();
  assertEquals(typeof s.medals.firstKo, "number");
  assertEquals(typeof s.medals.objective, "number");
  app.close();
});

Deno.test("what an X set is worth: six scores and the share of sets to win (1.3.7)", async () => {
  const app = await demo();
  const s = await (await handle(get("/api/x/stakes"), app, PORT)).json();
  assertEquals(s.scores.map((x: { score: string }) => x.score), ["3-0", "3-1", "3-2", "2-3", "1-3", "0-3"]);
  assertEquals(s.scores.some((x: { n: number }) => x.n > 0), true);
  assertEquals(typeof s.week, "number");
  app.close();
});

Deno.test("history: only the matches with a replay code, to find them again (1.3.7)", async () => {
  const app = await demo();
  const all = await (await handle(get("/api/matches?limit=500"), app, PORT)).json();
  const r = await (await handle(get("/api/matches?replay=1&limit=500"), app, PORT)).json();
  const withCode = all.items.filter((m: { replayCode: string | null }) => m.replayCode).length;
  assertEquals(withCode > 0, true);
  assertEquals([r.total, r.items.length], [withCode, withCode]);
  assertEquals(r.items.every((m: { replayCode: string | null }) => !!m.replayCode), true);
  app.close();
});

Deno.test("replay codes come with how long they still work (1.3.7)", async () => {
  const app = await demo();
  const r = await (await handle(get("/api/matches?replay=1&limit=50"), app, PORT)).json();
  assertEquals(r.items.length > 0, true);
  for (const m of r.items) assertEquals([m.replay.state, typeof m.replay.until], ["ok", "string"]);
  const one = await (await handle(get(`/api/matches/${r.items[0].key}`), app, PORT)).json();
  assertEquals(one.replay.state, "ok");
  const none = await (await handle(get("/api/matches?limit=50"), app, PORT)).json();
  assertEquals(none.items.find((m: { replayCode: string | null }) => !m.replayCode).replay, null);
  app.close();
});

Deno.test("sessions of one day: the calendar's link to them", async () => {
  const { createApp } = await import("../app/app.ts");
  const { handle } = await import("../app/server/server.ts");
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const get = (p: string) => new Request(`http://127.0.0.1:47321${p}`, { headers: { host: "127.0.0.1:47321" } });
  try {
    const all = await (await handle(get("/api/sessions?total=1&limit=200"), app, 47321)).json();
    const s = new Date(all.items[0].start);
    const day = `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, "0")}-${String(s.getDate()).padStart(2, "0")}`;
    const one = await (await handle(get(`/api/sessions?total=1&day=${day}`), app, 47321)).json();
    assertEquals(one.total > 0 && one.total < all.total, true);
    assertEquals(one.items.every((x: { start: string }) => new Date(x.start).toDateString() === s.toDateString()), true);
    assertEquals((await (await handle(get("/api/sessions?total=1&day=2001-01-01"), app, 47321)).json()).total, 0);
  } finally {
    app.close();
  }
});

Deno.test("trend endpoint: rolling win % of one mode, its rules, the season line", async () => {
  const { createApp } = await import("../app/app.ts");
  const { handle } = await import("../app/server/server.ts");
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const get = (p: string) => new Request(`http://127.0.0.1:47321${p}`, { headers: { host: "127.0.0.1:47321" } });
  try {
    const x = await (await handle(get("/api/trend?group=x&window=20"), app, 47321)).json();
    assertEquals([x.group, x.window, x.points.length > 0, x.rules.length > 0], ["x", 20, true, true]);
    const z = await (await handle(get(`/api/trend?group=x&window=50&rule=${x.rules[0]}`), app, 47321)).json();
    assertEquals([z.rule, z.window, z.n < x.n], [x.rules[0], 50, true]);
    const bad = await (await handle(get("/api/trend?group=private&window=7&rule=nope"), app, 47321)).json();
    assertEquals([bad.group, bad.window, bad.rule], ["x", 20, null]);
    // 1.3.30: the weapon chosen at the top narrows the curve and the season line to its matches.
    const xs = app.repo.allMatches({ accountId: app.accountId! }).filter((m) => m.mode === "x" && m.outcome !== "excluded");
    const count = (id: string) => xs.filter((m) => m.weaponId === id).length;
    const top = [...new Set(xs.map((m) => m.weaponId))].sort((a, b) => count(b) - count(a))[0];
    const wpn = await (await handle(get(`/api/trend?group=x&window=20&weaponId=${encodeURIComponent(top)}`), app, 47321)).json();
    assertEquals([wpn.n, wpn.n < x.n, wpn.weaponId], [count(top), true, top]);
    assertEquals(wpn.season.n <= x.season.n, true);
    const none = await (await handle(get("/api/trend?group=x&window=20&weaponId=nope"), app, 47321)).json();
    assertEquals([none.n, none.points.length, none.need], [0, 0, 20]);
  } finally {
    app.close();
  }
});
