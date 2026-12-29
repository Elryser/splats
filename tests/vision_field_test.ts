// Where the video is in a window before any clock shows (1.9.8): drawn windows, a page that stands still around something that moves.
import { assert_, assertEquals } from "./_assert.ts";
import { better, Field, SEEN } from "../app/ui/js/vision/field.js";

const { w: W, h: H } = SEEN;
/** A window with a video at (x, y), `w` wide: lines of text that stay, a chat that goes up, and in the video whatever moves; `still`: the video as well stands still. */
function windowOf(x: number, y: number, w: number, i: number, still = false) {
  const px = new Uint8ClampedArray(W * H * 4).fill(20), h = Math.round((w * 9) / 16), put = (X: number, Y: number, v: number) => {
    if (X < 0 || Y < 0 || X >= W || Y >= H) return;
    px.fill(v, (Y * W + X) * 4, (Y * W + X) * 4 + 3);
  };
  for (let Y = y + h + 12; Y < H; Y += 9) for (let X = x; X < x + w * 0.8; X++) if ((X * 7 + Y * 13) % 5 < 2) put(X, Y, 200), put(X, Y + 3, 200);
  for (let Y = 0; Y < H; Y += 9) for (let X = x + w + 10; X < W - 8; X++) if (((X * 11 + (Y / 9 + Math.floor(i / 2)) * 17) % 7) < 2) put(X, Y, 190), put(X, Y + 2, 190);
  for (let Y = 0; Y < h; Y++) for (let X = 0; X < w; X++) put(x + X, y + Y, 60 + ((Math.floor((X + (still ? 0 : i * 23)) / 9) * 53 + Math.floor((Y + (still ? 0 : i * 11)) / 7) * 31) % 150));
  return px;
}
const seen = (x: number, y: number, w: number, n: number, still = false) => {
  const f = new Field();
  let at = null;
  for (let i = 0; i < n; i++) f.add(windowOf(x, y, w, i, still)), at = f.place();
  return at;
};

Deno.test("the video of a window is found by what moves, whatever stands or scrolls around it", () => {
  for (const [x, y, w] of [[31, 44, 611], [0, 0, 960], [170, 90, 334], [12, 3, 777]]) {
    const at = seen(x, y, w, 7);
    // Within two points of a game of 1280.
    assert_(!!at && [at.x * W - x, at.y * H - y, (at.x + at.w) * W - x - w].every((d) => Math.abs(d) <= (2.6 * w) / 1280 + 0.5), JSON.stringify([x, y, w, at && [at.x * W, at.y * H, at.w * W]]));
  }
});

Deno.test("nothing is said of a window that stands still, nor from one or two pictures", () => {
  assertEquals([seen(31, 44, 611, 8, true), seen(31, 44, 611, 3)], [null, null]);
});

Deno.test("the window is scrolled: the video is followed where it goes", () => {
  const f = new Field();
  for (let i = 0; i < 8; i++) f.add(windowOf(31, 90, 611, i)), f.place();
  let at = null;
  for (let i = 8; i < 30; i++) f.add(windowOf(31, 20, 611, i)), at = f.place();
  assert_(!!at && Math.abs(at.y * H - 20) <= 1.5, JSON.stringify(at));
});

Deno.test("the place of the last time stays as long as it is in the video; it gives way once the video is elsewhere", () => {
  const video = { x: 0.05, y: 0.1, w: 0.7 };
  // A cast shows the game smaller, among its own drawings; the video itself; somewhere else in the window.
  assertEquals([better({ x: 0.12, y: 0.13, w: 0.5 }, video), better({ x: 0.052, y: 0.101, w: 0.699 }, video), better({ x: 0.4, y: 0.35, w: 0.6 }, video)], [null, null, video]);
  assertEquals([better(null, video), better({ x: 0.05, y: 0.1, w: 0.1 }, video)], [video, video]);
});
