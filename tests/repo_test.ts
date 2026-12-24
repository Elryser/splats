import { assertEquals, assertThrows } from "./_assert.ts";
import { generateFixtures } from "./fixtures/gen.ts";
import { normalizeVs } from "../app/collect/normalize.ts";
import { MIGRATIONS, openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";

const fx = generateFixtures(42);
const matches = [...fx.battles.values()].map((v) => normalizeVs(v, "acc"));

function freshRepo() {
  const repo = new Repo(openDb(":memory:"));
  repo.upsertAccount({ id: "acc", name: "Demo", nameId: "0000", level: 600 });
  return repo;
}

Deno.test("insertMatch is idempotent", () => {
  const repo = freshRepo();
  assertEquals(repo.insertMatch(matches[0]), true);
  assertEquals(repo.insertMatch(matches[0]), false);
  assertEquals(repo.countMatches({ accountId: "acc" }), 1);
  assertEquals(repo.playerCount(), 8);
  assertEquals(repo.hasMatch("acc", matches[0].key), true);
});

Deno.test("insert is atomic", () => {
  const repo = freshRepo();
  const bad = structuredClone(matches[1]);
  // deno-lint-ignore no-explicit-any
  (bad.players[4] as any).weaponId = undefined;
  assertThrows(() => repo.insertMatch(bad));
  assertEquals(repo.countMatches({ accountId: "acc" }), 0);
  assertEquals(repo.playerCount(), 0);
});

Deno.test("filters by mode, rule and dates", () => {
  const repo = freshRepo();
  for (const m of matches) repo.insertMatch(m);
  const expected = matches.filter((m) => m.mode === "x" && m.rule === "zones").length;
  assertEquals(repo.countMatches({ accountId: "acc", modes: ["x"], rules: ["zones"] }), expected);
  const sorted = matches.map((m) => m.playedAt).sort();
  const from = sorted[100];
  assertEquals(repo.countMatches({ accountId: "acc", from }), matches.filter((m) => m.playedAt >= from).length);
  const page = repo.listMatches({ accountId: "acc" }, { limit: 10, offset: 0 });
  assertEquals(page.length, 10);
  assertEquals(page[0].playedAt >= page[9].playedAt, true);
  assertEquals(page[0].weaponName, ".52 Gal");
  const own = matches.filter((m) => m.self.weaponId === matches[0].self.weaponId).length;
  assertEquals(own > 200, true, "the demo plays its main weapon most of the time");
  assertEquals(repo.countMatches({ accountId: "acc", weaponId: matches[0].self.weaponId }), own);
});

Deno.test("getMatch round-trips players and gear", () => {
  const repo = freshRepo();
  repo.insertMatch(matches[5]);
  const back = repo.getMatch("acc", matches[5].key)!;
  assertEquals(back.players.length, 8);
  assertEquals(back.self.gear, matches[5].self.gear);
  assertEquals(back.stageName, matches[5].stageName);
});

Deno.test("mmr range validated", () => {
  const repo = freshRepo();
  repo.insertMatch(matches[0]);
  assertThrows(() => repo.setMmr("acc", matches[0].key, 999), RangeError);
  repo.setMmr("acc", matches[0].key, 2118);
  assertEquals(repo.mmrPoints("acc").map((p) => p.value), [2118]);
  assertEquals(repo.listMatches({ accountId: "acc" }, { limit: 1, offset: 0 })[0].mmr, 2118);
});

Deno.test("xp after and replay code are stored", () => {
  const repo = freshRepo();
  const x = matches.find((m) => m.mode === "x")!;
  repo.insertMatch(x);
  repo.setXpAfter("acc", x.key, 2015.1);
  repo.setReplay("acc", x.key, "RK3P7Y2MQX9D4F1A");
  const rows = repo.xMatchesByRule("acc", x.rule);
  assertEquals(rows[0].xpAfter, 2015.1);
  assertEquals(repo.getMatch("acc", x.key)!.replayCode, "RK3P7Y2MQX9D4F1A");
});

Deno.test("account and meta", () => {
  const repo = freshRepo();
  assertEquals(repo.getAccount("acc")?.level, 600);
  repo.setMeta("syncIntervalMin", "7");
  assertEquals(repo.getMeta("syncIntervalMin"), "7");
  assertEquals(repo.getMeta("missing"), null);
});

Deno.test("migration 2 keeps existing rows and adds lexicon tables", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const { MIGRATIONS } = await import("../app/db/db.ts");
  const file = `${await Deno.makeTempDir()}/v1.db`;
  const old = new DatabaseSync(file);
  old.exec(MIGRATIONS[0]);
  old.exec("PRAGMA user_version = 1");
  old.exec("INSERT INTO meta (k, v) VALUES ('kept', 'yes')");
  old.close();
  const repo = new Repo(openDb(file));
  assertEquals(repo.getMeta("kept"), "yes");
  repo.upsertNames("fr-FR", [{ kind: "stage", key: "VnNTdGFnZS0xNw==", name: "Piste Méroule" }]);
  assertEquals(repo.lexicon().names.get("stage|VnNTdGFnZS0xNw==|fr-FR"), "Piste Méroule");
});

Deno.test("migration 5 turns the old fr/en codes into locales", () => {
  const db = openDb(":memory:");
  db.exec("PRAGMA user_version = 4");
  db.exec("INSERT INTO lexicon_names (kind, key, lang, name) VALUES ('weapon', 'w', 'fr', 'Calibre'), ('weapon', 'w', 'en', '.52 Gal')");
  db.exec("INSERT INTO meta (k, v) VALUES ('lang', 'fr')");
  db.exec(MIGRATIONS[4]);
  const repo = new Repo(db);
  const names = repo.lexicon().names;
  assertEquals([names.get("weapon|w|fr-FR"), names.get("weapon|w|en-US"), repo.getMeta("lang")], ["Calibre", ".52 Gal", "fr-FR"]);
});

Deno.test("what was read is read again as soon as a match changes, whoever changes it", () => {
  const repo = freshRepo(), all = { accountId: "acc" };
  for (const m of matches.slice(0, 3)) repo.insertMatch(m);
  const before = [repo.allMatches(all).length, repo.teamRows(all).length, repo.buildMatches(all).length];
  assertEquals(before[0], 3);
  // A match that arrives.
  repo.insertMatch(matches[3]);
  assertEquals(repo.allMatches(all).length, 4);
  assertEquals(repo.teamRows(all).length > before[1], true);
  assertEquals(repo.buildMatches(all).length > before[2], true);
  // The XP of a match, written afterwards, and a power typed by hand.
  repo.setXpAfter("acc", matches[0].key, 2345.6);
  repo.setMmr("acc", matches[0].key, 1999);
  const row = repo.allMatches(all).find((r) => r.key === matches[0].key)!;
  assertEquals([row.xpAfter, row.mmr], [2345.6, 1999]);
  // A second reader of the same database, and a deletion that does not go through Repo (a restored backup).
  const other = new Repo(repo.db);
  repo.db.exec(`DELETE FROM matches WHERE key = '${matches[1].key}'`);
  assertEquals([repo.allMatches(all).length, other.allMatches(all).length], [3, 3]);
  // An insertion that fails leaves nothing behind, even when it was read meanwhile.
  const bad = structuredClone(matches[5]);
  // deno-lint-ignore no-explicit-any
  (bad.players[4] as any).weaponId = undefined;
  assertThrows(() => repo.insertMatch(bad));
  assertEquals(repo.allMatches(all).length, 3);
});

Deno.test("the filters give the same rows on what was read as in the database", () => {
  const repo = freshRepo();
  for (const m of matches) repo.insertMatch(m);
  const mid = matches.map((m) => m.playedAt).sort()[Math.floor(matches.length / 2)], weaponId = matches[0].self.weaponId;
  for (const f of [{}, { modes: ["x"] }, { rules: ["zones", "tower"] }, { from: mid }, { to: mid }, { modes: ["private"], rules: ["clams"] }, { weaponId }, { replayOnly: true }, { modes: [], rules: [] }]) {
    const all = { accountId: "acc", ...f } as Parameters<typeof repo.allMatches>[0];
    assertEquals(repo.allMatches(all).length, repo.countMatches(all), JSON.stringify(f));
  }
  assertEquals(repo.allMatches({ accountId: "someone else" }), []);
});
