import { assertEquals } from "./_assert.ts";
import { generateFixtures } from "./fixtures/gen.ts";
import { normalizeVs } from "../app/collect/normalize.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { buildOverview } from "../app/analyze/overview.ts";
import { buildHeatmap } from "../app/analyze/heatmap.ts";
import { buildXpSeries } from "../app/analyze/xpseries.ts";

const fx = generateFixtures(42);
const repo = new Repo(openDb(":memory:"));
repo.upsertAccount({ id: "acc", name: "Demo", nameId: "0000", level: 600 });
const ms = [...fx.battles.values()].map((v) => normalizeVs(v, "acc"));
for (const m of ms) repo.insertMatch(m);
const NOW = new Date("2026-12-03T20:00:00Z");

Deno.test("heatmap low flag and counts", () => {
  const h = buildHeatmap(repo, { accountId: "acc", modes: ["x"] });
  assertEquals(h.rules, ["zones", "tower", "rainmaker", "clams"]);
  const cells = h.rows.flatMap((r) => r.cells);
  assertEquals(cells.some((c) => c.low && c.wr.n > 0 && c.wr.n < 10), true);
  assertEquals(cells.every((c) => c.low === (c.wr.n < 10)), true);
  const total = cells.reduce((a, c) => a + c.wr.n, 0);
  assertEquals(total, ms.filter((m) => m.mode === "x" && m.outcome !== "excluded").length);
  const ns = h.rows.map((r) => r.cells.reduce((a, c) => a + c.wr.n, 0));
  assertEquals([...ns].sort((a, b) => b - a), ns);
});

Deno.test("overview xp is newest xpAfter else xpBefore", () => {
  const zones = ms.filter((m) => m.mode === "x" && m.rule === "zones").sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const last = zones[zones.length - 1];
  repo.setXpAfter("acc", last.key, null);
  let o = buildOverview(repo, { accountId: "acc" }, NOW);
  assertEquals(o.rules.find((r) => r.rule === "zones")!.xp, last.xpBefore);
  repo.setXpAfter("acc", last.key, 2222.2);
  o = buildOverview(repo, { accountId: "acc" }, NOW);
  assertEquals(o.rules.find((r) => r.rule === "zones")!.xp, 2222.2);
  assertEquals(o.rules.map((r) => r.rule), ["zones", "tower", "rainmaker", "clams"]);
  assertEquals(o.lastMatches.length, 8);
  assertEquals(o.account?.level, 600);
  assertEquals(o.season.name, "Chill");
});

Deno.test("overview mmr and mode win rates", () => {
  const z = ms.find((m) => m.mode === "x" && m.rule === "zones")!;
  repo.setMmr("acc", z.key, 2118);
  const o = buildOverview(repo, { accountId: "acc" }, NOW);
  assertEquals(o.rules.find((r) => r.rule === "zones")!.mmr, 2118);
  const anarchy = o.modes.find((m) => m.mode === "anarchy")!;
  assertEquals(anarchy.wr.n, ms.filter((m) => m.mode.startsWith("anarchy") && m.outcome !== "excluded").length);
});

Deno.test("xp series per rule with mmr points", () => {
  const z = ms.find((m) => m.mode === "x" && m.rule === "tower")!;
  repo.setMmr("acc", z.key, 2071);
  const s = buildXpSeries(repo, "acc", "tower");
  assertEquals(s.points.length, ms.filter((m) => m.mode === "x" && m.rule === "tower").length);
  assertEquals(s.mmr.map((p) => p.value), [2071]);
  assertEquals(s.points[0].playedAt <= s.points[1].playedAt, true);
});
