import { assertEquals } from "./_assert.ts";
import { buildPeriod } from "../app/analyze/weekly.ts";
import { buildDiagnostics, readZip } from "../app/diag/diagnostics.ts";
import { createApp } from "../app/app.ts";
import { row } from "./fixtures/rows.ts";

const at = (month: number, day: number, min = 0, year = 2026) => new Date(year, month - 1, day, 20, min).toISOString();

Deno.test("the year: month by month, the best session, the streak, the map with enough matches, the highest XP", () => {
  const rows = [
    row(at(3, 1), "win", { stageId: "S1", kills: 5, paint: 1000 }), row(at(3, 1, 8), "loss", { stageId: "S1", kills: 5, paint: 1000 }),
    ...Array.from({ length: 10 }, (_, i) => row(at(12, 30, i * 5), "win", { stageId: "S2", stageName: "Two", mode: "x", rule: "tower", xpBefore: 2000, xpAfter: 2000 + i, kills: 1, paint: 100 })),
    row(at(1, 1, 0, 2027), "loss"),
  ];
  const w = buildPeriod(rows, 45, new Date(2026, 11, 31), "year", 0, new Map()), y = w.year!;
  assertEquals([w.wr.wins, w.wr.losses, y.matches, y.months[2], y.months[11].wins], [11, 1, 12, { n: 2, wins: 1, losses: 1 }, 10]);
  assertEquals([y.streak, y.session?.wins, y.map?.stageId, y.xp, y.kills, y.paint], [10, 10, "S2", { rule: "tower", value: 2009 }, 20, 3000]);
  assertEquals(y.since, rows[0].playedAt, "SPLATS began during that year");
  const before = buildPeriod([row(at(5, 5, 0, 2025), "win"), ...rows], 45, new Date(2026, 11, 31), "year", 0, new Map());
  assertEquals([before.year!.since, before.prev.wr.wins], [null, 1]);
  assertEquals(buildPeriod(rows, 45, new Date(2027, 0, 2), "year", 1, new Map()).wr.wins, 11, "in January, one year back");
});

Deno.test("the diagnostic carries what the player says of the problem, without the secrets it may hold", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  const base = { paths: app.paths, repo: app.repo, archive: app.archive, accountId: null, status: null, version: "1.9.9" };
  const read = async (o: Parameters<typeof buildDiagnostics>[0]) => Object.fromEntries(Object.entries(readZip(await buildDiagnostics(o))).map(([k, v]) => [k, new TextDecoder().decode(v)]));
  assertEquals("problem.txt" in await read(base), false);
  const z = await read({ ...base, about: { kind: "video", note: "the map is wrong", page: "stream", error: null, cameFrom: "1.9.8" } });
  assertEquals(z["problem.txt"], "SPLATS 1.9.9\nkind: video\npage: stream\nnote: the map is wrong\n");
  assertEquals(JSON.parse(z["info.json"]).cameFrom, "1.9.8");
  app.close();
});
