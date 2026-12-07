import { assertEquals } from "./_assert.ts";
import { generateFixtures } from "./fixtures/gen.ts";
import { normalizeVs } from "../app/collect/normalize.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { buildOverview } from "../app/analyze/overview.ts";
import { buildHeatmap } from "../app/analyze/heatmap.ts";
import { buildXpSeries } from "../app/analyze/xpseries.ts";
import { seasonOf } from "../app/analyze/seasons.ts";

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
  const at = new Date(Date.parse(last.playedAt) + 3600_000); // same season as that match
  let o = buildOverview(repo, { accountId: "acc" }, at);
  assertEquals(o.rules.find((r) => r.rule === "zones")!.xp, last.xpBefore);
  repo.setXpAfter("acc", last.key, 2222.2);
  o = buildOverview(repo, { accountId: "acc" }, at);
  assertEquals(o.rules.find((r) => r.rule === "zones")!.xp, 2222.2);
  assertEquals(o.rules.map((r) => r.rule), ["zones", "tower", "rainmaker", "clams"]);
  assertEquals(o.lastMatches.length, 8);
  assertEquals(o.account?.level, 600);
  assertEquals(o.season.name, seasonOf(at).name);
});

Deno.test("overview ignores x matches of a past season", () => {
  const later = new Date("2027-03-15T12:00:00Z");
  const o = buildOverview(repo, { accountId: "acc" }, later);
  assertEquals(o.season.name, "Fresh");
  assertEquals(o.rules.map((r) => r.xp), [null, null, null, null]);
  assertEquals(o.rules.find((r) => r.rule === "zones")!.lastSeasonXp !== null, true);
  assertEquals(o.rules.every((r) => r.delta7d === null && r.peakSeason === null), true);
});

Deno.test("overview takes the current x power from SplatNet when known", () => {
  repo.setProfile("acc", {
    name: "Demo", nameId: "0000", level: 600, xCurrent: { zones: 2345.6, tower: null },
    xMeasuring: { rule: "tower", wins: 2, losses: 1, max: 5 },
  });
  // The fixtures' X matches fall in Drizzle Season 2026: in that season, SplatNet's value is the current one.
  const o = buildOverview(repo, { accountId: "acc" }, new Date("2026-11-15T12:00:00Z"));
  assertEquals(o.rules.find((r) => r.rule === "zones")!.xp, 2345.6);
  assertEquals(o.rules.find((r) => r.rule === "tower")!.measuring, { wins: 2, losses: 1, max: 5 });
  // A season later with no X match yet, SplatNet still gives the last season's value: it is not current.
  const next = buildOverview(repo, { accountId: "acc" }, new Date("2027-03-15T12:00:00Z")).rules.find((r) => r.rule === "zones")!;
  assertEquals(next.xp, null);
  assertEquals(next.lastSeasonXp !== null, true);
  repo.setProfile("acc", { name: "Demo", nameId: "0000", level: 600 });
});

Deno.test("overview mode win rates", () => {
  const o = buildOverview(repo, { accountId: "acc" }, NOW);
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
