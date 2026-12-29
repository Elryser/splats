import { assert_, assertEquals } from "./_assert.ts";
import { readGauge } from "../app/ui/js/vision/gauge.js";
import { Feed, readBar } from "../app/ui/js/vision/feed.js";
import { Eyes, victims, whoseEyes } from "../app/ui/js/vision/eyes.js";
import { asKnown, settle } from "../app/ui/js/vision/settle.js";
import { gaugeAt, streaks } from "../app/ui/js/vision/facts.js";
import { letters } from "../app/ui/js/vision/names.js";
import { drawFeed, drawGauge, drawSpawn } from "./vision_draw.ts";

Deno.test("the special gauge: how far it is, and whether it is ready", () => {
  for (const f of [0, 0.12, 0.35, 0.5, 0.78, 0.94]) {
    const g = readGauge(drawGauge(f, { seed: Math.round(f * 50) + 1 }))!;
    assert_(Math.abs(g.fill - f) < 0.05 && !g.ready, `${f} read as ${g.fill}`);
  }
  assertEquals([readGauge(drawGauge(1, { ready: true }))!.ready, readGauge(drawGauge(0, { none: true }))], [true, null]);
});

/** Bars over time: [from, to, upper word, lower word]. */
function play(steps: [number, number, string | null, string | null, object?][], rate = 0.25) {
  const f = new Feed(), end = steps.at(-1)![1];
  for (let i = 0; i * rate < end; i++) {
    const t = i * rate, s = steps.find(([a, b]) => t >= a && t < b);
    f.add(t, drawFeed(s ? [s[2], s[3]] : [null, null], { seed: 1 + i % 9, ...(s?.[4] ?? {}) }));
  }
  return f.kills;
}

Deno.test("the splats: one per bar, whoever they are, the same name twice included", () => {
  // Alone; then pushed up by another one; then the same words again.
  assertEquals(play([[1, 6, null, "KAZE"], [8, 10, null, "BABAR"], [10, 13, "BABAR", "KAZE"], [13, 15, "KAZE", "KAZE"], [15, 18, null, "KAZE"], [18, 20, null, null]]), [1, 8, 10, 13]);
  // Two at once, the first one seen for a single picture.
  assertEquals(play([[1, 1.25, null, "KAZE"], [1.25, 6, "KAZE", "BOB"], [6, 7, null, null]]), [1, 1.3]);
  // Coming in from the side; something drawn over the bar for a while is not another splat.
  assertEquals(play([[2, 2.25, null, "KAZE", { slide: 60 }], [2.25, 3, null, "KAZE"], [3, 4, null, "KAZE", { over: true }], [4, 7, null, "KAZE"], [7, 9, null, null]]), [2.3]);
  assertEquals(play([[0, 5, null, null]]), []);
});

Deno.test("the opened map is no splat: a dark box with white words on it is not a bar when the ground shows beside it", () => {
  assert_(readBar(drawFeed([null, "KAZE"]), 1) !== null && readBar(drawFeed(["KAZE", null]), 0) !== null);
  assertEquals([0, 1].map((row) => readBar(drawSpawn(), row) === null), [true, true]);
  // The map opened four times in a match, a splat between two of them.
  const f = new Feed();
  for (let i = 0; i < 160; i++) {
    const t = i * 0.25, open = t % 10 > 6;
    f.add(t, open ? drawSpawn(1 + i % 7) : drawFeed([null, t >= 12 && t < 16 ? "KAZE" : null], { seed: 1 + i % 7 }));
  }
  assertEquals(f.kills, [12]);
  // Opened a moment after a splat: its bar is still there, under the box.
  const g = new Feed();
  for (let i = 0; i < 48; i++) {
    const t = i * 0.25, bars = drawFeed([null, t >= 2 && t < 7 ? "KAZE" : null], { seed: 1 + i % 7 });
    g.add(t, t >= 4 ? drawSpawn(1 + i % 7, bars) : bars);
  }
  assertEquals(g.kills, [2]);
});

Deno.test("the words of a bar are as sharp, and at the same place, when some of its pictures were taken before it stood still", () => {
  /** How much of what is not dark is really white: less when two places are laid over each other. */
  const sharp = (l: Float32Array) => l.filter((v) => v > 165).length / l.filter((v) => v > 96).length;
  const line = (looks: { slide?: number; up?: number }[]) => {
    const f = new Feed();
    looks.forEach((o, i) => f.add(i * 0.2, drawFeed([null, "KAZE"], { seed: 1 + i, ...o })));
    assertEquals(f.kills.length, 1);
    return f.line(0)!;
  };
  const still = line([{}, {}, {}, {}, {}, {}]), there = (l: Float32Array) => l.filter((v, i) => Math.abs(v - still[i]) > 60).length / l.length;
  for (const late of [{ slide: 3, up: 3 }, { slide: 5 }, { up: 2 }, { slide: -2, up: -2 }]) {
    // On its way at first; pushed up later on.
    for (const l of [line([late, late, late, {}, {}, {}]), line([{}, {}, {}, {}, {}, late, late])]) {
      assert_(sharp(l) > sharp(still) * 0.95, `${JSON.stringify(late)}: ${sharp(l).toFixed(2)} instead of ${sharp(still).toFixed(2)}`);
      assert_(there(l) < 0.01, `${JSON.stringify(late)}: ${there(l).toFixed(3)} of it elsewhere`);
    }
  }
});

Deno.test("the words of a bar start after its marks, whatever their size", () => {
  const at = (mark: number) => {
    const f = new Feed();
    for (let i = 0; i < 5; i++) f.add(i * 0.2, drawFeed([null, "KAZE"], { seed: 1 + i, mark }));
    return letters(f.line(0)!);
  };
  assert_(at(62) !== null && at(62)![1] - at(62)![0] > 140);
  assertEquals(at(72), at(62));
});

Deno.test("whose eyes: the icon that is pale when the gauge is full", () => {
  type S = [number, number][];
  const own: S = [[10, 20], [60, 71]], none: S = [], all: S = [[0, 100]], flat = Array<S>(8).fill([]), at = (ready: S, gauge: S = []) => ({ ready, gauge });
  assertEquals(whoseEyes({ ready: [[[0, 9]], [[10.3, 20], [60, 70]], [[40, 60]], none, [[10, 30]], none, none, none], down: flat }, at(own), all), 1);
  assertEquals(whoseEyes({ ready: [own, own, none, none, none, none, none, none], down: flat }, at(own), all), null, "two alike");
  // Never full, or full at the same time as somebody else's: it also falls back each time they go down.
  const down: S[] = [[[30, 38]], [[25, 33], [80, 88]], [[50, 58]], none, none, none, [[12, 20]], none], drops: S = [[0, 0], [20, 60], [24.8, 72], [25.6, 40], [60, 66], [79.9, 80], [81, 45]];
  assertEquals(whoseEyes({ ready: flat, down }, at([], drops), all), 1);
  assertEquals(whoseEyes({ ready: [own, own, none, none, none, none, none, none], down }, at(own, [[0, 0], [24.8, 72], [25.6, 40], [79.9, 80], [81, 45]]), all), 1);
  assertEquals(whoseEyes({ ready: flat, down: flat }, at([]), all), null, "nothing seen");
  // As the game does it: nothing moves on the gauge while the player is down, and half of it is gone once they are back; full, it stays full on it when their icon is crossed out at once.
  const real: S = [[0, 0], [10, 45], [15, 59], [21.7, 29], [30, 62], [42, 87], [44.8, 96], [52.7, 33], [60, 72], [62, 84], [64.6, 96], [66, 80], [67.5, 55], [69, 30], [70.5, 6], [80, 30]], full: S = [[45, 52.5], [64.8, 67.8]];
  const fell: S[] = [[[30, 38], [70, 78]], [[5, 13]], [[15.2, 23], [45.3, 53.8]], [[50, 58]], [[12, 20], [47, 55]], none, [[33, 41]], none], pale: S[] = [[[48.5, 55.7]], none, [[44.8, 45.3], [64.8, 68]], [[20, 31]], [[83, 90]], [[50, 52]], none, none];
  assertEquals(whoseEyes({ ready: pale, down: fell }, at(full, real), all), 2);
  // The moment it was full was not read as such: its top says it all the same.
  assertEquals(whoseEyes({ ready: pale, down: fell }, at([], real), all), 2);
});

Deno.test("who went down at each splat: the closest fall of the other side, once", () => {
  const down: [number, number][][] = [[[5, 12]], [], [], [], [[10, 18], [40, 47]], [[11, 18]], [], [[70, 77]]];
  assertEquals(victims([10.2, 11.1, 40, 55, 69], down, 0), [[10.2, 4], [11.1, 5], [40, 4], [55, null], [69, null]]);
  assertEquals(victims([5.2], down, 1), [[5.2, 0]], "seen by one of theirs");
});

Deno.test("the gauge and the splats of a match, on its own clock", () => {
  const e = new Eyes(), zero = 330; // starts at 30
  for (let i = 0; i < 260; i++) {
    const t = 28 + i * 0.25, m = t - 30, ready = m >= 40 && m < 50;
    e.add(t, drawGauge(m < 0 ? 0 : ready ? 1 : m < 40 ? m / 42 : 0, { ready, seed: 1 + i % 5 }), drawFeed([null, m >= 20 && m < 25 ? "KAZE" : null], { seed: 1 + i % 5 }));
  }
  const b = e.between(zero, -300, -240);
  assertEquals([b.kills, b.ready.map((x) => x.map(Math.round))], [[-280], [[-260, -250]]]);
  assert_(b.gauge.length < 45, "a point when the needle moves, not one per picture");

  // Two teammates with the same weapon and as many deaths: the gauge tells which one is the player.
  const S = (ord: number, team: string, isSelf = false) => ({ ord, team, deaths: 1, kills: isSelf ? 1 : 0, isSelf, weaponId: "x" }), players = [S(0, "us", true), S(1, "us"), S(2, "us"), S(3, "us"), S(4, "them"), S(5, "them"), S(6, "them"), S(7, "them")];
  const raw = { zero, from: -300, to: -240, down: [[[-290, -282]], [[-255, -247]], [[-295, -288]], [[-270, -262]], [[-280.2, -272]], [[-250, -243]], [[-260, -252]], [[-298, -290]]], ready: [[], [], [[-260, -250]], [], [], [], [], []], counts: [null, null], hold: [[], []], blind: [], ink: [null, null], eyes: b };
  const film = settle(raw, { rule: "zones", duration: 60, players })!;
  assertEquals([film.who[2], film.sure[0], film.check.kills], [0, true, [1, 1]]);
  assertEquals(film.eyes!.kills, [[20, 4]]);
  assert_(Math.abs(gaugeAt(film, 21)! - 50) <= 5 && gaugeAt({ ...film, eyes: null }, 21) === null);

  // A match of the history, played in a file that no folder knows: what the player's own eyes say stays with the match, and what somebody else's say does not.
  const guns = players.map((p) => ({ ...p, weaponId: `w${p.ord}` })), like = [2, 1, 0, 3, 4, 5, 6, 7].map((o) => Object.fromEntries(guns.map((p) => [p.weaponId, p.ord === o ? 1 : 0.2])));
  const read = { raw, like, turf: false, segs: [[0, 60, 0]] }, d = { rule: "zones", duration: 60, players: guns, film: null };
  const own = asKnown(read, d, "")!, other = asKnown(read, { ...d, players: guns.map((p) => ({ ...p, isSelf: p.ord === 1 })) }, "")!;
  assertEquals([own.view.who, own.film!.eyes?.kills, own.film!.eyes?.gauge.length], [0, [[20, 4]], film.eyes!.gauge.length]);
  assertEquals([other.view.who, other.film!.eyes, other.view.eyes.kills], [0, null, [[20, 4]]]);
  // One that has its film already is left as it is, once it has its eyes.
  assertEquals(asKnown(read, { ...d, film: other.film }, "")!.film, own.film);
  assertEquals([asKnown(read, { ...d, film: own.film }, "")!.film, asKnown(read, { ...d, film: other.film, players: guns.map((p) => ({ ...p, isSelf: p.ord === 1 })) }, "")!.film], [null, null]);
});

Deno.test("splats in a row", () => {
  const f = (kills: [number, number | null][]) => ({ eyes: { gauge: [], kills } }) as unknown as Parameters<typeof streaks>[0];
  assertEquals(streaks(f([[10, 4], [13, 5], [17, null], [40, 4], [60, 6], [64, 7]])), [{ from: 10, to: 17, who: [4, 5, null] }, { from: 60, to: 64, who: [6, 7] }]);
  assertEquals(streaks({ eyes: null } as unknown as Parameters<typeof streaks>[0]), []);
});
