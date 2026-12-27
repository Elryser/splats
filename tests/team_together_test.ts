import { assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { pairs, withWithout } from "../app/team/together.ts";
import type { TeamRow } from "../app/analyze/performance.ts";

const DAY = 86400_000, T0 = Date.UTC(2026, 8, 1, 20);
let foe = 0;
const set = (d: number, allies: string[], won: number, lost: number, o: { deaths?: number; specials?: number; weapons?: Record<string, string> } = {}): TeamRow[] => {
  const f = foe++;
  return Array.from({ length: won + lost }, (_, i) => {
    const at = new Date(T0 + d * DAY + i * 420_000).toISOString();
    const base = { key: `${at}_${f}`, playedAt: at, outcome: i < won ? "win" : "loss", rule: "zones", mode: "private", durationSec: 300, weaponId: btoa("Weapon-50"), weaponName: "W", specialId: null, specialName: null, kills: 5, assists: 1, deaths: o.deaths ?? 6, specials: o.specials ?? 3, paint: 900, crown: false, nameId: "1" };
    return [{ ...base, team: "mine", isSelf: true, uid: "me", name: "Moi" }, ...allies.map((a) => ({ ...base, team: "mine", isSelf: false, uid: a, name: a, weaponId: o.weapons?.[a] ?? base.weaponId })), ...[0, 1, 2, 3].map((k) => ({ ...base, team: "other1", isSelf: false, uid: `f${f}-${k}`, name: "x" }))] as TeamRow[];
  }).flat();
};
const many = (n: number, from: number, f: (d: number) => TeamRow[]) => Array.from({ length: n }, (_, i) => f(from + i * 2)).flat();

Deno.test("with and without a player: sets, maps, deaths and specials of the whole team, over the same weeks", () => {
  const rows = [...many(5, 0, (d) => set(d, ["Rin", "Tao", "Zef"], 2, 3)), ...many(4, 20, (d) => set(d, ["Rin", "Tao", "Nori"], 4, 1, { deaths: 5 })), ...many(3, 21, (d) => set(d, ["Rin", "Tao", "Zef"], 2, 3))];
  const w = withWithout(rows, "Nori")!;
  assertEquals([w.with.sets, w.with.maps, w.without.sets, w.without.maps], [{ wins: 4, losses: 0, n: 4 }, { wins: 16, losses: 4, n: 20 }, { wins: 0, losses: 8, n: 8 }, { wins: 16, losses: 24, n: 40 }]);
  assertEquals(w.stats.map((s) => [s.id, s.a, s.b, s.better, s.sure]), [["maps", 0.8, 0.4, "with", true], ["deaths", 20, 24, "with", false], ["specials", 12, 12, null, false]]);
  assertEquals([w.lean, w.needed], ["with", 0]);
  assertEquals(withWithout(rows, "Nobody"), null);
});

Deno.test("with and without: the team's old days are left out, and a handful of maps is called early", () => {
  const rows = [...many(10, -200, (d) => set(d, ["Rin", "Tao", "Zef"], 0, 5)), ...many(4, 0, (d) => set(d, ["Rin", "Tao", "Zef"], 3, 2)), ...set(10, ["Rin", "Tao", "Nori"], 1, 4)];
  const w = withWithout(rows, "Nori")!;
  assertEquals([w.without.maps.n, w.with.maps.n, w.needed, w.lean, w.stats[0].sure], [20, 5, 10, "without", false]);
  assertEquals(withWithout(set(0, ["Rin", "Tao", "Nori"], 1, 4), "Nori")!.lean, null, "never without them: nothing to compare");
});

Deno.test("with and without: a player who came in for one map of a set does not make it theirs", () => {
  const a = set(0, ["Rin", "Tao", "Zef"], 3, 2), last = a.at(-1)!.key;
  const rows = [...a.map((r) => (r.key === last && r.uid === "Zef" ? { ...r, uid: "Nori", name: "Nori" } : r)), ...set(1, ["Rin", "Tao", "Nori"], 2, 0)];
  const w = withWithout(rows, "Nori")!;
  assertEquals([w.with.sets.n, w.with.maps.n, w.without.sets.n, w.without.maps.n], [1, 3, 0, 4]);
});

Deno.test("who goes with whom: the maps won together, me included, and the two pairs that stand out", () => {
  const long = btoa("Weapon-2000"), rows = [...many(6, 0, (d) => set(d, ["Rin", "Tao", "Zef"], 4, 1)), ...many(6, 1, (d) => set(d, ["Rin", "Luz", "Pim"], 1, 4, { weapons: { Luz: long, Pim: long } })), ...set(40, ["Rin", "Tao", "Luz"], 1, 1)];
  const p = pairs(rows, new Map([[2000, { range: 30, family: "Charger" }], [50, { range: 10, family: "Shooter" }]]));
  assertEquals(p.players.map((x) => x.id), ["me", "Rin", "Luz", "Tao", "Pim", "Zef"]);
  const of = (a: string, b: string) => p.cells.find((c) => [c.a, c.b].sort().join() === [a, b].sort().join())!;
  assertEquals([of("Tao", "Zef").n, of("Tao", "Zef").rate, of("Luz", "Pim").rate, of("Tao", "Luz").n, of("Zef", "Pim").n], [30, 0.8, 0.2, 2, 0]);
  assertEquals([[p.best!.a, p.best!.b], p.best!.n, [p.worst!.a, p.worst!.b], p.worst!.bothLong], [["Tao", "Zef"], 30, ["Luz", "Pim"], true]);
  assertEquals(pairs(rows, new Map(), ["Rin", "Tao"]).players.map((x) => x.id), ["me", "Rin", "Tao"], "a team: its players only");
  assertEquals([pairs([], new Map()).players, pairs(set(0, ["A", "B", "C"], 2, 1), new Map()).best], [[], null]);
});

Deno.test("on trial: kept with the team, told on its page, and nowhere in what goes to Discord", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false }), PORT = 47328;
  await app.sync!.runOnce();
  const ask = async (path: string, method = "GET", body?: unknown) => {
    const r = await handle(new Request(`http://127.0.0.1:${PORT}${path}`, { method, headers: { host: `127.0.0.1:${PORT}`, "content-type": "application/json", "x-splats": "1" }, body: body ? JSON.stringify(body) : undefined }), app, PORT);
    return { status: r.status, d: await r.json() };
  };
  const pool = (await ask("/api/team")).d.pool.slice(0, 3).map((p: { id: string }) => p.id), id = (await ask("/api/teams", "POST", { name: "T", members: pool, subs: [] })).d.id;
  assertEquals((await ask(`/api/team/player?team=${id}&id=${encodeURIComponent(pool[0])}`)).d.on, false);
  assertEquals((await ask("/api/team/player", "POST", { team: id, id: pool[0], on: true })).d.on, true);
  const page = (await ask(`/api/team?team=${id}`)).d;
  assertEquals([page.tried.map((x: { id: string }) => x.id), page.pairs.players.length, page.pairs.cells.length], [[pool[0]], 4, 6]);
  assertEquals((await ask("/api/team/player", "POST", { team: id, id: "nobody", on: true })).status, 404);
  assertEquals((await ask("/api/team/player", "POST", { team: id, id: pool[0], on: false })).d.on, false);
  assertEquals((await ask(`/api/team?team=${id}`)).d.tried, []);
  for await (const f of Deno.readDir("app/bot")) if (f.name.endsWith(".ts")) assertEquals(/teamTry|onTrial|withWithout|playerInTeam/.test(await Deno.readTextFile(`app/bot/${f.name}`)), false, f.name);
});
