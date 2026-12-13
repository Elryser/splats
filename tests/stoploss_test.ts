import { assertEquals } from "./_assert.ts";
import { buildSessions } from "../app/analyze/sessions.ts";
import { stopLossAlerts } from "../app/coach/stoploss.ts";
import { Notifier } from "../app/coach/notifier.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { memoryLogger } from "../app/log.ts";
import { row } from "./fixtures/rows.ts";

const RULES = { lossStreak: 3, lossStreakOn: true, xpDrop: 40, xpDropOn: true, formStreak: 4, formOn: false, idealOn: false };
const NOW = new Date("2026-12-03T20:30:00Z");
const losing = [
  row("2026-12-03T20:00:00Z", "loss", { xpBefore: 2050, xpAfter: 2035 }),
  row("2026-12-03T20:06:00Z", "loss", { xpBefore: 2035, xpAfter: 2020 }),
  row("2026-12-03T20:12:00Z", "loss", { xpBefore: 2020, xpAfter: 2005 }),
];

Deno.test("three losses in a row raise the streak alert", () => {
  const [s] = buildSessions(losing, 20, NOW);
  const a = stopLossAlerts(s, { ...RULES, xpDropOn: false }, "fr-FR");
  assertEquals(a.map((x) => x.key), [`stoploss:${s.id}:streak:0`]);
  assertEquals(a[0].title.includes("3"), true);
  assertEquals(a[0].sound, "loss"); // the losing streak alert carries the stop-loss sound
});

Deno.test("a second losing streak in the same session raises its own alert", () => {
  const rows = [
    ...losing,
    row("2026-12-03T20:18:00Z", "win"),
    row("2026-12-03T20:24:00Z", "loss"),
    row("2026-12-03T20:30:00Z", "loss"),
    row("2026-12-03T20:36:00Z", "loss"),
  ];
  const first = stopLossAlerts(buildSessions(rows.slice(0, 3), 20, NOW)[0], { ...RULES, xpDropOn: false }, "fr-FR");
  const second = stopLossAlerts(buildSessions(rows, 20, new Date("2026-12-03T20:40:00Z"))[0], { ...RULES, xpDropOn: false }, "fr-FR");
  assertEquals(first[0].key === second[0].key, false);
  assertEquals(second[0].key.endsWith(":streak:4"), true); // the streak starts at the 5th match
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

Deno.test("notifier hands the launcher a sound to play, even with notifications off", async () => {
  const dir = await Deno.makeTempDir();
  const n = new Notifier(dir, new Repo(openDb(":memory:")), memoryLogger());
  const read = () => [...Deno.readDirSync(`${dir}/notify`)].map((f) => JSON.parse(Deno.readTextFileSync(`${dir}/notify/${f.name}`)));
  await n.send("acc", { key: "s1", title: "T", body: "B", sound: "loss" }, true, "C:\\data\\sounds\\stoploss.wav");
  assertEquals(read(), [{ title: "T", body: "B", sound: "C:\\data\\sounds\\stoploss.wav" }]);
  for (const f of Deno.readDirSync(`${dir}/notify`)) Deno.removeSync(`${dir}/notify/${f.name}`);
  await n.send("acc", { key: "s2", title: "T", body: "B", sound: "loss" }, false, "C:\\data\\sounds\\stoploss.wav");
  assertEquals(read(), [{ sound: "C:\\data\\sounds\\stoploss.wav" }]); // the sound alone
  await n.send("acc", { key: "s3", title: "T", body: "B" }, false, null);
  assertEquals(read().length, 1); // nothing more without a sound
});

const FULL = { ...RULES, formOn: true, formStreak: 4, idealOn: true };

Deno.test("playing under your level 4 matches in a row raises the form alert, even while winning", () => {
  const winning = [0, 1, 2, 3].map((i) => row(`2026-12-03T20:${String(i * 6).padStart(2, "0")}:00Z`, "win"));
  const [s] = buildSessions(winning, 20, NOW);
  const off = { ...FULL, lossStreakOn: false, xpDropOn: false };
  assertEquals(stopLossAlerts(s, off, "fr-FR", { formLow: 3 }).length, 0);
  const a = stopLossAlerts(s, off, "fr-FR", { formLow: 4 });
  assertEquals(a.map((x) => x.key), [`stoploss:${s.id}:form`]);
  assertEquals(a[0].title.includes("4"), true);
  assertEquals(stopLossAlerts(s, { ...off, formOn: false }, "fr-FR", { formLow: 6 }).length, 0);
});

Deno.test("going past your ideal session length raises one alert, once per session", () => {
  const ms = [0, 1, 2, 3, 4].map((i) => row(`2026-12-03T20:${String(i * 6).padStart(2, "0")}:00Z`, "win"));
  const [s] = buildSessions(ms, 20, NOW);
  const off = { ...FULL, lossStreakOn: false, xpDropOn: false, formOn: false };
  assertEquals(stopLossAlerts(s, off, "en-US", { ideal: 5 }).length, 0, "5 matches: not past 5 yet");
  const [s6] = buildSessions([...ms, row("2026-12-03T20:30:00Z", "win")], 20, new Date("2026-12-03T20:40:00Z"));
  const a = stopLossAlerts(s6, off, "en-US", { ideal: 5 });
  assertEquals(a.map((x) => x.key), [`stoploss:${s6.id}:ideal`]);
  assertEquals(a[0].title.includes("5"), true);
  assertEquals(stopLossAlerts(s6, { ...off, idealOn: false }, "en-US", { ideal: 5 }).length, 0);
  assertEquals(stopLossAlerts(s6, off, "en-US", { ideal: null }).length, 0);
});

Deno.test("the form alert names what still holds, when something does", () => {
  const s = buildSessions([row("2026-12-03T20:00:00Z", "win")], 30, new Date("2026-12-03T20:10:00Z"))[0];
  const off = { ...FULL, lossStreakOn: false, xpDropOn: false, idealOn: false };
  const [a] = stopLossAlerts(s, off, "fr-FR", { formLow: 4, held: "paint" });
  assertEquals(a.body.endsWith("Ce qui tient : ton encrage."), true);
  const [b] = stopLossAlerts(s, off, "fr-FR", { formLow: 4, held: null });
  assertEquals(b.body.includes("Ce qui tient"), false);
});

Deno.test("the losing streak alert gives what a break did for you, when it helped", () => {
  const [s] = buildSessions(losing, 20, NOW);
  const plain = stopLossAlerts(s, { ...RULES, xpDropOn: false }, "fr-FR")[0].body;
  const a = stopLossAlerts(s, { ...RULES, xpDropOn: false }, "fr-FR", { pause: { direct: 0.41, pause: 0.54, nDirect: 38, nPause: 21 } })[0];
  assertEquals(a.body.startsWith(plain), true);
  assertEquals(a.body.includes("54") && a.body.includes("41"), true);
});
