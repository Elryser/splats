// A strip drawn by the tests (1.9.5): the same layout as the game's, with shapes of our own. No picture of the game is kept in
// this repository. The digits are those of DejaVu Sans Condensed Bold, 15 x 23 dots, one hexadecimal number per line.
import { iconAt, STRIP } from "../app/ui/js/vision/hud.js";
import { GAUGE } from "../app/ui/js/vision/gauge.js";
import { FEED } from "../app/ui/js/vision/feed.js";

const DIGITS = [
  "1e0.7f8.ffc.1ffc.3f3e.3e1e.3c1f.3c1f.7c1f.7c1f.7c1f.7c1f.7c1f.7c1f.7c1f.3c1f.3c1f.3e1e.3e3e.1ffc.ffc.7f8.3e0",
  "7c0.1fc0.1fc0.1fc0.1fc0.1c0.1c0.1c0.1c0.1c0.1c0.1c0.1c0.1c0.1c0.1c0.1c0.1c0.1e0.1ffc.1ffc.1ffc.1ffc",
  "7e0.3ff8.7ffc.7ffe.78fe.603f.3f.3f.3f.3e.7e.7c.f8.1f0.3e0.fc0.1f80.3f00.7f00.7fff.7fff.7fff.7fff",
  "7e0.3ff8.3ffc.3ffe.307e.3e.3e.3e.3e.7fc.ff8.7f8.7fc.7e.3e.1f.1f.3f.707e.7ffe.7ffc.7ff8.1fe0",
  "f8.1f8.1f8.3f8.3f8.7f8.778.f78.e78.1e78.1c78.3c78.3878.7078.78fc.7fff.7fff.7fff.7fff.78.78.78.78",
  "3ffc.3ffe.3ffe.3ffe.3c00.3c00.3c00.3c80.3ff8.3ffc.3ffe.3cfe.3f.3f.1f.1f.1f.403f.707e.7ffe.7ffc.7ff8.fe0",
  "f8.7fe.ffe.1ffe.1f06.3e00.3c00.3c00.7df0.7ffc.7ffc.7ffe.7e3f.7e1f.7c1f.7c1f.3c1f.3e1f.3e3e.1ffe.1ffc.ff8.3e0",
  "7fff.7fff.7fff.7fff.2fbe.3e.3e.7c.7c.78.f8.f8.1f0.1f0.1e0.3e0.3e0.7c0.7c0.7c0.f80.f80.f00",
  "3e0.ff8.1ffc.3ffe.3e3e.3c1e.3c1e.3c1e.3e3e.1ffc.ff8.ff8.3ffc.3e3e.7c1e.7c1f.7c1f.7c1f.7c3e.3ffe.3ffc.1ff8.7f0",
  "3c0.ff0.1ff8.3ffc.3e3c.3c3e.7c1e.7c1e.7c1f.7c3f.3c3f.3fff.1fff.1fff.7de.1e.1e.3e.107c.1ffc.1ff8.1ff0.fc0",
].map((s) => s.split(".").map((v) => parseInt(v, 16)));
type C = [number, number, number];
export type Place = "up" | "down" | "ready";
export type Look = { sec: number; places: Place[]; spacing?: number; inks?: [C, C]; counts?: [number, number] | null; hold?: 0 | 1 | null; seed?: number; map?: boolean };

/** One strip, RGBA, on a moving background. */
export function draw(o: Look): Uint8ClampedArray {
  const { w: W, h: H } = STRIP, px = new Uint8ClampedArray(W * H * 4), inks = o.inks ?? [[225, 107, 54], [62, 64, 196]], s = o.spacing ?? 58;
  let r = (o.seed ?? 1) * 7919 % 2147483647;
  const rnd = () => (r = r * 48271 % 2147483647) / 2147483647;
  const base: C[] = Array.from({ length: 12 }, () => [rnd() * 255, rnd() * 255, rnd() * 255]);
  const put = (x: number, y: number, c: C) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const p = (Math.floor(y) * W + Math.floor(x)) * 4;
    px[p] = c[0], px[p + 1] = c[1], px[p + 2] = c[2], px[p + 3] = 255;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, base[(Math.floor((x + o.sec * 13) / 70) + Math.floor(y / 50)) % 12]);
  if (o.map) return px;
  const rect = (x0: number, y0: number, x1: number, y1: number, c: C) => {
    for (let y = Math.round(y0); y < y1; y++) for (let x = Math.round(x0); x < x1; x++) put(x, y, c);
  };
  const number = (text: string, x: number, y: number, k: number, pitch: number, c: C) => {
    [...text].forEach((ch, i) => {
      const g = DIGITS[Number(ch)];
      for (let v = 0; v < 23 * k; v++) for (let u = 0; u < 15 * k; u++) if ((g[Math.floor(v / k)] >> (14 - Math.floor(u / k))) & 1) put(x + i * pitch + u, y + v, c);
    });
  };
  for (let k = 0; k < 8; k++) {
    const { x, s: z } = iconAt(k, s), ink = inks[k < 4 ? 0 : 1], st = o.places[k], f = z / 64;
    const body: C = st === "down" ? [18, 18, 20] : st === "ready" ? ink.map((v) => v + (255 - v) * 0.35) as C : ink;
    rect(x - z / 2, 50, x + z / 2, 60, st === "down" ? [30, 30, 32] : ink.map((v) => v * 0.45) as C);
    for (let y = 0; y < 36 * f; y++) rect(x - y * 0.75, 76 - 62 * f + y, x + y * 0.75, 77 - 62 * f + y, body);
    rect(x - 0.37 * z, 76 - 26 * f, x + 0.37 * z, 76, body);
    rect(x - 14 * f, 40, x + 14 * f, 40 + 14 * f, st === "down" ? [120, 120, 122] : [230, 230, 232]);
    if (st === "down") for (let d = -24 * f; d < 24 * f; d++) for (const e of [1, -1]) rect(x + d - 2, 48 + d * e - 2, x + d + 2, 48 + d * e + 2, [110, 110, 112]);
  }
  rect(357, 30, 440, 70, [24, 24, 28]);
  const m = Math.floor(o.sec / 60), q = String(o.sec % 60).padStart(2, "0");
  number(String(m), 371, 38, 1, 15, [250, 250, 250]);
  number(q, 397, 38, 1, 15, [250, 250, 250]);
  rect(390, 44, 394, 48, [250, 250, 250]);
  rect(390, 54, 394, 58, [250, 250, 250]);
  o.counts?.forEach((n, i) => {
    const cx = i ? 475 : 325, on = o.hold === i, text = String(n), ink = inks[i].map((v) => v + (255 - v) * 0.3) as C;
    rect(cx - 36, 86, cx + 36, 139, on ? inks[i].map((v) => v + (255 - v) * 0.2) as C : [14, 14, 16]);
    number(text, cx - (text.length * 17.7) / 2 + 0.4, 107.5, 17 / 15, 17.7, on ? [252, 252, 252] : ink);
  });
  return px;
}

/** A picture of `w` x `h` with a moving background, and a way to write on it. */
function board(w: number, h: number, seed: number) {
  const px = new Uint8ClampedArray(w * h * 4);
  let r = seed * 7919 % 2147483647;
  const rnd = () => (r = r * 48271 % 2147483647) / 2147483647, base: C[] = Array.from({ length: 7 }, () => [90 + rnd() * 160, 60 + rnd() * 190, 60 + rnd() * 190]);
  const put = (x: number, y: number, c: C) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const p = (Math.floor(y) * w + Math.floor(x)) * 4;
    px[p] = c[0], px[p + 1] = c[1], px[p + 2] = c[2], px[p + 3] = 255;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) put(x, y, base[(Math.floor(x / 60) + Math.floor(y / 40) * 3 + seed) % 7]);
  return { px, put };
}

/** The gauge: a black dial and its bars up to `fill`, white once it is ready. */
export function drawGauge(fill: number, o: { ready?: boolean; seed?: number; none?: boolean } = {}): Uint8ClampedArray {
  const { px, put } = board(GAUGE.w, GAUGE.h, o.seed ?? 3);
  if (o.none) return px;
  for (let y = 0; y < GAUGE.h; y++) for (let x = 0; x < GAUGE.w; x++) {
    const dx = x - 64.5, dy = y - 65, r = Math.hypot(dx, dy), a = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
    if (r > 58) continue;
    const bar = r > 36 && r < 49 && a > 4 && a < 4 + 280 * fill && a % 10 < 7.4;
    put(x, y, bar ? (o.ready ? [240, 225, 245] : [246, 170, 40]) : Math.hypot(dx, dy + 2) < 12 ? [225, 107, 54] : [22, 22, 26]);
  }
  return px;
}

/** The bars of the splats: a word for each row, the upper one then the lower one; null for no bar. */
export function drawFeed(rows: [string | null, string | null], o: { seed?: number; slide?: number; over?: boolean } = {}): Uint8ClampedArray {
  const { px, put } = board(FEED.w, FEED.h, o.seed ?? 5);
  rows.forEach((word, i) => {
    if (word === null) return;
    const top = i ? 54 : 11, dx = i ? -(o.slide ?? 0) : 0;
    for (let y = top; y < top + 36; y++) for (let x = 28; x < 370; x++) put(x + dx, y, [20, 20, 24]);
    for (let y = top + 9; y < top + 27; y++) for (let x = 44; x < 62; x++) put(x + dx, y, [245, 245, 245]);
    for (let y = top + 9; y < top + 27; y++) for (let x = 66; x < 82; x++) put(x + dx, y, [225, 107, 54]);
    // Letters of our own: upright strokes whose places depend on the word, after the part common to all.
    const text = `########${word}`, w = text.length * 13;
    [...text].forEach((ch, n) => {
      const code = ch.charCodeAt(0), x0 = 226 - w / 2 + n * 13;
      for (let b = 0; b < 4; b++) if ((code >> b) & 1 || b === 0) for (let y = top + 10 + (code % 5); y < top + 28; y++) for (let x = 0; x < 2.6; x++) put(x0 + b * 2.8 + x + dx, y, [250, 250, 250]);
      for (let x = 0; x < 10; x++) for (let y = 0; y < 3; y++) put(x0 + x + dx, top + 10 + ((code * 7) % 14) + y, [250, 250, 250]);
    });
  });
  if (o.over) for (let y = 40; y < 84; y++) for (let x = 90; x < 300; x++) put(x, y, x % 9 < 3 ? [240, 240, 240] : [8, 8, 8]);
  return px;
}
