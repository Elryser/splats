import { assert_, assertEquals } from "./_assert.ts";
import { agreement, fileTime, matchTime, placeMatch, stretches } from "../app/ui/js/vision/place.js";
import { alive } from "../app/ui/js/vision/facts.js";

type Film = Parameters<typeof alive>[0];
/** A match of 5 minutes where somebody is down about half of the time. */
function film(seed: number): Film {
  let r = seed;
  const rnd = () => (r = r * 48271 % 2147483647) / 2147483647;
  return {
    v: 1, len: 300, who: [0, 1, 2, 3, 4, 5, 6, 7], sure: [true, true], ready: Array(8).fill([]), counts: null, hold: [[], []], blind: [], ink: [null, null], check: { seen: 0, of: 0, off: 0, covered: 1 },
    down: Array.from({ length: 8 }, () => {
      const l: [number, number][] = [];
      for (let t = 15 + rnd() * 40; t < 290; t += 30 + rnd() * 60) l.push([t, t + 7.5]);
      return l;
    }),
  };
}
/** Looks at a recording: `at(t)` gives the time of the match shown at that second of the file, null for anything else. */
function looks(f: Film, end: number, at: (t: number) => number | null, { step = 4.1, flip = false } = {}) {
  const out = [];
  for (let t = 1; t < end; t += step) {
    const m = at(t);
    if (m === null || m < 0 || m > f.len) continue;
    const l = [0, 1].map((q) => alive(f, q, m)), side = (n: number) => [0, 1, 2, 3].map((i) => i >= n), [a, b] = flip ? [l[1], l[0]] : l;
    out.push({ t, sec: Math.floor(300 - m), dead: [...side(a), ...side(b)] });
  }
  return out;
}
const o = (end: number) => ({ L: 300, len: 300, step: 4.1, end });

Deno.test("a teammate's recording: where the match begins in it, to a few hundredths", () => {
  const f = film(7), p = placeMatch(stretches(looks(f, 420, (t) => t - 57.38)), f, o(420))!;
  assertEquals(p.segs.length, 1);
  assert_(Math.abs(matchTime(p.segs, 157.38)! - 100) < 0.08, `${matchTime(p.segs, 157.38)}`);
  assert_(p.agree > 0.95 && !p.swapped);
  assert_(p.segs[0][0] < 57 && p.segs[0][1] > 356, "the whole match");
});

Deno.test("the game's replay filmed later: paused, wound, and seen from the other side", () => {
  const f = film(11);
  // Plays 0:00 to 1:40, stops half a minute, goes on, jumps back to 1:00, plays to the end.
  const at = (t: number) => (t < 110 ? t - 10 : t < 140 ? 100 : t < 180 ? t - 40 : t < 420 ? t - 120 : null);
  const p = placeMatch(stretches(looks(f, 430, at, { flip: true })), f, o(430))!;
  assertEquals([p.segs.length, p.swapped], [3, true]);
  for (const t of [50, 160, 300]) assert_(Math.abs(matchTime(p.segs, t)! - at(t)!) < 0.12, `${t}`);
  assertEquals(matchTime(p.segs, 125), null, "nothing moves while it is stopped");
  // From the match to the file: the stretch being watched first.
  assert_(Math.abs(fileTime(p.segs, 70, 200)! - 190) < 0.2 && Math.abs(fileTime(p.segs, 70, 60)! - 80) < 0.2);
  assertEquals(fileTime(p.segs, 320), null);
});

Deno.test("another match is not this one", () => {
  const all = stretches(looks(film(7), 420, (t) => t - 57.38));
  assertEquals(placeMatch(all, film(23), o(420)), null);
  assert_(agreement(all[0], film(23), 300).agree < 0.65);
  assertEquals(stretches([{ t: 1, sec: 200, dead: [] }, { t: 5, sec: 180, dead: [] }, { t: 9, sec: 90, dead: [] }]), []);
  // Two matches in the same file: the right one is kept.
  const a = film(7), b = film(23), two = [...looks(b, 320, (t) => t - 5), ...looks(a, 760, (t) => (t < 400 ? null : t - 410))];
  assertEquals(placeMatch(stretches(two), a, o(760))!.segs.map((s) => Math.round(s[0])), [408]);
});
