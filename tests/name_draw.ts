// Names drawn for the tests, in letters nobody uses: on a card, in a bar, on the banners that come before a match. Nothing here looks like the game.
import { COLUMNS } from "../app/ui/js/vision/banners.js";
import { MODE } from "../app/ui/js/vision/mode_name.js";

/** Letters invented for the tests: strokes on a grid of 3 x 5, always the same ones for a letter, some of them going under the line. */
export const glyph = (c: string) => {
  let n = c.charCodeAt(0) * 2654435761 % 4294967296;
  const cells = Array.from({ length: 15 }, () => (n = (n * 48271 + 11) % 2147483647, (n >> 12) % 100 < 50));
  for (let y = 0; y < 5; y++) {
    cells[y * 3] ||= y === n % 5;
    cells[y * 3 + 2] ||= y === (n >> 4) % 5;
  }
  return cells;
};
/** Draws a line of these letters, white or of that ink, `h` high, and says how wide it is. */
export function write(px: Uint8ClampedArray, W: number, text: string, x: number, y: number, h: number, { wide: stretch = 1, ink = null, heavy = 0 }: { wide?: number; ink?: number[] | null; /** how much thicker each stroke is, on both sides */ heavy?: number } = {}) {
  const cell = h / 5, wide = (c: string) => (c === " " ? h * 0.42 : cell * 2.6) * stretch;
  let u = x;
  for (const c of text) {
    const g = c === " " ? null : glyph(c), w = wide(c);
    if (g) for (let j = Math.floor(y - heavy); j < y + h + heavy + 1; j++) for (let i = Math.max(0, Math.floor(u - heavy)); i < Math.min(W, u + w + heavy + 1); i++) {
      // Four tries per point, so that edges are grey as in a real picture.
      let v = 0;
      for (const [a, b] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const on = (dx: number, dy: number) => {
          const cx = Math.floor((i + a - u + dx) / (w / 3)), cy = Math.floor((j + b - y + dy) / cell);
          return cx >= 0 && cx < 3 && cy >= 0 && cy < 5 && g[cy * 3 + cx];
        };
        if (on(0, 0) || (heavy && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([p, q]) => on(p * heavy, q * heavy)))) v++;
      }
      const p = (j * W + i) * 4;
      for (let k = 0; k < 3 && v; k++) px[p + k] = ink ? px[p + k] + (ink[k] - px[p + k]) * (v / 4) : Math.max(px[p + k], 22 + (v / 4) * 228);
    }
    // As far apart as the letters of the game are, in a picture 720 points high.
    u += w + (g ? 2.4 + heavy * 3 : 0);
  }
  return u - x;
}
export const page = (w: number, h: number, v = 22) => {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < px.length; i++) px[i] = i % 4 === 3 ? 255 : v;
  return px;
};

type Area = { x: number; y: number; w: number; h: number };
/** What is drawn on a banner behind its name, and the ink of its letters. */
type Style = { ground: number[]; ink: number[]; draw: "plain" | "stripes" | "spots" | "half" | "fade"; other: number[] };
export const STYLES: Style[] = [
  { ground: [30, 32, 40], ink: [250, 250, 250], draw: "plain", other: [30, 32, 40] },
  { ground: [240, 238, 225], ink: [25, 25, 30], draw: "stripes", other: [250, 190, 40] },
  { ground: [40, 90, 200], ink: [255, 225, 60], draw: "spots", other: [20, 40, 120] },
  { ground: [210, 60, 90], ink: [255, 255, 255], draw: "half", other: [90, 20, 60] },
  { ground: [60, 170, 120], ink: [20, 30, 60], draw: "spots", other: [230, 240, 140] },
  { ground: [120, 60, 170], ink: [240, 240, 255], draw: "fade", other: [30, 160, 190] },
  { ground: [250, 160, 50], ink: [60, 20, 10], draw: "stripes", other: [255, 215, 130] },
  { ground: [18, 20, 22], ink: [120, 240, 90], draw: "half", other: [60, 62, 70] },
];
/** Where the game puts its eight banners, in a 1280 x 720 picture: what the reading has to find by itself. */
const MID = [160, 1118], TOP = [194, 293.6, 393.2, 492.8], TALL = 88.5, HALF = 154, LEAN = -0.035;
/** The letters of a banner are wider and thicker than anywhere else. */
export const HEAVY = { wide: 1.3, heavy: 1.2 };
/** One banner, flat. */
function banner(name: string, k: number): Uint8ClampedArray {
  const W = HALF * 2, H = 90, px = page(W, H, 0), s = STYLES[k % STYLES.length];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const on = s.draw === "stripes" ? (x + y * 1.4) % 46 < 17 : s.draw === "spots" ? ((x % 74) - 37) ** 2 + ((y % 60) - 24) ** 2 < 300 : s.draw === "half" ? x > W * 0.62 + y * 0.5 : false, f = s.draw === "fade" ? x / W : on ? 1 : 0;
    for (let c = 0; c < 3; c++) px[(y * W + x) * 4 + c] = s.ground[c] + (s.other[c] - s.ground[c]) * f;
  }
  const flat = page(900, 60), long = write(flat, 900, name, 4, 10, 24, HEAVY);
  write(px, W, "Zoq wex", 14, 8, 11, { ink: s.ink });
  write(px, W, name, HALF - long / 2, 30, 24, { ...HEAVY, ink: s.ink });
  write(px, W, "1234", 12, 73, 9, { ink: s.ink });
  return px;
}
/** A part of the picture that shows the banners, `z` percent too large and moved by `dx`, `dy`; `veil`: how white the picture is still. */
export function drawBanners(names: string[], { z = 0, dx = 0, dy = 0, veil = 0, seed = 1 }: { z?: number; dx?: number; dy?: number; veil?: number; seed?: number } = {}): (a: Area) => Uint8ClampedArray<ArrayBuffer> {
  const all = names.map(banner), W = HALF * 2, S = 1 + z / 100;
  return (a) => {
    const out = new Uint8ClampedArray(a.w * a.h * 4);
    for (let y = 0, q = 0; y < a.h; y++) for (let x = 0; x < a.w; x++, q += 4) {
      // Where this point is in a picture whose game is in its place.
      const X = (a.x + x + 0.5 - 640 - dx) / S + 640, Y = (a.y + y + 0.5 - 360 - dy) / S + 360, col = X < 640 ? 0 : 1;
      let c = [90 + 50 * Math.sin((X + seed * 9) / 61) + 20 * Math.sin(Y / 23), 110 + 40 * Math.sin(Y / 47), 130 + 45 * Math.sin((X - Y) / 80)];
      for (let row = 0; row < 4; row++) {
        const u = (X - MID[col]) * Math.cos(LEAN) + (Y - TOP[row]) * Math.sin(LEAN) + HALF, v = -(X - MID[col]) * Math.sin(LEAN) + (Y - TOP[row]) * Math.cos(LEAN);
        if (u < 0.5 || u > W - 1.5 || v < 0 || v > TALL) continue;
        const i = Math.floor(u - 0.5), j = Math.min(88, Math.max(0, Math.floor(v - 0.5))), f = Math.max(0, u - 0.5 - i), g = Math.max(0, Math.min(1, v - 0.5 - j)), px = all[col * 4 + row], p = (j * W + i) * 4;
        c = [0, 1, 2].map((k) => (px[p + k] * (1 - f) + px[p + 4 + k] * f) * (1 - g) + (px[p + W * 4 + k] * (1 - f) + px[p + W * 4 + 4 + k] * f) * g);
      }
      for (let k = 0; k < 3; k++) out[q + k] = c[k] + (255 - c[k]) * veil;
      out[q + 3] = 255;
    }
    return out;
  };
}
/** The name of a mode in large white letters on a black splash, one word per line, `grow` of it there: what the part in the middle shows. */
export function drawModeName(words: string[], { grow = 1, dx = 0, seed = 1 }: { grow?: number; dx?: number; seed?: number } = {}): Uint8ClampedArray<ArrayBuffer> {
  const px = page(MODE.w, MODE.h, 0) as Uint8ClampedArray<ArrayBuffer>;
  for (let y = 0; y < MODE.h; y++) for (let x = 0; x < MODE.w; x++) if (Math.hypot((x - 140) / 190, (y - 76) / 110) > grow) for (let c = 0; c < 3; c++) px[(y * MODE.w + x) * 4 + c] = 130 + 60 * Math.sin((x + y * 2 + seed * 13) / 17 + c);
  words.forEach((w, i) => {
    const h = 48, flat = page(900, 90), long = write(flat, 900, w, 4, 10, h, HEAVY), top = words.length > 1 ? 14 + i * 74 : 52;
    write(px, MODE.w, w, 140 - long / 2 + dx, top, h, { ...HEAVY, ink: [250, 250, 250] });
  });
  return px;
}
export { COLUMNS };
