import { assertEquals } from "./_assert.ts";
import { generateFixtures } from "./fixtures/gen.ts";
import { FakeSource } from "../app/collect/fake_source.ts";
import { SourceError } from "../app/collect/source.ts";
import { SyncService } from "../app/collect/sync.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { Archive } from "../app/collect/archive.ts";
import { memoryLogger } from "../app/log.ts";
import { matchKey } from "../app/collect/match_key.ts";
import { Localizer } from "../app/lexicon/localize.ts";
import { ImageCache } from "../app/images/cache.ts";

const MIN = 60_000;

async function setup(mutate?: (fx: ReturnType<typeof generateFixtures>) => void) {
  const fx = generateFixtures(42);
  mutate?.(fx);
  const repo = new Repo(openDb(":memory:"));
  const archive = new Archive(await Deno.makeTempDir());
  const source = new FakeSource(fx);
  let clock = Date.UTC(2026, 11, 3, 18, 0, 0);
  const sync = new SyncService({
    repo, archive, source, accountId: "acc", log: memoryLogger(), intervalMin: 5, now: () => clock,
  });
  return { fx, repo, archive, source, sync, advance: (ms: number) => (clock += ms), now: () => clock };
}

async function archivedCount(a: Archive) {
  let n = 0;
  for await (const _ of a.keys("acc")) n++;
  return n;
}

Deno.test("first sync stores every unique match once", async () => {
  const { repo, archive, sync } = await setup();
  const r = await sync.runOnce();
  assertEquals(r.fetched, 260);
  assertEquals(repo.countMatches({ accountId: "acc" }), 260);
  assertEquals(await archivedCount(archive), 260);
  assertEquals(sync.status().state, "ok");
  assertEquals(sync.status().matchesStored, 260);
  assertEquals(repo.getAccount("acc")?.name, "Demo");
});

Deno.test("second sync fetches nothing", async () => {
  const { sync, source } = await setup();
  await sync.runOnce();
  const before = source.fetchCount;
  const r = await sync.runOnce();
  assertEquals([r.fetched, r.skipped], [0, 260]);
  assertEquals(source.fetchCount, before);
});

Deno.test("auth failure sets auth_broken and keeps data", async () => {
  const { sync, source, repo, now } = await setup();
  await sync.runOnce();
  source.failNext("auth", 1);
  await sync.runOnce();
  const s = sync.status();
  assertEquals(s.state, "auth_broken");
  assertEquals(repo.countMatches({ accountId: "acc" }), 260);
  assertEquals(Date.parse(s.nextRunAt!) - now(), 5 * MIN);
  assertEquals(typeof s.lastError, "string");
});

Deno.test("backoff doubles and caps at 60 min", async () => {
  const { sync, source, advance, now } = await setup();
  source.failNext("network", 6);
  const gaps: number[] = [];
  for (let i = 0; i < 6; i++) {
    await sync.runOnce();
    const next = Date.parse(sync.status().nextRunAt!);
    gaps.push((next - now()) / MIN);
    advance(next - now());
  }
  assertEquals(gaps, [5, 10, 20, 40, 60, 60]);
  assertEquals(sync.status().state, "network_error");
  await sync.runOnce();
  assertEquals(sync.status().state, "ok");
  assertEquals((Date.parse(sync.status().nextRunAt!) - now()) / MIN, 5);
});

Deno.test("one bad match does not stop the run", async () => {
  const { sync, repo } = await setup((fx) => {
    const v = fx.battles.get(fx.lists.x[2])!;
    // deno-lint-ignore no-explicit-any
    (v.detail as any).myTeam = undefined;
  });
  const r = await sync.runOnce();
  assertEquals([r.fetched, r.failed], [259, 1]);
  assertEquals(repo.countMatches({ accountId: "acc" }), 259);
});

Deno.test("replay codes are attached", async () => {
  const { sync, repo, fx } = await setup();
  await sync.runOnce();
  const m = repo.getMatch("acc", matchKey(fx.replays[0].battleId!))!;
  assertEquals(m.replayCode, fx.replays[0].code);
});

Deno.test("sync logs the replay report", async () => {
  const log = memoryLogger();
  const fx = generateFixtures(42);
  fx.replays.push({ code: "RLOST", battleId: "not-base64!", playedTime: null });
  const repo = new Repo(openDb(":memory:"));
  const sync = new SyncService({
    repo, archive: new Archive(await Deno.makeTempDir()), source: new FakeSource(fx), accountId: "acc", log, intervalMin: 5,
  });
  await sync.runOnce();
  const report = JSON.parse(repo.getMeta("replays:acc")!);
  assertEquals([report.listed, report.attached], [3, 2]);
  assertEquals(report.unmatched[0].reason, "unknown_id");
  assertEquals(log.lines.some((l) => l.includes("replays: listed 3, attached 2")), true);
  assertEquals(log.lines.some((l) => l.includes("WARN") && l.includes("unknown_id")), true);
});

Deno.test("replay failures do not change the state", async () => {
  const { sync, source } = await setup();
  source.failReplays = true;
  await sync.runOnce();
  assertEquals(sync.status().state, "ok");
});

Deno.test("paused service does not sync", async () => {
  const { sync, repo } = await setup();
  sync.setPaused(true);
  await sync.runOnce();
  assertEquals(sync.status().state, "paused");
  assertEquals(repo.countMatches({ accountId: "acc" }), 0);
});

Deno.test("sync stores names in the source language", async () => {
  const { sync, source, repo, fx } = await setup();
  source.setLang("fr-FR");
  await sync.runOnce();
  const any = fx.battles.values().next().value!;
  const loc = new Localizer(repo.lexicon(), "fr-FR");
  assertEquals(loc.name("stage", any.detail.vsStage.id, "?"), any.detail.vsStage.name);
  assertEquals(repo.getMatch("acc", matchKey(any.detail.id))!.lang, "fr-FR");
});

Deno.test("sync wants images and drains once", async () => {
  const real = JSON.parse(await Deno.readTextFile(new URL("./fixtures/real_sample.json", import.meta.url)));
  const calls: string[] = [];
  const images = new ImageCache(await Deno.makeTempDir(), (u) => {
    calls.push(u);
    return Promise.resolve(new Uint8Array([1]));
  }, memoryLogger());
  const fx = generateFixtures(42);
  fx.battles.set(real.detail.id, real);
  fx.lists.latest.unshift(real.detail.id);
  const repo = new Repo(openDb(":memory:"));
  const sync = new SyncService({
    repo, archive: new Archive(await Deno.makeTempDir()), source: new FakeSource(fx), accountId: "acc",
    log: memoryLogger(), intervalMin: 5, images,
  });
  await sync.runOnce();
  const first = calls.length;
  assertEquals(first > 10, true);
  assertEquals(new Localizer(repo.lexicon(), "en-US").img("stage", real.detail.vsStage.id)?.startsWith("/img/stage_img/"), true);
  await sync.runOnce();
  assertEquals(calls.length, first);
});

Deno.test("an unattached replay is logged once, not at every sync", async () => {
  const log = memoryLogger();
  const fx = generateFixtures(42);
  fx.replays.push({ code: "RLOST", battleId: "not-base64!", playedTime: null });
  const repo = new Repo(openDb(":memory:"));
  const sync = new SyncService({
    repo, archive: new Archive(await Deno.makeTempDir()), source: new FakeSource(fx), accountId: "acc", log, intervalMin: 5,
  });
  await sync.runOnce();
  await sync.runOnce();
  await sync.runOnce();
  assertEquals(log.lines.filter((l) => l.includes("WARN") && l.includes("unknown_id")).length, 1);
  assertEquals(log.lines.filter((l) => l.includes("replays: listed 3, attached 2")).length, 1);
});

Deno.test("weapon and stage records are stored, then refreshed only after new matches or 6 hours", async () => {
  const { repo, sync, source, advance, fx } = await setup();
  let calls = 0;
  const orig = source.getWeaponRecords.bind(source);
  source.getWeaponRecords = () => (calls++, orig());
  await sync.runOnce();
  const w = JSON.parse(repo.getMeta("weaponRecords:acc")!);
  assertEquals(w.records.length, fx.weaponRecords.length);
  assertEquals(w.records[0].win, fx.weaponRecords[0].win);
  assertEquals(JSON.parse(repo.getMeta("stageRecords:acc")!).records.length, fx.stageRecords.length);
  assertEquals(repo.getProfile("acc")?.extras?.trophies.open?.gold, fx.profile.extras!.trophies.open!.gold);
  assertEquals(calls, 1);
  advance(10 * MIN);
  await sync.runOnce();
  assertEquals(calls, 1);
  advance(6 * 60 * MIN);
  await sync.runOnce();
  assertEquals(calls, 2);
});

Deno.test("records failing does not fail the sync", async () => {
  const { sync, source, repo } = await setup();
  source.getStageRecords = () => Promise.reject(new Error("unknown persisted query"));
  await sync.runOnce();
  assertEquals(sync.status().state, "ok");
  assertEquals(repo.getMeta("stageRecords:acc"), null);
  assertEquals(repo.getMeta("weaponRecords:acc") !== null, true);
});

// 1.3.11: SplatNet keeps only the latest Anarchy battles. When none of those it lists was stored before (and some
// older ones were), battles were missed in between: the sync records the gap, so the points count can say so.
Deno.test("a sync whose Anarchy list shares nothing with what was stored records the gap between them", async () => {
  const { fx, repo, sync, advance } = await setup((f) => {
    f.lists.latest = [];
  });
  const all = [...fx.lists.bankara]; // newest first
  fx.lists.bankara = all.slice(40);
  await sync.runOnce();
  assertEquals(repo.getMeta("anarchyGaps:acc"), null);
  fx.lists.bankara = all.slice(0, 40);
  advance(10 * MIN);
  await sync.runOnce();
  const when = (id: string) => repo.allMatches({ accountId: "acc" }).find((m) => m.key === matchKey(id))!.playedAt;
  assertEquals(JSON.parse(repo.getMeta("anarchyGaps:acc")!), [{ from: when(all[40]), to: when(all[39]) }]);
});

Deno.test("a sync whose Anarchy list overlaps what was stored records no gap", async () => {
  const { fx, repo, sync, advance } = await setup((f) => {
    f.lists.latest = [];
  });
  const all = [...fx.lists.bankara];
  fx.lists.bankara = all.slice(40);
  await sync.runOnce();
  fx.lists.bankara = all.slice(0, 41);
  advance(10 * MIN);
  await sync.runOnce();
  assertEquals(repo.getMeta("anarchyGaps:acc"), null);
});

// 1.3.15: the same check for every SplatNet list (X, Turf War, Private battles, Challenges, Anarchy), kept for the
// history page: stats over that stretch are incomplete.
Deno.test("missed matches are recorded for every list, X included, and not when the lists overlap", async () => {
  const { fx, repo, sync, advance } = await setup((f) => {
    f.lists.latest = [];
  });
  const all = [...fx.lists.x]; // newest first
  fx.lists.x = all.slice(40);
  await sync.runOnce();
  assertEquals(repo.getMeta("missed:acc"), null);
  fx.lists.x = all.slice(0, 40);
  advance(10 * MIN);
  await sync.runOnce();
  const when = (id: string) => repo.allMatches({ accountId: "acc" }).find((m) => m.key === matchKey(id))!.playedAt;
  const missed = JSON.parse(repo.getMeta("missed:acc")!);
  assertEquals(missed.map((g: { group: string; from: string; to: string }) => [g.group, g.from, g.to]), [["x", when(all[40]), when(all[39])]]);
  // Overlapping lists the next time: nothing new.
  fx.lists.x = all.slice(0, 41);
  advance(10 * MIN);
  await sync.runOnce();
  assertEquals(JSON.parse(repo.getMeta("missed:acc")!).length, 1);
});

Deno.test("1.8: a private battle the account only watched: given to the studio, never counted, never asked again", async () => {
  const fx = generateFixtures(42), id = fx.lists.private[0], b = [...fx.battles].find(([k]) => matchKey(k) === matchKey(id))![1];
  for (const t of [b.detail.myTeam, ...b.detail.otherTeams]) for (const p of t.players) p.isMyself = false;
  const repo = new Repo(openDb(":memory:")), source = new FakeSource(fx), seen: string[] = [];
  const sync = new SyncService({ repo, archive: new Archive(await Deno.makeTempDir()), source, accountId: "acc", log: memoryLogger(), intervalMin: 5, onWatched: (r) => seen.push(r.key) });
  const first = await sync.runOnce(), asked = source.fetchCount;
  assertEquals([first.fetched, first.failed, seen, repo.hasMatch("acc", matchKey(id))], [259, 0, [matchKey(id)], false]);
  const again = await sync.runOnce();
  assertEquals([again.fetched, again.failed, source.fetchCount, seen.length], [0, 0, asked, 1]);
});

// 1.9.3: the lists of matches answer, but none of the matches can be read: SplatNet has changed.
Deno.test("no match readable at all is told as such, not as a missing network; a few odd ones are only skipped", async () => {
  const refused = () => Promise.reject(new SourceError("upstream", "SplatNet HTTP 400 (Unknown query)"));
  const a = await setup();
  a.source.fetchBattle = refused;
  await a.sync.runOnce();
  assertEquals([a.sync.status().state, a.sync.status().reason, a.repo.countMatches({ accountId: "acc" })], ["network_error", "upstream", 0]);
  a.source.fetchBattle = FakeSource.prototype.fetchBattle;
  a.advance(60 * MIN);
  await a.sync.runOnce();
  assertEquals([a.sync.status().state, a.sync.status().reason, a.repo.countMatches({ accountId: "acc" })], ["ok", null, 260], "and they all come once it is repaired");

  const b = await setup(), read = FakeSource.prototype.fetchBattle, odd = new Set((await b.source.listBattleIds()).slice(0, 5));
  b.source.fetchBattle = (id: string) => odd.has(id) ? refused() : read.call(b.source, id);
  const first = await b.sync.runOnce();
  assertEquals([first.failed >= 3, b.sync.status().state], [true, "ok"]);
  await b.sync.runOnce(); // only the odd ones are left to ask for
  assertEquals([b.sync.status().state, b.sync.status().reason], ["ok", null]);

  const c = await setup();
  c.source.failNext("network", 1);
  await c.sync.runOnce();
  assertEquals([c.sync.status().state, c.sync.status().reason], ["network_error", "network"]);
});
