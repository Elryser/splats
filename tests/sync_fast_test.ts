import { assert_, assertEquals } from "./_assert.ts";
import { generateFixtures } from "./fixtures/gen.ts";
import { FakeSource } from "../app/collect/fake_source.ts";
import { FAST_CHECK_MS, LIVE_CHECK_MS, SyncService } from "../app/collect/sync.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { Archive } from "../app/collect/archive.ts";
import { memoryLogger } from "../app/log.ts";
import { matchKey } from "../app/collect/match_key.ts";

const MIN = 60_000;

/** The newest battle is hidden until reveal(): it plays the match that just ended. */
async function setup() {
  const fx = generateFixtures(42);
  const newest = fx.lists.latest[0];
  const lists = fx.lists as unknown as Record<string, string[]>;
  // The same battle is listed under several ids (latest, by mode): hide it everywhere by its key.
  for (const k of Object.keys(lists)) lists[k] = lists[k].filter((id) => matchKey(id) !== matchKey(newest));
  const repo = new Repo(openDb(":memory:"));
  const source = new FakeSource(fx);
  let clock = Date.UTC(2030, 0, 1);
  const onAir = { now: false };
  const sync = new SyncService({
    repo, archive: new Archive(await Deno.makeTempDir()), source, accountId: "acc", log: memoryLogger(), intervalMin: 5,
    now: () => clock, live: () => onAir.now,
  });
  return {
    repo, source, sync, onAir,
    setClock: (t: number) => (clock = t),
    reveal: () => fx.lists.latest.unshift(newest),
  };
}

Deno.test("with no recent match, the next sync waits the normal interval", async () => {
  const { sync } = await setup();
  await sync.runOnce();
  const st = sync.status();
  assertEquals(st.fastCheck, false);
  assertEquals(Date.parse(st.nextRunAt!) - Date.UTC(2030, 0, 1), 5 * MIN);
});

Deno.test("right after a match, SPLATS checks every minute with one light request, and fetches as soon as a match appears", async () => {
  const { repo, source, sync, setClock, reveal } = await setup();
  await sync.runOnce();
  const end = Date.parse(repo.lastMatchEnd("acc")!);
  setClock(end + 2 * MIN);
  await sync.runOnce(); // nothing new, but the last match ended 2 minutes ago
  assertEquals(sync.status().fastCheck, true);
  assertEquals(Date.parse(sync.status().nextRunAt!), end + 2 * MIN + FAST_CHECK_MS);

  const fetched = source.fetchCount, before = repo.countMatches({ accountId: "acc" });
  setClock(end + 3 * MIN);
  await sync.tick(); // quick check: nothing new
  assertEquals(source.fetchCount, fetched, "no battle detail fetched");
  assertEquals(source.latestCalls, 1);
  assertEquals(sync.status().fastCheck, true);

  reveal();
  setClock(end + 4 * MIN);
  await sync.tick(); // the new match is listed: full sync
  assertEquals(repo.countMatches({ accountId: "acc" }), before + 1);
});

Deno.test("the fast checks stop 12 minutes after the last match", async () => {
  const { repo, sync, setClock } = await setup();
  await sync.runOnce();
  const end = Date.parse(repo.lastMatchEnd("acc")!);
  setClock(end + 2 * MIN);
  await sync.runOnce();
  assert_(sync.status().fastCheck);
  setClock(end + 13 * MIN);
  await sync.tick();
  assertEquals(sync.status().fastCheck, false);
  assertEquals(Date.parse(sync.status().nextRunAt!), end + 13 * MIN + 5 * MIN);
});

Deno.test("a quick check that fails falls back to a full sync and its backoff", async () => {
  const { repo, source, sync, setClock } = await setup();
  await sync.runOnce();
  const end = Date.parse(repo.lastMatchEnd("acc")!);
  setClock(end + 2 * MIN);
  await sync.runOnce();
  source.failNext("network", 5);
  await sync.tick();
  assertEquals(sync.status().state, "network_error");
  assertEquals(sync.status().fastCheck, false);
});

Deno.test("a match SplatNet keeps refusing does not turn every quick check into a full sync", async () => {
  const { repo, source, sync, setClock, reveal } = await setup();
  await sync.runOnce();
  const end = Date.parse(repo.lastMatchEnd("acc")!);
  setClock(end + 2 * MIN);
  reveal();
  const real = source.fetchBattle.bind(source);
  source.fetchBattle = () => Promise.reject(new Error("broken battle")); // not a network or login error
  await sync.runOnce(); // the new match fails once
  const calls = source.fetchCount;
  setClock(end + 3 * MIN);
  await sync.tick();
  assertEquals(source.fetchCount, calls, "the failed match is not retried every minute");
  source.fetchBattle = real;
});

Deno.test("a sync stopped while it runs neither touches the closed database nor comes back", async () => {
  const fx = generateFixtures(7);
  const db = openDb(":memory:");
  const repo = new Repo(db);
  const source = new FakeSource(fx);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const list = source.listBattleIds.bind(source);
  source.listBattleIds = async (...a: Parameters<typeof list>) => {
    await gate; // the network is slow: the app closes meanwhile
    return list(...a);
  };
  const log = memoryLogger();
  const sync = new SyncService({ repo, archive: new Archive(await Deno.makeTempDir()), source, accountId: "acc", log, intervalMin: 5 });
  const errors: unknown[] = [];
  const onErr = (e: PromiseRejectionEvent) => {
    errors.push(e.reason);
    e.preventDefault();
  };
  globalThis.addEventListener("unhandledrejection", onErr);
  try {
    sync.start();
    await new Promise((r) => setTimeout(r, 20)); // the run is now waiting on the network
    sync.stop();
    db.close();
    release();
    await new Promise((r) => setTimeout(r, 50));
    assertEquals(errors, []);
    assertEquals((sync as unknown as { timer: unknown }).timer, null); // nothing scheduled after stop()
  } finally {
    globalThis.removeEventListener("unhandledrejection", onErr);
    sync.stop();
  }
});

Deno.test("the refresh button always runs a full sync, even in the minutes after a match", async () => {
  const { repo, source, sync, setClock } = await setup();
  await sync.runOnce();
  const end = Date.parse(repo.lastMatchEnd("acc")!);
  setClock(end + 2 * MIN);
  await sync.runOnce();
  assertEquals(sync.status().fastCheck, true); // the light check would be next
  const profiles = source.profileCalls;
  setClock(end + 3 * MIN);
  await sync.syncNow(); // what the button does
  assertEquals(source.profileCalls, profiles + 1, "a full sync refreshes the profile (Series, X Power)");
  assertEquals(Date.parse(sync.status().lastSyncAt!), end + 3 * MIN);
  sync.stop();
});

Deno.test("1.6: on air in the studio, the next match is looked for every 30 seconds, then at the usual pace", async () => {
  const { sync, onAir } = await setup(), now = Date.UTC(2030, 0, 1);
  onAir.now = true;
  await sync.runOnce();
  assertEquals([sync.status().fastCheck, Date.parse(sync.status().nextRunAt!) - now], [true, LIVE_CHECK_MS]);
  onAir.now = false;
  await sync.runOnce();
  assertEquals([sync.status().fastCheck, Date.parse(sync.status().nextRunAt!) - now], [false, 5 * MIN]);
});
