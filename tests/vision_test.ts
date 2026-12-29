import { assert_, assertEquals } from "./_assert.ts";
import { iconAt, readClock, readHud } from "../app/ui/js/vision/hud.js";
import { descent, Tracker } from "../app/ui/js/vision/track.js";
import { givePlaces, settle, trusted } from "../app/ui/js/vision/settle.js";
import { readFlag, hasRail } from "../app/ui/js/vision/rail.js";
import { draw, drawRail, LAYOUTS, type Place, seat } from "./vision_draw.ts";

const UP: Place[] = Array(8).fill("up");

Deno.test("the strip: who is down, whose special is ready, the clock and the counters, for every spacing", () => {
  const inks: [number, number, number][][] = [[[225, 107, 54], [62, 64, 196]], [[189, 65, 109], [51, 188, 169]], [[201, 200, 40], [110, 28, 178]], [[185, 51, 174], [166, 199, 71]]];
  let n = 0;
  for (const [i, pair] of inks.entries()) {
    for (const spacing of [50.2, 54, 59, 61, 64.3]) {
      const places = UP.map((_, k) => (["up", "down", "ready", "up"] as Place[])[(k * 3 + i + n) % 4]), sec = (n * 37 + 11) % 300, counts: [number, number] = [(n * 29) % 101, 100 - ((n * 17) % 100)];
      const r = readHud(draw({ sec, places, spacing, inks: pair as [[number, number, number], [number, number, number]], counts, hold: n % 3 === 2 ? null : (n % 3) as 0 | 1, seed: n + 1 }));
      assert_(r !== null, `${n}`);
      assertEquals(r.icons.map((x: { dead: number }) => x.dead > 0.45), places.map((p) => p === "down"), `icons ${n} ${spacing}`);
      assertEquals(r.clock.sec, sec, `clock ${n}`);
      assertEquals(r.counts.map((c: { n: number } | null) => c?.n), counts, `counters ${n}`);
      assertEquals(r.counts.map((c: { hold: boolean } | null) => c?.hold), [0, 1].map((k) => n % 3 === k), `held ${n}`);
      n++;
    }
  }
});

Deno.test("the icons are looked for where the game puts them: as large on both sides while nobody is ahead, then one side grows as the other shrinks", () => {
  for (const [i, [left]] of LAYOUTS.entries()) {
    const { spacing } = readHud(draw({ sec: 200 + i, places: UP, spacing: left, seed: i + 3 }))!;
    UP.forEach((_, k) => {
      const got = iconAt(k, spacing), want = seat(k, left);
      assert_(Math.abs(got.x - want.x) < 2 && Math.abs(got.s - want.s) < 1, `${left}, icon ${k}: ${got.x.toFixed(1)} for ${want.x.toFixed(1)}`);
    });
  }
});

Deno.test("icons looked for in the wrong place at first are found again once the picture says so; one picture alone finds the match's weapons", () => {
  const guns = [1, 2, 3, 4, 5, 6, 7, 8], tr = new Tracker({}), at = (t: number, spacing: number, places = UP, lines = false) => {
    const px = draw({ sec: 300 - Math.floor(t), places, spacing, guns, seed: 2 });
    // Things behind the strip, with upright sides where those of another layout would be.
    if (lines) for (let k = 0; k < 8; k++) for (const e of [-0.363, 0.363]) for (let y = 60; y < 71; y++) for (let i = -2; i < 2; i++) {
      const { x, s } = seat(k, 54), p = (y * 800 + Math.round(x + e * s) + i) * 4;
      px[p] = px[p + 1] = px[p + 2] = i < 0 ? 0 : 255;
    }
    return px;
  };
  for (let t = 0; t < 12; t += 0.25) tr.add(t, at(t, 59, UP, true));
  assert_(Math.abs(tr.cur!.spacing - 54) < 1.1, `it was meant to be misled: ${tr.cur!.spacing}`);
  const out = UP.map((_, k) => (k === 0 || k === 7 ? "down" : "up")) as Place[];
  let now = null;
  for (let t = 12; t < 20; t += 0.25) now = tr.add(t, at(t, 59, out));
  assert_(Math.abs(tr.cur!.spacing - 59) < 0.7, `still beside them: ${tr.cur!.spacing}`);
  assertEquals((now as unknown as { down: boolean[] }).down, out.map((p) => p === "down"));
});

Deno.test("the larger digits of the last seconds", () => {
  for (const sec of [0, 7, 14, 20, 23, 36, 48, 59]) {
    const c = readClock(draw({ sec, places: UP, late: true, seed: sec + 3 }))!;
    assertEquals([c.sec, c.sure > 0.75], [sec, true], `${sec}`);
  }
});

Deno.test("the line of Tower Control and Rainmaker: what is left to each side", () => {
  const mine: [number, number, number] = [225, 107, 54], theirs: [number, number, number] = [62, 64, 196];
  let read = 0;
  for (const [i, left] of ([[100, 100], [84, 100], [100, 32], [57, 16], [14, 63], [1, 9], [48, 70], [22, 35], [90, 81], [79, 26]] as [number, number][]).entries()) {
    const px = drawRail(left, { seed: i + 1 });
    // The background may hold the same ink: then nothing is said for sure, never another number.
    const got = [readFlag(px, 0, mine)!, readFlag(px, 1, theirs)!];
    got.forEach((g, s) => assert_(g.n === left[s] || g.sure < 0.5, `${left}: ${JSON.stringify(g)}`));
    read += got.filter((g, s) => g.n === left[s] && g.sure > 0.5).length;
  }
  assert_(read >= 15, `${read} of 20`);
  for (let seed = 1; seed < 20; seed++) assertEquals(hasRail(drawRail(null, { seed })), false);
});

Deno.test("another picture is not a strip", () => {
  for (let seed = 1; seed < 30; seed++) {
    const c = readClock(draw({ sec: 120, places: UP, seed, map: true }));
    assert_(!c || c.sure < 0.75, `${seed}`);
  }
  assertEquals(readClock(new Uint8ClampedArray(800 * 140 * 4)), null);
  assertEquals(readClock(new Uint8ClampedArray(800 * 140 * 4).fill(255)), null);
});

/** A match drawn picture by picture: `down[k]` when each place is down, `ready[k]` when its special is ready. */
type Script = { len: number; down: [number, number][][]; ready?: [number, number][][]; counts?: (t: number) => [number, number]; map?: [number, number][]; spacing?: (t: number) => number };
const inside = (l: [number, number][] | undefined, t: number) => !!l?.some(([a, b]) => t >= a && t < b);
function play(tr: Tracker, s: Script, at: number, fps = 4) {
  for (let i = 0; i <= (s.len + 5) * fps; i++) {
    const t = i / fps - 4; // four seconds with the clock standing still
    if (t > s.len) {
      tr.add(at + t, draw({ sec: 0, places: UP, map: true, seed: i + 1 }));
      continue;
    }
    const m = Math.max(0, t), places = UP.map((_, k) => (inside(s.down[k], m) ? "down" : inside(s.ready?.[k], m) ? "ready" : "up") as Place);
    tr.add(at + t, draw({ sec: Math.max(0, Math.floor(300 - m)), places, counts: s.counts?.(m) ?? null, spacing: s.spacing?.(m) ?? 58, seed: i + 1, map: inside(s.map, m) }));
  }
}
const near = (got: number[][], want: number[][], by: number, what: string) => {
  assertEquals(got.length, want.length, `${what}: ${JSON.stringify(got)}`);
  got.forEach((g, i) => g.forEach((v, j) => assert_(Math.abs(v - want[i][j]) <= by, `${what}: ${JSON.stringify(got)} for ${JSON.stringify(want)}`)));
};

const SCRIPT: Script = {
  len: 96,
  down: [[[12, 20], [51, 58.5]], [], [[14, 22]], [[70, 78]], [[13, 19]], [[30, 38], [52, 60]], [[31, 36]], [[90, 96]]],
  ready: [[[40, 51]], [[60, 75]], [], [], [], [[45, 52]], [], []],
  counts: (t) => [Math.round(100 - Math.max(0, Math.min(t - 32, 30)) * 1.2), Math.round(100 - Math.max(0, t - 60) * 0.8)],
  map: [[25, 28]],
  spacing: (t) => (t < 30 ? 59 : t < 34 ? 59 + (t - 30) * 1.325 : 64.3),
};

Deno.test("a whole match: deaths, specials, counters and what was not seen, two matches in a row", () => {
  const films: ReturnType<Tracker["end"]>[] = [], tr = new Tracker({ onMatch: (f: ReturnType<Tracker["end"]>) => films.push(f) });
  play(tr, SCRIPT, 1000);
  play(tr, { len: 70, down: [[[10, 18]], [], [], [], [], [], [], [[20, 27]]] }, 1200);
  tr.end();
  assertEquals(films.length, 2);
  const f = films[0]!;
  assert_(Math.abs(f.zero - 1300) < 1, `${f.zero}`);
  SCRIPT.down.forEach((d, k) => near(f.down[k].map((x: number[]) => x.map((t) => t + 300)), d, 0.8, `down ${k}`));
  SCRIPT.ready!.forEach((d, k) => near(f.ready[k].map((x: number[]) => x.map((t) => t + 300)), d, 0.8, `ready ${k}`));
  assertEquals([f.counts[0]!.at(-1)![1], f.counts[1]!.at(-1)![1]], [64, 71]);
  near(f.blind.map((x: number[]) => x.map((t) => t + 300)), [[25, 28]], 0.8, "not seen");
  near(films[1]!.down[7].map((x: number[]) => x.map((t) => t + 300)), [[20, 27]], 0.8, "second match");
});

Deno.test("overtime: a word instead of the clock, and the deaths that decide the match", () => {
  const films: ReturnType<Tracker["end"]>[] = [], tr = new Tracker({ onMatch: (f: ReturnType<Tracker["end"]>) => films.push(f), rule: "tower" });
  // From 0:40 on: eighteen seconds of overtime, two deaths in it, then the strip goes away.
  const down: [number, number][][] = [[[270, 278]], [], [[308, 316]], [], [[306, 314.5]], [], [], []];
  for (let i = 0; i < 90 * 4; i++) {
    const t = 260 + i / 4, places = UP.map((_, k) => (inside(down[k], t) ? "down" : "up") as Place), sec = Math.max(0, Math.floor(300 - t));
    if (t < 318) tr.add(t, draw({ sec, places, late: sec < 30, over: t >= 300 ? 0.3 + 0.7 * ((t - 300) / 18) : undefined, seed: i + 1 }), drawRail([Math.max(20, Math.round(60 - (t - 260) * 0.7)), 40], { seed: i + 1 }));
    else tr.add(t, draw({ sec: 0, places: UP, map: true, seed: i + 1 }), drawRail(null, { seed: i + 1 }));
  }
  tr.end();
  assertEquals(films.length, 1);
  const f = films[0]!;
  assert_(Math.abs(f.zero - 300) < 1 && f.to > 16.5 && f.to < 19.5, `${f.zero} ${f.to}`);
  near(f.down[2], [[8, 16]], 0.8, "in overtime, yours");
  near(f.down[4], [[6, 14.5]], 0.8, "in overtime, theirs");
  assertEquals([f.counts[0]!.at(-1)![1], f.counts[1]!.at(-1)![1], f.kind, f.blind], [20, 40, "rail", []]);
});

Deno.test("the kind of counter, when nobody says which mode it is", () => {
  const film = (o: { counts?: (t: number) => [number, number]; higher?: number; rail?: boolean }) => {
    const tr = new Tracker({});
    for (let i = 0; i < 30 * 4; i++) {
      const t = i / 4;
      tr.add(t, draw({ sec: 200 - Math.floor(t), places: UP, counts: o.counts?.(t) ?? null, higher: o.higher, seed: i + 1 }), drawRail(o.rail ? [90, 80] : null, { seed: i + 1 }));
    }
    return tr.end()!;
  };
  const down = (t: number): [number, number] => [Math.round(90 - t), 74], kinds = [film({ counts: down }), film({ counts: down, higher: 3 }), film({ rail: true }), film({})];
  assertEquals(kinds.map((f) => f.kind), ["box", "clams", "rail", null]);
  assertEquals([kinds[0].counts[0]!.at(-1)![1], kinds[1].counts[0]!.at(-1)![1]], [60, 60]);
});

Deno.test("a counter only goes down: a number read wrong for a while is left out", () => {
  const pts = Array.from({ length: 80 }, (_, i) => ({ t: i / 4, n: i < 20 ? 60 : Math.max(41, 60 - Math.floor((i - 20) / 2)), sure: 0.98 }));
  for (const i of [5, 6, 33, 50, 71]) pts[i].n = [6, 0, 14, 90, 11][[5, 6, 33, 50, 71].indexOf(i)];
  const d = descent(pts)!;
  assertEquals([d[0][1], d.at(-1)![1]], [60, 41]);
  assert_(d.every(([, n], i) => !i || n < d[i - 1][1]));
  assertEquals(descent(Array.from({ length: 60 }, (_, i) => ({ t: i, n: (i * 37) % 101, sure: 0.9 }))), null, "noise is no counter");
});

const P = (ord: number, team: "us" | "them", deaths: number, isSelf = false) => ({ ord, team, deaths, isSelf });
Deno.test("the places of the strip given to the players SplatNet names, and the check against its numbers", () => {
  const films: ReturnType<Tracker["end"]>[] = [], tr = new Tracker({ onMatch: (f: ReturnType<Tracker["end"]>) => films.push(f) });
  play(tr, SCRIPT, 0);
  tr.end();
  const m = { rule: "area", duration: 96, players: [P(0, "us", 1, true), P(1, "us", 2), P(2, "us", 0), P(3, "us", 1), P(4, "them", 1), P(5, "them", 2), P(6, "them", 1), P(7, "them", 1)] };
  const film = settle(films[0]!, m)!;
  assertEquals([film.who[0], film.who[1]], [1, 2]);
  assertEquals(film.who[5], 5);
  assertEquals(film.sure, [false, false], "places 2 and 3 died as often: the numbers alone cannot tell them apart");
  assertEquals([film.check.seen, film.check.of, film.check.off], [9, 9, 0]);
  assert_(trusted(film));
  // The icons decide: the third place looks like the player's own weapon.
  const like = (k: number, p: { ord: number }) => (k === 2 ? (p.ord === 0 ? 0.85 : 0.2) : k === 3 ? (p.ord === 3 ? 0.8 : 0.3) : null);
  const told = settle(films[0]!, m, like)!;
  assertEquals(told.who.slice(0, 4), [1, 2, 0, 3]);
  assertEquals(told.sure[0], true);
  // Numbers that do not agree are told.
  const wrong = settle(films[0]!, { ...m, players: m.players.map((p) => ({ ...p, deaths: p.deaths + 3 })) })!;
  assert_(!trusted(wrong));
});

Deno.test("places: a side of three, and a tie that changes nothing", () => {
  assertEquals(givePlaces([2, 0, 5, 0], [{ deaths: 5 }, { deaths: 2 }, { deaths: 0 }], null).who.slice(0, 3), [1, 2, 0].map((x, i) => (i === 1 ? givePlaces([2, 0, 5, 0], [{ deaths: 5 }, { deaths: 2 }, { deaths: 0 }], null).who[1] : x)));
  assertEquals(givePlaces([3, 1, 4, 2], [{ deaths: 1 }, { deaths: 2 }, { deaths: 3 }, { deaths: 4 }], null), { who: [2, 0, 3, 1], sure: true });
});
