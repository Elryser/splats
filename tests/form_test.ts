import { assert_, assertEquals } from "./_assert.ts";
import { FORM_LOW, formScores, formStreak, luckOrLevel } from "../app/analyze/form.ts";
import { heldStat } from "../app/analyze/form.ts";
import { row } from "./fixtures/rows.ts";
import type { MatchRow } from "../app/types.ts";

const at = (i: number) => new Date(Date.UTC(2026, 10, 1, 12, i * 6)).toISOString();
/** 20 ordinary matches with weapon W: small, regular variations around 5 kills, 2 assists, 4 deaths. */
function baseline(extra: Partial<MatchRow> = {}, from = 0): MatchRow[] {
  return Array.from({ length: 20 }, (_, i) =>
    row(at(from + i), i % 2 ? "win" : "loss", {
      kills: 4 + (i % 3), assists: 1 + (i % 2), deaths: 3 + (i % 3), specials: 2 + (i % 2), paint: 900 + (i % 4) * 50, ...extra,
    }));
}

Deno.test("a match is scored against your usual level with the same weapon (50 = usual)", () => {
  const base = baseline();
  const great = row(at(30), "loss", { kills: 11, assists: 4, deaths: 1, specials: 4, paint: 1300 });
  const awful = row(at(31), "win", { kills: 1, assists: 0, deaths: 9, specials: 0, paint: 500 });
  const s = formScores([...base, great, awful]);
  assert_(s.get(great.key)! > 70, String(s.get(great.key)));
  assert_(s.get(awful.key)! < 30, String(s.get(awful.key)));
  const mean = base.reduce((a, r) => a + s.get(r.key)!, 0) / base.length;
  assert_(Math.abs(mean - 50) < 8, String(mean));
  for (const v of s.values()) assert_(v >= 0 && v <= 100);
});

Deno.test("no score with fewer than 15 matches on the weapon, nor for excluded or very short matches", () => {
  const few = baseline({ weaponId: "V" }).slice(0, 10);
  const s = formScores([...baseline(), ...few, row(at(40), "loss", { outcome: "excluded" }), row(at(41), "win", { durationSec: 40 })]);
  for (const r of few) assertEquals(s.has(r.key), false);
  assertEquals(s.size, 20);
});

Deno.test("Turf War is judged against Turf War: lots of paint there is only normal", () => {
  const ranked = baseline();
  const turf = baseline({ mode: "turf", rule: "turf", paint: 1800 }, 100);
  const normalTurf = row(at(200), "win", { mode: "turf", rule: "turf", kills: 5, assists: 1, deaths: 4, specials: 2, paint: 1800 });
  const s = formScores([...ranked, ...turf, normalTurf]);
  assert_(Math.abs(s.get(normalTurf.key)! - 50) < 15, String(s.get(normalTurf.key)));
});

Deno.test("the low-form streak counts the latest scored matches under the threshold, wins included", () => {
  const rs = [row(at(0), "win"), row(at(1), "win"), row(at(2), "loss"), row(at(3), "win"), row(at(4), "win")];
  const scores = new Map([[rs[0].key, 60], [rs[1].key, 30], [rs[2].key, 35], [rs[4].key, 20]]); // rs[3] unscored
  assertEquals(formStreak(rs, scores), 3);
  assertEquals(formStreak(rs, new Map([...scores, [rs[4].key, FORM_LOW + 1]])), 0);
});

Deno.test("losses played at your level read as bad luck, losses under it as a drop in level", () => {
  const ls = [0, 1, 2, 3].map((i) => row(at(i), "loss"));
  const w = row(at(5), "win");
  const good = new Map([...ls.map((r) => [r.key, 58] as [string, number]), [w.key, 40]]);
  assertEquals(luckOrLevel([...ls, w], good).verdict, "luck");
  const bad = new Map(ls.map((r) => [r.key, 32] as [string, number]));
  assertEquals(luckOrLevel(ls, bad).verdict, "level");
  assertEquals(luckOrLevel(ls.slice(0, 2), good).verdict, null, "too few losses to say");
  const l = luckOrLevel([...ls, w], good);
  assertEquals([l.losses, l.goodLosses, l.avg], [4, 4, 54]);
});

Deno.test("heldStat names the stat still at the usual level during a dip, or null", () => {
  const usual = Array.from({ length: 20 }, (_, i) =>
    row(`2026-11-${String(1 + (i % 28)).padStart(2, "0")}T20:00:00Z`, "win", { weaponId: "W", kills: 6, assists: 2, deaths: 4, specials: 3, paint: 1000, durationSec: 300 }));
  const dipPaintHolds = [1, 2, 3].map((i) =>
    row(`2026-12-05T2${i}:00:00Z`, "loss", { weaponId: "W", kills: 2, assists: 1, deaths: 7, specials: 1, paint: 1150, durationSec: 300 }));
  assertEquals(heldStat([...usual, ...dipPaintHolds], dipPaintHolds), "paint");
  const dipAllDown = [1, 2, 3].map((i) =>
    row(`2026-12-06T2${i}:00:00Z`, "loss", { weaponId: "W", kills: 2, assists: 1, deaths: 7, specials: 1, paint: 600, durationSec: 300 }));
  assertEquals(heldStat([...usual, ...dipAllDown], dipAllDown), null);
});

Deno.test("sessionForm gives the stat that holds during the low streak", async () => {
  const { sessionForm } = await import("../app/coach/coach_api.ts");
  const { buildSessions } = await import("../app/analyze/sessions.ts");
  const usual = Array.from({ length: 20 }, (_, i) =>
    row(`2026-11-${String(1 + i).padStart(2, "0")}T20:00:00Z`, "win", { weaponId: "W", kills: 6 + (i % 3), assists: 2, deaths: 4 + (i % 2), specials: 3, paint: 1000 + i * 10, durationSec: 300 }));
  const dip = [0, 1, 2, 3].map((i) =>
    row(`2026-12-05T20:${String(i * 6).padStart(2, "0")}:00Z`, "loss", { weaponId: "W", kills: 1, assists: 0, deaths: 9, specials: 1, paint: 1300, durationSec: 300 }));
  const rows = [...usual, ...dip];
  const s = buildSessions(rows, 30, new Date("2026-12-05T20:30:00Z"))[0];
  const f = sessionForm(rows, s);
  assertEquals([f.formLow >= 4, f.held], [true, "paint"]);
});

/** Stats at the baseline's average (5 kills, 1.5 assists, 2.5 specials, 975 paint); deaths as given. */
const average = (at_: string, extra: Partial<MatchRow>) =>
  row(at_, "win", { kills: 5, assists: 1.5, specials: 2.5, paint: 975, ...extra });

Deno.test("form: from 15 matches, the reference is the weapon on that rule", () => {
  // Tower costs this weapon 3 more deaths a match than Zones: 7 deaths in Tower is its usual.
  const zones = baseline();
  const tower = baseline({ rule: "tower", deaths: 7 }, 100);
  const m = average(at(300), { rule: "tower", deaths: 7 });
  const s = formScores([...zones, ...tower, m]);
  assert_(Math.abs(s.get(m.key)! - 50) < 4, String(s.get(m.key))); // mixed with Zones, it scored 43
});

Deno.test("form: under 15 matches on the rule, the weapon's average plus the rule's offset from your other weapons", () => {
  // Weapon B shows Tower costs 3 deaths; weapon A has played Tower 3 times only.
  const b = [...baseline({ weaponId: "B" }), ...baseline({ weaponId: "B", rule: "tower", deaths: 7 }, 100)];
  const a = [...baseline({ weaponId: "A" }, 200), ...[0, 1, 2].map((i) => average(at(300 + i), { weaponId: "A", rule: "tower", deaths: 7 }))];
  const m = average(at(310), { weaponId: "A", rule: "tower", deaths: 7 });
  const s = formScores([...b, ...a, m]);
  assert_(Math.abs(s.get(m.key)! - 50) < 10, String(s.get(m.key)));
});

Deno.test("form: the rule's offset stays at 0 while the rule has fewer than 15 matches", () => {
  // 4 Rainmaker matches in all: no offset, so 7 deaths there is judged against the weapon's 4.
  const zones = baseline();
  const rm = [0, 1, 2].map((i) => average(at(300 + i), { rule: "rainmaker", deaths: 7 }));
  const m = average(at(310), { rule: "rainmaker", deaths: 7 });
  const s = formScores([...zones, ...rm, m]);
  assert_(s.get(m.key)! < 40, String(s.get(m.key)));
});
