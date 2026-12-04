import { assertEquals } from "./_assert.ts";
import { buildSessions } from "../app/analyze/sessions.ts";
import type { MatchRow } from "../app/types.ts";
import { createApp } from "../app/app.ts";

let n = 0;
export function row(at: string, outcome: "win" | "loss", extra: Partial<MatchRow> = {}): MatchRow {
  const ts = at.replace(/[-:]/g, "").slice(0, 15);
  return {
    key: `${ts}_${String(n++).padStart(4, "0")}`, playedAt: at, mode: "x", rule: "zones", stageId: "S1", stageName: "Stage",
    outcome, judgement: outcome === "win" ? "WIN" : "LOSE", knockout: null, durationSec: 300, myScore: 60, theirScore: 40,
    weaponId: "W", weaponName: "Weapon", kills: 5, assists: 2, deaths: 4, specials: 2, paint: 1000, xpBefore: null,
    xpAfter: null, anarchyRank: null, replayCode: null, mmr: null, ...extra,
  };
}

const rows = [
  row("2026-12-03T20:00:00Z", "win", { xpBefore: 2000, xpAfter: 2010 }),
  row("2026-12-03T20:06:00Z", "loss", { xpBefore: 2010, xpAfter: 1998 }),
  row("2026-12-03T20:12:00Z", "loss", { rule: "tower", xpBefore: 2100, xpAfter: 2090 }),
  row("2026-12-03T21:30:00Z", "win"),
  row("2026-12-03T21:36:00Z", "win"),
];

Deno.test("sessions split on a gap longer than the setting", () => {
  const s = buildSessions(rows, 20, new Date("2026-12-04T08:00:00Z"));
  assertEquals(s.map((x) => x.keys.length), [2, 3]);
  assertEquals(s[1].id, "20261203T200000");
  assertEquals(buildSessions(rows, 90, new Date("2026-12-04T08:00:00Z")).length, 1);
});

Deno.test("a session counts wins, losses, streak and xp per rule", () => {
  const [, first] = buildSessions(rows, 20, new Date("2026-12-04T08:00:00Z"));
  assertEquals([first.wins, first.losses, first.streak], [1, 2, -2]);
  assertEquals(first.xp, { zones: -2, tower: -10 });
  assertEquals(first.minutes, 17);
  assertEquals(first.end, "2026-12-03T20:17:00.000Z");
});

Deno.test("the newest session is current until the gap has passed", () => {
  assertEquals(buildSessions(rows, 20, new Date("2026-12-03T21:50:00Z"))[0].current, true);
  assertEquals(buildSessions(rows, 20, new Date("2026-12-03T22:02:00Z"))[0].current, false);
  assertEquals(buildSessions(rows, 20, new Date("2026-12-03T21:50:00Z"))[1].current, false);
});

Deno.test("settings keep stop-loss values within bounds", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  assertEquals(app.settings().sessionGapMin, 20);
  assertEquals(app.settings().stopLoss, { lossStreak: 3, lossStreakOn: true, xpDrop: 40, xpDropOn: true });
  const s = await app.saveSettings({
    sessionGapMin: 500, stopLoss: { lossStreak: 0, lossStreakOn: false, xpDrop: 9999, xpDropOn: true },
    notify: false, rotationAlerts: ["x:zones", "bogus", "anarchy_series:tower"],
  });
  assertEquals(s.sessionGapMin, 60);
  assertEquals(s.stopLoss, { lossStreak: 2, lossStreakOn: false, xpDrop: 300, xpDropOn: true });
  assertEquals([s.notify, s.rotationAlerts], [false, ["x:zones", "anarchy_series:tower"]]);
  assertEquals(app.settings().rotationAlerts, ["x:zones", "anarchy_series:tower"]);
  app.close();
});
