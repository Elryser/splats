import { assertEquals } from "./_assert.ts";
import { findTeams, teamTag } from "../app/team/eras.ts";
import { buildSets, matchOwners } from "../app/team/sets.ts";
import { proposals } from "../app/team/era_api.ts";
import { createApp } from "../app/app.ts";
import { handle } from "../app/server/server.ts";
import type { TeamRow } from "../app/analyze/performance.ts";

const DAY = 86400_000, T0 = Date.UTC(2026, 2, 1, 20);
let foe = 0;
/** A set of `maps` matches on day `d`, me with `allies`; `as` writes everyone's name (a tag, or none). */
const scrim = (d: number, allies: string[], o: { as?: (n: string) => string; maps?: number; won?: number; hour?: number } = {}): TeamRow[] => {
  const as = o.as ?? ((n: string) => n), maps = o.maps ?? 5, won = o.won ?? 3, f = foe++;
  return Array.from({ length: maps }, (_, i) => {
    const at = new Date(T0 + d * DAY + (o.hour ?? 0) * 3600_000 + i * 420_000).toISOString();
    const base = { key: `${at}_${f}`, playedAt: at, outcome: i < won ? "win" : "loss", rule: "zones", mode: "private", durationSec: 300, weaponId: "W", weaponName: "W", specialId: null, specialName: null, kills: 5, assists: 1, deaths: 4, specials: 2, paint: 900, crown: false, nameId: "1000" };
    return [
      { ...base, team: "mine", isSelf: true, uid: "me", name: as("Moi") },
      ...allies.map((a) => ({ ...base, team: "mine", isSelf: false, uid: a, name: as(a) })),
      ...[0, 1, 2, 3].map((k) => ({ ...base, team: "other1", isSelf: false, uid: `foe${f}-${k}`, name: `foe${k}` })),
    ] as TeamRow[];
  }).flat();
};
const find = (rows: TeamRow[]) => findTeams(buildSets(rows));
const days = (from: number, n: number, every = 3) => Array.from({ length: n }, (_, i) => from + i * every);
const ids = (l: { id: string }[]) => l.map((p) => p.id).sort();

Deno.test("the tag of a team in its players' names", () => {
  assertEquals(teamTag(["BH Rin", "BH Tao", "BH|Zef", "Luz"]), "BH");
  assertEquals(teamTag(["Rin★NXT", "Tao★NXT", "nxt Zef", "Moi"]), "NXT");
  assertEquals(teamTag(["CMRin", "CMTao", "CMZef", "Moi"]), "CM", "stuck to the name: three players at least");
  assertEquals(teamTag(["Sam", "Samy", "Rin", "Tao"]), null, "two first names that start alike are not a team");
  assertEquals(teamTag(["Rin", "Tao", "Zef", "Moi"]), null);
  assertEquals(teamTag(["ＢＨ・りん", "ＢＨ・たお", "BH・ぜふ", "もい"]), "BH", "wide letters read as the others");
  assertEquals(teamTag(["the Rin", "the Tao", "Zef", "Moi"]), null, "a small word is not a tag");
});

Deno.test("a steady team is one page; an evening with others in the middle does not cut it", () => {
  const t = find([...days(0, 8).flatMap((d) => scrim(d, ["Rin", "Tao", "Zef"])), ...scrim(10, ["X1", "X2", "X3"]), ...scrim(13, ["Rin", "Tao", "X9"])]);
  assertEquals([t.length, t[0].eras.length, ids(t[0].eras[0].players), t[0].eras[0].sets.length], [1, 1, ["Rin", "Tao", "Zef"], 9]);
  assertEquals(t[0].eras[0].why, null);
});

Deno.test("the same players under a new tag: a new start, on the day of the change", () => {
  const t = find([...days(0, 8).flatMap((d) => scrim(d, ["Rin", "Tao", "Zef"], { as: (n) => `BH ${n}` })), ...days(30, 4).flatMap((d) => scrim(d, ["Rin", "Tao", "Zef"], { as: (n) => `NXT ${n}` }))]);
  assertEquals(t.length, 1);
  const [a, b] = t[0].eras;
  assertEquals([t[0].eras.length, a.tag, a.sets.length, b.tag, b.sets.length, b.from.slice(0, 10)], [2, "BH", 8, "NXT", 4, "2026-03-31"]);
  assertEquals([b.why!.tag, b.why!.came, b.why!.gone], [["BH", "NXT"], [], []]);
});

Deno.test("two arrivals after a long break are a new start; one arrival, or a break alone, is not", () => {
  const old = days(0, 8).flatMap((d) => scrim(d, ["Rin", "Tao", "Zef"]));
  const two = find([...old, ...days(50, 4).flatMap((d) => scrim(d, ["Rin", "Luz", "Pim"]))]);
  assertEquals([two.length, two[0].eras.length, ids(two[0].eras[1].why!.came), ids(two[0].eras[1].why!.gone), two[0].eras[1].why!.gapDays], [1, 2, ["Luz", "Pim"], ["Tao", "Zef"], 29]);
  assertEquals(find([...old, ...days(24, 4).flatMap((d) => scrim(d, ["Rin", "Luz", "Pim"]))])[0].eras.length, 2, "half of the team replaced at once, even without a break");
  assertEquals(find([...old, ...days(24, 4).flatMap((d) => scrim(d, ["Rin", "Tao", "Luz"]))])[0].eras.length, 1, "one player for another");
  assertEquals(find([...old, ...days(80, 4).flatMap((d) => scrim(d, ["Rin", "Tao", "Zef"]))])[0].eras.length, 1, "back after two months");
  assertEquals(find([...old, ...scrim(50, ["Rin", "Luz", "Pim"])])[0].eras.length, 1, "one evening is not a new team");
});

Deno.test("players replaced one by one: the same team all along", () => {
  const t = find([...days(0, 6).flatMap((d) => scrim(d, ["A", "B", "C"])), ...days(20, 6).flatMap((d) => scrim(d, ["B", "C", "D"])), ...days(40, 6).flatMap((d) => scrim(d, ["C", "D", "E"])), ...days(60, 6).flatMap((d) => scrim(d, ["D", "E", "F"]))]);
  assertEquals([t.length, t[0].eras.length], [1, 1]);
});

Deno.test("two rosters side by side are two teams; the same tag with new players is the same team, started again", () => {
  const t = find([...days(0, 6, 4).flatMap((d) => scrim(d, ["Rin", "Tao", "Zef"], { as: (n) => `BH ${n}` })), ...days(1, 6, 4).flatMap((d) => scrim(d, ["Luz", "Pim", "Ondo"], { as: (n) => `Kr ${n}` }))]);
  assertEquals(t.map((x) => [x.eras.length, x.eras[0].tag]).sort(), [[1, "BH"], [1, "Kr"]]);
  const s = find([...days(0, 6).flatMap((d) => scrim(d, ["Rin", "Tao", "Zef"], { as: (n) => `BH ${n}` })), ...days(40, 5).flatMap((d) => scrim(d, ["Luz", "Pim", "Ondo"], { as: (n) => `BH ${n}` }))]);
  assertEquals([s.length, s[0].eras.length, s[0].eras[1].why!.came.length, s[0].eras[1].why!.tag], [1, 2, 3, null]);
});

const spanless = (id: number, name: string, members: string[], more: { since?: string; until?: string } = {}) => ({ id, name, event: null, createdAt: "2026-01-01T00:00:00Z", members: members.map((m) => ({ id: m, name: m, nameId: null, sub: false })), ...more });

Deno.test("what is proposed: a team found, a new start for one of mine, one arrival; nothing that was refused", () => {
  const bh = (n: string) => `BH ${n}`, nx = (n: string) => `NXT ${n}`;
  const rows = [...days(0, 8).flatMap((d) => scrim(d, ["Rin", "Tao", "Zef"], { as: bh })), ...days(30, 4).flatMap((d) => scrim(d, ["Rin", "Tao", "Zef"], { as: nx }))];
  const ask = (teams: ReturnType<typeof spanless>[], no: string[] = [], r = rows) => proposals(findTeams(buildSets(r)), r, teams, new Set(no)).map((p) => [p.kind, "teamId" in p ? p.teamId : null, p.name]);
  assertEquals(ask([]), [["found", null, "NXT"], ["found", null, "BH"]], "no team made: both, the last first");
  assertEquals(ask([spanless(1, "BlackHole", ["Rin", "Tao", "Zef"])]), [["start", 1, "NXT"]], "the past belongs to the team already");
  const start = proposals(findTeams(buildSets(rows)), rows, [spanless(1, "BlackHole", ["Rin", "Tao", "Zef"])], new Set())[0];
  assertEquals(ask([spanless(1, "BlackHole", ["Rin", "Tao", "Zef"])], [start.id]), []);
  // Once started again: the old page stops where the new one begins.
  const cut = start.era.from;
  assertEquals(ask([spanless(1, "BlackHole", ["Rin", "Tao", "Zef"], { until: cut }), spanless(2, "Next", ["Rin", "Tao", "Zef"], { since: cut })]), []);
  // One arrival, one departure: the roster only.
  const swap = [...days(0, 8).flatMap((d) => scrim(d, ["Rin", "Tao", "Zef"])), ...days(26, 5).flatMap((d) => scrim(d, ["Rin", "Tao", "Luz"]))];
  const p = proposals(findTeams(buildSets(swap)), swap, [spanless(1, "BlackHole", ["Rin", "Tao", "Zef"])], new Set());
  assertEquals(p.map((x) => x.kind === "roster" ? [x.teamId, ids(x.came), ids(x.gone)] : x.kind), [[1, ["Luz"], ["Zef"]]]);
});

Deno.test("a team owns its matches between its start and its end only", () => {
  const rows = [...scrim(0, ["Rin", "Tao", "Zef"], { maps: 1 }), ...scrim(40, ["Rin", "Tao", "Zef"], { maps: 1 })], at = new Date(T0 + 20 * DAY).toISOString(), members = ["Rin", "Tao", "Zef"];
  assertEquals([...matchOwners(rows, [{ id: 1, members, until: at }, { id: 2, members, since: at }]).values()], [1, 2]);
  assertEquals([...matchOwners(rows, [{ id: 1, members }]).values()], [1, 1]);
});

Deno.test("yes to a new start: the past keeps its page, the new one opens, and deleting it puts everything back", async () => {
  const app = await createApp({ dataDir: await Deno.makeTempDir(), demo: true, startTimers: false }), PORT = 47327, acc = app.accountId!;
  const ask = async (path: string, method = "GET", body?: unknown) => await (await handle(new Request(`http://127.0.0.1:${PORT}${path}`, { method, headers: { host: `127.0.0.1:${PORT}`, "content-type": "application/json", "x-splats": "1" }, body: body ? JSON.stringify(body) : undefined }), app, PORT)).json();
  const rows = [...days(0, 8).flatMap((d) => scrim(d, ["Rin", "Tao", "Zef"], { as: (n) => `BH ${n}` })), ...days(30, 4).flatMap((d) => scrim(d, ["Rin", "Tao", "Zef"], { as: (n) => `NXT ${n}`, won: 4 }))];
  const real = app.repo.teamRows.bind(app.repo);
  app.repo.teamRows = (f) => (f.modes?.join() === "private" ? rows : real(f));
  const found = await ask("/api/team");
  assertEquals(found.news.map((n: { kind: string; name: string }) => [n.kind, n.name]), [["found", "NXT"], ["found", "BH"]]);
  const old = (await ask("/api/team/news", "POST", { id: found.news[1].id, yes: true, name: "BlackHole", event: "Splatdiamond" })).id;
  const d = await ask(`/api/team?team=${old}`);
  assertEquals([d.team.name, d.totals.sets.wins, d.news.length, d.news[0].kind, d.news[0].why.tag], ["BlackHole", 8, 1, "start", ["BH", "NXT"]]);
  const next = (await ask("/api/team/news", "POST", { id: d.news[0].id, yes: true, name: "Next" })).id, n = await ask(`/api/team?team=${next}`);
  assertEquals([n.team.name, n.team.members.map((m: { id: string; sub: boolean }) => [m.id, m.sub]), n.totals.matches, n.news.length], ["Next", [["Rin", false], ["Tao", false], ["Zef", false]], { wins: 16, losses: 4 }, 0]);
  assertEquals(n.chain.map((c: { name: string; sets: number; event: string | null }) => [c.name, c.sets, c.event]), [["BlackHole", 8, "Splatdiamond"], ["Next", 4, null]]);
  await ask(`/api/teams/${next}`, "DELETE");
  const back = await ask(`/api/team?team=${old}`);
  assertEquals([back.totals.sets.wins, back.chain, back.news.length], [12, [], 1], "deleted: the old page goes on, and it is proposed again");
  assertEquals((await ask("/api/team/news", "POST", { id: back.news[0].id, yes: false })).id, null);
  assertEquals((await ask(`/api/team?team=${old}`)).news, []);
  // A new start decided by the player, on the day they choose.
  const mine = (await ask(`/api/teams/${old}/restart`, "POST", { name: "Third", event: "", members: ["Rin", "Tao"], subs: [], from: rows.at(-1)!.playedAt.slice(0, 10) })).id;
  assertEquals([(await ask(`/api/team?team=${mine}`)).totals.sets.wins, (await ask(`/api/team?team=${old}`)).totals.sets.wins, acc.length > 0], [1, 11, true]);
});

Deno.test("a hundred invented lives of a team: its new starts are found, and hardly one that is not", () => {
  const seeded = (s: number) => () => (s = (s * 48271) % 2147483647) / 2147483647;
  let real = 0, found = 0, wrong = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const R = seeded(seed + 11), pool = "Rin Tao Zef Luz Pim Ondo Hana Miko Bao Kaz Neo Yui Lor Tim Ash Eli Noa Ivo Uma Oz".split(" ").sort(() => R() - 0.5), rows: TeamRow[] = [], truth: number[] = [], tags = ["BH", "NXT", "Kr", "Vx"];
    let team = pool.splice(0, 5), tag = 0, d = 0;
    const evening = () => {
      const l = team.map((p, i) => ({ p, s: (i < 3 ? 1 : 0.35) * R() })).sort((a, b) => b.s - a.s).slice(0, 3).map((x) => x.p);
      if (R() < 0.12) l[2] = `${Math.floor(R() * 1e9).toString(36)}z`; // someone fills in
      rows.push(...scrim(d, l, { maps: 3, won: R() < 0.5 ? 1 : 2, as: (n) => `${tags[tag]} ${n}` }));
      d += 1 + Math.floor(R() * 4);
    };
    for (let phase = 0; phase < 3; phase++) {
      for (let i = 8 + Math.floor(R() * 10); i--;) evening();
      const x = R();
      if (phase === 2) break;
      if (x < 0.3) truth.push(d), tag++; // another name
      else if (x < 0.55) d += 25 + Math.floor(R() * 20), truth.push(d), team = [team[0], ...pool.splice(0, 2), team[3], team[4]]; // half of the team
      else if (x < 0.8) team = [team[0], team[1], ...pool.splice(0, 1), team[3], team[4]]; // one for another
      else d += 40; // a long break
    }
    const got = find(rows).flatMap((t) => t.eras.slice(1).map((e) => (Date.parse(e.from) - T0) / DAY));
    real += truth.length;
    for (const x of truth) {
      const i = got.findIndex((g) => Math.abs(g - x) <= 14);
      if (i >= 0) found++, got.splice(i, 1);
    }
    wrong += got.length;
  }
  assertEquals([real > 80, found >= real * 0.95, wrong <= real * 0.03], [true, true, true], `${found} of ${real} found, ${wrong} wrong`);
});
