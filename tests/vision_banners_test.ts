import { assert_, assertEquals } from "./_assert.ts";
import { COLUMNS, drawBanners, HEAVY, page, write } from "./name_draw.ts";
import { draw, drawRail, drawTop } from "./vision_draw.ts";
import { Banners, bannersIn } from "../app/ui/js/vision/banners.js";
import { STRIP } from "../app/ui/js/vision/hud.js";
import { RAIL } from "../app/ui/js/vision/rail.js";
import { filmOfAny, Watcher } from "../app/ui/js/vision/watcher.js";
import { letters, lineAt, pack, type Pic, SAME_NAME, sameName } from "../app/ui/js/vision/names.js";

const EIGHT = ["Kiri", "Senavo", "Ora", "Milomel", "Vex", "Juno ab", "Tal", "Rheadux"];
/** The same letters, alone on a dark ground, at the size a name is kept at. */
const alone = (name: string): Pic => {
  const px = page(400, 60);
  write(px, 400, name, 10, 14, 24, HEAVY);
  const step = 24 / 17.5, line = lineAt(px, 400, 4, 14 - 3.6 * step, step, 190), at = letters(line)!;
  return pack(line, at[0], at[1]);
};
const seen = (o: Parameters<typeof drawBanners>[1] = {}, names = EIGHT) => COLUMNS.map(drawBanners(names, o));
/** The eight of a match, as they were read in an earlier one: the same players elsewhere, each on another banner. */
const WANTED = (() => {
  const b = new Banners(), moved = EIGHT.map((_, k) => EIGHT[(k + 3) % 8]);
  b.add(seen({ seed: 4 }, moved));
  return EIGHT.map((_, k) => b.names()![(k + 5) % 8]!);
})();

Deno.test("the banners before a match: the eight names, whatever is drawn behind them, from the first picture", () => {
  const b = new Banners();
  assert_(b.add(seen()));
  const l = b.names()!;
  assertEquals(l.map((p) => !!p), Array(8).fill(true));
  l.forEach((p, k) => {
    assert_(sameName(alone(EIGHT[k]), p!) > 0.72, `${EIGHT[k]} is written ${sameName(alone(EIGHT[k]), p!)}`);
    const v = WANTED.map((w) => sameName(w, p!));
    assert_(v[k] > SAME_NAME, `${EIGHT[k]}: ${v[k]}, ${p!.w} wide for ${WANTED[k].w}`);
    v.forEach((x, i) => i !== k && assert_(x < 0.75, `${EIGHT[k]} is not ${EIGHT[i]}: ${x}`));
  });
});
Deno.test("the banners: a game a little too large, too small, or a few dots aside is read all the same", () => {
  for (const o of [{ z: 1 }, { z: -1 }, { dx: 5, dy: 4 }, { dx: -6, dy: -5, z: -1 }, { z: 1.4, dy: 2 }]) {
    const b = new Banners();
    assert_(b.add(seen(o)), JSON.stringify(o));
    const l = b.names();
    assert_(!!l && l.every((p, k) => p && sameName(p, WANTED[k]) > 0.8), `${JSON.stringify(o)} ${JSON.stringify(b.fit)} ${l?.map((p, k) => (p ? sameName(p, WANTED[k]) : null))}`);
  }
});
Deno.test("the banners come in through a white veil: what was seen through it is forgotten", () => {
  const b = new Banners();
  for (const veil of [0.8, 0.6, 0.3]) b.add(seen({ veil }));
  for (let i = 0; i < 3; i++) assert_(b.add(seen({ seed: i })));
  assertEquals(b.n, 3);
  // And they go out the same way.
  assert_(b.add(seen({ veil: 0.5 })));
  assertEquals(b.n, 3);
  assert_(b.names()!.every((p, k) => p && sameName(p, WANTED[k]) > SAME_NAME));
});
Deno.test("no banners: a stage, a wall of one colour, the strip of a match, noise", () => {
  const cut = (px: Uint8ClampedArray) => COLUMNS.map((a) => {
    const o = new Uint8ClampedArray(a.w * a.h * 4);
    for (let y = 0; y < a.h; y++) o.set(px.subarray(((a.y + y) * 1280 + a.x) * 4, ((a.y + y) * 1280 + a.x + a.w) * 4), y * a.w * 4);
    return o;
  });
  const noise = page(1280, 720);
  let n = 7;
  for (let i = 0; i < noise.length; i++) if (i % 4 !== 3) noise[i] = (n = (n * 1103515245 + 12345) % 2147483648) % 256;
  const list = page(1280, 720, 40);
  // Eight rows as well, that lean the other way.
  for (let y = 190; y < 585; y++) for (let x = 0; x < 1280; x++) for (let c = 0; c < 3; c++) if (((y - 190 - x * 0.05) % 99 + 99) % 99 < 86) list[(y * 1280 + x) * 4 + c] = 210;
  for (const [what, px] of Object.entries({ grey: page(1280, 720, 130), black: page(1280, 720, 0), noise, list })) assertEquals([what, bannersIn(cut(px))], [what, null]);
  assertEquals(bannersIn(COLUMNS.map(drawTop("zones", { sec: 200, places: Array(8).fill("up") }))), null);
});

/** Somebody watches: what each second shows, five times per second. `on`: the second of a match, with its inks; `names`: the banners. */
type Shown = { on?: number; inks?: [number[], number[]]; names?: string[] };
const INKS: [number[], number[]][] = [[[204, 85, 32], [114, 30, 181]], [[36, 160, 70], [220, 60, 140]]];
function follow(at: (x: number) => Shown, end: number, look: (w: Watcher, x: number) => void) {
  const got: { cards: { names: (me: null) => (Pic | null)[] } }[] = [], w = new Watcher({ onMatch: (r) => got.push(r) });
  for (let i = 0; i < end * 5; i++) {
    const x = i / 5, s = at(x), strip = s.on === undefined ? null : draw({ sec: Math.max(0, 299 - Math.floor(s.on) + (s.on === 0 ? 1 : 0)), places: Array(8).fill("up"), inks: s.inks as never, counts: [Math.round(100 - s.on), 100], seed: Math.floor(i / 2) + 1 }), lines = s.names && drawBanners(s.names, { seed: i });
    w.look(50 + x, (a) => (a === STRIP ? strip ?? new Uint8ClampedArray(STRIP.w * STRIP.h * 4).fill(150) : a === RAIL ? drawRail(null, { seed: 3 }) : COLUMNS.includes(a) ? lines?.(a) ?? new Uint8ClampedArray(a.w * a.h * 4).fill(120) : new Uint8ClampedArray(a.w * a.h * 4).fill(180)) as Uint8ClampedArray<ArrayBuffer>);
    look(w, x);
  }
  w.close();
  return got;
}
const same = (l: (Pic | null)[], names: string[]) => l.every((p, k) => p && sameName(p, WANTED[EIGHT.indexOf(names[k])]) > SAME_NAME);
Deno.test("a stream: who plays is known before the match, from its first second, and each match keeps its own eight", () => {
  const other = [...EIGHT.slice(4), ...EIGHT.slice(0, 4)], none = Array(8).fill(null);
  // Banners, the match, others while the first one had left the picture, the second match; then a third one nobody announced.
  const at = (x: number): Shown => x < 4 ? { names: EIGHT } : x < 9 ? {} : x < 49 ? { on: x - 9, inks: INKS[0] } : x < 52 ? {} : x < 56 ? { names: other } : x < 60 ? {} : x < 100 ? { on: x - 60, inks: INKS[1] } : x < 150 ? {} : { on: x - 150, inks: [INKS[0][0], INKS[1][0]] };
  const seen: Record<string, unknown> = {};
  const got = follow(at, 190, (w, x) => {
    if (x === 1) seen.before = !!w.lineup && same(w.lineup.pics, EIGHT) && !w.cur;
    if (x === 9.4) seen.first = !!w.cur && same(w.cards!.names(null), EIGHT);
    if (x === 54) seen.next = [w.done.length, !!w.lineup && same(w.lineup.pics, other)];
    if (x === 60.4) seen.second = same(w.cards!.names(null), other);
    if (x === 151) seen.third = w.cards!.names(null);
  });
  assertEquals(seen, { before: true, first: true, next: [1, true], second: true, third: none });
  assertEquals(got.map((r) => r.cards.names(null).map(Boolean)), [none.map(() => true), none.map(() => true), none.map(() => false)]);
  assert_(same(got[0].cards.names(null), EIGHT) && same(got[1].cards.names(null), other));
  assert_(filmOfAny(got[0], { turf: false }) !== null);
});
