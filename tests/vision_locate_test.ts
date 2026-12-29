import { assert_ } from "./_assert.ts";
import { draw, type Place } from "./vision_draw.ts";
import { STRIP } from "../app/ui/js/vision/hud.js";
import { locate, sampler } from "../app/ui/js/vision/locate.js";

type Rect = { x: number; y: number; w: number };
const EIGHT = Array(8).fill("up") as Place[];

/** What a window shows at one second of the match: the game at `at` (parts of the 16:9 frame around the window), its bars and its page around. */
function shot(W: number, H: number, at: Rect, sec: number) {
  const V = Math.max(W, H * 16 / 9), px = new Uint8ClampedArray(W * H * 4), strip = draw({ sec, places: EIGHT, seed: 5 }), k = at.w * V / 1280, X = at.x * V, Y = at.y * V * 9 / 16;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 4, u = (x + 0.5 - X) / k, v = (y + 0.5 - Y) / k, game = u >= 0 && v >= 0 && u < 1280 && v < 720, inside = game && v < STRIP.h && u >= STRIP.x && u < STRIP.x + STRIP.w;
      if (inside) {
        const q = (Math.floor(v) * STRIP.w + Math.floor(u - STRIP.x)) * 4;
        px[p] = strip[q], px[p + 1] = strip[q + 1], px[p + 2] = strip[q + 2];
      } else px[p] = game ? 90 + 60 * Math.sin(u / 40 + sec) : 24, px[p + 1] = game ? 110 + 50 * Math.sin(v / 30) : 24, px[p + 2] = game ? 130 : 27;
      px[p + 3] = 255;
    }
  }
  // The same, small, in a frame of 960 x 540.
  const small = new Uint8ClampedArray(960 * 540 * 4), z = V / 960;
  for (let y = 0; y < 540; y++) {
    for (let x = 0; x < 960; x++) {
      const p = (y * 960 + x) * 4, x0 = Math.floor(x * z), y0 = Math.floor(y * z);
      small[p + 3] = 255;
      if (x0 >= W || y0 >= H) continue;
      for (let c = 0; c < 3; c++) {
        let n = 0, s = 0;
        for (let j = y0; j < Math.min(H, Math.max(y0 + 1, Math.floor((y + 1) * z))); j++) for (let i = x0; i < Math.min(W, Math.max(x0 + 1, Math.floor((x + 1) * z))); i++) s += px[(j * W + i) * 4 + c], n++;
        small[p + c] = s / n;
      }
    }
  }
  return { small, strip: sampler(px, W, H, V) };
}
const look = (W: number, H: number, at: Rect, live: boolean, sec = (t: number) => 200 - t) => locate([0, 1, 2, 3].map((t) => ({ t, ...shot(W, H, at, sec(t)) })), 960, 540, { live });
const right = (r: { rect: Rect } | null, at: Rect) => assert_(!!r && Math.abs(r.rect.x - at.x) < 0.006 && Math.abs(r.rect.y - at.y) < 0.008 && Math.abs(r.rect.w - at.w) < 0.012, JSON.stringify({ found: r?.rect, at }));

Deno.test("the game is found in a recording, whole or inside a scene", async () => {
  for (const at of [{ x: 0, y: 0, w: 1 }, { x: 0.12, y: 0.05, w: 0.7 }]) right(await look(1280, 720, at, false), at);
});

Deno.test("the game is found in the window of a stream, among a page, large or small", async () => {
  for (const at of [{ x: 0.03, y: 0.12, w: 0.6 }, { x: 0.0313, y: 0.1204, w: 0.4 }, { x: 0.365, y: 0.278, w: 0.4 }]) right(await look(1920, 1080, at, true), at);
});

Deno.test("a video whose bottom and side go out of the window is found all the same: the clock and the eight icons are there", async () => {
  const at = { x: 0.001, y: 0.06, w: 0.98 };
  right(await look(1280, 812, at, true), at);
});

Deno.test("the clock that waits at five minutes is one: the game is found before the match starts; the same clock on pause at another time is not", async () => {
  const at = { x: 0.03, y: 0.12, w: 0.6 };
  right(await look(1920, 1080, at, true, () => 300), at);
  assert_(await look(1920, 1080, at, true, () => 212) === null);
});
