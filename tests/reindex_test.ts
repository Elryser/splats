import { assertEquals } from "./_assert.ts";
import { normalizeVs } from "../app/collect/normalize.ts";
import { INDEX_VERSION, reindex } from "../app/collect/reindex.ts";
import { Archive } from "../app/collect/archive.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { Localizer } from "../app/lexicon/localize.ts";
import type { VsInfo } from "../app/collect/source.ts";

const sample = JSON.parse(await Deno.readTextFile(new URL("./fixtures/real_sample.json", import.meta.url))) as VsInfo;

Deno.test("normalize keeps gear keys, abilities and nameplates", () => {
  const m = normalizeVs(sample, "acc", undefined, "fr-FR");
  assertEquals(m.lang, "fr-FR");
  const p = m.players[0];
  assertEquals(p.gear.head.name, "Now or Never Horns");
  assertEquals(p.gear.head.key?.length, 64);
  assertEquals(p.gear.head.main.name, "Run Speed Up");
  assertEquals(p.gear.head.main.key?.length, 64);
  assertEquals(p.gear.head.subs.length >= 1, true);
  assertEquals(p.subId !== null && p.specialId !== null, true);
  assertEquals(p.nameplate?.badges.length, 3);
  assertEquals(p.nameplate?.badges[0], null);
  assertEquals(p.nameplate?.badges[2]?.startsWith("badge_img/"), true);
  assertEquals(p.nameplate?.bg?.startsWith("npl_img/"), true);
  assertEquals(p.nameplate?.text, "#ffffff");
});

async function seeded() {
  const repo = new Repo(openDb(":memory:"));
  repo.upsertAccount({ id: "acc", name: "Me", nameId: "0000" });
  const archive = new Archive(await Deno.makeTempDir());
  const m = normalizeVs(sample, "acc");
  await archive.write("acc", m.key, sample);
  repo.insertMatch(m);
  // A row written by v0.1: gear as plain ability names, no nameplate.
  repo.db.prepare("UPDATE players SET gear_json = ?, nameplate_json = NULL, sub_id = NULL").run(
    JSON.stringify({ head: ["Run Speed Up", "Ink Saver (Main)"], clothes: [], shoes: [] }),
  );
  return { repo, archive, key: m.key };
}

Deno.test("old gear_json rows still read", async () => {
  const { repo, key } = await seeded();
  const p = repo.getMatch("acc", key)!.players[0];
  assertEquals(p.gear.head.main, { key: null, name: "Run Speed Up" });
  assertEquals(p.gear.head.subs, [{ key: null, name: "Ink Saver (Main)" }]);
  assertEquals(p.gear.shoes.main.name, "");
  assertEquals(p.nameplate, null);
});

Deno.test("reindex rebuilds players and lexicon from the archive and runs once", async () => {
  const { repo, archive, key } = await seeded();
  assertEquals(await reindex(repo, archive, null, "acc", "en-US"), 1);
  const p = repo.getMatch("acc", key)!.players[0];
  assertEquals(p.gear.head.key?.length, 64);
  assertEquals(p.nameplate?.bg?.startsWith("npl_img/"), true);
  const loc = new Localizer(repo.lexicon(), "fr-FR");
  assertEquals(loc.name("stage", "VnNTdGFnZS0xNw==", "?"), "Humpback Pump Track");
  assertEquals(loc.img("stage", "VnNTdGFnZS0xNw==")?.startsWith("/img/stage_img/"), true);
  assertEquals(repo.getMeta("index:acc"), INDEX_VERSION);
  assertEquals(await reindex(repo, archive, null, "acc", "en-US"), 0);
});

Deno.test("reindex fills the Series power and set position of matches stored before 1.1", async () => {
  const { repo, archive, key } = await seeded();
  const raw = (await archive.read("acc", key)) as Record<string, unknown> & { detail: Record<string, unknown> };
  raw.detail.bankaraMatch = { mode: "CHALLENGE", earnedUdemaePoint: null, weaponPower: 1987.6 };
  raw.challengeProgress = { index: 0, winCount: 2, loseCount: 1 };
  raw.bankaraMatchChallenge = {
    winCount: 2, loseCount: 1, maxWinCount: 5, maxLoseCount: 3, state: "INPROGRESS", isPromo: false, isUdemaeUp: null,
    udemaeAfter: null, earnedUdemaePoint: null,
  };
  await archive.write("acc", key, raw);
  await reindex(repo, archive, null, "acc", "en-US");
  const m = repo.getMatch("acc", key)!;
  assertEquals(m.seriesPower, 1987.6);
  assertEquals(m.set, { wins: 2, losses: 1, maxWins: 5, maxLosses: 3, placement: false });
});

Deno.test("reindex fills the medals of matches stored before 1.3.7", async () => {
  const { repo, archive, key } = await seeded();
  const raw = (await archive.read("acc", key)) as Record<string, unknown> & { detail: Record<string, unknown> };
  raw.detail.awards = [{ name: "First Splat!", rank: "GOLD" }];
  await archive.write("acc", key, raw);
  await reindex(repo, archive, null, "acc", "en-US");
  assertEquals(repo.getMatch("acc", key)!.awards, [{ name: "First Splat!", gold: true }]);
});
