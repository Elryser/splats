import { assert_, assertEquals } from "./_assert.ts";
import { fakeObs, until } from "./_fake_obs.ts";
import { type App, createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { lanHandler, readPhone, savePhone } from "../app/server/phone.ts";
import { APP_VERSION } from "../app/config.ts";
import { LOCAL_META } from "../app/backup/backup.ts";
import type { NormalizedMatch } from "../app/types.ts";

// 1.6: the OBS studio through its addresses, with a small OBS standing in for the real one.
const PORT = 47321;
const demo = async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  return app;
};
const call = async (app: App, method: string, path: string, body?: unknown) => {
  const res = await handle(new Request(`http://127.0.0.1:${PORT}/api/studio${path}`, { method, headers: { host: `127.0.0.1:${PORT}`, "x-splats": "1", "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), app, PORT);
  // deno-lint-ignore no-explicit-any
  return { status: res.status, d: await res.json() as any };
};
/** A private battle just played, made from one of the demo's. */
const play = (app: App, over: Partial<NormalizedMatch> = {}): string => {
  const acc = app.accountId!, from = app.repo.allMatches({ accountId: acc, modes: ["private"] })[0] ?? app.repo.allMatches({ accountId: acc })[0];
  const { xpAfter: _a, mmr: _b, replayAt: _c, ...m } = app.repo.getMatch(acc, from.key)!;
  const key = `20991231T235959_${crypto.randomUUID()}`;
  app.repo.insertMatch({ ...m, key, mode: "private", rule: "zones", outcome: "win", judgement: "WIN", knockout: null, myScore: 100, theirScore: 61, playedAt: new Date(Date.now() + 1000).toISOString(), ...over });
  return key;
};

Deno.test("a set from the first scene to the players of a map: filled by the private battle, shown by itself", async () => {
  const app = await demo();
  const d0 = (await call(app, "GET", "")).d;
  assertEquals([d0.show.onAir, d0.score, d0.obs.state, d0.obs.enabled, d0.canDrive, "password" in d0.obs], [false, { a: 0, b: 0 }, "off", false, true, false]);
  await call(app, "POST", "", { a: { name: "BH" }, b: { name: "Eux" }, bo: 3, own: "a", games: [{ rule: "tower", stageId: d0.stages[0].id }] });
  assertEquals((await call(app, "GET", "/air")).d.onAir, false);
  assertEquals((await call(app, "POST", "/scene", { scene: "party" })).status, 400);
  await call(app, "POST", "/scene", { scene: "live" });
  assertEquals(app.studio.live(app.accountId!), true);
  await app.studio.onMatches(app.accountId!, [play(app)]);
  const air = (await call(app, "GET", "/air")).d;
  assertEquals([air.scene, air.a.name, air.a.score, air.games[0].rule, air.games[0].a, air.games[0].b, air.current, air.table.n], ["between", "BH", 1, "zones", 100, 61, 1, 1]);
  assertEquals([air.table.a.length, air.table.b.length, air.table.a.some((p: { kills: { best: boolean } }) => p.kills.best) || air.table.b.some((p: { kills: { best: boolean } }) => p.kills.best)], [4, 4, true]);
  const d = (await call(app, "GET", "")).d;
  assert_(d.points.some((p: { id: string; text: string }) => p.id === "sweep" && p.text.startsWith("BH")), JSON.stringify(d.points));
  assertEquals(d.chapters.map((c: { kind: string }) => c.kind), ["start", "map"]);
  // The end: a second map by hand, then off air.
  assertEquals((await call(app, "POST", "/game", { side: "a" })).d.winner, "a");
  // Forgotten on air: the day after, it is over.
  assertEquals([app.studio.show(app.accountId!).onAir, app.studio.show(app.accountId!, Date.now() + 9 * 3600_000).onAir], [true, false]);
  const off = (await call(app, "POST", "/off")).d;
  assertEquals([off.show.onAir, app.studio.live(app.accountId!)], [false, false]);
  // Another set: my side stays.
  const next = (await call(app, "POST", "/new")).d;
  assertEquals([next.score, next.show.a.name, next.show.b.name], [{ a: 0, b: 0 }, "BH", ""]);
  app.close();
});

Deno.test("a sentence on air for the time chosen, or until it is taken off", async () => {
  const app = await demo();
  const c = (await call(app, "POST", "/card", { value: "71 %", text: "leur meilleure map" })).d.show.card;
  assertEquals([c.value, c.text, Date.parse(c.until) > Date.now() + 9000], ["71 %", "leur meilleure map", true]);
  assertEquals((await call(app, "POST", "/card", { text: "reste", pin: true })).d.show.card.until, null);
  assertEquals((await call(app, "POST", "/card", { clear: true })).d.show.card, null);
  app.close();
});

Deno.test("alone: the match that has just ended shows, the session and the X Power follow", async () => {
  const app = await demo();
  await call(app, "POST", "", { kind: "solo", look: { lang: "en-US" } });
  await call(app, "POST", "/scene", { scene: "live" });
  const key = play(app, { mode: "x", outcome: "loss", judgement: "LOSE" });
  await app.studio.onMatches(app.accountId!, [key]);
  const air = (await call(app, "GET", "/air")).d;
  assertEquals([air.kind, air.lang, air.solo.pop.key, air.solo.pop.outcome, air.solo.session.losses > 0], ["solo", "en-US", key, "loss", true]);
  app.close();
});

Deno.test("the phone follows; it drives the show only when the player allowed it, and never OBS's settings", async () => {
  const app = await demo(), ph = savePhone(app.repo, { enabled: true }), lan = lanHandler(app, PORT, () => readPhone(app.repo));
  const at = (method: string, path: string, body?: unknown) => lan(new Request(`http://192.168.1.20:47322${path}`, { method, body: body ? JSON.stringify(body) : undefined, headers: { host: "192.168.1.20:47322", cookie: `splats_k=${ph.key}`, "x-splats": "1", "content-type": "application/json" } }));
  const d = await (await at("GET", "/api/studio")).json();
  assertEquals([d.canDrive, d.onPhone], [false, true]);
  assertEquals((await at("POST", "/api/studio/scene", { scene: "live" })).status, 403);
  await call(app, "POST", "/obs", { remote: true });
  assertEquals((await at("POST", "/api/studio/scene", { scene: "live" })).status, 200);
  assertEquals((await (await at("GET", "/api/studio")).json()).show.onAir, true);
  const refused = await Promise.all([["", { bo: 3 }], ["/obs", { password: "x" }], ["/obs/output", { what: "stream", on: true }], ["/off", {}], ["/pictures", { source: "a" }]].map(async ([p, b]) => (await at("POST", `/api/studio${p}`, b)).status));
  assertEquals(refused, [403, 403, 403, 403, 403]);
  // OBS on a second PC opens the screen itself with the key.
  const go = await lan(new Request(`http://192.168.1.20:47322/onair.html?k=${ph.key}`, { headers: { host: "192.168.1.20:47322" } }));
  assertEquals([go.status, go.headers.get("location")], [302, "/onair.html"]);
  app.close();
});

Deno.test("the pages that follow receive a number at each change; a server can still close", async () => {
  const app = await demo();
  const res = await handle(new Request(`http://127.0.0.1:${PORT}/api/studio/live`, { headers: { host: `127.0.0.1:${PORT}` } }), app, PORT);
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  assertEquals([res.headers.get("content-type"), /data: \d+/.test((await reader.read()).value!)], ["text/event-stream", true]);
  await call(app, "POST", "/card", { text: "x" });
  assertEquals(/data: \d+/.test((await reader.read()).value!), true);
  app.studio.dropPages();
  assertEquals((await reader.read()).done, true);
  app.close();
});

Deno.test("linked to OBS: its scenes follow the show, the show follows its scenes, and the password stays here", async () => {
  let current = "Jeu";
  const obs = fakeObs({ password: "pw", on: (t, d) => {
    if (t === "GetSceneList") return { scenes: [{ sceneName: "Stats" }, { sceneName: "Jeu" }], currentProgramSceneName: current };
    if (t === "SetCurrentProgramScene") current = String(d.sceneName);
    if (t === "GetStreamStatus") return { outputActive: true, outputDuration: 65000, outputTotalFrames: 1000, outputSkippedFrames: 20 };
    if (t === "GetRecordStatus") return { outputActive: false, outputDuration: 0 };
    if (t === "CreateInput") return { error: 605 };
  } });
  const app = await demo();
  try {
    await call(app, "POST", "/obs", { enabled: true, port: obs.port, password: "pw", map: { live: "Jeu", between: "Stats", nope: "x" } });
    await until(() => app.studio.link.state === "on");
    const d = (await call(app, "GET", "")).d;
    assertEquals([d.obs.scenes, d.obs.current, d.obs.map, d.obs.hasPassword, JSON.stringify(d).includes('"pw"')], [["Jeu", "Stats"], "Jeu", { live: "Jeu", between: "Stats" }, true, false]);
    assertEquals([LOCAL_META.includes("obs"), app.repo.getMeta("obs")!.includes("pw")], [true, true]);
    await call(app, "POST", "/scene", { scene: "live" });
    await call(app, "POST", "/scene", { scene: "between" });
    assertEquals([obs.named("SetCurrentProgramScene").map((x) => x.sceneName), obs.named("StartReplayBuffer").length], [["Jeu", "Stats"], 1]);
    // Changed in OBS itself, or with a Stream Deck.
    current = "Jeu";
    obs.event("CurrentProgramSceneChanged", { sceneName: "Jeu" });
    await until(() => app.studio.show(app.accountId!).scene === "live");
    // The chapters take the stream's own time.
    assertEquals((await call(app, "POST", "/mark", { text: "ace" })).d.chapters.at(-1).ms, 65000);
    assertEquals([(await call(app, "POST", "/obs/add")).d.code, (await call(app, "GET", "/obs")).d.health.lost], ["no_browser", 0.02]);
  } finally {
    app.close();
    await obs.stop();
  }
  assertEquals(app.studio.link.state, "off");
});

Deno.test("1.7: the look tab is filled with an example, OBS never is", async () => {
  const app = await demo();
  await call(app, "POST", "", { a: { name: "BH" }, own: "a", bo: 5 });
  const real = (await call(app, "GET", "/air")).d, ex = (await call(app, "GET", "/air?example=1")).d;
  assertEquals([real.games.every((g: { winner: null; stageName: null }) => !g.winner && !g.stageName), real.table, "say" in real], [true, null, false]);
  assertEquals([ex.a.score + ex.b.score, ex.a.score > ex.b.score, ex.games.every((g: { rule: string; stageName: string }) => g.rule && g.stageName), ex.table.a.length, ex.table.b.length], [3, true, true, 4, 4]);
  assert_(ex.say.value && ex.say.text, JSON.stringify(ex.say));
  // The set in progress is shown as it is.
  await call(app, "POST", "/game", { side: "b" });
  const now = (await call(app, "GET", "/air?example=1")).d;
  assertEquals([now.a.score, now.b.score, (await call(app, "GET", "")).d.score], [0, 1, { a: 0, b: 1 }]);
  await call(app, "POST", "", { kind: "solo" });
  assertEquals([(await call(app, "GET", "/air")).d.solo.pop, typeof (await call(app, "GET", "/air?example=1")).d.solo.pop.key], [null, "string"]);
  app.close();
});

Deno.test("1.7: the teams of a scrim fill themselves; the phone may turn the sides; the gear only when it is asked", async () => {
  const app = await demo();
  await call(app, "POST", "", { own: "a", a: { name: "BH" } });
  await call(app, "POST", "/scene", { scene: "live" });
  await app.studio.onMatches(app.accountId!, [play(app)]);
  const live = (await call(app, "GET", "/air")).d;
  assertEquals([live.rosters, live.build], [null, null]);
  await call(app, "POST", "/scene", { scene: "teams" });
  const r = (await call(app, "GET", "/air")).d.rosters;
  assertEquals([r.a.length, r.b.length, r.a.every((p: { name: string; weapons: unknown[] }) => p.name && p.weapons.length)], [4, 4, true]);
  // Two other teams: nobody's name is made up.
  await call(app, "POST", "", { own: null });
  assertEquals((await call(app, "GET", "/air")).d.rosters, { a: [], b: [] });
  assertEquals((await call(app, "POST", "/swap", { what: "sides" })).d.show.look.flip, true);
  const d = (await call(app, "POST", "/card", { id: "build", text: "x" })).d;
  assert_(typeof d.gear === "string" && d.gear.includes(" · "), d.gear);
  assertEquals((await call(app, "GET", "/air")).d.build.pieces.length, 3);
  // Alone: the maps of the moment are there while waiting.
  await app.schedules.refresh();
  await call(app, "POST", "", { kind: "solo" });
  const solo = (await call(app, "GET", "/air")).d.solo;
  assertEquals([solo.rotation.now.stages.length, solo.rotation.next.mode], [2, solo.rotation.now.mode]);
  app.close();
});

/** What OBS's browser says of itself. */
const IN_OBS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.6533.120 Safari/537.36 OBS/31.0.0";
const read = (app: App, path: string, agent: string) => handle(new Request(`http://127.0.0.1:${PORT}${path}`, { headers: { host: `127.0.0.1:${PORT}`, "user-agent": agent } }), app, PORT).then((r) => r.json());

Deno.test("1.7.1: a screen OBS opened before the update is renewed once through the link", async () => {
  const pages: Record<string, string> = { "SPLATS": `http://127.0.0.1:${PORT}/onair.html`, "Mon bandeau": `http://localhost:${PORT}/overlay.html?parts=xp`, "Alertes": "https://example.org/alerts" };
  const obs = fakeObs({ on: (t, d) => {
    if (t === "GetInputList") return { inputs: Object.keys(pages).map((inputName) => ({ inputName, inputKind: "browser_source" })) };
    if (t === "GetInputSettings") return { inputSettings: { url: pages[String(d.inputName)] } };
  } });
  const app = await demo();
  try {
    // Seen before the link is back: said to the player, then done as soon as OBS answers.
    await read(app, "/api/studio/air", IN_OBS);
    assertEquals((await call(app, "GET", "")).d.obs.old, true);
    await call(app, "POST", "/obs", { enabled: true, port: obs.port });
    await until(() => obs.named("PressInputPropertiesButton").length === 2 && !app.studio.old);
    assertEquals(obs.named("PressInputPropertiesButton"), [{ inputName: "SPLATS", propertyName: "refreshnocache" }, { inputName: "Mon bandeau", propertyName: "refreshnocache" }]);
    assertEquals((await call(app, "GET", "")).d.obs.old, false);
    // Never again and again: a source renewed in a loop would blink on air.
    app.studio.quietUntil = 0;
    await read(app, "/api/studio/air", IN_OBS);
    assertEquals([obs.named("PressInputPropertiesButton").length, app.studio.old], [2, true]);
  } finally {
    app.close();
    await obs.stop();
  }
});

Deno.test("1.7.1: a screen that is up to date, or read outside OBS, is left alone; it is told the version of SPLATS", async () => {
  const app = await demo();
  try {
    const d = await read(app, `/api/studio/air?v=${APP_VERSION}`, IN_OBS);
    await read(app, "/api/studio/air", IN_OBS.replace(/ OBS.*/, ""));
    await read(app, `/api/overlay?v=${APP_VERSION}`, IN_OBS);
    assertEquals([d.version, app.studio.old], [APP_VERSION, false]);
    assertEquals((await read(app, "/api/overlay", IN_OBS)).version, APP_VERSION);
    assertEquals(app.studio.old, true);
  } finally {
    app.close();
  }
});

Deno.test("1.8: a caster who watches: the result of a player fills the set, and SPLATS asks when it cannot tell the teams", async () => {
  const app = await demo(), acc = app.accountId!;
  try {
    const rows = app.repo.allMatches({ accountId: acc, modes: ["private"] }).filter((m) => m.outcome === "win").slice(0, 2);
    const text = (await handle(new Request(`http://127.0.0.1:${PORT}/api/results?keys=${rows.map((m) => m.key).join(",")}`, { headers: { host: `127.0.0.1:${PORT}` } }), app, PORT).then((r) => r.json())).text as string;
    assertEquals([text.match(/SPLATS1:/g)?.length, text.includes(rows[0].stageName)], [2, true]);
    // Two teams nobody knows here.
    await call(app, "POST", "", { bo: 5, own: null, a: { name: "Rouge" }, b: { name: "Vert" } });
    await call(app, "POST", "/scene", { scene: "live" });
    assertEquals((await call(app, "POST", "/result", { text: "salut" })).d.code, "no_result");
    let d = (await call(app, "POST", "/result", { text })).d;
    assertEquals([d.pending.n, d.pending.teams.map((t: string[]) => t.length), d.score], [2, [4, 4], { a: 0, b: 0 }]);
    // Told once: the second one follows, its players are known now.
    d = (await call(app, "POST", "/result", { side: "b" })).d;
    assertEquals([d.pending, d.score, d.show.scene], [null, { a: 0, b: 2 }, "between"]);
    const air = (await call(app, "GET", "/air")).d;
    assertEquals([air.table.n, air.table.a.length, air.table.b.length, air.leaders.length > 0], [2, 4, 4, true]);
    assertEquals((await call(app, "POST", "/result", { text })).d.code, "known_result");
    // Teams of the players of the set: their names, without a word typed.
    await call(app, "POST", "/scene", { scene: "teams" });
    assertEquals((await call(app, "GET", "/air")).d.rosters.b.map((p: { name: string }) => p.name).sort(), air.table.b.map((p: { name: string }) => p.name).sort());
    await call(app, "POST", "/result", { cancel: true });
  } finally {
    app.close();
  }
});

Deno.test("1.8: your own team while you watch: its players are known, nothing is asked; a battle played elsewhere stays out", async () => {
  const app = await demo(), acc = app.accountId!;
  try {
    const m = app.repo.allMatches({ accountId: acc, modes: ["private"] }).filter((x) => x.outcome === "win").reduce((a, b) => (a.playedAt > b.playedAt ? a : b));
    const { text } = await handle(new Request(`http://127.0.0.1:${PORT}/api/results?keys=${m.key}`, { headers: { host: `127.0.0.1:${PORT}` } }), app, PORT).then((r) => r.json());
    const mine = app.repo.getMatch(acc, m.key)!.players.filter((p) => p.team === "mine").map((p) => p.name);
    await call(app, "POST", "", { bo: 5, own: "b", watch: true, b: { name: "BH", players: mine } });
    await call(app, "POST", "/scene", { scene: "live" });
    await app.studio.onMatches(acc, [play(app)]);
    assertEquals((await call(app, "GET", "")).d.score, { a: 0, b: 0 });
    const d = (await call(app, "POST", "/result", { text })).d;
    assertEquals([d.pending, d.score, d.show.watch], [null, { a: 0, b: 1 }, true]);
  } finally {
    app.close();
  }
});
