import { assertEquals } from "./_assert.ts";
import { generateFixtures } from "./fixtures/gen.ts";
import { FakeSource } from "../app/collect/fake_source.ts";
import { SyncService } from "../app/collect/sync.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { Archive } from "../app/collect/archive.ts";
import { memoryLogger } from "../app/log.ts";
import { buildProfile } from "../app/analyze/profile.ts";
import { Localizer } from "../app/lexicon/localize.ts";

const NOW = new Date("2026-12-04T08:00:00Z");

async function synced(profile?: Record<string, unknown>) {
  const fx = generateFixtures(42);
  if (profile) fx.profile = { ...fx.profile, ...profile };
  const repo = new Repo(openDb(":memory:"));
  const sync = new SyncService({
    repo, archive: new Archive(await Deno.makeTempDir()), source: new FakeSource(fx), accountId: "acc",
    log: memoryLogger(), intervalMin: 5,
  });
  await sync.runOnce();
  return repo;
}

Deno.test("profile shows total wins, ranks and x max per rule", async () => {
  const repo = await synced({
    udemae: "S+12", udemaeMax: "S+20", winCountTotal: 4321, paintPointTotal: 9_876_543,
    gameStartTime: "2022-09-09T00:00:00Z",
    xMax: { zones: { power: 2650.4, rank: null, season: "Drizzle Season 2026" } },
    frequentWeapons: [{ id: "V2VhcG9uLTUw", name: ".52 Gal", img: null }],
    nameplate: { bg: "https://x/resources/prod/v3/npl_img/" + "c".repeat(64) + "_0.png?Expires=1", text: "#ffffff", badges: [null, null, null] },
  });
  const p = buildProfile(repo, "acc", new Localizer(repo.lexicon(), "fr-FR"), NOW)!;
  assertEquals([p.name, p.level, p.udemae, p.udemaeMax, p.wins, p.paint], ["Demo", 600, "S+12", "S+20", 4321, 9_876_543]);
  assertEquals(p.since, "2022-09-09T00:00:00Z");
  const zones = p.rules.find((r) => r.rule === "zones")!;
  assertEquals([zones.xpMax, zones.xpMaxSeason], [2650.4, "Drizzle Season 2026"]);
  // NOW is in Chill Season 2026; the fixtures' X matches are all from Drizzle: no current value, last season's aside.
  assertEquals([zones.xpNow, typeof zones.xpLastSeason], [null, "number"]);
  assertEquals(p.tracked.matches, 260);
  assertEquals(p.tracked.wins + p.tracked.losses <= 260, true);
  assertEquals(p.weapons[0].matches >= p.weapons.at(-1)!.matches, true);
  assertEquals(p.frequentWeapons[0].name, ".52 Gal");
  assertEquals(p.nameplate?.bg, `/img/npl_img/${"c".repeat(64)}_0.png`);
});

Deno.test("profile works before the first profile fetch", () => {
  const repo = new Repo(openDb(":memory:"));
  repo.upsertAccount({ id: "acc", name: "Me", nameId: "1111" });
  const p = buildProfile(repo, "acc", new Localizer(repo.lexicon(), "en-US"), NOW)!;
  assertEquals([p.name, p.wins, p.trophies, p.udemae, p.tracked.matches, p.rules.length], ["Me", null, null, null, 0, 4]);
  assertEquals(p.rules[0].xpNow, null);
  assertEquals(buildProfile(repo, "nobody", new Localizer(repo.lexicon(), "en-US"), NOW), null);
});

Deno.test("profile: no current X Power in a rule not played since the season began, last season's kept aside", async () => {
  const repo = await synced();
  const loc = new Localizer(repo.lexicon(), "fr-FR");
  const now = buildProfile(repo, "acc", loc, new Date("2026-11-15T12:00:00Z"))!.rules.find((r) => r.rule === "zones")!;
  assertEquals(typeof now.xpNow, "number");
  assertEquals(now.xpLastSeason, null);
  const later = buildProfile(repo, "acc", loc, new Date("2027-03-15T12:00:00Z"))!.rules.find((r) => r.rule === "zones")!;
  assertEquals(later.xpNow, null);
  assertEquals(later.xpLastSeason, now.xpNow);
});
