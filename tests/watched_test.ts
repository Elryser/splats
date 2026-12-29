import { assert_, assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { type Known, recognise } from "../app/film/recognise.ts";
import { cleanWatched, outcomeOf } from "../app/film/watched.ts";
import type { Film } from "../app/ui/js/vision/facts.js";

const id = (n: number) => btoa(`Weapon-${n}`), KITS = [0, 10, 20, 40, 41, 50, 51, 60, 70, 80, 90, 200, 210, 1000, 1010, 2010, 2030, 3000, 3040, 4000, 4010, 5000, 5030, 6000, 7010, 8000, 8010];
let s = 9;
const rnd = () => (s = s * 48271 % 2147483647) / 2147483647, any = <T>(l: T[]) => l[Math.floor(rnd() * l.length)];
const match = (key: string, weapons = Array.from({ length: 8 }, () => id(any(KITS))), over: Partial<Known> = {}): Known => ({
  key, rule: "zones", durationSec: 300, playedAt: "2026-12-20T20:00:00.000Z", players: weapons.map((weaponId, ord) => ({ ord, team: ord < 4 ? "us" as const : "them" as const, weaponId, deaths: 3 + (ord * 7) % 5 })), ...over,
});
/** What an icon looks like: 0.8 or so for its own weapon, 0.72 for the other kit, less for the rest. */
const looks = (own: string) => Object.fromEntries(KITS.map((k) => id(k)).map((w) => [w, w === own ? 0.76 + rnd() * 0.12 : atob(w).slice(0, -1) === atob(own).slice(0, -1) ? 0.66 + rnd() * 0.08 : 0.25 + rnd() * 0.35]));
/** The icons of a match in the order of the strip, which is not SplatNet's. */
const see = (m: Known, turn = false) => {
  const w = m.players.map((p) => p.weaponId), side = (l: string[]) => [l[2], l[0], l[3], l[1]], a = side(w.slice(0, 4)), b = side(w.slice(4));
  return (turn ? [...b, ...a] : [...a, ...b]).map(looks);
};

Deno.test("a match is recognised by its eight weapons, whatever their order and the side it is seen from", () => {
  const all = Array.from({ length: 800 }, (_, i) => match(`m${i}`));
  for (const i of [3, 250, 777]) {
    const r = recognise({ like: see(all[i]) }, all);
    assertEquals([r.found[0].key, r.found[0].swapped, r.sure], [`m${i}`, false, true]);
    // A replay through an opponent's eyes: their side is on the left. Two places never seen clearly.
    const like = see(all[i], true).map((l, k) => (k === 1 || k === 6 ? null : l)), t = recognise({ like }, all);
    assertEquals([t.found[0].key, t.found[0].swapped, t.sure], [`m${i}`, true, true]);
  }
  // Somebody else's match is in no history.
  const other = recognise({ like: see(match("x")) }, all);
  assertEquals(other.sure, false);
  assertEquals(recognise({ like: Array(8).fill(null) }, all), { found: [], sure: false });
});

Deno.test("the same eight several times in a row: the deaths, the length and the hour say which match it is", () => {
  const w = Array.from({ length: 8 }, () => id(any(KITS))), all = [1, 2, 3].map((n) => match(`s${n}`, w, { durationSec: 240 + n * 9, playedAt: `2026-12-20T20:${n}0:00.000Z` }));
  all.forEach((m, n) => m.players.forEach((p) => (p.deaths = 2 + ((p.ord * 3 + n * 4) % 7))));
  const m = all[1], like = see(m), order = [2, 0, 3, 1], deaths = [...order, ...order.map((x) => x + 4)].map((o) => m.players[o].deaths!);
  assertEquals(recognise({ like }, all).sure, false);
  const r = recognise({ like, deaths, len: 258 }, all);
  assertEquals([r.found[0].key, r.sure], ["s2", true]);
  assertEquals(recognise({ like, turf: true }, all).found, []);
});

Deno.test("a match watched: its film, its notes and its roles, apart from the history", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const acc = app.accountId!, call = async (path: string, o: { method?: string; body?: unknown } = {}) => {
    const post = o.body !== undefined || o.method;
    const r = await handle(new Request(`http://127.0.0.1:47391${path}`, { method: o.method ?? (post ? "POST" : "GET"), headers: { host: "127.0.0.1:47391", ...(post ? { "x-splats": "1", "content-type": "application/json", origin: "http://127.0.0.1:47391" } : {}) }, body: o.body === undefined ? undefined : JSON.stringify(o.body) }), app, 47391);
    return { status: r.status, body: await r.json() };
  };
  const film = { v: 1, len: 200, who: [0, 1, 2, 3, 4, 5, 6, 7], sure: [true, true], down: [[[10, 18], [50, 58]], [[60, 69]], [], [], [[90, 98]], [], [], []], ready: Array(8).fill([]), counts: [[[20, 90], [80, 40]], [[30, 95]]], hold: [[], []], blind: [], ink: [null, null], check: { seen: 0, of: 0, off: 0, covered: 1 } };
  const weapons = [50, 80, 2010, 60, 40, 4010, 7010, 0].map(id), before = app.repo.allMatches({ accountId: acc }).length;
  const made = await call("/api/watched", { body: { title: " Finale\nEU ", duration: 200, weapons, who: 2, kind: "rail", film } });
  assertEquals(made.status, 200);
  const key = made.body.key, d = (await call(`/api/film/${key}`)).body;
  assertEquals([d.own, d.title, d.rule, d.outcome, d.players.length, d.players.find((p: { isSelf: boolean }) => p.isSelf).ord, d.players[0].deaths, d.digest.deaths], [false, "Finale EU", "tower", "win", 8, 2, 2, 0]);
  assertEquals(d.players.map((p: { role: string }) => p.role).slice(0, 4), ["aggro", "mid", "back", "support"]);
  assertEquals((await call("/api/watched")).body.items.map((x: { key: string }) => x.key), [key]);
  // Its notes, its roles and its mode are its own: nothing of the player's own settings moves.
  assertEquals((await call(`/api/film/${key}/notes`, { body: { notes: [{ t: 12, text: "ici", draw: [], who: 0 }] } })).body.notes.length, 1);
  assertEquals((await call(`/api/film/${key}/role`, { body: { who: 0, role: "back" } })).body.players[0].role, "back");
  assertEquals(app.repo.getMeta("roles"), null);
  await call(`/api/watched/${key}`, { body: { rule: "rainmaker", title: "Demi", outcome: "loss", weapons: [], duration: 5 } });
  const e = (await call(`/api/film/${key}`)).body;
  assertEquals([e.rule, e.title, e.outcome, e.duration, e.notes.length, e.players[0].role], ["rainmaker", "Demi", "loss", 200, 1, "back"]);
  assertEquals(app.repo.allMatches({ accountId: acc }).length, before);
  assertEquals([(await call(`/api/watched/${key}`, { method: "DELETE" })).body.ok, (await call(`/api/film/${key}`)).status], [true, 404]);
  assertEquals((await call("/api/watched", { body: { duration: 200, weapons: [], film } })).status, 400);

  // A match of the demo, found from what its icons look like.
  const m = app.repo.allMatches({ accountId: acc })[7], seats = app.repo.seats(acc, m.key), like = seats.map((x) => ({ [x.weaponId]: 0.85 })), deaths = seats.map((x) => x.deaths);
  const r = (await call("/api/films/recognise", { body: { like, deaths, len: m.durationSec, turf: m.rule === "turf" } })).body;
  assertEquals([r.found[0].key, r.found[0].rule], [m.key, m.rule]);
  // Its replay code comes with it, and how long it still works; none when the match has none.
  const coded = app.repo.allMatches({ accountId: acc }).filter((x) => x.replayCode).at(-1)!, bare = app.repo.allMatches({ accountId: acc }).filter((x) => !x.replayCode).at(-1)!;
  for (const x of [coded, bare]) {
    const eight = app.repo.seats(acc, x.key), f = (await call("/api/films/recognise", { body: { like: eight.map((y) => ({ [y.weaponId]: 0.85 })), deaths: eight.map((y) => y.deaths), len: x.durationSec, turf: x.rule === "turf" } })).body.found.find((y: { key: string }) => y.key === x.key);
    assertEquals([f.replayCode, f.replay?.state ?? null], [x.replayCode, x.replayCode ? "ok" : null]);
  }
  assert_((await call("/api/films/weapons")).body.weapons.every((w: { weaponImg: string }) => w.weaponImg));
});

Deno.test("a match watched in its bounds, and who won it", () => {
  const w = cleanWatched({ duration: 200, weapons: ["x", id(50), 3, null, ...Array(4).fill(id(80))], names: ["a".repeat(60)], who: 12, roles: ["back", "x"], video: { id: "../..", start: 3 } })!;
  assertEquals([w.weapons.slice(0, 4), w.names[0].length, w.who, w.roles.slice(0, 2), w.video, w.rule], [[null, id(50), null, null], 24, 0, ["back", null], null, "zones"]);
  assertEquals([cleanWatched(null), cleanWatched({ duration: 5, weapons: [] })], [null, null]);
  const f = (a: number, b: number) => ({ len: 100, counts: [[[0, 100], [50, a]], [[0, 100], [60, b]]] }) as unknown as Film;
  assertEquals([outcomeOf(f(20, 50)), outcomeOf(f(50, 20)), outcomeOf(f(50, 50)), outcomeOf({ ...f(1, 2), counts: null })], ["win", "loss", "draw", "draw"]);
  assertEquals([outcomeOf({ ...f(80, 0), counts: [[[0, 100], [50, 80]], null] }), outcomeOf({ ...f(80, 0), counts: [null, [[0, 100], [50, 80]]] })], ["win", "loss"], "one team never scored");
});
