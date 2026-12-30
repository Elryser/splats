// An opened map, drawn for the tests: a stage of the plans, turned and seen from above like the game shows it, in front of a blur, with invented cards and marks.
import { strokes } from "../app/ui/js/vision/trail.js";
import { CARDS } from "../app/ui/js/vision/names.js";
import { write } from "./name_draw.ts";

const W = 1280, H = 720, PITCH = Math.sin((60.3 * Math.PI) / 180), dir = new URL("../app/ui/plans/", import.meta.url);
// deno-lint-ignore no-explicit-any
const index: any = JSON.parse(Deno.readTextFileSync(new URL("index.json", dir)));
export type Plan = { no: number; rule: string; info: { box: number[]; line: number }; shapes: Record<string, string>; base: [number, number][] };
export function plan(no: number, rule: string): Plan {
  const info = index[no], r = info.rules[rule], state = r.states[0];
  return { no, rule, info, shapes: JSON.parse(Deno.readTextFileSync(new URL(`${no}-${rule}${state ? `-${state}` : ""}.json`, dir))), base: r.base };
}
export type Lay = [number, number, number, number, number, number];
/** The plan turned by `turn` degrees, `k` dots to one of its units, its middle at (u, v). */
export function layOf(p: Plan, turn: number, k: number, u: number, v: number): Lay {
  const [bx, by, bw, bh] = p.info.box, cx = bx + bw / 2, cy = by + bh / 2, c = Math.cos((turn * Math.PI) / 180), s = Math.sin((turn * Math.PI) / 180);
  return [k * c, -k * s, u - k * (c * cx - s * cy), k * PITCH * s, k * PITCH * c, v - k * PITCH * (s * cx + c * cy)];
}
export const onPicture = ([a, b, c, d, e, f]: Lay, x: number, y: number): [number, number] => [a * x + b * y + c, d * x + e * y + f];

export type Ink = [number, number, number];
/** `x`, `y`: on the plan. `mate`: which of the three cards its triangle is tied to. */
export type Shown = { x: number; y: number; side: 0 | 1; down?: boolean; mate?: 0 | 1 | 2 };
const names = ["Kiri", "Sena", "Vex", "Juno"];

/** One picture. @param kind whose map it is; the cards of a player's are left, up, right and their own */
export function openedMap(p: Plan, lay: Lay, inks: [Ink, Ink], shown: Shown[], { kind = "own", seed = 1, chosen = null, struck = [] }: { kind?: "own" | "cast"; seed?: number; /** the cards crossed out: left, above, right, their own, then the four rows of the other side */ struck?: boolean[]; /** the card of the mate they jump to */ chosen?: 0 | 1 | 2 | null } = {}): Uint8ClampedArray<ArrayBuffer> {
  const px = new Uint8ClampedArray(W * H * 4), [a, b, c, d, e, f] = lay, det = a * e - b * d;
  const areas = strokes(p.shapes.f ?? "").filter((l) => l.length > 2), dot = (x: number, y: number, v: number[], part = 1) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const q = (Math.round(y) * W + Math.round(x)) * 4;
    for (let i = 0; i < 3; i++) px[q + i] += (v[i] - px[q + i]) * part;
  };
  // Behind the map everything is out of focus.
  for (let y = 0, q = 0; y < H; y++) for (let x = 0; x < W; x++, q += 4) {
    for (let i = 0; i < 3; i++) px[q + i] = 120 + 45 * Math.sin(x / 170 + i * 2 + seed) + 45 * Math.cos(y / 130 + i + seed);
    px[q + 3] = 255;
  }
  // The floor, inked by both teams on their side, a splash here and there.
  let n = seed * 7919;
  const r = () => (n = (n * 48271) % 2147483647) / 2147483647, splashes = Array.from({ length: 60 }, () => [p.info.box[0] + r() * p.info.box[2], p.info.box[1] + r() * p.info.box[3], 8 + r() * 26, r() < 0.5 ? 0 : 1]);
  for (let y = 0; y < H; y++) {
    const cuts: number[] = [];
    for (const l of areas) for (let i = 1; i < l.length; i++) {
      const [px0, py0] = onPicture(lay, l[i - 1][0], l[i - 1][1]), [px1, py1] = onPicture(lay, l[i][0], l[i][1]);
      if ((py0 <= y + 0.5) !== (py1 <= y + 0.5)) cuts.push(px0 + ((y + 0.5 - py0) / (py1 - py0)) * (px1 - px0));
    }
    cuts.sort((u, v) => u - v);
    for (let i = 0; i + 1 < cuts.length; i += 2) for (let x = Math.max(0, Math.round(cuts[i])); x < Math.min(W, cuts[i + 1]); x++) {
      const X = (e * (x - c) - b * (y - f)) / det, Y = (a * (y - f) - d * (x - c)) / det, s = splashes.findLast(([u, v, w]) => Math.hypot(X - u + 3 * Math.sin(Y / 4), Y - v + 3 * Math.sin(X / 3)) < w), v = 78 + 26 * ((Math.floor(X / 5) + Math.floor(Y / 5)) % 2) + 14 * r();
      dot(x, y, s ? inks[s[3]].map((i) => i * (0.72 + 0.1 * r())) : [v, v, v + 4]);
    }
  }
  const line = (x0: number, y0: number, x1: number, y1: number, v: number[], wide = 1.1, dash = 0) => {
    const long = Math.hypot(x1 - x0, y1 - y0), m = Math.ceil(long * 2);
    for (let i = 0; i <= m; i++) {
      if (dash && ((i / m) * long) % (dash * 2) > dash) continue;
      const x = x0 + ((x1 - x0) * i) / m, y = y0 + ((y1 - y0) * i) / m;
      for (let j = Math.floor(y - wide); j <= y + wide; j++) for (let k = Math.floor(x - wide); k <= x + wide; k++) if (Math.hypot(k - x, j - y) <= wide) dot(k, j, v);
    }
  };
  for (const k of ["f", "m", "e"]) for (const l of strokes(p.shapes[k] ?? "")) for (let i = 1; i < l.length; i++) line(...onPicture(lay, l[i - 1][0], l[i - 1][1]), ...onPicture(lay, l[i][0], l[i][1]), [232, 232, 236]);
  const ENDS = [[356, 356], [641, 98], [922, 356]], TURN = [3, 0, 1], TO = [[36, 0], [0, 34], [-36, 0]];
  for (const m of shown) {
    const [x, y] = onPicture(lay, m.x, m.y).map(Math.round), ink = inks[m.side].map((v) => Math.min(255, v * 0.75 + 90));
    for (let j = -13; j <= 13; j++) for (let i = -13; i <= 13; i++) {
      const far = Math.hypot(i, j * 1.15), across = Math.min(Math.abs(i - j), Math.abs(i + j)) / Math.SQRT2, out = Math.max(Math.abs(i), Math.abs(j));
      if (far < 11.5) dot(x + i, y + j, far > 8.5 ? [12, 12, 16] : ink);
      // The cross of somebody down: two dark arms with a white edge, over their icon.
      if (m.down && across < 2.9 && out < 10) dot(x + i, y + j, across < 1.3 && out < 9 ? inks[m.side].map((v) => v * 0.55 + 20) : [250, 250, 250]);
    }
    if (m.mate === undefined) continue;
    // The white triangle beside a mate, and its dashed line.
    const bx = x - TO[m.mate][0], by = y - TO[m.mate][1], turn = ([u, v]: number[]) => (TURN[m.mate!] === 0 ? [u, v] : TURN[m.mate!] === 1 ? [-v, u] : [v, -u]), three = [[0, -6.6], [-7, 6], [7, 6]].map(turn).map(([u, v]) => [bx + u, by + v]);
    const [ex, ey] = ENDS[m.mate], long = Math.hypot(ex - bx, ey - by);
    line(bx + ((ex - bx) * 14) / long, by + ((ey - by) * 14) / long, ex, ey, [252, 252, 252], 1.1, 6);
    for (let i = 0; i < 3; i++) line(three[i][0], three[i][1], three[(i + 1) % 3][0], three[(i + 1) % 3][1], [255, 255, 255], 1);
  }
  // The cards, crossed out from corner to corner for whoever is down: bars as wide and as light as those of a real picture, which hide the name.
  const bars = (x: number, y: number, w: number, hgt: number, ink: Ink) => {
    for (const way of [0, 1]) {
      const y0 = way ? y + hgt : y, y1 = way ? y : y + hgt;
      line(x, y0, x + w, y1, [208, 200, 196], 4.8);
      line(x, y0, x + w, y1, ink.map((v) => v * 0.45 + 110), 3.4);
    }
  };
  const at = CARDS[kind], who = kind === "own" ? names : [...names, "Ora", "Milo", "Tal", "Rhea"];
  at.forEach(({ x, y }, i) => {
    const x0 = kind === "own" && i === 3 ? 20 : x - 113, w = kind === "own" && i === 3 ? 295 : 340;
    for (let v = y - 12; v < y + 60; v++) for (let u = x0; u < x0 + w; u++) dot(u, v, i === chosen && (v < y - 9 || v > y + 56 || u < x0 + 3 || u > x0 + w - 4) ? [205, 116, 25] : [16, 16, 18]);
    write(px, W, who[i], x + 2, y, 20);
    if (struck[i]) bars(x - 26, y - 2, 220, 54, inks[i < 4 ? 0 : 1]);
  });
  // The table of the other side, one row for each of its four.
  if (kind === "own") for (let i = 0; i < 4; i++) {
    for (let v = 36 + i * 44; v < 74 + i * 44; v++) for (let u = 1020; u < 1236; u++) dot(u, v, [22, 26, 20]);
    for (const u of [1060, 1090, 1150, 1185, 1215]) for (let v = 45 + i * 44; v < 65 + i * 44; v++) for (let j = 0; j < 18; j++) dot(u + j, v, (j + v) % 7 < 3 ? [240, 200, 60] : [30, 30, 40]);
    if (struck[4 + i]) bars(1060, 38 + i * 44, 136, 33, inks[1]);
  }
  return px as Uint8ClampedArray<ArrayBuffer>;
}
