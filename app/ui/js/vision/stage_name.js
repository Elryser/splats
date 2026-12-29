// The map's name, written at the bottom right of the picture for the six seconds before a match (1.9.7): the map is known before the clock starts, in any language of the
// game. Nothing of the game's letters is kept: columns of ink are compared with the same names drawn in a free font (names/stages.json, scripts/stage_names.py), a
// little wider here, a little narrower there.

/** Where the name is, in a 1280 x 720 picture: it ends at the right, between the top of its capitals and its baseline. */
export const NAME = { x: 700, y: 654, w: 560, h: 44 };
const W = NAME.w, H = NAME.h, CAPS = [8, 34], END = [543, 557];
/** White from here on; dark up to here, where the letters throw their shadow, that far to the right and down. */
const WHITE = 170, DARK = 110, SHADOW = 3;
/** Between two words at most; the shortest name; how much of its box a name fills. */
const GAP = 16, LEAST = 46, FILLS = [0.27, 0.8];
/** Columns of so many points, rows of so many: what the names are kept as. */
const COL = 2, ROW = 4, ROWS = H / ROW;
/** What a column left out costs, how far the two may drift from each other, and how much longer one may be. */
const SKIP = 0.12, DRIFT = 0.16, LONGER = 1.9;
/** The same line, seen again, is as long as it was: what two names have in common is not. How many pictures are kept. */
const STAYS = 0.92, KEPT = 5;
/** A name is that one when it is this close, and any other map this much farther; a little less close, when any other is much farther. */
const CLOSE = 0.3, APART = 1.25, NEARLY = 0.36, FAR = 1.7;

/** The line of white letters that ends where the name does, from the darkest each point has been; null when there is none. @param {ArrayLike<number>} low @returns {[number, number] | null} from, to */
function lineOf(low) {
  const ink = new Uint8Array(W);
  for (let y = CAPS[0]; y < CAPS[1]; y++) for (let x = 0; x < W; x++) if (low[y * W + x] > WHITE) ink[x]++;
  let to = END[1] - 1;
  while (to >= END[0] && ink[to] < 2) to--;
  if (to < END[0]) return null;
  let from = to, empty = 0;
  for (let x = to - 1; x >= 0 && empty <= GAP; x--) {
    if (ink[x]) from = x, empty = 0;
    else empty++;
  }
  if (to - from < LEAST) return null;
  let full = 0, over = 0, shade = 0, edge = 0;
  for (let x = from; x <= to; x++) {
    full += ink[x];
    for (let y = 0; y < 4; y++) if (low[y * W + x] > WHITE) over++;
    for (let y = CAPS[0]; y < CAPS[1]; y++) {
      const q = (y + SHADOW) * W + x + SHADOW;
      if (low[y * W + x] <= WHITE || low[q] > WHITE) continue;
      edge++;
      if (low[q] < DARK) shade++;
    }
  }
  const n = to - from + 1, part = full / (n * (CAPS[1] - CAPS[0]));
  // Accents rise above the capitals, a white wall does as well, and has no shadow.
  return part > FILLS[0] && part < FILLS[1] && over / (n * 4) < 0.12 && edge > n / 2 && shade / edge > 0.6 ? [from, to] : null;
}
/** The columns of a line. @param {ArrayLike<number>} low @param {[number, number]} line @returns {Float32Array} */
function columnsOf(low, [from, to]) {
  const n = Math.floor((to - from + 1) / COL), out = new Float32Array(n * ROWS);
  for (let i = 0; i < n; i++) for (let y = 0; y < H; y++) for (let c = 0; c < COL; c++) if (low[y * W + from + i * COL + c] > WHITE) out[i * ROWS + Math.floor(y / ROW)] += 1 / (COL * ROW);
  return out;
}
/** How far two lines of letters are from each other, each column given to the one it fits best, in order. @param {Float32Array} a @param {Float32Array} b */
export function apart(a, b) {
  const n = a.length / ROWS, m = b.length / ROWS, most = Math.max(n, m);
  if (!n || !m || most > LONGER * Math.min(n, m)) return Infinity;
  const band = Math.max(8, Math.floor(DRIFT * most));
  let last = new Float64Array(m + 1).fill(1e9), next = new Float64Array(m + 1);
  last[0] = 0;
  for (let i = 1; i <= n; i++) {
    next.fill(1e9);
    const c = Math.floor((i * m) / n);
    for (let j = Math.max(1, c - band), end = Math.min(m, c + band); j <= end; j++) {
      let d = 0;
      for (let r = 0, p = (i - 1) * ROWS, q = (j - 1) * ROWS; r < ROWS; r++) d += (a[p + r] - b[q + r]) ** 2;
      next[j] = d + Math.min(last[j - 1], last[j] + SKIP, next[j - 1] + SKIP);
    }
    [last, next] = [next, last];
  }
  return last[m] / (n + m);
}

const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
/** The names as they are kept: each column in four letters, two bits for each of its rows. @param {Record<string, string[]>} kept by map @returns {{ no: number, columns: Float32Array }[]} */
export const namesFrom = (kept) => Object.entries(kept).flatMap(([no, list]) => list.map((text) => {
  const out = new Float32Array((text.length / 4) * ROWS);
  for (let i = 0; i < text.length / 4; i++) {
    let bits = 0;
    for (let k = 0; k < 4; k++) bits = bits * 64 + DIGITS.indexOf(text[i * 4 + k]);
    for (let r = ROWS - 1; r >= 0; r--, bits = Math.floor(bits / 4)) out[i * ROWS + r] = (bits % 4) / 3;
  }
  return { no: Number(no), columns: out };
}));

/** Picture after picture, while no clock is there: the letters stay, what is behind them moves. */
export class StageName {
  /** @param {{ no: number, columns: Float32Array }[]} names */
  constructor(names) {
    this.names = names;
    this.clear();
  }
  clear() {
    /** How white the last pictures were, the latest first. @type {Uint8Array[]} */
    this.past = [];
    /** Pictures that show the same line. */
    this.n = 0;
    /** @type {number | null} */
    this.no = null;
    /** The line that gave this map. @type {[number, number] | null} */
    this.line = null;
    /** @type {{ no: number, d: number, next: number } | null} */
    this.last = null;
  }
  /** @param {ArrayLike<number>} px what NAME shows, RGBA @returns {number | null} the map's number, as soon as it is sure */
  see(px) {
    const now = new Uint8Array(W * H);
    for (let i = 0, p = 0; i < now.length; i++, p += 4) now[i] = Math.min(px[p], px[p + 1], px[p + 2]);
    // The darkest each point has been over the last two pictures, three, and so on: as many as leave a line of letters, and all of it.
    let low = now, line = lineOf(now), best = line && { low, line, n: 1 };
    for (const [i, old] of this.past.entries()) {
      low = low.map((v, k) => Math.min(v, old[k]));
      line = lineOf(low);
      if (line && (!best || line[1] - line[0] >= (best.line[1] - best.line[0]) * STAYS)) best = { low, line, n: i + 2 };
    }
    this.past = [now, ...this.past].slice(0, KEPT);
    this.n = best?.n ?? 0;
    if (!best || best.n < 2 || (this.line && best.line.every((x, i) => Math.abs(x - /** @type {[number, number]} */ (this.line)[i]) < 3))) return this.no;
    const no = this.read(columnsOf(best.low, best.line));
    if (no !== null) {
      this.no = no;
      this.line = best.line;
    }
    return this.no;
  }
  /** Which map that line names, when it is sure. @param {Float32Array} columns */
  read(columns) {
    /** @type {Map<number, number>} */
    const by = new Map();
    for (const x of this.names) by.set(x.no, Math.min(by.get(x.no) ?? Infinity, apart(columns, x.columns)));
    const [one, two] = [...by].sort((x, y) => x[1] - y[1]);
    this.last = one && { no: one[0], d: one[1], next: two?.[1] ?? Infinity };
    return one && one[1] <= NEARLY && (two?.[1] ?? Infinity) >= one[1] * (one[1] <= CLOSE ? APART : FAR) ? one[0] : null;
  }
}
