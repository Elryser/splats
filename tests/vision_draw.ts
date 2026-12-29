// A strip drawn by the tests (1.9.5): the same layout as the game's, with shapes of our own. No picture of the game is kept in
// this repository. The digits are those of DejaVu Sans Condensed Bold, 15 x 23 dots, one hexadecimal number per line.
import { STRIP } from "../app/ui/js/vision/hud.js";
import { GAUGE } from "../app/ui/js/vision/gauge.js";
import { FEED } from "../app/ui/js/vision/feed.js";
import { RAIL } from "../app/ui/js/vision/rail.js";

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
/** The 4 of the small numbers, open at the top. */
const OPEN4 = Array.from({ length: 23 }, (_, y) => Array.from({ length: 15 }, (_, x) => (y < 17 && x > 0 && x < 5) || (x > 9 && x < 14 && y > 6) || (y > 11 && y < 17 && x > 0) ? 1 << (14 - x) : 0).reduce((a, b) => a | b, 0));
type C = [number, number, number];
/** How far apart the game puts the icons, left and right, measured on whole matches of the four modes (1.9.7): as far on both sides while nobody is ahead, then one side grows. */
export const LAYOUTS = [[50.2, 64.3], [54, 61], [59, 59], [61, 54], [64.3, 50.2]];
/** The place and the size of an icon when those on the left are `left` apart; in between two layouts, somewhere on the way. */
export function seat(slot: number, left: number) {
  const i = Math.max(0, Math.min(LAYOUTS.length - 2, LAYOUTS.findLastIndex(([a]) => a <= left))), [a, b] = LAYOUTS[i], [c, d] = LAYOUTS[i + 1], right = b + ((left - a) / (c - a)) * (d - b);
  return slot < 4 ? { x: 316 - (3 - slot) * left, s: left } : { x: 484 + (slot - 4) * right, s: right };
}
export type Place = "up" | "down" | "ready";
export type Look = { sec: number; places: Place[]; spacing?: number; inks?: [C, C]; counts?: [number, number] | null; hold?: 0 | 1 | null; seed?: number; map?: boolean; /** larger digits, as in the last seconds */ late?: boolean; /** a word instead of the clock, on a box filled that much */ over?: number; /** the counters that much higher */ higher?: number; /** the special gauges, written above the icons */ charges?: (number | null)[]; /** the place of whoever carries the Rainmaker */ bear?: number; /** the map is open: the name of an ally, white on black, right where the clock was */ card?: boolean; /** what each of the eight holds, a shape for each number */ guns?: number[] };

/** One strip, RGBA, on a moving background. */
export function draw(o: Look): Uint8ClampedArray {
  const { w: W, h: H } = STRIP, px = new Uint8ClampedArray(W * H * 4), inks = o.inks ?? [[225, 107, 54], [62, 64, 196]], s = o.spacing ?? 59;
  let r = (o.seed ?? 1) * 7919 % 2147483647;
  const rnd = () => (r = r * 48271 % 2147483647) / 2147483647;
  const base: C[] = Array.from({ length: 12 }, () => [rnd() * 255, rnd() * 255, rnd() * 255]);
  const put = (x: number, y: number, c: C) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const p = (Math.floor(y) * W + Math.floor(x)) * 4;
    px[p] = c[0], px[p + 1] = c[1], px[p + 2] = c[2], px[p + 3] = 255;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, base[(Math.floor((x + o.sec * 13) / 70) + Math.floor(y / 50)) % 12]);
  const rect = (x0: number, y0: number, x1: number, y1: number, c: C) => {
    for (let y = Math.round(y0); y < y1; y++) for (let x = Math.round(x0); x < x1; x++) put(x, y, c);
  };
  if (o.map) {
    if (!o.card) return px;
    rect(230, 23, 570, 96, [20, 20, 24]);
    // Digits for letters: whatever it looks like, no two dots between the first and the second.
    [4, 8, 4, 7, 1, 7, 4].forEach((d, i) => DIGITS[d].forEach((g, v) => [...Array(15).keys()].forEach((u) => (g >> (14 - u)) & 1 && put(345 + i * 26 - (i > 1 ? 11 : 0) + u, 38 + v, [250, 250, 250]))));
    return px;
  }
  const number = (text: string, x: number, y: number, k: number, pitch: number, c: C) => {
    [...text].forEach((ch, i) => {
      const g = DIGITS[Number(ch)];
      for (let v = 0; v < 23 * k; v++) for (let u = 0; u < 15 * k; u++) if ((g[Math.floor(v / k)] >> (14 - Math.floor(u / k))) & 1) put(x + i * pitch + u, y + v, c);
    });
  };
  for (let k = 0; k < 8; k++) {
    const { x, s: z } = seat(k, s), ink = inks[k < 4 ? 0 : 1], st = o.places[k], f = z / 64;
    const body: C = st === "down" ? [18, 18, 20] : st === "ready" ? ink.map((v) => v + (255 - v) * 0.35) as C : ink;
    rect(x - z / 2, 50, x + z / 2, 60, st === "down" ? [30, 30, 32] : ink.map((v) => v * 0.45) as C);
    // The head, as pointed as the game's: 4 to 29 64ths on each side of the middle; it turns whiter than the body while the special is ready.
    const head = 74 - (64 - z) * 0.25 - z, white: C = st === "ready" ? ink.map((v) => v + (255 - v) * 0.55) as C : body;
    for (let y = Math.round(head + 3 * f); y < 77 - 26 * f; y++) {
      const half = Math.min(29, 4 + ((y - head) / f - 3) * 0.93) * f;
      rect(Math.round(x - half), y, Math.round(x + half), y + 1, white);
    }
    rect(x - 0.37 * z, 76 - 26 * f, x + 0.37 * z, 76, body);
    rect(x - 14 * f, 40, x + 14 * f, 40 + 14 * f, st === "down" ? [120, 120, 122] : [230, 230, 232]);
    // A weapon is a few blocks of its own.
    const g = o.guns?.[k];
    if (g !== undefined && st !== "down") for (let i = 0, q = g * 7919; i < 16; i++) {
      q = q * 48271 % 2147483647;
      const v = q % 3 ? 235 : 25;
      rect(x + ((i % 4) * 9 - 18) * f, 76 - 46 * f + Math.floor(i / 4) * 8 * f, x + ((i % 4) * 9 - 9) * f, 76 - 38 * f + Math.floor(i / 4) * 8 * f, [v, v, v]);
    }
    // Whoever carries the Rainmaker shows it in place of the weapon.
    if (o.bear === k) for (let y = 34; y < 60; y++) for (let u = -20; u < 20; u++) if (Math.hypot(u / 20, (y - 47) / 13) < 1) put(x + u * f, y, [206, 190, 24]);
    if (st === "down") for (let d = -24 * f; d < 24 * f; d++) for (const e of [1, -1]) rect(x + d - 2, 48 + d * e - 2, x + d + 2, 48 + d * e + 2, [110, 110, 112]);
  }
  o.charges?.forEach((n, k) => {
    if (n === null) return;
    const text = String(n), c = 0.75, x0 = seat(k, s).x + 14 - (text.length * 12) / 2, ink = inks[k < 4 ? 0 : 1];
    for (const [r, col] of [[2, [252, 252, 252]], [0, ink]] as [number, C][]) {
      [...text].forEach((ch, i) => {
        const g = ch === "4" ? OPEN4 : DIGITS[Number(ch)];
        for (let v = 0; v < 23 * c; v++) for (let u = 0; u < 15 * c; u++) if ((g[Math.floor(v / c)] >> (14 - Math.floor(u / c))) & 1) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) put(x0 + i * 12 + u + a, 14 + v + b, col);
      });
    }
  });
  rect(357, 29, 441, 73, [24, 24, 28]);
  const m = Math.floor(o.sec / 60), q = String(o.sec % 60).padStart(2, "0");
  if (o.over !== undefined) {
    // Strokes of our own for the word, on a box that fills with the ink of the side still playing for it.
    rect(357, 73 - 44 * o.over, 441, 73, inks[0]);
    for (let i = 0; i < 9; i++) rect(362 + i * 8.4, 40 + (i * 5) % 7, 366 + i * 8.4, 60, [255, 170, 40]);
  } else {
    const k = o.late ? 1.17 : 1, at = (x: number, y: number): [number, number] => [399.2 + (x - 399.2) * k, 49.6 + (y - 49.6) * k], c: C = o.late ? [250, 250, 170] : [250, 250, 250];
    number(String(m), ...at(371, 38), k, 15 * k, c);
    number(q, ...at(397, 38), k, 15 * k, c);
    rect(...at(390, 44), ...at(394, 48), c);
    rect(...at(390, 54), ...at(394, 58), c);
  }
  o.counts?.forEach((n, i) => {
    const cx = i ? 475 : 325, on = o.hold === i, text = String(n), ink = inks[i].map((v) => v + (255 - v) * 0.3) as C;
    const up = o.higher ?? 0;
    rect(cx - 36, 86 - up, cx + 36, 139 - up, on ? inks[i].map((v) => v + (255 - v) * 0.2) as C : [14, 14, 16]);
    number(text, cx - (text.length * 17.7) / 2 + 0.4, 107.5 - up, 17 / 15, 17.7, on ? [252, 252, 252] : ink);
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
export function drawFeed(rows: [string | null, string | null], o: { seed?: number; slide?: number; /** how far above its row the lower one still is */ up?: number; over?: boolean; /** how far the white mark goes: some players have a wider one */ mark?: number } = {}): Uint8ClampedArray {
  const { px, put } = board(FEED.w, FEED.h, o.seed ?? 5);
  rows.forEach((word, i) => {
    if (word === null) return;
    const top = i ? 54 - (o.up ?? 0) : 11, dx = i ? -(o.slide ?? 0) : 0;
    for (let y = top; y < top + 36; y++) for (let x = 28; x < 370; x++) put(x + dx, y, [20, 20, 24]);
    for (let y = top + 9; y < top + 27; y++) for (let x = 44; x < (o.mark ?? 62); x++) put(x + dx, y, [245, 245, 245]);
    for (let y = top + 9; y < top + 27; y++) for (let x = (o.mark ?? 62) + 4; x < 86; x++) put(x + dx, y, [225, 107, 54]);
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
/** The same place while the player's own map is open: the ground seen from above, or the bars that were there, and what a button does, in a dark box as high as a row and a half. */
export function drawSpawn(seed = 5, under: Uint8ClampedArray | null = null): Uint8ClampedArray {
  const { px, put } = board(FEED.w, FEED.h, seed);
  if (under) px.set(under);
  else for (let y = 0; y < FEED.h; y++) for (let x = 0; x < FEED.w; x++) put(x, y, x + y < 330 ? [226, 230, 214] : [150, 176, 166]);
  for (let y = 22; y < 86; y++) for (let x = 80; x < 320; x++) if (Math.hypot(Math.max(0, 112 - x, x - 288), y - 54) < 32) put(x, y, [40, 42, 44]);
  for (let y = 38; y < 70; y++) for (let x = 154; x < 188; x++) if (Math.abs(Math.hypot(x - 171, y - 54) - 12) < 3.5) put(x, y, [250, 250, 250]);
  for (let n = 0; n < 9; n++) for (let y = 46; y < 65; y++) for (let x = 0; x < 9; x++) if (x < 3 || (y - 46 + n * 5) % 9 < 3) put(194 + n * 12 + x, y, [250, 250, 250]);
  return px;
}

/** The line of Tower Control and Rainmaker: what is left to each side, 100 for a side without a flag; null for no line at all. `goalsAt`: the goals of the Rainmaker still on the way, that far from the middle; `squares`: the stops of the tower. */
export function drawRail(left: [number, number] | null, o: { seed?: number; inks?: [C, C]; tower?: number; /** the side that has it */ held?: 0 | 1; /** the ends taken by the goals of the Rainmaker */ goals?: boolean; goalsAt?: number; /** only the goal of that side shows */ only?: 0 | 1; squares?: number[] } = {}): Uint8ClampedArray {
  const { px, put } = board(RAIL.w, RAIL.h, o.seed ?? 5), inks = o.inks ?? [[225, 107, 54], [62, 64, 196]];
  if (!left) return px;
  const disc = (cx: number, cy: number, rx: number, ry: number, c: C, hole = 0) => {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
      if (d <= 1 && d >= hole) put(x, y, c);
    }
  };
  // In the ink of each side, as far from the middle on both.
  for (let k = 0; k < 30; k++) [-1, 1].forEach((way, i) => disc(310 + way * (0.8 + 9.38 * k) - 0.5, 19, 2.6, 2.6, inks[i]));
  [12.6, 606.4].forEach((x, i) => {
    disc(x, 18.6, 14, 14, [14, 14, 16]);
    disc(x, 18.6, 7, 7, inks[i]);
  });
  for (const d of o.squares ?? []) [310 - d, 310 + d].forEach((x, i) => {
    for (let y = -13; y <= 13; y++) for (let u = -13; u <= 13; u++) put(x + u, 19 + y, Math.max(Math.abs(u), Math.abs(y)) > 10 || Math.max(Math.abs(u), Math.abs(y)) < 5 ? [16, 16, 18] : inks[i].map((v) => v + (255 - v) * 0.4) as C);
  });
  if (o.goals || o.goalsAt) {
    (o.goalsAt ? [310 - o.goalsAt, 310 + o.goalsAt] : [12.6, 606.4]).forEach((x, i) => {
      if (o.only !== undefined && o.only !== i) return;
      for (let y = 5; y < 31; y++) for (let u = -16; u <= 16; u++) if (Math.abs(u) < 9.5 + (y - 5) * 0.27) put(x + u, y, y < 10 || y > 27 ? [250, 250, 250] : inks[i].map((v) => v + (255 - v) * 0.25) as C);
    });
  }
  const now = 310 + (o.tower ?? 0) * 297;
  disc(now, 19, 14.4, 14.4, o.held === undefined ? [250, 250, 250] : inks[o.held]);
  disc(now, 19, o.held === undefined ? 11.4 : 7, o.held === undefined ? 11.4 : 7, o.held === undefined ? [128, 128, 0] : [250, 250, 250]);
  left.forEach((n, side) => {
    if (n >= 100) return;
    const cx = 310 + (side ? -1 : 1) * ((100 - n) / 100) * 297, text = String(n);
    disc(cx, 70, 29, 20, inks[side]);
    [...text].forEach((ch, i) => {
      const g = DIGITS[Number(ch)], k = 0.92, x0 = cx - (text.length * 14.4) / 2 + i * 14.4;
      for (let v = 0; v < 23 * k; v++) for (let u = 0; u < 15 * k; u++) if ((g[Math.floor(v / k)] >> (14 - Math.floor(u / k))) & 1) put(x0 + u, 64.5 + v, [252, 252, 252]);
    });
  });
  return px;
}

export type Mode = "tower" | "rainmaker" | "zones" | "clams" | "turf";
/** How a video shows the game: a little larger, further right or lower than where it is looked for, its black and its white not quite so. */
export type Shot = { z?: number; dx?: number; dy?: number; black?: number; white?: number };
/** The top of the game's picture, 1280 x 180: the strip and what hangs under the clock in each mode, as a video shows it. Gives any part of it. */
export function drawTop(mode: Mode, o: Look, { z = 0, dx = 0, dy = 0, black = 0, white = 255 }: Shot = {}): (a: { x: number; y: number; w: number; h: number }) => Uint8ClampedArray<ArrayBuffer> {
  const W = 1280, H = 180, inks = o.inks ?? [[225, 107, 54], [62, 64, 196]] as [C, C], seed = o.seed ?? 1, box = mode === "zones" || mode === "clams", all = new Uint8ClampedArray(W * H * 4);
  const back = board(W, H, seed), strip = draw({ ...o, counts: box ? o.counts ?? [100, 100] : null, higher: mode === "clams" ? 3 : 0 }), n = o.counts ?? [100, 100];
  all.set(back.px);
  const lay = (px: Uint8ClampedArray, x: number, y: number, w: number, h: number) => {
    for (let v = 0; v < h && y + v < H; v++) all.set(px.subarray(v * w * 4, (v + 1) * w * 4), ((y + v) * W + x) * 4);
  };
  lay(strip, STRIP.x, STRIP.y, STRIP.w, STRIP.h);
  if (mode === "tower" || mode === "rainmaker") lay(drawRail(n, { seed: seed + 3, inks, ...(mode === "tower" ? { squares: [45, 174, 233] } : { goalsAt: 148 }) }), RAIL.x, RAIL.y, RAIL.w, RAIL.h);
  const put = (x: number, y: number, c: C) => c.forEach((v, i) => (all[(y * W + x) * 4 + i] = v));
  if (mode === "zones") for (let y = 99; y < 132; y++) for (let x = 610; x < 670; x++) put(x, y, x < 640 ? inks[0].map((v) => v * 0.4) as C : inks[1].map((v) => v * 0.4) as C);
  if (mode === "clams") for (let y = 98; y < 127; y++) for (let x = 625; x < 655; x++) if (Math.hypot(x - 639.5, y - 112) < 14.5) put(x, y, [10, 10, 10]);
  return (a) => {
    const out = new Uint8ClampedArray(a.w * a.h * 4), k = (white - black) / 255;
    for (let y = 0, p = 0; y < a.h; y++) for (let x = 0; x < a.w; x++, p += 4) {
      // The clock's middle does not move: that is how the game was found.
      const u = Math.min(Math.max(640 + (a.x + x + 0.5 - 640 - dx) / (1 + z) - 0.5, 0), W - 1.001), v = Math.min(Math.max(50 + (a.y + y + 0.5 - 50 - dy) / (1 + z) - 0.5, 0), H - 1.001), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, q = (j * W + i) * 4;
      for (let c = 0; c < 3; c++) out[p + c] = black + k * ((all[q + c] * (1 - f) + all[q + 4 + c] * f) * (1 - g) + (all[q + W * 4 + c] * (1 - f) + all[q + W * 4 + 4 + c] * f) * g);
      out[p + 3] = 255;
    }
    return out;
  };
}
