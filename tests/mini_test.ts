import { assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { miniPayload } from "../app/share/mini.ts";
import { Localizer } from "../app/lexicon/localize.ts";
// deno-lint-ignore no-explicit-any
const { leftOf, nextSize } = await import("../app/ui/js/mini.js") as any;

async function demo() {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  return app;
}

Deno.test("mini: the session, its last results and its last match, going on or not", async () => {
  const app = await demo(), acc = app.accountId!, loc = new Localizer(app.repo.lexicon(), "fr-FR");
  const rows = app.repo.allMatches({ accountId: acc }), last = rows.at(-1)!, end = Date.parse(last.playedAt) + last.durationSec * 1000;
  const live = miniPayload(app, acc, loc, new Date(end + 60_000)), later = miniPayload(app, acc, loc, new Date(end + 12 * 3_600_000));
  assertEquals([live.live, later.live], [true, false]);
  const s = live.session!;
  assertEquals(s.results.at(-1), last.outcome);
  assertEquals(s.results.length <= 10, true);
  assertEquals(s.wins + s.losses >= s.results.filter((r) => r !== "excluded").length, true);
  assertEquals([live.last!.kills, live.last!.deaths, live.last!.outcome, live.last!.key], [last.kills, last.deaths, last.outcome, last.key]);
  assertEquals(later.session!.wins, s.wins, "the last session stays shown when none is going on");
});

Deno.test("mini: the rotation of the mode being played", async () => {
  const app = await demo(), acc = app.accountId!, loc = new Localizer(app.repo.lexicon(), "fr-FR"), now = new Date();
  const p = miniPayload(app, acc, loc, now), last = app.repo.allMatches({ accountId: acc }).at(-1)!;
  const want = app.schedules.current(now).find((s) => s.mode === last.mode) ?? app.schedules.current(now).find((s) => s.mode === "x");
  assertEquals(p.slot?.rule, want?.rule);
  assertEquals(p.slot?.stages.length, want?.stages.length);
});

Deno.test("mini: nothing played yet is not an error, and the address answers", async () => {
  const app = await demo(), PORT = 47323;
  const r = await handle(new Request(`http://127.0.0.1:${PORT}/api/mini`, { headers: { host: `127.0.0.1:${PORT}` } }), app, PORT);
  assertEquals(r.status, 200);
  app.repo.upsertAccount({ id: "nobody", name: "N", nameId: "1", level: 1 });
  const p = miniPayload(app, "nobody", new Localizer(app.repo.lexicon(), "fr-FR"));
  assertEquals([p.session, p.last, p.live], [null, null, false]);
});

Deno.test("mini: the time left, and the three sizes one after the other", () => {
  const now = Date.parse("2026-12-27T12:36:20Z");
  assertEquals(leftOf("2026-12-27T13:00:00Z", now), 24);
  assertEquals(leftOf("2026-12-27T12:36:10Z", now), 0);
  assertEquals(["line", "s", "m"].map(nextSize), ["s", "m", "line"]);
  assertEquals(nextSize("?"), "m");
});
