// The black and the white of the picture (1.9.8). A capture card set to the wrong range, a screen in HDR, a player that softens everything: the game is there, paler
// or darker than it is, and what tells an icon that is down from one that is not is gone. The box of the clock is black and its digits are white in every match:
// what they look like says how to put the rest right.
import { STRIP } from "./hud.js";

/** The inside of the clock's box; how many looks are kept, and how many are needed. */
const BOX = { x: 364, y: 34, w: 70, h: 32 }, KEPT = 15, LEAST = 3;
/** The black and the white of a clear picture; those that are left as they are: everything was measured on videos between them. */
const BLACK = 14, WHITE = 250, DARK = 48, PALE = 222;
/** This close to them, the opened map is clear as it is. */
const NEAR = 11;

const middle = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];

export class Light {
  constructor() {
    /** @type {{ black: number, white: number }[]} */
    this.seen = [];
    /** @type {Uint8ClampedArray | null} what each value becomes; null while the picture is as it should be */
    this.map = null;
    /** The same for the opened map. @type {{ was: { black: number, white: number }, map: Uint8ClampedArray } | null} */
    this.exact = null;
  }
  /** The clock is on the picture. @param {ArrayLike<number>} strip @param {number} sec what it shows: its digits turn yellow in the last seconds */
  see(strip, sec) {
    if (sec <= 10) return;
    const l = [];
    for (let y = BOX.y; y < BOX.y + BOX.h; y++) for (let x = BOX.x, p = (y * STRIP.w + x) * 4; x < BOX.x + BOX.w; x++, p += 4) l.push(Math.max(strip[p], strip[p + 1], strip[p + 2]));
    l.sort((a, b) => a - b);
    this.seen.push({ black: l[Math.floor(l.length * 0.2)], white: l[Math.floor(l.length * 0.97)] });
    if (this.seen.length > KEPT) this.seen.shift();
    if (this.seen.length < LEAST) return;
    const black = middle(this.seen.map((s) => s.black)), white = middle(this.seen.map((s) => s.white)), was = this.was;
    // From one look to the next it moves by a shade: the same picture is not put right in two ways.
    if (was && Math.abs(was.black - black) < 6 && Math.abs(was.white - white) < 6) return;
    this.was = { black, white };
    if ((black <= DARK && white >= PALE) || white - black < 60) return void (this.map = null);
    this.map = straight(black, white);
  }
  /** The same part of the picture, as a clear video would show it. @template {ArrayLike<number> | null} T @param {T} px @returns {T} */
  fix(px) {
    return this.map && px ? through(this.map, px) : px;
  }
  /** The opened map: its greys tell the ground from the rest, so its black and its white are always those of the game. @template {ArrayLike<number> | null} T @param {T} px @returns {T} */
  clear(px) {
    const { was } = this;
    if (!px || !was || was.white - was.black < 60 || (Math.abs(was.black - BLACK) < NEAR && Math.abs(was.white - WHITE) < NEAR)) return px;
    if (this.exact?.was !== was) this.exact = { was, map: straight(was.black, was.white) };
    return through(this.exact.map, px);
  }
}
/** What each value becomes. @param {number} black @param {number} white */
const straight = (black, white) => Uint8ClampedArray.from({ length: 256 }, (_, v) => BLACK + ((v - black) * (WHITE - BLACK)) / (white - black));
/** @template {ArrayLike<number>} T @param {Uint8ClampedArray} map @param {T} px @returns {T} */
function through(map, px) {
  const out = new Uint8ClampedArray(px.length);
  for (let i = 0; i < px.length; i += 4) {
    out[i] = map[px[i]];
    out[i + 1] = map[px[i + 1]];
    out[i + 2] = map[px[i + 2]];
    out[i + 3] = 255;
  }
  return /** @type {any} */ (out);
}
