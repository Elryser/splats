import { assert_, assertEquals } from "./_assert.ts";
import { draw, drawRail, type Look, type Place } from "./vision_draw.ts";
import { readClock, STRIP } from "../app/ui/js/vision/hud.js";
import { RAIL } from "../app/ui/js/vision/rail.js";
import { GAUGE } from "../app/ui/js/vision/gauge.js";
import { FEED } from "../app/ui/js/vision/feed.js";
import { CAUSE } from "../app/ui/js/vision/cause.js";
import { descent, Falling } from "../app/ui/js/vision/track.js";
import { judged, winnerOf } from "../app/ui/js/vision/judge.js";
import { CARDS, mapOpen } from "../app/ui/js/vision/names.js";
import { Watcher, WHOLE } from "../app/ui/js/vision/watcher.js";

// What real recordings showed (1.9.7): a map opened in the middle of a match, cuts, an overtime that lasts, a counter badly read once.
type C = [number, number, number];
const INKS: [C, C] = [[204, 85, 32], [60, 64, 190]], GUNS = [1, 2, 3, 4, 5, 6, 7, 8], UP: Place[] = Array(8).fill("up"), nothing = new Map([GAUGE, FEED, CAUSE].map((a) => [a, new Uint8ClampedArray(a.w * a.h * 4).fill(180)]));
/** A whole picture: the opened map with its cards when `card`, the bar of the judges when `bar`, grey otherwise. */
function whole(o: { card?: boolean; bar?: number }) {
  const px = new Uint8ClampedArray(1280 * 720 * 4).fill(70), rect = (x0: number, y0: number, x1: number, y1: number, c: C) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) px.set([...c, 255], (y * 1280 + x) * 4);
  };
  // Three cards, and the fourth one crossed out: its player waits to come back.
  if (o.card) CARDS.own.forEach(({ x, y }, i) => {
    rect(x - 40, y - 8, x + 230, y + 40, [18, 18, 22]);
    for (let k = 0; k < 6; k++) rect(x + k * 14, y, x + k * 14 + 4, y + 18, [250, 250, 250]);
    if (i === 3) rect(x - 40, y + 4, x + 230, y + 16, INKS[0]);
  });
  if (o.bar !== undefined) {
    rect(42, 560, 1238, 682, [6, 6, 8]);
    if (o.bar >= 0) rect(42, 575, 42 + Math.round(1196 * o.bar), 682, INKS[0]), rect(42 + Math.round(1196 * o.bar), 575, 1238, 682, INKS[1]);
    else rect(42, 600, 380, 682, INKS[0]), rect(900, 600, 1238, 682, INKS[1]);
  }
  return px;
}
type At = { look: Partial<Look> | null; card?: boolean; bar?: number };
function watch(at: (t: number) => At, end: number, fps = 5) {
  const got: { from: number; to: number; whole: boolean; down: number[][][]; counts: number[][][] }[] = [], said: { won: number | null; share: number }[] = [], there: [number, boolean][] = [], w = new Watcher({ onMatch: (r) => got.push(r), onJudged: (v) => said.push(v) });
  for (let i = 0; i < end * fps; i++) {
    const o = at(i / fps), strip = draw({ sec: 0, places: UP, inks: INKS, guns: GUNS, seed: Math.floor(i / 2) + 1, ...(o.look ?? { map: true, card: o.card }) } as Look);
    there.push([i / fps, w.look(50 + i / fps, (a) => (a === STRIP ? strip : a === RAIL ? drawRail(null, { seed: 3 }) : a === WHOLE ? whole(o) : nothing.get(a)!) as Uint8ClampedArray<ArrayBuffer>)]);
  }
  w.close();
  return { got, said, there };
}
const sec = (left: number, more: Partial<Look> = {}): At => ({ look: { sec: Math.max(0, Math.floor(left)), counts: [100, 100], ...more } });

Deno.test("the clock has two dots: the name of an ally at its place, when the map is open, is not a time", () => {
  for (const seed of [1, 5, 9]) assert_((readClock(draw({ sec: 0, places: UP, map: true, card: true, seed }))?.sure ?? 0) < 0.3, `${seed}`);
  for (const s of [300, 287, 151, 60]) assertEquals([readClock(draw({ sec: s, places: UP, seed: s }))!.sec, readClock(draw({ sec: s, places: UP, seed: s }))!.sure > 0.9], [s, true]);
  assertEquals(readClock(draw({ sec: 9, places: UP, late: true }))!.sec, 9);
});

Deno.test("the map opened again and again, a cut of a dozen seconds, one match all along", () => {
  // Four times six seconds of map, then the recording jumps from 1:40 to 1:26.
  const { got } = watch((t) => {
    const left = t < 120 ? 220 - t : 206 - t;
    return t % 30 > 20 && t % 30 < 26 ? { look: null, card: true } : left > 40 ? sec(left, { places: UP.map((_, k) => (k === 2 && left < 190 && left > 182 ? "down" : k === 6 && left < 60 && left > 52 ? "down" : "up") as Place) }) : { look: null };
  }, 215);
  assertEquals([got.length, got[0].down.map((l) => l.length)], [1, [0, 0, 1, 0, 0, 0, 1, 0]]);
  assert_(got[0].from < -218 && got[0].to > -43, JSON.stringify([got[0].from, got[0].to]));
});

Deno.test("the special of each player: thrown at once, kept behind the opened map, lost, and neither the white of a death nor a flash", () => {
  // Seconds of the match when each place shines; the third one opens nothing: it only dies.
  const shine: [number, number][][] = [[[40, 40.5]], [[50, 78]], [], [[30, 36]], [[42, 42.2]], [], [], []], dead: [number, number][][] = [[], [], [[44, 52]], [[36, 44]], [], [], [], []];
  const ins = (l: [number, number][], m: number) => l.some(([a, b]) => m >= a && m < b);
  const { got } = watch((t) => {
    const m = t - 2, left = 300 - m;
    // The map is open for six seconds, and every icon is white for a moment.
    if (m >= 60 && m < 66) return { look: null, card: true };
    if (m > 90) return { look: null };
    const places = UP.map((_, k) => (ins(dead[k], m) ? "down" : ins(shine[k], m) || (m >= 82 && m < 82.4) || (k === 2 && m >= 43.8 && m < 44) ? "ready" : "up")) as Place[];
    return sec(Math.min(300, left), { places });
  }, 110);
  assertEquals(got.length, 1);
  const ready = (got[0] as unknown as { ready: number[][][] }).ready.map((l) => l.map(([a, b]) => [Math.round(a + 300), Math.round(b + 300)]));
  assertEquals(ready.map((l) => l.length), [1, 1, 0, 1, 1, 0, 0, 0], JSON.stringify(ready));
  assertEquals([ready[1][0], ready[3][0]], [[50, 78], [30, 36]]);
});
Deno.test("the next match, in the same inks and with other weapons, is another one", () => {
  const { got } = watch((t) => (t < 50 ? sec(190 - t) : t < 110 ? sec(250 - (t - 50), { guns: [9, 10, 11, 12, 13, 14, 15, 16] }) : { look: null }), 160);
  assertEquals(got.length, 2);
  // One of the two teams stays, the other one leaves for the next four.
  assertEquals(watch((t) => (t < 60 ? sec(70 - t) : t < 110 ? sec(300 - (t - 60), { guns: [1, 2, 3, 4, 13, 14, 15, 16] }) : { look: null }), 160).got.length, 2);
});

Deno.test("an overtime goes on behind the opened map; the judges then say who won a tie", () => {
  assertEquals([mapOpen(whole({ card: true })), mapOpen(whole({})), mapOpen(whole({ bar: 0.4 }))], [true, false, false]);
  const { got, said, there } = watch((t) => {
    if (t < 40) return sec(40 - t);
    if (t < 100) return t > 60 && t < 70 ? { look: null, card: true } : { look: { sec: 0, over: 0.4, counts: [100, 100] } };
    return t < 106 ? { look: null } : t < 110 ? { look: null, bar: -1 } : t < 114 ? { look: null, bar: 0.31 } : { look: null };
  }, 130);
  assertEquals([got.length, got[0].whole, said.length, said[0]?.won], [1, true, 1, 1]);
  // The strip is there without a clock, so whoever is followed still is; the map hides it (1.9.8).
  const share = (a: number, b: number) => there.filter(([t]) => t > a && t < b).reduce((n, [, v]) => n + Number(v), 0) / there.filter(([t]) => t > a && t < b).length;
  assertEquals([share(42, 60), share(61, 70), share(71, 99)], [1, 0, 1]);
  assert_(got[0].to > 56 && Math.abs(said[0].share - 0.31) < 0.02, JSON.stringify([got[0].to, said]));
});

Deno.test("the bar of the judges: full before it says anything, one side at a time, in any order", () => {
  const share = (o: number) => judged(whole({ bar: o }), INKS);
  assertEquals([share(-1), judged(whole({}), INKS), judged(whole({ bar: 1 }), [INKS[0], null])], [null, null, null]);
  assertEquals([1, 0].map(share), [1, 0]);
  assert_(Math.abs(share(0.63)! - 0.63) < 0.01 && Math.abs(judged(whole({ bar: 0.63 }), [INKS[1], INKS[0]])! - 0.37) < 0.01);
  assertEquals([0.63, 0.41, 0.505].map(winnerOf), [0, 1, null]);
  // A ground all in one ink is not the bar.
  const ground = new Uint8ClampedArray(1280 * 720 * 4);
  for (let i = 0; i < ground.length; i += 4) ground.set([...INKS[0], 255], i);
  assertEquals(judged(ground, INKS), null);
});

Deno.test("a counter as it goes: one badly read changes nothing, the way down is followed at once", () => {
  const f = new Falling(), run = (l: number[]) => l.map((n, i) => f.add(n, 0.9, (from + i) / 5)), from = 0;
  assertEquals(run([100, 100, 99, 98, 97, -1, 95]), [100, 100, 99, 98, 97, 97, 95]);
  assertEquals(run([95, 95, 95, 95, 44, 95, 7, 95]).at(-1), 95);
  // Twice the same mistake: back as soon as the true one is read again twice.
  assertEquals(run([95, 95, 95, 90, 90, 95, 95]).at(-1), 95);
  const g = new Falling(), at = (n: number, t: number) => g.add(n, 0.9, t);
  assertEquals([at(60, 0), at(60, 0.2), at(40, 0.4), at(40, 0.6), at(40, 0.8), at(40, 1)], [60, 60, 60, 60, 40, 40]);
});

Deno.test("the end of a counter: nothing comes after to say that the last pictures were badly read", () => {
  const l = (v: number[]) => v.map((n, i) => ({ t: i / 5, n, sure: 0.9 })), last = (v: number[]) => descent(l(v))!.at(-1)![1], plain = Array(60).fill(49);
  assertEquals([last([...plain, 44, 44, 44, 44]), last([...plain, 48, 47, 46]), last([...Array(60).fill(4), 0]), last([...plain, ...Array(12).fill(41)])], [49, 46, 0, 41]);
});

Deno.test("a video opened in the middle, then put back to its start: what nobody had read is written down, at its place", () => {
  // Opened at 1:40 for eight seconds, back to 4:50 for forty, then again where it was.
  const down = (left: number) => UP.map((_, k) => ((k === 2 && left < 280 && left > 272) || (k === 6 && left < 97 && left > 94) ? "down" : "up")) as Place[];
  const seen: string[] = [], at = (t: number) => (t < 8 ? 100 - t : t < 48 ? 290 - (t - 8) : 100 - (t - 48));
  const got: { from: number; to: number; top: number; down: number[][][]; blind: number[][] }[] = [];
  const w = new Watcher({ onMatch: (r) => got.push(r) });
  for (let i = 0; i < 60 * 5; i++) {
    const left = at(i / 5), strip = draw({ sec: Math.floor(left), counts: [100, 100], places: down(left), inks: INKS, guns: GUNS, seed: Math.floor(i / 2) + 1 } as Look);
    w.look(50 + i / 5, (a) => (a === STRIP ? strip : a === RAIL ? drawRail(null, { seed: 3 }) : a === WHOLE ? whole({}) : nothing.get(a)!) as Uint8ClampedArray<ArrayBuffer>);
    if (i % 5 === 0) seen.push(w.again ? "again" : "new");
  }
  // Read while it is new, "seen" once it is back where it had been.
  assertEquals([seen.slice(12, 46).includes("again"), seen.slice(51, 54).every((x) => x === "again")], [false, true]);
  // What happens there is told as it comes, not when the video gets back to where it was.
  assertEquals(w.instant!.list.map((x) => [x.id, x.k, Math.round(-x.t)]), [["down", 2, 280], ["down", 6, 97]]);
  w.close();
  assertEquals([got.length, got[0].top > 280, got[0].down.map((l) => l.length)], [1, true, [0, 0, 1, 0, 0, 0, 1, 0]]);
  assert_(got[0].from < -285 && got[0].to > -90 && got[0].blind.some(([a, b]) => a < -248 && b > -102), JSON.stringify([got[0].from, got[0].to, got[0].blind]));
});

Deno.test("another video put on a few seconds after the first one: another match, even before the inks are known", () => {
  // Two seconds of a match, then the middle of another one with other weapons.
  const { got } = watch((t) => (t < 2 ? sec(200 - t) : t < 40 ? sec(250 - (t - 2), { guns: [9, 10, 11, 12, 13, 14, 15, 16] }) : { look: null }), 90);
  assertEquals(got.map((r) => [Math.round(r.from / 5) * 5, Math.round(r.to / 5) * 5]), [[-250, -210]]);
});
