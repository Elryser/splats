// The forecast of a session, the ghost and the game's badges (1.9.1).
import { assert_ as assert, assertEquals } from "./_assert.ts";
import { forecast, FORECAST_ROWS } from "../app/analyze/forecast.ts";
import { ghosts } from "../app/analyze/ghost.ts";
import { badgeNumber, badgeTexts, familyCounts, nearBadges, reachable, readBadgeTable } from "../app/analyze/game_badges.ts";
import { usualContext } from "../app/analyze/hub_api.ts";
import type { MatchRow } from "../app/types.ts";
import { row } from "./fixtures/rows.ts";

const NOW = new Date("2026-12-23T12:00:00Z");
/** `n` evenings of 10 matches, the wins of each given by `wins`. */
const evenings = (n: number, wins: (i: number) => number, start = "2026-08-01"): MatchRow[] =>
  Array.from({ length: n }, (_, d) => Array.from({ length: 10 }, (_, i) => row(new Date(Date.parse(`${start}T18:00:00Z`) + d * 86_400_000 + i * 8 * 60_000).toISOString(), i < wins(d) ? "win" : "loss"))).flat();

Deno.test("forecast: nothing before enough matches, then a call out of ten and a score", () => {
  const few = forecast(evenings(3, () => 5), 20, NOW);
  assertEquals([few.next, few.judged.length, few.need], [null, 0, FORECAST_ROWS - 30]);
  const f = forecast(evenings(40, () => 7), 20, NOW);
  assert(f.next!.call === 7, `a player who wins 7 of 10 is told 7: ${f.next!.call}`);
  assertEquals(f.judged.length, 40 - FORECAST_ROWS / 10);
  assertEquals(f.judged.at(-1)!.who, "even");
  assert(f.off! < 1);
});

Deno.test("forecast: a session is judged with what was known before it, a short one by nobody", () => {
  const rows = evenings(20, () => 5), great = evenings(1, () => 9, "2026-09-10"), f = forecast([...rows, ...great], 20, NOW), j = f.judged.at(-1)!;
  assertEquals([j.wins, j.call, j.who, f.you >= 1], [9, 5, "you", true]);
  assertEquals(forecast([...rows, ...great, ...evenings(1, () => 0, "2026-09-12").slice(0, 4)], 20, NOW).judged.length, f.judged.length);
  assertEquals(forecast([...rows, ...great, ...evenings(3, () => 0, "2026-09-20")], 20, NOW).judged.find((x) => x.id === j.id), j, "what comes after changes no past score");
});

Deno.test("forecast: the session being played, until its tenth match", () => {
  const rows = evenings(20, () => 5), at = (n: number) => Array.from({ length: n }, (_, i) => row(new Date(NOW.getTime() - (n - i) * 7 * 60_000).toISOString(), "win"));
  const live = forecast([...rows, ...at(3)], 20, NOW).live!;
  assertEquals([live.n, live.wins, live.call], [3, 3, 5]);
  const ten = forecast([...rows, ...at(10)], 20, NOW);
  assertEquals([ten.live, ten.judged.at(-1)!.who], [null, "you"]);
  assertEquals(usualContext([...rows, ...at(3)], () => "clams", NOW), { group: "x", rule: "clams", weaponId: "W" });
});

Deno.test("ghost: yourself at the same moment of the season before, with what comes next", () => {
  const x = (day: string, xp: number) => row(`${day}T18:00:00Z`, "win", { xpBefore: xp - 5, xpAfter: xp });
  const g = ghosts([x("2026-09-02", 1900), x("2026-09-20", 1950), x("2026-10-20", 2010), x("2026-12-05", 1980), x("2026-12-20", 2025.5)], NOW), z = g.rules[0];
  assertEquals([g.season.id, g.day, g.days], ["2026-chill", 23, 90]);
  assertEquals([z.now, z.ghost, z.gap, z.end, z.from?.id, z.starts], [2025.5, 1950, 75.5, 2010, "2026-drizzle", 2]);
  assertEquals([z.mine.length, z.past.length], [2, 3]);
  const late = ghosts([x("2026-11-20", 1900), x("2026-12-05", 1980)], NOW).rules[0];
  assertEquals([late.ghost, late.gap, late.starts], [null, null, 81], "it had not started yet");
  assertEquals(ghosts([x("2026-12-05", 1980)], NOW).rules[0].from, null);
  assertEquals(ghosts([row("2026-06-05T18:00:00Z", "win", { xpAfter: 1800 })], NOW).rules[0].from!.id, "2026-sizzle", "a season without this mode is skipped");
});

const T = readBadgeTable([
  { Id: 1000500, Category: "WeaponLevel", Name: "WeaponLevel_A_00_Lv00", Sub1_Int: 50, Sub2_Int: 4 }, { Id: 1000501, Category: "WeaponLevel", Name: "WeaponLevel_A_00_Lv01", Sub1_Int: 50, Sub2_Int: 5 },
  { Id: 1000502, Category: "WeaponLevel", Name: "WeaponLevel_A_00_Lv02", Sub1_Int: 50, Sub2_Int: 6 }, { Id: 2900000, Category: "VariousWeaponLevel", Name: "VariousWeaponLevel_Lv00", Sub1_Int: 10, Sub2_Int: 0 },
  { Id: 4100807, Category: "PlayerRank", Name: "PlayerRank_Lv07", Sub1_Int: 600, Sub2_Int: 0 }, { Id: 2000080, Category: "WinCount_WeaponSp", Name: "WinCount_WeaponSp_SpBlower_Lv00", Sub1_Int: 8, Sub2_Int: 30 },
  { Id: 3101321, Category: "XRank_Revised", Name: "XRank_Revised_Atlantic_Lv02", Sub1_Int: 0, Sub2_Int: 10000 }, { Id: 3101320, Category: "XRank_Revised", Name: "XRank_Revised_Pacific_Lv02", Sub1_Int: 0, Sub2_Int: 10000 },
  { Id: 5210200, Category: "CoopBossKillNum", Name: "CoopBossKillNum_SakeJaw_Lv00", Sub1_Int: 0, Sub2_Int: 10 }, { Id: 9, Name: "no category" },
]);

Deno.test("badges: numbers, families, only the division played", () => {
  assertEquals([badgeNumber(btoa("Badge-1000506")), badgeNumber("nope"), T.length], [1000506, null, 9]);
  const c = familyCounts(T, new Set([1000500]));
  assertEquals(c.map((f) => [f.id, f.have, f.all]).filter((x) => x[2]), [["weapons", 1, 4], ["specials", 0, 1], ["battles", 0, 2], ["salmon", 0, 1]]);
});

Deno.test("badges: a step of the X badges is given once, by the division where it is first reached", () => {
  const x = (id: number, cat: string, div: string, lv: number, b: number) => ({ Id: id, Category: cat, Name: `${cat}_${div}_Lv0${lv}`, Sub1_Int: 0, Sub2_Int: b }), tops = [50000, 30000, 10000, 5000];
  const X = readBadgeTable([...tops.flatMap((n, i) => [x(100 + i, "XRank_Revised", "Atlantic", i, n), x(200 + i, "XRank_Revised", "Pacific", i, n)]), x(300, "XPower", "Atlantic", 0, 0), x(301, "XPower", "Pacific", 0, 0),
    ...[15, 70, 350].flatMap((n, i) => [x(400 + i, "WinCount_HighXPower", "Atlantic", i, n), x(500 + i, "WinCount_HighXPower", "Pacific", i, n)]), { Id: 9, Category: "XRank", Name: "XRank_Lv00", Sub1_Int: 3000, Sub2_Int: 0 }]);
  const open = (...owned: number[]) => reachable(X, new Set(owned)).filter((b) => !owned.includes(b.id)).map((b) => b.id).sort();
  assertEquals(open().length, 16, "nothing yet: both divisions, without the old badge");
  // Top 50,000 and 30,000 in one division: gone in the other; the next ones are open in both.
  assertEquals(open(100, 101).filter((id) => id < 300), [102, 103, 202, 203]);
  assertEquals(open(201).filter((id) => id < 300), [102, 103, 202, 203], "an easier step cannot come after");
  assertEquals([open(300).includes(301), open(401).filter((id) => id >= 400)], [false, [402, 502]]);
  assertEquals(open(9).includes(9), false, "an old one you have stays yours");
  const f = familyCounts(reachable(X, new Set([100, 101, 300])), new Set([100, 101, 300])).find((c) => c.id === "battles")!;
  assertEquals([f.have, f.all], [3, 8], "a step open in both divisions counts once");
  const near = nearBadges(reachable(X, new Set([100])), new Set([100]), { level: null, weapons: [], xMax: { zones: { rank: 31000 } }, rankNow: {} }, "PACIFIC");
  assertEquals(near.map((b) => [b.kind, b.badge]), [["top", "XRank_Revised_Pacific_Lv01"]]);
});

Deno.test("badges: the nearest ones, with a share only when the points are known", () => {
  const near = (over = {}) => nearBadges(reachable(T, new Set([1000500])), new Set([1000500]), { level: 587, weapons: [{ id: btoa("Weapon-50"), level: 4, expToLevelUp: 41_000 }], xMax: { zones: { rank: 11240 } }, rankNow: {}, ...over });
  const l = near();
  assertEquals(l.map((b) => b.kind), ["level", "star", "top", "stars4"]);
  assertEquals(l[1], { kind: "star", badge: "WeaponLevel_A_00_Lv01", weapon: btoa("Weapon-50"), star: 5, left: 41_000, pct: 95 });
  const six = near({ weapons: [{ id: btoa("Weapon-50"), level: 5, expToLevelUp: 270_000 }] }).find((b) => b.kind === "star");
  assertEquals(six, { kind: "star", badge: "WeaponLevel_A_00_Lv02", weapon: btoa("Weapon-50"), star: 6, left: 270_000, pct: null });
  assertEquals(near({ weapons: [{ id: btoa("Weapon-50"), level: 2, expToLevelUp: 100 }] }).some((b) => b.kind === "star"), false, "three stars give no badge");
});

Deno.test("badges: the game's sentences, with the name in the hole", () => {
  const hole = "[group=0004 type=0001 params=00 00 00 00]";
  const x = badgeTexts({
    "CommonMsg/Badge/BadgeMsg": { WinCount_WeaponSp_Lv00: `${hole} : 30 victoires`, PlayerRank_Lv07: "Niveau 600", CoopBossKillNum_Lv00: `10 ${hole} vaincus`, VariousWeaponLevel_Lv00: "10 armes\nà 4★", WeaponLevel_Lv00: `${hole} : 4★` },
    "CommonMsg/Weapon/WeaponName_Special": { SpBlower: "Aspirencre" }, "CommonMsg/Coop/CoopEnemy": { SakeJaw: "Salmodon" },
  }, T, [{ Id: 8, __RowId: "SpBlower" }]);
  assertEquals(x, { 2000080: "Aspirencre : 30 victoires", 4100807: "Niveau 600", 5210200: "10 Salmodon vaincus", 2900000: "10 armes à 4★" });
});
