import { assertEquals } from "./_assert.ts";
import { buildCrownIndex, crownKey, crownStats, findCrown, pastCrown } from "../app/analyze/crowns.ts";
import type { TeamRow } from "../app/analyze/performance.ts";
import { parseXRankingChunk, withOlderSeasons } from "../app/collect/records.ts";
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

// 1.3.16: a player the game showed without a crown, but in the top 500 SPLATS read: only the match's own season counts
// (last season's list says nothing about this one).
Deno.test("without the game's crown: only the match's own season", () => {
  assertEquals(findCrown(all, "Vex", "7310", "2026-12-10T20:00:00Z", { ownSeason: true })?.ranks[0].rank, 37);
  assertEquals(findCrown(all, "Old", "2222", "2026-12-10T20:00:00Z", { ownSeason: true }), null);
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

// 1.3.16: a player in the top 500 SPLATS read (here #8 of the user's division) shows it on the match and on their
// page even when SplatNet gave them no crown in that match.
Deno.test("in the top 500 without the game's crown: the rank shows on the match and the player page", async () => {
  const dataDir = await Deno.makeTempDir();
  const first = await createApp({ dataDir, demo: true, startTimers: false });
  await first.sync!.runOnce();
  const req = (p: string) => new Request(`http://127.0.0.1:47391${p}`, { headers: { host: "127.0.0.1:47391" } });
  const kaito = (await (await handle(req("/api/players?q=Kaito"), first, 47391)).json())[0];
  // The list as SPLATS keeps it after reading the division's top 500 (opened again, as after a restart).
  const season = { id: "now-a", name: "Season now", start: "2020-01-01T00:00:00Z", end: "2099-01-01T00:00:00Z", region: "ATLANTIC" as const };
  first.repo.setMeta("crowns:ATLANTIC:now-a", JSON.stringify(buildCrownIndex(season, [{ rule: "zones", entries: [entry(8, "Kaito", kaito.nameId)] }], new Date())));
  first.close();
  const app = await createApp({ dataDir, demo: true, startTimers: false });
  const pl = await (await handle(req(`/api/players/${encodeURIComponent(kaito.id)}`), app, 47391)).json();
  assertEquals([pl.crown?.at, pl.crown?.info?.region, pl.crown?.info?.ranks[0].rank], [null, "ATLANTIC", 8]);
  const m = await (await handle(req(`/api/matches/${pl.matches[0].key}`), app, 47391)).json();
  const k = m.players.find((x: { name: string }) => x.name === "Kaito");
  assertEquals([k.crown, k.crownInfo?.region, k.crownInfo?.ranks[0].rank], [false, "ATLANTIC", 8]);
  app.close();
});

// 1.9.9: the seasons before, by the player's own id.
Deno.test("former top 500: every season before the match's, without a rank, both divisions counted once", () => {
  const S = (n: string, start: string, end: string) => ({ id: n, name: n, start, end });
  const list = (s: ReturnType<typeof S>, region: "PACIFIC" | "ATLANTIC", rank: number, name: string, uid: string | null) =>
    buildCrownIndex({ ...s, region }, [{ rule: "zones" as const, entries: [{ ...entry(rank, name, "1"), uid }] }], now);
  const spring = S("Fresh Season 2025", "2025-03-01T00:00:00Z", "2025-06-01T00:00:00Z"), fall = S("Drizzle Season 2026", "2026-09-01T00:00:00Z", "2026-12-01T00:00:00Z");
  const lists = [list(spring, "PACIFIC", 7, "Before", "u1"), list(spring, "ATLANTIC", 300, "Before", "u1"), list(fall, "PACIFIC", 200, "Then", "u1"), pacificNow];
  const at = "2026-12-10T20:00:00Z";
  assertEquals(pastCrown(lists, "Now", "9", at, "u1"), { region: "PACIFIC", seasons: 2, tens: 1, seasonName: "Fresh Season 2025", start: spring.start });
  assertEquals(pastCrown(lists, "Now", "9", at, "u2"), null, "someone else");
  assertEquals(pastCrown(lists, "Then", "1", at, null)?.seasons, 1, "no id: by name");
  assertEquals(pastCrown(lists, "Now", "9", "2026-10-01T00:00:00Z", "u1")?.seasons, 1, "the season of the match is not a past one");
  assertEquals(findCrown(lists, "Now", "9", "2026-10-01T00:00:00Z", { ownSeason: true, uid: "u1" })?.ranks[0].rank, 200);
});

Deno.test("the player's id is read from the ranking; the seasons SplatNet no longer lists are found down to the first", () => {
  const node = { id: btoa("XRankingHolder-a:18:ar:u-abcdefghij0123456789"), rank: 3, xPower: 3000, name: "Vex", nameId: "1" };
  assertEquals(parseXRankingChunk({ node: { xRankingAr: { nodes: [node, { ...node, id: undefined, rank: 4 }] } } }, "zones").entries.map((e) => e.uid), ["abcdefghij0123456789", null]);
  const one = (n: number, start: string, end: string, current = false) => ({ id: btoa(`XRankingSeason-p:${n}`), name: "x", start, end, updated: null, current });
  const all = withOlderSeasons([one(18, "2026-12-01T00:00:00Z", "2027-03-01T00:00:00Z", true), one(17, "2026-09-01T00:00:00Z", "2026-12-01T00:00:00Z")]);
  assertEquals([all.length, atob(all[2].id), all[2].name, all[2].start, all[2].end], [17, "XRankingSeason-p:16", "Sizzle Season 2026", "2026-06-01T00:00:00Z", "2026-09-01T00:00:00Z"]);
  assertEquals([atob(all[16].id), all[16].name, all[16].start], ["XRankingSeason-p:2", "Chill Season 2022", "2022-12-01T00:00:00Z"]);
  assertEquals(withOlderSeasons([]), []);
});

Deno.test("demo: a former top 10 under another name shows on the match and on their page, without a rank", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false });
  await app.sync!.runOnce();
  while (await app.readPastCrowns(0)) { /* all the seasons */ }
  assertEquals(await app.readPastCrowns(0), false, "each is read once");
  const get = async (p: string) => await (await handle(new Request(`http://127.0.0.1:47391${p}`, { headers: { host: "127.0.0.1:47391" } }), app, 47391)).json();
  const pl = await get("/api/players/crownren0000000000a5");
  assertEquals([pl.crown.info, pl.crown.past.tens, pl.crown.past.seasons, "rank" in pl.crown.past], [null, 2, 3, false]);
  const m = await get(`/api/matches/${pl.matches[0].key}`), p = m.players.find((x: { name: string }) => x.name === "Ren");
  assertEquals([p.crown, p.crownInfo, p.crownPast.tens], [false, null, 2]);
  app.close();
});
