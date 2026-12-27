import { assertEquals } from "./_assert.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import { buildHeatmap } from "../app/analyze/heatmap.ts";
import { buildMatchups } from "../app/analyze/matchups.ts";
import { behind } from "../app/analyze/behind.ts";
// deno-lint-ignore no-explicit-any
const { trustOf, whyQuery, PUBLIC } = await import("../app/ui/js/why_rules.js") as any;

const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
await app.sync!.runOnce();
const acc = app.accountId!, repo = app.repo;

Deno.test("why: the matches behind a map and mode are the ones its win % counts", () => {
  const heat = buildHeatmap(repo, { accountId: acc, modes: ["x"] });
  let seen = 0;
  for (const row of heat.rows) {
    for (const c of row.cells.filter((c) => c.wr.n)) {
      const b = behind(repo, { accountId: acc, modes: ["x"], rules: [c.rule], stageId: row.stageId });
      assertEquals([b.wins, b.losses, b.rate], [c.wr.wins, c.wr.losses, c.wr.rate]);
      assertEquals(b.results.filter((r) => r.outcome === "win").length, c.wr.wins);
      seen++;
    }
  }
  assertEquals(seen > 10, true);
});

Deno.test("why: against a weapon, with a weapon", () => {
  const f = { accountId: acc, modes: ["anarchy_open" as const, "anarchy_series" as const] }, m = buildMatchups(repo.teamRows(f));
  for (const e of m.enemies.slice(0, 5)) assertEquals([behind(repo, { ...f, enemyWeaponId: e.weaponId }).wins, behind(repo, { ...f, enemyWeaponId: e.weaponId }).n], [e.wr.wins, e.wr.n]);
  for (const e of m.allies.slice(0, 5)) assertEquals([behind(repo, { ...f, allyWeaponId: e.weaponId }).wins, behind(repo, { ...f, allyWeaponId: e.weaponId }).n], [e.wr.wins, e.wr.n]);
  // The rows kept in memory never mix with those of another filter.
  const all = repo.teamRows(f).length;
  repo.teamRows({ ...f, enemyWeaponId: m.enemies[0].weaponId });
  assertEquals(repo.teamRows(f).length, all);
});

Deno.test("why: a rotation's map counts every mode but private battles", () => {
  for (const [k, r] of [...repo.stageRuleRecords(acc)].slice(0, 12)) {
    const [stageId, rule] = k.split("|"), b = behind(repo, { accountId: acc, modes: PUBLIC, rules: [rule as "zones"], stageId });
    assertEquals([b.wins, b.losses], [r.w, r.l]);
  }
});

Deno.test("why: the page asks, the latest results come oldest first, the matches without a result are told apart", async () => {
  const PORT = 47324, r = await handle(new Request(`http://127.0.0.1:${PORT}/api/why?group=all`, { headers: { host: `127.0.0.1:${PORT}` } }), app, PORT), b = await r.json();
  const rows = repo.allMatches({ accountId: acc });
  assertEquals([b.n, b.excluded], [rows.filter((m) => m.outcome !== "excluded").length, rows.filter((m) => m.outcome === "excluded").length]);
  assertEquals(b.results.at(-1).key, rows.at(-1)!.key);
  assertEquals(b.results.length <= 60, true);
  assertEquals(b.lo < b.rate && b.rate < b.hi, true);
});

Deno.test("why: how much a number can be trusted, and how far it is from it", () => {
  assertEquals([trustOf(0), trustOf(4), trustOf(9)], [{ key: "none", need: 30 }, { key: "few", need: 26 }, { key: "few", need: 21 }]);
  assertEquals([trustOf(10), trustOf(29)], [{ key: "weak", need: 20 }, { key: "weak", need: 1 }]);
  assertEquals([trustOf(30), trustOf(300)], [{ key: "solid", need: 0 }, { key: "solid", need: 0 }]);
  assertEquals(whyQuery("group=x&season=2026-chill", { rule: "zones", stage: "V 1", enemy: null }), "group=x&season=2026-chill&rules=zones&stage=V%201");
  assertEquals(whyQuery("", { modes: ["x", "turf"] }), "modes=x%2Cturf");
  assertEquals(whyQuery("group=x&rules=zones", { rule: "tower" }), "group=x&rules=tower", "a cell's own mode wins over the page's");
});
