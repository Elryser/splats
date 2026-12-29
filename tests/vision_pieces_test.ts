import { assert_, assertEquals } from "./_assert.ts";
import { filmOf, leftEarly, PIECE, sameClock, seenOf, seenPart, Skips } from "../app/ui/js/vision/pieces.js";
import { livesOf } from "../app/ui/js/vision/trail.js";
import { playerCounts, rates } from "../app/ui/js/vision/player.js";

const film = (o: Record<string, unknown> = {}) => ({ zero: 300, from: -300, to: -60, blind: [] as [number, number][], counts: [null, null] as ([number, number][] | null)[], ...o });

Deno.test("in a recording made of pieces, the match that was looked for is the one kept, not the piece before it", () => {
  const before = film({ zero: 149.6, from: -149, to: -138 }), wanted = film({ zero: 184.4, from: -164, to: -143 });
  assertEquals(filmOf([before, wanted], 184.9), wanted);
  assertEquals(filmOf([before], 184.9), null);
  // The same one lost and found again: the longest part.
  const bit = film({ zero: 184.6, from: -140, to: -135 });
  assertEquals(filmOf([bit, wanted], 184.9), wanted);
  assert_(sameClock(184.4, 184.9) && !sameClock(149.6, 184.9));
  assert_(seenOf(wanted) < PIECE && seenOf(film({ blind: [[-200, -190]] })) === 230);
});

Deno.test("a match left before its end is told from one that is over", () => {
  // The recording stops while the clock runs; another clock takes its place at once.
  assertEquals(leftEarly(film(), { end: 240.4, next: null }), true);
  assertEquals(leftEarly(film(), { end: 260, next: 241.2 }), true);
  // A knockout leaves the screen without a clock for a while, whether the last number was read or not.
  assertEquals(leftEarly(film(), { end: 252, next: null }), false);
  assertEquals(leftEarly(film(), { end: 300, next: 290 }), false);
  assertEquals(leftEarly(film({ counts: [[[-280, 100], [-60, 0]], null] }), { end: 240.4, next: null }), false);
  // Time ran out.
  assertEquals(leftEarly(film({ to: -0.5 }), { end: 300, next: null }), false);
});

Deno.test("only what was seen of a match is followed and counted", () => {
  const part = { v: 1, len: 220, who: [0, 1, 2, 3, 4, 5, 6, 7], sure: [true, true], down: [[[150, 158]], [], [], [], [[170, 178]], [], [], []] as [number, number][][], ready: Array.from({ length: 8 }, () => []), counts: null, hold: [[], []], blind: [[0, 100]] as [number, number][], ink: [null, null], check: { seen: 0, of: 0, off: 0, covered: 0.5 } };
  assertEquals(seenPart(part), [100, 220]);
  assertEquals(seenPart({ len: 220, blind: [[200, 220]] }), [0, 200]);
  assertEquals(seenPart({ len: 220, blind: [[90, 96]] }), [0, 220]);
  // The life that was already going on has no known start; the next one begins at the base.
  assertEquals(livesOf(part, 0), [[158, 220]]);
  assertEquals(livesOf({ ...part, blind: [[0, 1.8]] }, 0), [[0, 150], [158, 220]]);
  // Splats and deaths by the time that was seen, not by the length of the match.
  const c = playerCounts(part as never, 0, { gauge: [], kills: [[120, 4], [130, 5], [170, 4], [200, 6]] })!;
  assertEquals([c.sec, c.eyes], [120, 120]);
  assertEquals(rates({ ...c, sec: 150, eyes: 150 }).kills, 8);
});

Deno.test("a recording cut in the middle of a match: what comes after is written where its clock says", () => {
  const s = new Skips(), yes = () => true, at = (t: number, left: number) => s.at(t, Math.floor(left), 300, yes);
  assertEquals([at(100, 200), at(100.25, 199.75)], [100, 100.25]);
  // From one picture to the next, thirteen seconds are missing: nothing is said until four pictures agree.
  const seen = [0, 0.25, 0.5, 0.75, 1, 1.25].map((d) => at(101 + d, 186 - d));
  assertEquals(seen.slice(0, 3), [null, null, null]);
  assert_(Math.abs(seen[4]! - 115) < 0.35 && Math.abs(seen[5]! - 115.25) < 0.35, JSON.stringify(seen));
  assertEquals([s.list.length, s.list[0][0]], [1, 101]);
  assert_(Math.abs(s.by - 13) < 0.35, `${s.by}`);
  // Back to the second of the recording, and the stretches it plays: the missing part belongs to none.
  assert_(Math.abs(s.back(150) - 137) < 0.35 && s.back(90) === 90);
  const segs = s.segs(0, 240);
  assertEquals(segs.map((x) => x.map(Math.round)), [[0, 101, 0], [101, 227, 114]]);
});
Deno.test("a cut is not another match, a clock badly read once, nor a video wound back", () => {
  const run = (of: [number, number][], same: () => boolean) => {
    const s = new Skips(), out = of.map(([t, left]) => s.at(t, Math.floor(left), 300, same));
    return [s.by, out.filter((x) => x === null).length];
  };
  const steps = (from: number, left: number): [number, number][] => Array.from({ length: 8 }, (_, i) => [from + i * 0.25, left - i * 0.25]);
  assertEquals(run([...steps(100, 200), [102, 88], ...steps(102.25, 197.75)], () => true), [0, 1], "one picture badly read");
  assertEquals(run([...steps(100, 200), ...steps(102, 260)], () => true), [0, 0], "wound back: the tracker's business");
  const [by] = run([...steps(100, 200), ...steps(102, 60)], () => false);
  assertEquals(by, 0, "other weapons: another match");
});
