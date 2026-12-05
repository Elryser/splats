import { assertEquals } from "./_assert.ts";
import { buildSessions } from "../app/analyze/sessions.ts";
import { stopLossAlerts } from "../app/coach/stoploss.ts";
import { Notifier } from "../app/coach/notifier.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { memoryLogger } from "../app/log.ts";
import { row } from "./fixtures/rows.ts";

const RULES = { lossStreak: 3, lossStreakOn: true, xpDrop: 40, xpDropOn: true };
const NOW = new Date("2026-12-03T20:30:00Z");
const losing = [
  row("2026-12-03T20:00:00Z", "loss", { xpBefore: 2050, xpAfter: 2035 }),
  row("2026-12-03T20:06:00Z", "loss", { xpBefore: 2035, xpAfter: 2020 }),
  row("2026-12-03T20:12:00Z", "loss", { xpBefore: 2020, xpAfter: 2005 }),
];

Deno.test("three losses in a row raise the streak alert", () => {
  const [s] = buildSessions(losing, 20, NOW);
  const a = stopLossAlerts(s, { ...RULES, xpDropOn: false }, "fr-FR");
  assertEquals(a.map((x) => x.key), [`stoploss:${s.id}:streak`]);
  assertEquals(a[0].title.includes("3"), true);
});

Deno.test("losing 40 xp on a rule raises the xp alert", () => {
  const [s] = buildSessions(losing, 20, NOW);
  const a = stopLossAlerts(s, { ...RULES, lossStreakOn: false }, "en-US");
  assertEquals(a.map((x) => x.key), [`stoploss:${s.id}:xp:zones`]);
  assertEquals(a[0].title.includes("45"), true);
  assertEquals(a[0].title.includes("Splat Zones"), true);
});

Deno.test("no stop-loss for a finished session", () => {
  const [s] = buildSessions(losing, 20, new Date("2026-12-03T23:00:00Z"));
  assertEquals(stopLossAlerts(s, RULES, "fr-FR"), []);
});

Deno.test("stop-loss is sent once per session and rule", async () => {
  const dir = await Deno.makeTempDir();
  const repo = new Repo(openDb(":memory:"));
  const n = new Notifier(dir, repo, memoryLogger());
  const alert = { key: "stoploss:x:streak", title: "T", body: "B" };
  assertEquals(await n.send("acc", alert, true), true);
  assertEquals(await n.send("acc", alert, true), false);
  assertEquals([...Deno.readDirSync(`${dir}/notify`)].length, 1);
  assertEquals(repo.recentAlerts("acc", 5).map((a) => a.title), ["T"]);
});

Deno.test("notifier writes a file the launcher can read", async () => {
  const dir = await Deno.makeTempDir();
  const n = new Notifier(dir, new Repo(openDb(":memory:")), memoryLogger());
  await n.send("acc", { key: "k", title: "Stop-loss : 3 défaites", body: "Pause ?\n\"ok\"" }, true);
  const [f] = [...Deno.readDirSync(`${dir}/notify`)];
  assertEquals(f.name.endsWith(".json"), true);
  assertEquals(JSON.parse(Deno.readTextFileSync(`${dir}/notify/${f.name}`)), { title: "Stop-loss : 3 défaites", body: "Pause ?\n\"ok\"" });
  await n.send("acc", { key: "k2", title: "x", body: "y" }, false);
  assertEquals([...Deno.readDirSync(`${dir}/notify`)].length, 1);
});
