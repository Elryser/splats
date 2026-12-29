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
  const none = (await call("/api/pros")).body;
  assertEquals([none.players, none.teams, none.own], [[], [], []]);

  await save({ names: names({ 0: "Léa", 7: "Max" }) });
  await save({ names: names({ 0: "lea !" }) });
  const nobody = await save({});
  const list = (await call("/api/pros")).body.players;
  // As written the last time.
  assertEquals(list.map((p: { name: string; matches: number; wins: number }) => `${p.name} ${p.matches} ${p.wins}`).sort(), ["Max 1 0", "lea ! 2 2"]);
  // Whoever has a name is found on their page; the others stay in the list of the matches watched.
  assertEquals((await call("/api/watched")).body.items.map((x: { key: string }) => x.key), [nobody]);

  const lea = (await call("/api/pros/player?who=p:LEA")).body;
  assertEquals([lea.matches, lea.wins, lea.weapons.length, lea.weapons[0].n, lea.list.length], [2, 2, 1, 2, 2]);
  assertEquals([lea.rates.deaths, lea.rates.kills, lea.rates.specials, lea.rates.held], [2, 4, 4, 3]);
  assertEquals([lea.list[0].kills, lea.list[0].deaths, lea.list[0].outcome], [4, 2, "win"]);
  assert_(lea.other.matches >= 10 && lea.other.ref === "me" && ["weapon", "role", "all"].includes(lea.other.kind) && lea.other.rates.deaths > 0, JSON.stringify(lea.other));
  assert_(lea.gaps.every((g: { a: number; b: number; up: boolean }) => g.up === g.a > g.b));

  // Somebody on the right: their match is lost, and their own eyes were not seen.
  const max = (await call("/api/pros/player?who=p:max")).body;
  assertEquals([max.wins, max.losses, max.rates.deaths, max.rates.kills, max.list[0].outcome], [0, 1, 5, null, "loss"]);
  assertEquals((await call("/api/pros/player?who=p:nobody")).status, 404);

  // The player followed changes place: the name goes with them. A name written better changes everywhere.
  const key = await save({ names: names({ 0: "Tom" }) });
  await call(`/api/watched/${key}`, { who: 2 });
  assertEquals((await call(`/api/film/${key}`)).body.players.map((p: { name: string }) => p.name), names({ 2: "Tom" }));
  assertEquals((await call("/api/pros/rename", { kind: "player", from: "lea", to: "Lea" })).body, { changed: 2 });
  assertEquals((await call("/api/pros/player?who=p:lea")).body.name, "Lea");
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

Deno.test("anybody next to anybody: two players watched, a teammate, two teams, your own team", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const get = async (path: string) => (await handle(new Request(`http://127.0.0.1:47391${path}`, { headers: { host: "127.0.0.1:47391" } }), app, 47391)).json();
  const save = async (over: Record<string, unknown>) => (await (await handle(new Request("http://127.0.0.1:47391/api/watched", { method: "POST", headers: { host: "127.0.0.1:47391", "x-splats": "1", "content-type": "application/json", origin: "http://127.0.0.1:47391" }, body: JSON.stringify({ title: "VOD", duration: 300, weapons: [...LEFT, ...RIGHT], who: 0, kind: "box", film: film(), ...over }) }), app, 47391)).json()).key as string;
  for (let i = 0; i < 3; i++) await save({ names: names({ 0: "Léa", 7: "Max" }) });

  // Two players watched: who goes down more is said from the first one's side.
  const two = await get("/api/pros/player?who=p:lea&with=p:max");
  assertEquals([two.name, two.other.name, two.other.ref, two.other.kind, two.other.matches], ["Léa", "Max", "p:Max", "watched", 3]);
  assertEquals([two.rates.deaths, two.other.rates.deaths], [2, 5]);
  const gap = two.gaps.find((g: { id: string }) => g.id === "deaths");
  assertEquals([gap.a, gap.b, gap.up], [2, 5, false]);
  const back = (await get("/api/pros/player?who=p:max&with=p:lea")).gaps.find((g: { id: string }) => g.id === "deaths");
  assertEquals([back.a, back.b, back.up], [5, 2, true]);
  // Nobody with that name, or the same one twice: the player of this PC.
  for (const w of ["p:nobody", "p:lea", "m:nobody", ""]) assertEquals((await get(`/api/pros/player?who=p:lea&with=${w}`)).other.ref, "me");

  // The teammates to choose from: those of your teams, then those met the most.
  const acc = app.accountId!, often = (await get("/api/pros")).mates as { ref: string; name: string; team: string | null; n: number }[];
  assert_(often.length > 3 && often.every((m) => m.ref.startsWith("m:") && m.team === null && m.n >= 20), JSON.stringify(often.slice(0, 3)));
  const [a, b] = often, rows = app.repo.teamRows({ accountId: acc }).filter((r) => r.uid === a.ref.slice(2));
  const team = app.repo.saveTeam(acc, null, { name: "Night Reef", event: null, members: [b, a].map((m) => ({ id: m.ref.slice(2), name: m.name, nameId: null, sub: false })) })!;
  const mates = (await get("/api/pros")).mates as typeof often;
  assertEquals(mates.slice(0, 2).map((m) => [m.name, m.team]).sort(), [[a.name, "Night Reef"], [b.name, "Night Reef"]].sort());
  assertEquals(new Set(mates.map((m) => m.ref)).size, mates.length);

  // A teammate next to a pro, and next to another teammate: ranked matches only, their own figures.
  const mate = await get(`/api/pros/player?who=p:lea&with=${a.ref}`);
  assert_(mate.other.name === a.name && mate.other.matches >= 10 && ["weapon", "role", "all"].includes(mate.other.kind) && mate.other.rates.deaths > 0, JSON.stringify(mate.other));
  const pair = await get(`/api/pros/player?who=${a.ref}&with=${b.ref}`), ranked = rows.filter((r) => ["zones", "tower", "rainmaker", "clams"].includes(r.rule) && (r.outcome === "win" || r.outcome === "loss")), sec = ranked.reduce((n, r) => n + r.durationSec, 0);
  assertEquals([pair.name, pair.ref, pair.other.name, pair.list.length, pair.found.length], [a.name, a.ref, b.name, 0, 0]);
  assertEquals([pair.matches, pair.rates.deaths], [ranked.length, Math.round((ranked.reduce((n, r) => n + (r.deaths ?? 0), 0) / sec) * 3000) / 10]);
  assert_(pair.weapons.length > 0 && pair.wins + pair.losses === pair.matches);

  // Two teams that never met, then a team watched next to your own, whose matches were read on video.
  const set = (sid: string, a: string, b: string) => ({ id: sid, a, b, flip: false });
  await save({ set: set("s-11111111", "Blue", "Red") });
  await save({ set: set("s-22222222", "Green", "White") });
  assertEquals((await get("/api/pros/team?name=blue")).against, null);
  const teams = await get("/api/pros/team?name=blue&with=green");
  assertEquals([teams.against, teams.teams.map((x: { films: number }) => x.films)], [{ ref: "Green", name: "Green" }, [1, 1]]);
  assertEquals((await get("/api/pros")).own, []);
  const match = app.repo.allMatches({ accountId: acc, modes: ["private"] }).at(-1)!, seats = app.repo.seats(acc, match.key), order = [...seats.filter((s) => s.team === "mine"), ...seats.filter((s) => s.team !== "mine")].map((s) => s.ord);
  app.repo.saveTeam(acc, team, { name: "Night Reef", event: null, members: seats.filter((s) => s.team === "mine" && !s.isSelf).map((s) => ({ id: s.uid ?? `n:${s.name}#`, name: s.name, nameId: null, sub: false })) });
  app.repo.saveFilm(acc, match.key, "file", { ...film(), len: match.durationSec, who: order }, {}, match.playedAt);
  assertEquals((await get("/api/pros")).own, [{ ref: `o:${team}`, name: "Night Reef", films: 1 }]);
  const ours = await get(`/api/pros/team?name=blue&with=o:${team}`);
  assertEquals([ours.against, ours.teams[1].films, ours.teams[1].weapons.map((w: { id: string }) => w.id).sort()], [{ ref: `o:${team}`, name: "Night Reef" }, 1, [...new Set(seats.filter((s) => s.team === "mine").map((s) => s.weaponId))].sort()]);
  app.close();
});

Deno.test("the main abilities seen on the opened map: kept with the match, gathered on the player's page, nothing else let in (1.9.6)", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  const call = async (path: string, body?: unknown) => (await handle(new Request(`http://127.0.0.1:47391${path}`, { method: body ? "POST" : "GET", headers: { host: "127.0.0.1:47391", ...(body ? { "x-splats": "1", "content-type": "application/json", origin: "http://127.0.0.1:47391" } : {}) }, body: body ? JSON.stringify(body) : undefined }), app, 47391, { readOnly: false })).json();
  const save = async (gear: unknown) => (await call("/api/watched", { title: "VOD", duration: 300, weapons: [...LEFT, ...RIGHT], who: 0, kind: "box", film: film(), names: names({ 0: "Kiri" }), gear })).key as string;
  const swim = ["swim_0", "ink_0", null], jump = ["swim_0", "jump_0", "jump_0"];
  const key = await save([swim, null, "swim", [1, {}, "<b>"], null, null, null, jump, jump]);
  const players = (await call(`/api/film/${key}`)).players as { gear?: ({ name: string } | null)[] }[];
  assertEquals(players.map((p) => p.gear?.map((g) => !!g) ?? null), [[true, true, false], null, null, null, null, null, null, [true, true, true]]);
  await save([swim]);
  await save([jump]);
  const page = await call("/api/pros/player?who=p:kiri");
  assertEquals(page.gear.map((g: { n: number; mains: unknown[] }) => [g.n, g.mains.filter(Boolean).length]).sort(), [[1, 3], [2, 2]]);
  app.close();
});
