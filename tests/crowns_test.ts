import { assertEquals } from "./_assert.ts";
import { buildCrownIndex, crownKey, crownStats, findCrown } from "../app/analyze/crowns.ts";
import type { TeamRow } from "../app/analyze/performance.ts";
import { normalizeVs } from "../app/collect/normalize.ts";
import type { VsInfo } from "../app/collect/source.ts";
import { openDb } from "../app/db/db.ts";
import { Repo } from "../app/db/repo.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";

const CHILL = { id: "chill-p", name: "Chill Season 2026", start: "2026-12-01T00:00:00Z", end: "2027-03-01T00:00:00Z" };
const DRIZZLE = { id: "drizzle-p", name: "Drizzle Season 2026", start: "2026-09-01T00:00:00Z", end: "2026-12-01T00:00:00Z" };
const now = new Date("2026-12-13T00:00:00Z");
const entry = (rank: number, name: string, nameId: string | null, power = 3000 - rank) => ({ rank, power, name, nameId });

const pacificNow = buildCrownIndex({ ...CHILL, region: "PACIFIC" }, [
  { rule: "tower", entries: [entry(120, "Vex", "7310"), entry(1, "Top", "1111")] },
  { rule: "zones", entries: [entry(37, "Vex", "7310")] },
], now);
const pacificBefore = buildCrownIndex({ ...DRIZZLE, region: "PACIFIC" }, [
  { rule: "zones", entries: [entry(52, "Vex", "7310"), entry(8, "Old", "2222")] },
], now);
const atlanticNow = buildCrownIndex({ ...CHILL, id: "chill-a", region: "ATLANTIC" }, [
  { rule: "rainmaker", entries: [entry(340, "Juno", "2048")] },
], now);
const all = [pacificNow, pacificBefore, atlanticNow];

Deno.test("crown index: a past season is final, the current one is not", () => {
  assertEquals(pacificNow.final, false);
  assertEquals(pacificBefore.final, true);
  assertEquals(pacificNow.players[crownKey("Vex", "7310")].length, 2);
});

Deno.test("a crowned player is found in the top 500 of the match's season, best rank first, with the division", () => {
  assertEquals(findCrown(all, "Vex", "7310", "2026-12-10T20:00:00Z"), {
    region: "PACIFIC", seasonId: "chill-p", seasonName: "Chill Season 2026", previous: false,
    ranks: [{ rule: "zones", rank: 37, power: 2963 }, { rule: "tower", rank: 120, power: 2880 }],
  });
  assertEquals(findCrown(all, "Juno", "2048", "2026-12-10T20:00:00Z")?.region, "ATLANTIC");
});

Deno.test("a match of a past season looks in that season's final top 500", () => {
  const r = findCrown(all, "Vex", "7310", "2026-11-10T20:00:00Z");
  assertEquals([r?.seasonId, r?.previous, r?.ranks[0].rank], ["drizzle-p", false, 52]);
});

Deno.test("not in this season's top 500: the previous season's, marked as such", () => {
  const r = findCrown(all, "Old", "2222", "2026-12-10T20:00:00Z");
  assertEquals([r?.seasonId, r?.previous, r?.ranks[0].rank], ["drizzle-p", true, 8]);
});

Deno.test("another tag, or nobody's list: no division", () => {
  assertEquals(findCrown(all, "Vex", "7311", "2026-12-10T20:00:00Z"), null);
  assertEquals(findCrown(all, "Nobody", "1", "2026-12-10T20:00:00Z"), null);
  assertEquals(findCrown([], "Vex", "7310", "2026-12-10T20:00:00Z"), null);
});

function row(key: string, outcome: TeamRow["outcome"], team: TeamRow["team"], crown: boolean, name: string, isSelf = false): TeamRow {
  return {
    key, outcome, rule: "zones", mode: "x", durationSec: 300, playedAt: `2026-12-1${key}T20:00:00Z`, team, isSelf, uid: `u-${name}`,
    name, nameId: "1", weaponId: "w", weaponName: "W", specialId: null, specialName: null, kills: 1, assists: 1, deaths: 1,
    specials: 1, paint: 900, crown,
  };
}

Deno.test("win % by crowned opponents and crowned teammates; your own crown does not count", () => {
  const rows = [
    row("1", "win", "mine", false, "Me", true), row("1", "win", "other1", true, "Vex"),
    row("2", "loss", "mine", false, "Me", true), row("2", "loss", "mine", true, "Ally"), row("2", "loss", "other1", true, "Vex"),
    row("2", "loss", "other1", true, "Juno"),
    row("3", "win", "mine", true, "Me", true), row("3", "win", "other1", false, "Bob"),
    row("4", "excluded", "mine", false, "Me", true), row("4", "excluded", "other1", true, "Vex"),
  ];
  const s = crownStats(rows);
  assertEquals(s.matches, 3);
  assertEquals(s.withCrowns, 2);
  assertEquals(s.against.map((b) => [b.id, b.wins, b.losses]), [["0", 1, 0], ["1", 1, 0], ["2+", 0, 1]]);
  assertEquals(s.with.map((b) => [b.id, b.wins, b.losses]), [["0", 2, 0], ["1+", 0, 1]]);
  assertEquals(s.players.map((p) => [p.name, p.n, p.against.wins, p.against.losses, p.with.n]), [
    ["Vex", 2, 1, 1, 0], ["Ally", 1, 0, 0, 1], ["Juno", 1, 0, 1, 0],
  ]);
  assertEquals(s.players[0].id, "u-Vex");
  assertEquals(s.players[0].last, "2026-12-12T20:00:00Z");
});

const sample = JSON.parse(await Deno.readTextFile(new URL("./fixtures/real_sample.json", import.meta.url))) as VsInfo;

Deno.test("the crown SplatNet gives each player is kept, stored and read back", () => {
  assertEquals(normalizeVs(sample, "acc").players.map((p) => p.crown), Array(8).fill(false));
  const raw = structuredClone(sample);
  raw.detail.otherTeams[0].players[1].crown = true;
  const m = normalizeVs(raw, "acc");
  const repo = new Repo(openDb(":memory:"));
  repo.upsertAccount({ id: "acc", name: "Acc", nameId: "0000" });
  repo.insertMatch(m);
  const back = repo.getMatch("acc", m.key)!;
  assertEquals(back.players.filter((p) => p.crown).map((p) => p.name), [raw.detail.otherTeams[0].players[1].name]);
  assertEquals(repo.teamRows({ accountId: "acc" }).filter((r) => r.crown).length, 1);
  assertEquals(repo.crownedPlayers("acc").map((c) => [c.name, c.matchKey]), [[raw.detail.otherTeams[0].players[1].name, m.key]]);
});

Deno.test("demo: the division and rank of crowned players, on the match and in the analysis", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  const id = app.accountId!;
  const crowned = app.repo.crownedPlayers(id);
  assertEquals(crowned.length > 0, true);
  await app.ensureCrowns();
  const oboro = crowned.filter((c) => c.name === "Oboro").at(-1)!;
  const req = (p: string) => new Request(`http://127.0.0.1:47391${p}`, { headers: { host: "127.0.0.1:47391" } });
  const m = await (await handle(req(`/api/matches/${oboro.matchKey}`), app, 47391)).json();
  const p = m.players.find((x: { name: string }) => x.name === "Oboro");
  assertEquals(p.crown, true);
  assertEquals(p.crownInfo.region, "PACIFIC");
  assertEquals(p.crownInfo.ranks[0].rule, "zones");
  // Crowned in the game but in no top 500 SPLATS can read (a changed name): the crown alone.
  const hibiki = crowned.find((c) => c.name === "Hibiki")!;
  const k = (await (await handle(req(`/api/matches/${hibiki.matchKey}`), app, 47391)).json()).players.find((x: { name: string }) => x.name === "Hibiki");
  assertEquals([k.crown, k.crownInfo], [true, null]);
  const a = await (await handle(req("/api/analysis?group=x"), app, 47391)).json();
  assertEquals(a.crowns.players.some((x: { name: string; info: { region: string } | null }) => x.name === "Oboro" && x.info?.region === "PACIFIC"), true);
  const pl = await (await handle(req(`/api/players/${encodeURIComponent(p.uid)}`), app, 47391)).json();
  assertEquals(pl.crown.info.region, "PACIFIC");
});
