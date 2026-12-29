import { assert_, assertEquals } from "./_assert.ts";
import { gunOf, likeEach, prepare } from "../app/ui/js/vision/icons.js";
import { finish, ICON, Tracker } from "../app/ui/js/vision/track.js";
import { draw, type Place } from "./vision_draw.ts";

type C = [number, number, number];
type Bit = [x0: number, y0: number, x1: number, y1: number, c: C];
const id = (n: number) => btoa(`Weapon-${n}`), INK: C = [186, 176, 52], S = 64;
/** A weapon of our own, made of blocks, as SplatNet would give its picture; `z`: drawn that much larger around its middle. */
function picture(bits: Bit[], z = 1) {
  const data = new Uint8ClampedArray(S * S * 4), k = (v: number) => (v - S / 2) / z + S / 2;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) for (const [a, b, c, d, col] of bits) if (k(x) >= a && k(x) < c && k(y) >= b && k(y) < d) data.set([...col, 255], (y * S + x) * 4);
  return { data, width: S, height: S };
}
/** The icon as it is read: the weapon on the ink, softened by the video. */
function icon(bits: Bit[], z: number, soft: number): Uint8ClampedArray {
  const art = prepare(picture(bits, z)), M = ICON + 12, at = (x: number, y: number, c: number) => {
    const q = ((y + 6) * M + x + 6) * 4;
    return art[q + c] + (1 - art[q + 3]) * INK[c];
  }, out = new Uint8ClampedArray(ICON * ICON * 3);
  for (let y = 0; y < ICON; y++) for (let x = 0; x < ICON; x++) for (let c = 0; c < 3; c++) {
    let s = 0, w = 0;
    for (let j = -soft; j <= soft; j++) for (let i = -soft; i <= soft; i++) s += at(Math.min(ICON + 5, Math.max(-6, x + i)), Math.min(ICON + 5, Math.max(-6, y + j)), c), w++;
    out[(y * ICON + x) * 3 + c] = s / w;
  }
  return out;
}
const GREY: C = [214, 220, 218], DARK: C = [30, 30, 34];
/** Two long tools that differ by a handle, a hook and how thick they are, and one that has nothing to do with them. */
const PURPLE: C = [84, 60, 170], ORANGE: C = [240, 120, 40], LONG: Bit[] = [[8, 18, 56, 27, GREY], [30, 27, 34, 50, PURPLE], [5, 18, 8, 32, PURPLE]], THICK: Bit[] = [[6, 15, 58, 29, GREY], [30, 29, 34, 50, ORANGE], [4, 24, 7, 30, ORANGE]], ROUND: Bit[] = [[16, 14, 46, 44, DARK], [22, 20, 40, 38, [90, 200, 210]]];

Deno.test("two weapons that look alike are told apart by what differs from one to the other, even when the game draws one of them thicker than its picture", () => {
  const art = new Map([[id(1010), prepare(picture(LONG))], [id(1000), prepare(picture(THICK))], [id(200), prepare(picture(ROUND))]]);
  // The long one, nearly as thick as the other, on a soft picture: only its purple handle and its hook say which one it is.
  const seen: Bit[] = [[7, 16, 57, 28, GREY], [30, 28, 34, 50, PURPLE], [4, 18, 7, 32, PURPLE]];
  for (const [name, bits, no] of [["long", LONG, 1010], ["thick", THICK, 1000], ["round", ROUND, 200], ["long, drawn thick", seen, 1010]] as [string, Bit[], number][]) for (const soft of [0, 1, 2]) {
    const like = likeEach(icon(bits, 1, soft), INK, art);
    assertEquals(gunOf(like), id(no), `${name} ${soft} ${JSON.stringify(like)}`);
  }
});

Deno.test("a weapon that covers its icon has its picture all the same, even when the video changes the colours a little", () => {
  // Hardly any ink to be seen under it, on the third place: neither alive for sure, nor down.
  const tr = new Tracker({ rule: "turf" }), UP = Array(8).fill("up") as Place[];
  for (let i = 0; i < 40; i++) {
    const px = draw({ sec: 170 - Math.floor(i / 4), places: UP, seed: i + 1 });
    for (let y = 48; y < 72; y++) for (let x = 257 - 24; x < 257 + 24; x++) {
      const p = (y * 800 + x) * 4, v = (x + y) % 11 < 9 ? [138, 131, 124] : [225, 107, 54];
      px.set(v, p);
    }
    tr.add(i / 4, px);
  }
  const raw = finish(tr.cur)!;
  assertEquals([raw.down[2].length, raw.art.map((a: unknown) => !!a)], [0, Array(8).fill(true)]);
  assert_(raw.art[2]!.n >= 3);
});
