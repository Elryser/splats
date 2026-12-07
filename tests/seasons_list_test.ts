import { assertEquals } from "./_assert.ts";
import { generateFixtures } from "./fixtures/gen.ts";
import { normalizeVs } from "../app/collect/normalize.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { listSeasons, seasonById } from "../app/analyze/seasons.ts";
import { parseFilters } from "../app/server/server.ts";
import { buildModeSummary } from "../app/analyze/mode_summary.ts";

const fx = generateFixtures(42);
const repo = new Repo(openDb(":memory:"));
repo.upsertAccount({ id: "acc", name: "Demo", nameId: "0000", level: 600 });
const ms = [...fx.battles.values()].map((v) => normalizeVs(v, "acc"));
for (const m of ms) repo.insertMatch(m);

Deno.test("seasons list every season with matches, newest first, plus the current one", () => {
  const list = listSeasons(repo, "acc", new Date("2027-03-15T12:00:00Z"));
  assertEquals(list[0].id, "2027-fresh");
  assertEquals(list[0].current, true);
  assertEquals(list[0].matches, 0);
  assertEquals(list.slice(1).every((s) => s.matches > 0), true);
  assertEquals(list.slice(1).reduce((a, s) => a + s.matches, 0), ms.length);
});

Deno.test("season filter keeps a season's matches", () => {
  const f = parseFilters(new URL("http://x/api/matches?season=2026-drizzle"), "acc");
  assertEquals([f.from, f.to], ["2026-09-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"]);
  assertEquals(seasonById("2026-chill")?.start.toISOString(), "2026-12-01T00:00:00.000Z");
  assertEquals(seasonById("nonsense"), null);
  assertEquals(parseFilters(new URL("http://x/?season=bad"), "acc").from, undefined);
});

Deno.test("anarchy summary shows ranks and the series in progress", () => {
  repo.setProfile("acc", {
    name: "Demo", nameId: "0000", level: 600, udemae: "S+12", udemaeMax: "S+25", anarchyPower: 1834.2,
    series: { wins: 2, losses: 1, maxWins: 5, maxLosses: 3, promo: false },
  });
  const s = buildModeSummary(repo, "acc", "anarchy", new Date("2026-12-03T20:00:00Z"));
  assertEquals([s.rank, s.rankMax, s.power], ["S+12", "S+25", 1834.2]);
  assertEquals(s.series, { wins: 2, losses: 1, maxWins: 5, maxLosses: 3, promo: false });
  assertEquals(typeof s.seriesWr?.n, "number");
  assertEquals(typeof s.openWr?.n, "number");
});

Deno.test("turf summary counts turf inked and average paint", () => {
  repo.setProfile("acc", { name: "Demo", nameId: "0000", level: 600, paintPointTotal: 2_480_310 });
  const s = buildModeSummary(repo, "acc", "turf", new Date("2026-12-03T20:00:00Z"));
  const turf = ms.filter((m) => m.mode === "turf");
  assertEquals(s.paintTotal, 2_480_310);
  assertEquals(s.matches, turf.length);
  assertEquals(s.avgPaint, Math.round(turf.reduce((a, m) => a + m.self.paint, 0) / turf.length));
});

Deno.test("anarchy power comes from your latest Open match when the profile has none", () => {
  repo.setProfile("acc", { name: "Demo", nameId: "0000", level: 600, udemae: "S+12" });
  const open = ms.filter((m) => m.mode === "anarchy_open" && m.anarchyPower != null).sort((a, b) => a.playedAt.localeCompare(b.playedAt));
  const s = buildModeSummary(repo, "acc", "anarchy", new Date("2026-12-03T20:00:00Z"));
  assertEquals(open.length > 0, true);
  assertEquals(s.power, open[open.length - 1].anarchyPower);
});
