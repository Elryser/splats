import { assertEquals } from "./_assert.ts";
import { daysLeft, verdict } from "../app/diag/health.ts";
import { createApp } from "../app/app.ts";
import { startServer } from "../app/server/server.ts";
import { FakeSource } from "../app/collect/fake_source.ts";
import { generateFixtures } from "../app/demo/fixtures.ts";
import { SourceError } from "../app/collect/source.ts";
import { dirname } from "node:path";

const backend = (source: FakeSource) => ({
  isLoggedIn: (f: string) => Deno.stat(f).then((s) => s.isFile, () => false),
  startLogin: () => Promise.resolve({ url: "", verifier: "" }),
  finishLogin: async (f: string) => (await Deno.mkdir(dirname(f), { recursive: true }), await Deno.writeTextFile(f, "{}")),
  makeSource: () => source,
});
const up = { net: true, splatnet: true, nxapi: true };

Deno.test("what is wrong, once the servers were asked too", () => {
  assertEquals(verdict(null, null), "ok");
  assertEquals(verdict("network", { net: false, splatnet: false, nxapi: false }), "offline");
  assertEquals(verdict("network", { net: true, splatnet: false, nxapi: true }), "nintendo");
  assertEquals(verdict("network", { net: true, splatnet: true, nxapi: false }), "nxapi");
  assertEquals(verdict("network", up), "passing", "all answer now: it only takes a new try");
  // The page is open before the servers answered: what the sync said.
  assertEquals([verdict("network", null), verdict("changed", null)], ["network", "changed"]);
  assertEquals([verdict("signed_out", up), verdict("signed_out", { ...up, nxapi: false })], ["signed_out", "nxapi"], "signing in goes through nxapi: not now");
  assertEquals([verdict("changed", up), verdict("unplayed", up), verdict("nintendo", up), verdict("nxapi", up)], ["changed", "unplayed", "nintendo", "nxapi"]);
  assertEquals(verdict("unknown", up), "changed");
  assertEquals([verdict("refused", up), verdict("refused", { ...up, nxapi: false }), verdict("not_linked", up), verdict("wait", up)], ["refused", "nxapi", "not_linked", "wait"]);
});

Deno.test("how long before SplatNet forgets matches SPLATS does not have, at the player's own pace", () => {
  const day = 86_400_000, now = Date.UTC(2026, 11, 24);
  const played = (perDay: number, days = 30) => Array.from({ length: perDay * days }, (_, i) => now - (i / perDay) * day);
  // 10 a day in one list: 50 go by in 5 days, and the last sync was 2 days ago.
  assertEquals(daysLeft([played(10)], now - 2 * day, now), 3);
  assertEquals(daysLeft([played(10), played(25)], now, now), 2, "the busiest list first");
  assertEquals(daysLeft([played(10)], now - 9 * day, now), 0, "never less than none");
  assertEquals([daysLeft([played(1, 5)], now, now), daysLeft([[]], now, now), daysLeft([played(10)], null, now)], [null, null, null], "rarely played, or unknown: nothing to say");
});

Deno.test("the state of the connection: cause, since when, and nothing private", async () => {
  const source = new FakeSource(generateFixtures(42, Date.now() - 60 * 86_400_000));
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false, backend: backend(source) });
  const server = await startServer({ app, basePort: 47910 }), get = async (p = "") => await (await fetch(`http://127.0.0.1:${server.port}/api/health${p}`, { headers: { "x-splats": "1" } })).json();
  await app.sync!.runOnce();
  let h = await get();
  assertEquals([h.verdict, h.since, h.error, h.stored > 0, typeof h.lastOk], ["ok", null, null, true, "string"]);
  source.failNext("busy", 1, "nxapi f failed (HTTP 502). token abc");
  await app.sync!.runOnce();
  const since = (await get()).since;
  source.failNext("busy", 1, "nxapi f failed (HTTP 502). https://x.test/?session_token=eyJhbGciOiJIUzI1NiJ9.abcdefghijkl.mnopqrstuv");
  await app.sync!.runOnce();
  h = await get();
  assertEquals([h.verdict, h.since === since, h.error.includes("eyJ"), app.sync!.status().state, app.sync!.status().cause], ["nxapi", true, false, "network_error", "nxapi"], "since the first failure");
  await app.sync!.runOnce();
  assertEquals([(await get()).verdict, (await get()).since], ["ok", null]);
  await server.close();
  app.close();
});

Deno.test("a match refused while nxapi is down does not hide the outage", async () => {
  // Every failure that stops everything goes up, instead of skipping matches one by one.
  const source = new FakeSource(generateFixtures(42));
  source.fetchBattle = () => Promise.reject(new SourceError("busy", "nxapi f failed (HTTP 502)."));
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false, backend: backend(source) });
  const r = await app.sync!.runOnce();
  assertEquals([r.failed, app.sync!.status().cause], [0, "nxapi"]);
  app.close();
});

Deno.test("a sign-in that never worked is not one that ran out, and nxapi is left alone when it asks to wait (1.9.9)", async () => {
  const source = new FakeSource(generateFixtures(42, Date.now() - 60 * 86_400_000));
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false, backend: backend(source) }), sync = app.sync!, cause = () => sync.status().cause;
  source.failNext("auth", 1, "Nintendo Account/Login rejected authentication (9403).");
  await sync.runOnce();
  assertEquals(cause(), "refused");
  await sync.runOnce();
  assertEquals(cause(), null);
  source.failNext("auth", 1, "Nintendo Account/Login rejected authentication (9403).");
  await sync.runOnce();
  assertEquals(cause(), "signed_out");
  source.failNext("busy", 1, "nxapi f failed (HTTP 429): rate_limit. Rate limited by nxapi; wait before retrying.");
  await sync.runOnce();
  const next = sync.status().nextRunAt;
  assertEquals([cause(), Date.parse(next!) - Date.now() > 14 * 60_000], ["wait", true]);
  await sync.runOnce();
  assertEquals([cause(), sync.status().nextRunAt], ["wait", next], "asked again too soon: nobody is called");
  app.repo.setMeta("nxapiHold", "0");
  await sync.runOnce();
  assertEquals(cause(), null);
  app.close();
});
