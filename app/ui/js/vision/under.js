// What hangs under the clock (1.9.8): a line with its dots in Tower Control and Rainmaker, two boxes with a number in Splat Zones and Clam Blitz. One picture
// alone may lie, a fence or a wall behind it; but what the game writes stays where it is while everything behind it moves. Pictures are added up: what moves
// fades away, what stays stands out, whatever its colours and however pale the video is. Where it stands tells as well how well the game was placed.
import { hasGoals, RAIL } from "./rail.js";
import { STRIP } from "./hud.js";

/** The dots of the line: how far apart, the first one from its middle, their height in the part read by rail.js; those that nothing else covers. */
const PITCH = 9.38, START = 0.8, ROW = 19.5, FROM = 3, TO = 29, MID = 310;
/** The rows kept of each picture, around that height. */
const ROWS = { y: 11, n: 16 };
/** Between two pictures that are added, in seconds: the ground must have moved. */
const APART = 0.2;
/** How far the game may have been misplaced: its size, to the side, up or down. */
const SIZE = 0.03, SIDE = 8, HIGH = 4;
/** The two ends of the line, from its middle, and how much darker than the rest their rings are at least. */
const END = 297, RINGS = 25;
/** The boxes of the two numbers in the strip: their sides, for Splat Zones; those of Clam Blitz are a little higher. The ink of the objective between them, wide in Splat Zones, a small disc in Clam Blitz. */
const BOXES = [[290, 362], [439.5, 511]], TOP = 86, LOW = 139, HIGHER = 3, INK = [370, 430], PART = { x: 270, y: 18, w: 260, h: 122 };
/** The box of the clock, above them: it tells how high the picture is. */
const CLOCK = { x: [366, 431], y: [28.5, 73.5] };
/** From here on the dots, the boxes are there. Measured on eight matches of the four modes, clear, pale, dark, small or misplaced, one second of each: 0.49 at least against 0.35 at
 * most, 0.07 against 0.05. */
const LINE = 0.42, BOXED = 0.065;
/** How clear the sides of the wide ink are at least in Splat Zones; where the boxes stand when it does not show, 0 for Splat Zones and -3 for Clam Blitz. */
const INKED = 0.09, LOWER = -1, UPPER = -2;
/** Pictures before anything is said, and before nothing at all is. */
const LEAST = 4, NOTHING = 12;
/** Pictures before a single goal is enough: measured on four matches, both show nearly nine times in ten in Rainmaker by then, and one alone once in sixty in Tower Control. */
const ONE = 13;
/** A dot counts for one once it stands out this much, as a part of how strong its row is. */
const CLIP = 1.2, FULL = 1.3;

const W = RAIL.w, TALL = 40, HERE = { z: 0, dx: 0, dy: 0 };

export class Under {
  constructor() {
    this.n = 0;
    this.t = -1e9;
    this.rows = new Float32Array(ROWS.n * W * 3);
    this.lines = 0;
    /** The line itself, its goals and its disc, over all the pictures. */
    this.whole = new Float32Array(TALL * W * 3);
    this.area = new Float32Array(PART.w * PART.h * 3);
  }

  /** One more picture. @param {number} t @param {ArrayLike<number>} strip @param {ArrayLike<number> | null} rail @param {number} [apart] seconds since the last one at least @returns {boolean} whether it was added */
  add(t, strip, rail, apart = APART) {
    if (Math.abs(t - this.t) < apart) return false;
    this.t = t;
    this.n++;
    const { area } = this;
    for (let y = 0, i = 0; y < PART.h; y++) for (let x = 0, p = ((PART.y + y) * STRIP.w + PART.x) * 4; x < PART.w; x++, p += 4, i += 3) {
      area[i] += strip[p];
      area[i + 1] += strip[p + 1];
      area[i + 2] += strip[p + 2];
    }
    if (rail) this.line(rail);
    return true;
  }
  /** The rows of the dots, without what changes slowly along them, every picture as strong as the next. */
  line(rail) {
    this.lines++;
    const one = this.one ??= new Float32Array(ROWS.n * W * 3);
    let all = 1;
    for (let r = 0; r < ROWS.n; r++) for (let c = 0; c < 3; c++) {
      const p = (ROWS.y + r) * W * 4 + c, o = (r * W) * 3 + c;
      let sum = 0;
      for (let x = 0; x < 19; x++) sum += rail[p + x * 4];
      for (let x = 9; x < W - 10; x++) {
        const v = one[o + x * 3] = rail[p + x * 4] - sum / 19;
        all += Math.abs(v);
        sum += rail[p + (x + 10) * 4] - rail[p + (x - 9) * 4];
      }
    }
    const k = (ROWS.n * (W - 19) * 3) / all;
    for (let i = 0; i < one.length; i++) this.rows[i] += one[i] * k;
    for (let i = 0, p = 0; i < this.whole.length; i += 3, p += 4) {
      this.whole[i] += rail[p];
      this.whole[i + 1] += rail[p + 1];
      this.whole[i + 2] += rail[p + 2];
    }
  }
  /** The middle picture of the line, put back where it should be. @param {{ z: number, dx: number, dy: number }} at */
  picture({ z, dx, dy }) {
    const out = new Uint8ClampedArray(TALL * W * 4), n = this.lines;
    for (let y = 0, p = 0; y < TALL; y++) {
      const v = Math.min(Math.max(ROW + (y + 0.5 - ROW) * (1 + z) + dy - 0.5, 0), TALL - 1.001), i = Math.floor(v), f = v - i;
      for (let x = 0; x < W; x++, p += 4) {
        const u = Math.min(Math.max(MID + (x + 0.5 - MID) * (1 + z) + dx - 0.5, 0), W - 1.001), j = Math.floor(u), g = u - j, q = (i * W + j) * 3;
        for (let c = 0; c < 3; c++) out[p + c] = ((this.whole[q + c] * (1 - g) + this.whole[q + 3 + c] * g) * (1 - f) + (this.whole[q + W * 3 + c] * (1 - g) + this.whole[q + W * 3 + 3 + c] * g) * f) / n;
        out[p + 3] = 255;
      }
    }
    return out;
  }

  /**
   * How much the dots stand out, 0 to 1, and where they are: the game is that much larger (`z`), further right (`dx`) and lower (`dy`) than where it was looked for.
   * @returns {{ v: number, z: number, dx: number, dy: number }}
   */
  dots() {
    if (!this.lines) return { v: 0, z: 0, dx: 0, dy: 0 };
    const band = new Float32Array(W * 3);
    /** How much one dot stands out from its two gaps; `whole`: every point of it and of them, which tells its middle better. */
    const dot = (z, dx, s, k, c, whole) => {
      const x = MID + dx + s * (START + PITCH * k) * (1 + z) - 0.5, h = (PITCH * (1 + z)) / 2;
      if (!whole) return at(band, x, c) - (at(band, x - h, c) + at(band, x + h, c)) / 2;
      const q = h / 4, near = at(band, x - q, c) + at(band, x + q, c), far = at(band, x - 3 * q, c) + at(band, x + 3 * q, c);
      return (at(band, x, c) - (at(band, x - h, c) + at(band, x + h, c)) / 2 + 0.71 * (near - far)) / 2;
    };
    /** One dot counts for one, however bright what is on it: the stops of the tower, a wall. `by`: how strong one is, for each side and each colour. */
    const score = (z, dx, by, whole) => {
      let v = 0;
      for (const s of [0, 1]) {
        let top = 0;
        for (let c = 0; c < 3; c++) {
          let on = 0;
          for (let k = FROM; k <= TO; k++) on += Math.max(-1, Math.min(1, dot(z, dx, s ? 1 : -1, k, c, whole) / by[s][c]));
          top = Math.max(top, Math.abs(on));
        }
        v += top;
      }
      return v / (2 * (TO - FROM + 1));
    };
    const seek = (dys, zs, dxs, by = null) => {
      const best = { v: -1, z: 0, dx: 0, dy: 0 };
      for (const dy of dys) {
        const power = this.band(band, ROW + dy - ROWS.y - 0.5);
        for (const z of zs) for (const dx of dxs) {
          const v = score(z, dx, by ?? [power, power], !!by);
          if (v > best.v) Object.assign(best, { v, z, dx, dy });
        }
      }
      return best;
    };
    const a = seek(steps(-HIGH, HIGH, 2), steps(-SIZE, SIZE, 0.005), steps(-SIDE, SIDE, 1.6));
    // Then as strong as the dots of this line are: a row beside them, a place half a dot away do less well.
    this.band(band, ROW + a.dy - ROWS.y - 0.5);
    const by = [-1, 1].map((s) => [0, 1, 2].map((c) => {
      const l = Array.from({ length: TO - FROM + 1 }, (_, k) => Math.abs(dot(a.z, a.dx, s, FROM + k, c, true))).sort((x, y) => x - y);
      return Math.max(l[l.length >> 1], 1e-3);
    })), main = by.map((l) => Math.max(...l));
    // A colour without dots has only its noise: it never counts for more than the one that shows them.
    const strong = by.map((l, s) => l.map(() => main[s] * FULL));
    let b = seek(steps(a.dy - 2, a.dy + 2, 1), steps(a.z - 0.004, a.z + 0.004, 0.002), steps(a.dx - 1.6, a.dx + 1.6, 0.8), strong);
    b = seek(steps(b.dy - 0.5, b.dy + 0.5, 0.25), steps(b.z - 0.0015, b.z + 0.0015, 0.0005), steps(b.dx - 0.6, b.dx + 0.6, 0.2), strong);
    return { v: a.v, z: b.z, dx: this.side(b), dy: b.dy };
  }
  /** Dots darker than what is behind them look like brighter ones half a step away: the rings at the two ends of the line, or where the game was looked for, tell which. */
  side({ z, dx, dy }) {
    const l = [-3, -2, -1, 0, 1, 2, 3].map((j) => dx + (j * PITCH * (1 + z)) / 2).filter((x) => Math.abs(x) <= SIDE).map((x) => ({ x, v: this.rings({ z, dx: x, dy }) })), best = l.reduce((a, b) => (b.v > a.v ? b : a));
    return best.v > RINGS ? best.x : l.reduce((a, b) => (Math.abs(b.x) < Math.abs(a.x) ? b : a)).x;
  }
  /** How dark the rings at the two ends are, between what is inside and what is outside of them: the clearer one, or with `both` the other one. */
  rings({ z, dx, dy }, both = false) {
    const light = (x, y) => {
      const u = Math.min(Math.max(Math.round(MID + (x - MID) * (1 + z) + dx - 0.5), 0), W - 1), v = Math.min(Math.max(Math.round(ROW + (y - ROW) * (1 + z) + dy - 0.5), 0), TALL - 1), q = (v * W + u) * 3;
      return Math.max(this.whole[q], this.whole[q + 1], this.whole[q + 2]) / this.lines;
    }, round = (x, r) => {
      let v = 0;
      for (let i = 0; i < 16; i++) v += light(x + r * Math.cos((i * Math.PI) / 8), ROW + r * Math.sin((i * Math.PI) / 8)) / 16;
      return v;
    };
    const l = [MID - END, MID + END].map((x) => Math.min(round(x, 3), round(x, 17)) - round(x, 10.6));
    return both ? Math.min(...l) : Math.max(...l);
  }
  /** Three rows together around a height; how strong what is on them is. */
  band(out, y) {
    const { rows } = this, power = [1e-6, 1e-6, 1e-6];
    out.fill(0);
    for (let d = -1; d <= 1; d++) {
      const v = Math.min(Math.max(y + d, 0), ROWS.n - 1.001), i = Math.floor(v), f = v - i;
      for (let x = 0, a = i * W * 3, b = a + W * 3; x < W * 3; x++, a++, b++) out[x] += rows[a] * (1 - f) + rows[b] * f;
    }
    for (let x = 27; x < (W - 10) * 3; x++) power[x % 3] += out[x] * out[x];
    return power.map((p) => CLIP * Math.sqrt(p / (W - 19)));
  }

  /**
   * What the pictures so far say, null while they do not. `fit`: where the line stands, when there is one; `ends`: how dark both of its rings are there, `here`: how dark where the game was looked for.
   * @returns {{ mode: "tower" | "rainmaker" | "zones" | "clams" | "none" | null, fit: { v: number, z: number, dx: number, dy: number, ends: number, here: number } | null }}
   */
  say() {
    if (this.n < LEAST) return { mode: null, fit: null };
    const d = this.dots(), b = this.boxes();
    if (d.v >= LINE && d.v / LINE > b.v / BOXED) {
      // Rainmaker has a goal on each side. Only one: the other is covered, or something behind the line looks like one; more pictures tell.
      const fit = { ...d, ends: this.rings(d, true), here: this.rings(HERE, true) }, goals = hasGoals(this.picture(fit.ends < fit.here ? { ...d, ...HERE } : d)).filter((x) => x >= 0).length;
      return { mode: goals === 2 || (goals && this.n >= ONE) ? "rainmaker" : goals ? null : "tower", fit };
    }
    if (b.v < BOXED) return { mode: this.n >= NOTHING && d.v < LINE * 0.9 && b.v < BOXED * 0.8 ? "none" : null, fit: null };
    return { mode: b.ink >= INKED || b.at > LOWER ? "zones" : b.at < UPPER ? "clams" : null, fit: null };
  }

  /** How clear the sides of the two boxes are, 0 to 1, and how high they stand (`at`), from 0 in Splat Zones to -3 in Clam Blitz; `ink`: how clear the sides of the wide ink between them are. */
  boxes() {
    if (!this.n) return { v: 0, at: 0, ink: 0 };
    const high = this.high(), clear = (d) => {
      const l = BOXES.flatMap(([a, b]) => [this.edge(a, 1, TOP + d + 14, LOW + d - 8), this.edge(b, -1, TOP + d + 14, LOW + d - 8), this.level(TOP + d, 1, a + 12, b - 12), this.level(LOW + d, -1, a + 12, b - 12)]).sort((x, y) => x - y);
      // One side may be lost in front of something as dark.
      return (l[1] + l[2] + l[3] + l[4]) / 4;
    };
    const l = steps(-HIGHER - 2, 2, 0.5).map((d) => ({ d, v: clear(d + high) })), v = Math.max(...l.map((x) => x.v)), top = l.filter((x) => x.v > v * 0.93), ink = Math.min(this.edge(INK[0], 1, 106 + high, 126 + high), this.edge(INK[1], -1, 106 + high, 126 + high));
    return { v, at: top.reduce((n, x) => n + x.d, 0) / top.length, ink };
  }
  /** How much lower than it should be the box of the clock is. */
  high() {
    const light = (y, h) => (this.mean(CLOCK.x[0], y, CLOCK.x[1] - CLOCK.x[0], h, 0) + this.mean(CLOCK.x[0], y, CLOCK.x[1] - CLOCK.x[0], h, 1) + this.mean(CLOCK.x[0], y, CLOCK.x[1] - CLOCK.x[0], h, 2)) / 3;
    // Black inside, whatever is around it: never the digits against the black.
    const side = (y, way) => Math.max(0, light(way > 0 ? y - 4 : y + 1, 3) - light(way > 0 ? y + 1 : y - 4, 3)), l = steps(-HIGH, HIGH, 0.5).map((d) => ({ d, v: side(CLOCK.y[0] + d, 1) + side(CLOCK.y[1] + d, -1) })), top = Math.max(...l.map((x) => x.v)), best = l.filter((x) => x.v > top * 0.97);
    return best.reduce((n, x) => n + x.d, 0) / best.length;
  }
  /** An upright side at `x`: how much what is inside of it (`way` 1: on its right) differs from what is outside, 0 to 1, whatever the colours. */
  edge(x, way, y0, y1) {
    return this.differ((d, c) => this.mean(way > 0 ? x + d : x - d - 3, y0, 3, y1 - y0, c));
  }
  level(y, way, x0, x1) {
    return this.differ((d, c) => this.mean(x0, way > 0 ? y + d : y - d - 3, x1 - x0, 3, c));
  }
  differ(part) {
    let v = 0;
    for (let c = 0; c < 3; c++) v += Math.abs(part(1.5, c) - part(-4.5, c));
    return v / 3 / 255;
  }
  /** The middle colour of a part of the strip, over all the pictures. */
  mean(x0, y0, w, h, c) {
    let v = 0, n = 0;
    for (let y = Math.round(y0); y < Math.round(y0 + h); y++) for (let x = Math.round(x0); x < Math.round(x0 + w); x++, n++) v += this.area[(Math.min(PART.h - 1, y - PART.y) * PART.w + x - PART.x) * 3 + c];
    return v / n / this.n;
  }
}

/** The line is believed from here on, and the game is only moved for more than that many dots at one of its ends. */
const TRUSTED = 0.6, OFF = 1.2;
/**
 * Its dots are black in the middle and light at its ends: one time in five they agree on a place half a step away on one side. The rings at both ends do not, they are dark there
 * and darker than where the game was looked for, or the game stays where it is. Measured on 454 looks at two matches: no game that was in its place is moved any more.
 */
const BOTH = 30, DARKER = 8;
/**
 * The game's place in a window, put right by where its line really is (1.9.8): the dots tell its size to a thousandth, better than its clock and its icons can.
 * @param {{ x: number, y: number, w: number }} rect parts of the width (x, w) and of the height (y) @param {{ v: number, z: number, dx: number, dy: number, ends: number, here: number } | null | undefined} fit
 * @returns {{ x: number, y: number, w: number } | null} null when it was right already, or when the line does not say
 */
export function fitted(rect, fit) {
  if (!fit || fit.v < TRUSTED || fit.ends < BOTH || fit.ends < fit.here + DARKER) return null;
  const { z, dx, dy } = fit;
  if (Math.max(Math.abs(dx - z * END), Math.abs(dx + z * END), Math.abs(dy)) <= OFF) return null;
  const row = RAIL.y + ROW;
  return { x: rect.x + ((dx - 640 * z) * rect.w) / 1280, y: rect.y + ((dy - row * z) * rect.w) / 720, w: rect.w * (1 + z) };
}

const at = (row, x, c) => {
  const i = Math.floor(x), f = x - i;
  return i < 0 || i >= W - 1 ? 0 : row[i * 3 + c] * (1 - f) + row[i * 3 + 3 + c] * f;
};
const steps = (a, b, by) => Array.from({ length: Math.round((b - a) / by) + 1 }, (_, i) => a + i * by);
