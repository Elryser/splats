import { stageIdOf } from "../app/ui/js/plans.js";
import { assert_, assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import type { Span } from "../app/ui/js/vision/facts.js";

const id = (n: number) => btoa(`Weapon-${n}`), A = [50, 80, 2010, 60].map(id), B = [40, 4010, 7010, 0].map(id);
/** A match where the side that wins sweeps the other three times, and where the third of the losing side falls first each time. */
const film = (left: "win" | "loss") => {
  const lose = left === "win" ? 4 : 0, down: Span[][] = Array.from({ length: 8 }, () => []), at = [40, 100, 160];
  for (const t of at) [2, 0, 1].forEach((k, i) => down[lose + k].push([t + i, t + i + 9]));
  const w = [[0, 100], ...at.flatMap((t) => [[t + 4, 90 - t / 4], [t + 8, 80 - t / 4]])] as [number, number][], l = [[0, 100], [150, 97]] as [number, number][];
  return { v: 1, len: 300, who: [0, 1, 2, 3, 4, 5, 6, 7], sure: [true, true], down, ready: Array(8).fill([]), counts: left === "win" ? [w, l] : [l, w], hold: [[], []], blind: [], ink: [null, null], check: { seen: 0, of: 0, off: 0, covered: 1 } };
};

Deno.test("three matches of a stream make a set: each team's score, faults and weapons, whichever side it was on; then the next opponent", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const call = async (path: string, body?: unknown) => {
    const r = await handle(new Request(`http://127.0.0.1:47391${path}`, { method: body ? "POST" : "GET", headers: { host: "127.0.0.1:47391", ...(body ? { "x-splats": "1", "content-type": "application/json", origin: "http://127.0.0.1:47391" } : {}) }, body: body ? JSON.stringify(body) : undefined }), app, 47391);
    return { status: r.status, body: await r.json() };
  };
  const set = (flip: boolean) => ({ id: "s-12345678", a: "Équipe Rouge", b: "Les Autres", flip }), save = (left: "win" | "loss", flip: boolean) => call("/api/watched", { title: "Coupe", duration: 300, weapons: flip ? [...B, ...A] : [...A, ...B], who: 0, kind: "box", via: "stream", set: set(flip), film: film(left) });
  // The first team wins on the left, then on the right, then loses.
  for (const [l, f] of [["win", false], ["loss", true], ["loss", false]] as const) {
    assertEquals((await save(l, f)).status, 200);
    // The next match knows the two teams by these weapons, the first team's first, even after the page was closed.
    assertEquals((await call("/api/watched")).body.sets[0].guns, [...A, ...B]);
  }

  const list = (await call("/api/watched")).body;
  assertEquals([list.items.length, list.sets.length, list.sets[0].score, list.sets[0].matches.map((m: { won: number }) => m.won)], [0, 1, [2, 1], [0, 0, 1]]);
  // The first team is on the left of every line, with its own weapons.
  const guns = list.sets[0].matches.map((m: { weapons: { name: string }[] }) => m.weapons.map((w) => w.name).join());
  assert_(guns.every((g: string) => g === guns[0]), guns.join("\n"));

  const r = (await call("/api/watched/sets/s-12345678")).body, [a, b] = r.teams;
  assertEquals([a.wins, b.wins, a.films, a.fights, b.fights], [2, 1, 3, [6, 3, 0], [3, 6, 0]]);
  // Lost fights always begin with the same one: told for the weapon that held that place, on both sides.
  const first = (t: { weapons: { id: string; first: number; group: number }[] }, w: string) => t.weapons.find((x) => x.id === w)!;
  assertEquals([first(b, B[2]).first, first(b, B[2]).group, first(a, A[2]).first, first(a, A[0]).first], [6, 6, 3, 0]);
  assert_(b.weak.some((x: { id: string; n: number }) => x.n >= 2), JSON.stringify(b.weak));

  // The stage of one of them is told by what the video shows: its name is on its line (1.9.8).
  const last = list.sets[0].matches[2].key, id = stageIdOf(12);
  assertEquals([(await call(`/api/watched/${last}`, { stage: id })).status, (await call("/api/watched")).body.sets[0].matches.map((m: { stage: string | null }) => typeof m.stage === "string" && m.stage.length > 3)], [200, [false, false, true]]);

  // Renamed once, on every match; then it is one more team to prepare for.
  assertEquals((await call("/api/watched/sets/s-12345678", { b: "Nautilus" })).body.b, "Nautilus");
  const prep = (await call("/api/team/prep")).body, opp = prep.opponents.find((o: { name: string }) => o.name === "Nautilus");
  assertEquals([opp.matches, opp.seen], [0, 3]);
  const p = (await call(`/api/team/prep?opponent=${encodeURIComponent(opp.id)}`)).body.opponent;
  assertEquals([p.name, p.watched.films, p.watched.wins, p.watched.weapons.length], ["Nautilus", 3, 1, 4]);
  assertEquals((await call("/api/watched/sets/nothing-here")).status, 404);
});

Deno.test("level when the whistle blows, won by the last point: the line of the match says who was ahead (1.9.8)", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false }), level: [number, number][] = [[0, 100], [200, 18]];
  await app.sync!.runOnce();
  const ask = async (path: string, body?: unknown) => (await handle(new Request(`http://127.0.0.1:47391${path}`, { method: body ? "POST" : "GET", headers: { host: "127.0.0.1:47391", ...(body ? { "x-splats": "1", "content-type": "application/json", origin: "http://127.0.0.1:47391" } : {}) }, body: body ? JSON.stringify(body) : undefined }), app, 47391)).json();
  await ask("/api/watched", { title: "", duration: 320, weapons: [...A, ...B], who: 0, kind: "box", via: "stream", set: { id: "s-87654321", a: "Night Reef", b: "Nautilus", flip: true }, film: { ...film("win"), counts: [level, level] } });
  // The judges show it: the left of the picture won, which is the second team of the set.
  await ask(`/api/watched/${(await ask("/api/watched")).sets[0].matches[0].key}`, { outcome: "win" });
  const [m] = (await ask("/api/watched")).sets[0].matches;
  assertEquals([m.won, m.left], [1, [18, 17]]);
  app.close();
});

Deno.test("a set with names on it: each player whatever they took and whichever side they were on, and the specials thrown two by two", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const call = async (path: string, body?: unknown) => {
    const r = await handle(new Request(`http://127.0.0.1:47391${path}`, { method: body ? "POST" : "GET", headers: { host: "127.0.0.1:47391", ...(body ? { "x-splats": "1", "content-type": "application/json", origin: "http://127.0.0.1:47391" } : {}) }, body: body ? JSON.stringify(body) : undefined }), app, 47391);
    return { status: r.status, body: await r.json() };
  };
  const names = ["Kiri", "Sena", "", "", "Vex", "", "", ""], turn = <T>(l: T[]) => [...l.slice(4), ...l.slice(0, 4)];
  // Kiri takes another weapon in the second match, where the first team is on the right.
  const guns = [...A, ...B], again = [A[1], A[0], A[2], A[3], ...B], f = film("win"), pairs = { ...f, ready: f.ready.map((l: unknown, k: number) => (k < 2 ? [[60, 80 + k], [150, 170 + k]] : l)) };
  await call("/api/watched", { title: "", duration: 300, weapons: guns, names, who: 0, kind: "box", set: { id: "s-87654321", a: "Reef", b: "Nautilus", flip: false }, film: pairs });
  await call("/api/watched", { title: "", duration: 300, weapons: turn(again), names: turn(names), who: 0, kind: "box", set: { id: "s-87654321", a: "Reef", b: "Nautilus", flip: true }, film: film("loss") });
  const [a, b] = (await call("/api/watched/sets/s-87654321")).body.teams;
  assertEquals(a.players.map((p: { name: string; n: number; weapons: unknown[] }) => [p.name, p.n, p.weapons.length]), [["Kiri", 2, 2], ["Sena", 2, 2]]);
  assertEquals(b.players.map((p: { name: string; n: number }) => [p.name, p.n]), [["Vex", 2]]);
  assert_(a.pairs.every((p: { a: { name: string }; won: number; lost: number }) => p.a.name && p.won + p.lost > 1), JSON.stringify(a.pairs));
});
