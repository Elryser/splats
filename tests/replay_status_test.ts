import { assertEquals } from "./_assert.ts";
import { replayStatus } from "../app/analyze/replay_status.ts";

const P = [{ version: "12.0.0", date: "2026-11-17" }];
const match = { playedAt: "2026-12-01T20:00:00Z", replayAt: "2026-12-02T10:00:00Z" };

Deno.test("a replay code lasts 30 days on the servers from its upload", () => {
  assertEquals(replayStatus(match, P, new Date("2026-12-10T00:00:00Z")), { state: "ok", until: "2027-01-01T10:00:00.000Z", update: null });
  assertEquals(replayStatus(match, P, new Date("2027-01-02T00:00:00Z")).state, "expired");
});

Deno.test("a game update ends every replay played before it; a fix release (x.y.1) does not", () => {
  const fix = [...P, { version: "12.0.1", date: "2026-12-05" }];
  assertEquals(replayStatus(match, fix, new Date("2026-12-10T00:00:00Z")).state, "ok");
  const next = [...fix, { version: "12.1.0", date: "2026-12-15" }];
  assertEquals(replayStatus(match, next, new Date("2026-12-20T00:00:00Z")), { state: "update", until: "2026-12-15T00:00:00.000Z", update: "12.1.0" });
  // Still before the update day: valid until it, and the update is named.
  assertEquals(replayStatus(match, next, new Date("2026-12-10T00:00:00Z")), { state: "ok", until: "2026-12-15T00:00:00.000Z", update: "12.1.0" });
});

Deno.test("upload time unknown (codes stored before 1.3.7): the match time, the earliest it could be", () => {
  assertEquals(replayStatus({ playedAt: "2026-12-01T20:00:00Z", replayAt: null }, P, new Date("2026-12-10T00:00:00Z")).until, "2026-12-31T20:00:00.000Z");
});
