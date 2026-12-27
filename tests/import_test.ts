import { assertEquals } from "./_assert.ts";
import { generateFixtures } from "../app/demo/fixtures.ts";
import { gather } from "../app/import/gather.ts";
import { fromStatink, type Names } from "../app/import/statink.ts";
import { parseBattleId } from "../app/collect/match_key.ts";
import { normalizeVs } from "../app/collect/normalize.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import type { VsInfo } from "../app/collect/source.ts";

const te = new TextEncoder(), fixtures = [...generateFixtures().battles.values()] as VsInfo[];
const gz = async (s: string) => new Uint8Array(await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
/** A zip made of stored files, enough for the tests. */
function zip(files: Record<string, string>): Uint8Array<ArrayBuffer> {
  const out: number[] = [], dir: number[] = [], u16 = (n: number) => [n & 255, n >> 8], u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
  let n = 0;
  for (const [name, text] of Object.entries(files)) {
    const b = [...te.encode(text)], m = [...te.encode(name)], at = out.length, head = [...u16(20), ...u16(0), ...u16(0), ...u32(0), ...u32(0), ...u32(b.length), ...u32(b.length), ...u16(m.length), ...u16(0)];
    out.push(...u32(0x04034b50), ...head, ...m, ...b);
    dir.push(...u32(0x02014b50), ...u16(20), ...head, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(at), ...m);
    n++;
  }
  const start = out.length;
  return new Uint8Array([...out, ...dir, ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(n), ...u16(n), ...u32(dir.length), ...u32(start), ...u16(0)]);
}
const keysOf = (f: { splatnet: VsInfo[] }) => f.splatnet.map((x) => parseBattleId(x.detail.id).key).sort();
const some = fixtures.slice(0, 6), want = some.map((x) => parseBattleId(x.detail.id).key).sort();

Deno.test("SplatNet's own matches are found whatever program wrote the file", async () => {
  const d = some.map((x) => x.detail), one = (o: unknown) => gather([{ name: "a.json", bytes: te.encode(JSON.stringify(o)) }]);
  assertEquals(keysOf(await one(d.map((x) => ({ data: { vsHistoryDetail: x } })))), want, "answers one after the other");
  assertEquals(keysOf(await one({ version: 3, battles: d.map((x) => ({ result: x, query: "abc" })) })), want, "under another name");
  const s3si = await gather(some.map((x, i) => ({ name: `${i}.json`, bytes: te.encode(JSON.stringify({ type: "VS", nsoVersion: "2", exportTime: "x", data: x })) })));
  assertEquals([keysOf(s3si), s3si.splatnet[0].groupInfo], [want, some[0].groupInfo], "the set and the rank that came with it are kept");
  assertEquals(keysOf(await gather([{ name: "a.jsonl", bytes: te.encode(d.map((x) => JSON.stringify(x)).join("\n")) }])), want, "one per line");
  assertEquals(keysOf(await gather([{ name: "a.json.gz", bytes: await gz(JSON.stringify(d)) }])), want, "compressed");
  assertEquals(keysOf(await gather([{ name: "a.zip", bytes: zip(Object.fromEntries([...d.map((x, i) => [`results/${i}.json`, JSON.stringify({ data: { vsHistoryDetail: x } })]), ["readme.txt", "hello"], ["x.json", "{broken"]])) }])), want, "in a zip, with other files");
  const twice = await one([d[0], { data: { vsHistoryDetail: d[0] } }, d[1]]);
  assertEquals(twice.splatnet.length, 2, "the same match twice counts once");
});

Deno.test("what is not a match is counted, never guessed", async () => {
  const f = await gather([{ name: "holiday.json", bytes: te.encode('{"hello":[1,2,{"a":"b"}]}') }, { name: "photo.png", bytes: new Uint8Array([137, 80, 78, 71, 1, 2, 3]) }, { name: "cut.zip", bytes: new Uint8Array([80, 75, 3, 4, 1]) }]);
  assertEquals([f.splatnet.length, f.statink.length, f.unread], [0, 0, ["holiday.json", "photo.png", "cut.zip"]]);
});

const names: Names = { weapon: new Map([["52gal", btoa("Weapon-50")]]), stage: new Map([["scorchgorge", btoa("VsStage-1")]]), stageName: () => "Gorge", weaponName: () => "Calibre", kit: () => ({ subId: "s", subName: "Mur", specialId: "p", specialName: "Haut-perceur" }) };
const flat = { uuid: "11111111-2222-5333-8444-555555555555", lobby: "xmatch", rule: "area", stage: "1", weapon: "50", result: "win", knockout: "no", kill: 7, assist: 3, kill_or_assist: 10, death: 5, special: 2, inked: 1200, medals: ["#1 Splat Zone Hero"], our_team_count: 80, their_team_count: 44, x_power_before: 2104.5, start_at: 1700000000, end_at: 1700000300,
  our_team_players: [{ me: "yes", name: "Moi", number: "1234", splashtag_title: "T", weapon: "50", inked: 1200, kill: 7, assist: 3, death: 5, special: 2, crown: "no" }, { me: "no", name: "Rin", number: "#0042", weapon: "50", inked: 900, kill_or_assist: 6, assist: 1, death: 6, special: 3, crown: "yes" }],
  their_team_players: [{ me: "no", name: "Foe", number: "9", weapon: "52gal", inked: 800, disconnected: "yes" }] };

Deno.test("a stat.ink match, as it was sent: mode, rule, map, score, power, players", () => {
  const m = fromStatink(flat, "acc", names)!;
  assertEquals([m.key, m.playedAt, m.mode, m.rule, m.outcome, m.judgement, m.knockout, m.durationSec], ["20231114T221320_11111111-2222-5333-8444-555555555555", "2023-11-14T22:13:20.000Z", "x", "zones", "win", "WIN", null, 300]);
  assertEquals([atob(m.stageId), m.stageName, m.myScore, m.theirScore, m.xpBefore, m.awards], ["VsStage-1", "Gorge", 80, 44, 2104.5, [{ name: "#1 Splat Zone Hero", gold: true }]]);
  assertEquals([m.self.name, m.self.kills, m.self.assists, atob(m.self.weaponId), m.self.specialName], ["Moi", 7, 3, "Weapon-50", "Haut-perceur"]);
  assertEquals(m.players.map((p) => [p.team, p.name, p.nameId, p.kills, p.crown, p.uid]), [["mine", "Moi", "1234", 7, false, null], ["mine", "Rin", "0042", 5, true, null], ["other1", "Foe", "9", null, false, null]]);
});

Deno.test("a stat.ink match, as the site gives it back: objects with a key and names, dates written out", () => {
  const obj = (key: string, en: string, aliases: string[] = []) => ({ key, aliases, name: { en_US: en } });
  const m = fromStatink({ ...flat, lobby: obj("bankara_challenge", "Anarchy Battle (Series)"), rule: obj("nawabari", "Turf War"), stage: obj("yunohana", "Scorch Gorge"), weapon: obj("gal52", ".52 Gal"), result: "exempted_lose", knockout: null, our_team_percent: 41.2, their_team_percent: 38.05,
    rank_before: obj("s+", "S+"), rank_before_s_plus: 12, rank_exp_change: 8, start_at: { time: 1700000000, iso8601: "x" }, end_at: { time: 1700000180 }, our_team_players: flat.our_team_players.map((p) => ({ ...p, me: p.me === "yes", weapon: obj("gal52", ".52 Gal", ["50"]) })) }, "acc", names)!;
  assertEquals([m.mode, m.rule, m.outcome, atob(m.stageId), atob(m.self.weaponId), m.anarchyRank, m.anarchyPointsDelta, m.durationSec], ["anarchy_series", "turf", "excluded", "VsStage-1", "Weapon-50", "S+12", 8, 180]);
  assertEquals([m.myPaintRatio, m.theirPaintRatio, m.myScore], [0.412, 0.3805, null]);
});

Deno.test("a stat.ink match without its players, or without what makes it one", () => {
  const { our_team_players: _a, their_team_players: _b, ...alone } = flat;
  assertEquals(fromStatink(alone, "acc", names)!.players.map((p) => [p.isSelf, p.kills]), [[true, 7]]);
  assertEquals([fromStatink({ ...flat, stage: "atlantis" }, "acc", names), fromStatink({ ...flat, start_at: null }, "acc", names), fromStatink({ ...flat, lobby: "salmon" }, "acc", names)], [null, null, null]);
});

Deno.test("the whole way: chosen, counted, kept, and taken back", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false }), PORT = 47330, acc = app.accountId!;
  const ask = async (path: string, method = "GET", body?: BodyInit, type = "application/json") => {
    const r = await handle(new Request(`http://127.0.0.1:${PORT}${path}`, { method, headers: { host: `127.0.0.1:${PORT}`, "content-type": type, "x-splats": "1" }, body }), app, PORT);
    return { status: r.status, d: await r.json() };
  };
  // Two of these matches are in SPLATS already; stat.ink has one of them too, under an id of its own: nobody plays two matches at once.
  for (const x of some.slice(0, 2)) app.repo.insertMatch(normalizeVs(x, acc));
  app.importNames = () => Promise.resolve(names);
  const start = Date.parse(some[1].detail.playedTime) / 1000;
  const site = [{ ...flat, uuid: "99999999-2222-5333-8444-555555555555", start_at: start }, flat], before = app.repo.countMatches({ accountId: acc });
  const other = { ...some[5], detail: { ...some[5].detail, id: btoa(atob(some[5].detail.id).replace(/u-[a-z0-9]+/, "u-zzzzzzzzzzzzzzzzzzzz")) } };
  assertEquals((await ask("/api/import?name=mine.json", "POST", JSON.stringify([...some.slice(0, 5).map((x) => x.detail), other.detail]), "application/octet-stream")).status, 200);
  const p = (await ask("/api/import?name=statink.json", "POST", JSON.stringify(site), "application/octet-stream")).d;
  assertEquals([p.found, p.fresh, p.already, p.others, p.sources], [8, 4, 3, 1, { splatnet: 6, statink: 2 }]);
  assertEquals([p.from.slice(0, 10), p.months.reduce((a: number, m: { n: number }) => a + m.n, 0)], ["2023-11-14", 4]);
  const kept = (await ask("/api/import/keep", "POST", "{}")).d;
  assertEquals([kept.kept, app.repo.countMatches({ accountId: acc }) - before], [4, 4]);
  assertEquals([(await ask("/api/import")).d.last.n, await app.archive.has(acc, "20231114T221320_11111111-2222-5333-8444-555555555555")], [4, true]);
  // The same files again: nothing new.
  assertEquals((await ask("/api/import?name=statink.json", "POST", JSON.stringify(site), "application/octet-stream")).d.fresh, 0);
  assertEquals((await ask("/api/import/undo", "POST", "{}")).d.removed, 4);
  assertEquals([app.repo.countMatches({ accountId: acc }) - before, (await ask("/api/import")).d.last], [0, null]);
});
