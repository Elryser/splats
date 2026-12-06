import { assertEquals } from "./_assert.ts";
import { addSnapshot, power500, rollMeta, weaponShares } from "../app/analyze/top500.ts";

Deno.test("the power of the 500th player (or the last one listed)", () => {
  assertEquals(power500([{ rank: 499, power: 2800.4 }, { rank: 500, power: 2799.9 }]), 2799.9);
  assertEquals(power500([{ rank: 401, power: 2850 }, { rank: 455, power: 2810.2 }]), 2810.2);
  assertEquals(power500([]), null);
});

Deno.test("one snapshot per day, the newest replacing that day's, at most `max` kept", () => {
  let h = addSnapshot([], "2026-12-01", 2800);
  h = addSnapshot(h, "2026-12-01", 2805);
  h = addSnapshot(h, "2026-12-02", 2810);
  assertEquals(h, [{ date: "2026-12-01", power: 2805 }, { date: "2026-12-02", power: 2810 }]);
  assertEquals(addSnapshot(h, "2026-12-03", 2815, 2).map((s) => s.date), ["2026-12-02", "2026-12-03"]);
});

Deno.test("weapon shares of the top 500, with the change since an older count", () => {
  const e = (weaponId: string) => ({ weaponId, weaponName: weaponId, weaponImg: null });
  const now = [e("A"), e("A"), e("A"), e("B"), e("C"), { weaponId: null, weaponName: null, weaponImg: null }];
  const prev = { total: 4, weapons: [{ weaponId: "A", n: 1 }, { weaponId: "B", n: 3 }] };
  const s = weaponShares(now, prev);
  assertEquals(s.map((w) => [w.weaponId, w.n]), [["A", 3], ["B", 1], ["C", 1]]);
  assertEquals(s[0].share, 0.6);
  assertEquals([s[0].prevShare, s[1].prevShare, s[2].prevShare], [0.25, 0.75, 0]);
  assertEquals(weaponShares(now, null)[0].prevShare, null);
});

Deno.test("the older count is kept a week, and replaced when the season changes", () => {
  const m = (at: string, season = "s12") => ({ at, seasonId: season, seasonName: season, total: 500, weapons: [] });
  const a = rollMeta(null, m("2026-12-01T10:00:00Z"));
  assertEquals([a.current.at, a.previous], ["2026-12-01T10:00:00Z", null]);
  const b = rollMeta(a, m("2026-12-03T10:00:00Z"));
  assertEquals(b.previous, null, "2 days later: no comparison yet, the first count stays the reference");
  assertEquals(b.reference.at, "2026-12-01T10:00:00Z");
  const c = rollMeta(b, m("2026-12-09T10:00:00Z"));
  assertEquals(c.previous?.at, "2026-12-01T10:00:00Z");
  const d = rollMeta(c, m("2026-12-10T10:00:00Z", "s13"));
  assertEquals([d.previous?.seasonId, d.reference.seasonId], ["s12", "s13"]);
});
