import { assertEquals } from "./_assert.ts";
import { generateFixtures } from "./fixtures/gen.ts";
import { normalizeVs } from "../app/collect/normalize.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";

const matches = [...generateFixtures(42).battles.values()].map((v) => normalizeVs(v, "acc"));
function repoOf() {
  const repo = new Repo(openDb(":memory:"));
  repo.upsertAccount({ id: "acc", name: "Demo", nameId: "0000", level: 600 });
  for (const m of matches) repo.insertMatch(m);
  return repo;
}
const inTime = <T extends { playedAt: string; key: string }>(l: T[]) => [...l].sort((a, b) => a.playedAt.localeCompare(b.playedAt) || a.key.localeCompare(b.key));

Deno.test("around: the matches before and after, oldest first, and its place among them all", () => {
  const repo = repoOf(), all = inTime(matches), at = 40;
  const r = repo.around({ accountId: "acc" }, all[at].key, 3)!;
  assertEquals(r.items.map((m) => m.key), all.slice(at - 3, at + 4).map((m) => m.key));
  assertEquals([r.at, r.pos, r.total], [3, at + 1, all.length]);
  assertEquals(r.items[3].outcome, all[at].outcome);
});

Deno.test("around: at both ends of the history", () => {
  const repo = repoOf(), all = inTime(matches);
  const first = repo.around({ accountId: "acc" }, all[0].key, 3)!, last = repo.around({ accountId: "acc" }, all.at(-1)!.key, 3)!;
  assertEquals([first.at, first.pos, first.items.length], [0, 1, 4]);
  assertEquals([last.at, last.pos, last.items.length], [3, all.length, 4]);
});

Deno.test("around: stays in the list it was opened from (filters), and nothing for a match that is not in it", () => {
  const repo = repoOf(), zones = inTime(matches.filter((m) => m.mode === "x" && m.rule === "zones"));
  const f = { accountId: "acc", modes: ["x" as const], rules: ["zones" as const] };
  const r = repo.around(f, zones[5].key, 2)!;
  assertEquals(r.items.map((m) => m.key), zones.slice(3, 8).map((m) => m.key));
  assertEquals(r.total, zones.length);
  assertEquals(repo.around(f, matches.find((m) => m.mode === "turf")!.key, 2), null);
  assertEquals(repo.around(f, "nope", 2), null);
});

Deno.test("around: two matches with the same time never hide one another", () => {
  const repo = new Repo(openDb(":memory:"));
  repo.upsertAccount({ id: "acc", name: "Demo", nameId: "0000", level: 600 });
  const three = matches.slice(0, 3).map((m) => ({ ...m, playedAt: "2026-12-01T10:00:00.000Z" }));
  for (const m of three) repo.insertMatch(m);
  const keys = three.map((m) => m.key).sort();
  for (const [i, k] of keys.entries()) {
    const r = repo.around({ accountId: "acc" }, k, 4)!;
    assertEquals(r.items.map((m) => m.key), keys);
    assertEquals([r.at, r.pos], [i, i + 1]);
  }
});

Deno.test("the page of a match asks for its neighbours; out of its list, among them all", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const PORT = 47322, get = async (path: string) => (await handle(new Request(`http://127.0.0.1:${PORT}${path}`, { headers: { host: `127.0.0.1:${PORT}` } }), app, PORT)).json();
  const list = await get("/api/matches?group=x&limit=9"), mid = list.items[4];
  const near = await get(`/api/matches/${mid.key}/around?group=x`);
  assertEquals(near.items.map((m: { key: string }) => m.key), list.items.map((m: { key: string }) => m.key).reverse());
  assertEquals(near.total, list.total);
  assertEquals(near.listed, true);
  const out = await get(`/api/matches/${mid.key}/around?group=turf`);
  assertEquals([out.listed, out.total], [false, (await get("/api/matches?limit=1")).total]);
});
