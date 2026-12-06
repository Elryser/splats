import { assertEquals } from "./_assert.ts";
import { lobbyCheck } from "../app/analyze/lobby.ts";
import { addNineSnapshot, bestNine } from "../app/analyze/best_nine.ts";
import { duoMatches, duoSplit } from "../app/analyze/duo.ts";
import { parseFriends } from "../app/collect/records.ts";
import { friendRecords } from "../app/analyze/friends.ts";
import type { TeamRow } from "../app/analyze/performance.ts";
import type { MatchRow } from "../app/types.ts";
import { row } from "./fixtures/rows.ts";

let n = 0;
/** One match: you + allies against 4 opponents; each ally/enemy given as [name, kills, deaths]. */
function m(at: string, outcome: "win" | "loss", allies: [string, number, number][], enemies: [number, number][], mode: TeamRow["mode"] = "x"): TeamRow[] {
  const key = `k${n++}`;
  const base = { key, outcome, rule: "zones" as const, mode, durationSec: 300, playedAt: at, nameId: "0001", specialId: null, specialName: null, weaponId: "W", weaponName: "W", assists: 0, specials: 1, paint: 900 };
  return [
    { ...base, team: "mine", isSelf: true, uid: "me", name: "Me", kills: 5, deaths: 5 },
    ...allies.map(([name, k, d]) => ({ ...base, team: "mine" as const, isSelf: false, uid: `u-${name}`, name, kills: k, deaths: d })),
    ...enemies.map(([k, d], i) => ({ ...base, team: "other1" as const, isSelf: false, uid: `e${key}${i}`, name: `E${i}`, kills: k, deaths: d })),
  ];
}
const usual: [number, number][] = [[6, 4], [6, 4], [6, 4], [6, 4]];

Deno.test("lobby check: teammates weaker than in your usual losses reads as 'allies'", () => {
  const rows: TeamRow[] = [];
  for (let i = 0; i < 12; i++) rows.push(...m(`2026-11-${10 + (i % 15)}T20:00:00Z`, "loss", [["A", 4, 5], ["B", 4, 5], ["C", 4, 5]], usual));
  const streak = [0, 1, 2].map((i) => m(`2026-12-05T20:${i}0:00Z`, "loss", [["A", 1, 8], ["B", 1, 8], ["C", 2, 8]], usual)).flat();
  const r = lobbyCheck([...rows, ...streak], new Set(streak.map((x) => x.key)));
  assertEquals([r.losses, r.verdict], [3, "allies"]);
  assertEquals(r.allies! < -0.5, true);
  const ordinary = [0, 1, 2].map((i) => m(`2026-12-06T20:${i}0:00Z`, "loss", [["A", 4, 5], ["B", 4, 5], ["C", 4, 5]], usual)).flat();
  assertEquals(lobbyCheck([...rows, ...ordinary], new Set(ordinary.map((x) => x.key))).verdict, "usual");
  assertEquals(lobbyCheck(rows, new Set(["nope"])).verdict, null); // no loss in the session
});

Deno.test("Best Nine: the nine highest Series Weapon Powers, their total and the next in line", () => {
  const recs = Array.from({ length: 11 }, (_, i) => ({ id: `W${i}`, name: `W${i}`, power: 2000 - i * 10 }));
  const b = bestNine([...recs, { id: "X", name: "X", power: null }]);
  assertEquals(b.nine.map((w) => w.id), ["W0", "W1", "W2", "W3", "W4", "W5", "W6", "W7", "W8"]);
  assertEquals(b.total, 2000 * 9 - 10 * (0 + 1 + 2 + 3 + 4 + 5 + 6 + 7 + 8));
  assertEquals([b.next?.id, b.gap], ["W9", 10]);
  assertEquals(bestNine([{ id: "A", name: "A", power: 1900 }]).total, 1900);
  assertEquals(bestNine([]).total, null);
  const h = addNineSnapshot(addNineSnapshot([], "2026-12-05", 17000), "2026-12-05", 17010);
  assertEquals(h, [{ date: "2026-12-05", total: 17010 }]);
});

Deno.test("duo in X: the same teammate beside you in back-to-back X matches since the trial (a friend alone is chance)", () => {
  const a = (min: number) => `2026-12-06T20:${String(min).padStart(2, "0")}:00Z`;
  const rows = [
    ...m(a(0), "win", [["Pal", 5, 5], ["R1", 5, 5], ["R2", 5, 5]], usual),
    ...m(a(6), "loss", [["Pal", 5, 5], ["R3", 5, 5], ["R4", 5, 5]], usual),
    ...m(a(12), "win", [["R5", 5, 5], ["R6", 5, 5], ["R7", 5, 5]], usual),
    ...m(a(18), "win", [["Buddy", 5, 5], ["R8", 5, 5], ["R9", 5, 5]], usual),
    // before the duo trial: the same teammate twice is chance, not a duo
    ...m("2026-11-20T20:00:00Z", "win", [["Old", 5, 5], ["R10", 5, 5], ["R11", 5, 5]], usual),
    ...m("2026-11-20T20:06:00Z", "win", [["Old", 5, 5], ["R12", 5, 5], ["R13", 5, 5]], usual),
  ];
  const d = duoMatches(rows, ["Buddy"]);
  const keys = [...new Set(rows.map((r) => r.key))];
  assertEquals(keys.map((k) => d.get(k)?.name ?? null), ["Pal", "Pal", null, null, null, null]);
  const xp: MatchRow[] = keys.map((k, i) => row("2026-12-06T20:00:00Z", i % 2 ? "loss" : "win", { key: k, mode: "x", xpBefore: 2000, xpAfter: i === 1 ? 1990 : 2006 }));
  const s = duoSplit(rows, xp, ["Buddy"]);
  assertEquals([s.duo.matches, s.solo.matches], [2, 2]); // since the trial only
  assertEquals([s.duo.xpPerMatch, s.solo.xpPerMatch], [-2, 6]);
  // a match with no X Power change (placement) does not dilute the average
  const noXp = duoSplit(rows, xp.map((x, i) => i === 2 ? { ...x, xpBefore: null, xpAfter: null } : x), []);
  assertEquals(noXp.solo.xpPerMatch, 6);
  assertEquals(s.partners.map((p) => [p.name, p.matches]), [["Pal", 2]]);
  // two teammates repeat: the friend is the partner
  const both = [
    ...m(a(30), "win", [["Rand", 5, 5], ["Buddy", 5, 5], ["R1", 5, 5]], usual),
    ...m(a(36), "win", [["Rand", 5, 5], ["Buddy", 5, 5], ["R2", 5, 5]], usual),
  ];
  assertEquals([...duoMatches(both, ["Buddy"]).values()].map((p) => p?.name), ["Buddy", "Buddy"]);
  assertEquals([...duoMatches(both).values()].map((p) => p?.name), ["Rand", "Rand"]);
});

Deno.test("friends: who is online and what they are doing", () => {
  const f = parseFriends({
    friends: {
      nodes: [
        { id: "f1", nickname: "Nick", playerName: "Kaito", onlineState: "VS_MODE_FIGHTING", vsMode: { id: "VnNNb2RlLTM=", mode: "X_MATCH" }, userIcon: { url: "https://x/i.png" } },
        { id: "f2", nickname: "Mi", playerName: null, onlineState: "OFFLINE", vsMode: null, userIcon: null },
        { id: "f3", nickname: "Zed", playerName: "Zed", onlineState: "VS_MODE_MATCHING", vsMode: { id: "VnNNb2RlLTUx", mode: "BANKARA" } },
      ],
    },
  });
  assertEquals(f.map((x) => [x.name, x.state, x.mode]), [["Kaito", "playing", "x"], ["Mi", "offline", null], ["Zed", "matching", "anarchy_open"]]);
  assertEquals(f[0].img, "https://x/i.png");
});

Deno.test("friends: your record beside each friend and the matches against them", () => {
  const rows = [
    ...m("2026-12-01T20:00:00Z", "win", [["Kaito", 5, 5], ["R1", 5, 5], ["R2", 5, 5]], usual),
    ...m("2026-12-01T20:10:00Z", "loss", [["Kaito", 5, 5], ["R3", 5, 5], ["R4", 5, 5]], usual),
    ...m("2026-12-01T20:20:00Z", "win", [["Kaito", 5, 5], ["R5", 5, 5], ["R6", 5, 5]], usual),
  ];
  const vs = m("2026-12-02T20:00:00Z", "loss", [["R7", 5, 5], ["R8", 5, 5], ["R9", 5, 5]], usual).map((r) => r.team === "other1" && r.name === "E0" ? { ...r, name: "Kaito" } : r);
  const rec = friendRecords([...rows, ...vs], ["Kaito", "Nobody"]);
  assertEquals(rec.get("Kaito"), { with: 3, wins: 2, losses: 1, against: 1, last: "2026-12-02T20:00:00Z" });
  assertEquals(rec.get("Nobody"), undefined);
});
