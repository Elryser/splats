// The names the game writes (1.9.6): on the cards of the opened map, and in the bars that say who was splatted. A name is kept as a small
// picture of its letters, never read here: the same name looks the same in every match and in every recording, whatever its language. What it
// says comes from the history, or from the player who types it once (app/film/names.ts).

import { abilityOf, cardStuff, tableStuff } from "./stuff.js";
import { fallAt } from "./eyes.js";

/** A name: its height in rows, the first row of its capitals in it, and its largest width. In the bars it is drawn at that size. */
export const ROWS = 26, CAP = 3.6, WIDEST = 190;
/** On the cards the letters are larger. */
const CARD = 0.876;
/** Where names start on the cards of the opened map, in a 1280 x 720 picture: the eight of a spectator from top to bottom, left then right; the four of a player. */
export const CARDS = {
  cast: [133, 1033].flatMap((x) => [0, 1, 2, 3].map((i) => ({ x, y: 209 + 80.4 * i }))),
  own: [{ x: 133, y: 335 }, { x: 583, y: 35 }, { x: 1033, y: 335 }, { x: 85, y: 635 }],
};
const WHOLE = { w: 1280, h: 720 };

/** @typedef {{ w: number, px: string }} Pic a name: `px` has two bits per point, column after column, in base64 */

/**
 * A line of white letters, brought to the height of a name. @param {ArrayLike<number>} px RGBA @param {number} W its width
 * @param {number} x @param {number} y where its first row is @param {number} step points of the picture per point of the name @param {number} cols
 * @returns {Float32Array} light of each point, column after column
 */
export function lineAt(px, W, x, y, step, cols) {
  const out = new Float32Array(cols * ROWS);
  for (let i = 0, q = 0; i < cols; i++) {
    const u = x + (i + 0.5) * step - 0.5, ui = Math.max(0, Math.min(W - 2, Math.floor(u))), fu = u - ui;
    for (let j = 0; j < ROWS; j++, q++) {
      const v = y + (j + 0.5) * step - 0.5, vi = Math.max(0, Math.floor(v)), fv = v - vi, p = (vi * W + ui) * 4, r = p + W * 4;
      const at = (o) => Math.min(px[o], px[o + 1], px[o + 2]) || 0;
      out[q] = (at(p) * (1 - fu) + at(p + 4) * fu) * (1 - fv) + (at(r) * (1 - fu) + at(r + 4) * fu) * fv;
    }
  }
  return out;
}

const DARK = 96, WHITE = 165;
/** Wider than any space inside a name: what comes after it is something else. */
const FAR = 20;
/** From where to where there are letters, in columns; null when there are none, or too many. @param {ArrayLike<number>} line */
export function letters(line) {
  const cols = line.length / ROWS;
  let a = -1, b = -1, ink = 0;
  for (let i = 0; i < cols; i++) {
    let n = 0;
    for (let j = 1; j < ROWS - 1; j++) if (line[i * ROWS + j] > WHITE) n++;
    if (!n) continue;
    if (b >= 0 && i - b > FAR) break;
    ink += n;
    if (a < 0) a = i;
    b = i;
  }
  return a < 0 || ink < 14 || b - a < 3 ? null : [a, b + 1];
}
/** @param {ArrayLike<number>} line @param {number} a @param {number} b @returns {Pic} */
export function pack(line, a, b) {
  const w = Math.min(WIDEST, b - a), bytes = new Uint8Array(Math.ceil((w * ROWS) / 4));
  for (let q = 0; q < w * ROWS; q++) {
    const v = Math.max(0, Math.min(3, Math.round(((line[a * ROWS + q] - DARK) / (235 - DARK)) * 3)));
    bytes[q >> 2] |= v << ((q & 3) * 2);
  }
  return { w, px: btoa(String.fromCharCode(...bytes)) };
}
/** @param {Pic} p @returns {Uint8Array} 0 to 3, column after column */
export function unpack(p) {
  const s = atob(p.px), out = new Uint8Array(p.w * ROWS);
  for (let q = 0; q < out.length; q++) out[q] = (s.charCodeAt(q >> 2) >> ((q & 3) * 2)) & 3;
  return out;
}

const memo = new Map();
const dots = (p) => {
  let v = memo.get(p.px);
  if (!v) {
    if (memo.size > 2000) memo.clear();
    memo.set(p.px, v = unpack(p));
  }
  return v;
};
/** Where the word that ends a name starts, when what comes before it could be a tag; null when it has a single word. */
function lastWord(p, w) {
  let run = 0;
  for (let i = w - 1; i > 0; i--) {
    let ink = false;
    for (let j = 1; j < ROWS - 1 && !ink; j++) ink = p[i * ROWS + j] > 1;
    if (!ink) run++;
    else if (run >= 4) return i + run + 1;
    else run = 0;
  }
  return null;
}
/**
 * How much two names look the same, 0 to 1, one of them up to three columns and two rows aside. A tag before one of them does not count: a
 * team that shares one hides it in the bars. @param {Pic} a @param {Pic} b @returns {number}
 */
export function sameName(a, b) {
  if (Math.abs(a.w - b.w) > 4) {
    const [long, short] = a.w > b.w ? [a, b] : [b, a], p = dots(long), at = lastWord(p, long.w);
    return at === null || short.w < 18 || Math.abs(long.w - at - short.w) > 4 ? 0 : close(p.subarray(at * ROWS), long.w - at, dots(short), short.w);
  }
  return close(dots(a), a.w, dots(b), b.w);
}
function close(p, pw, q, qw) {
  let best = 0;
  for (let d = -3; d <= 3; d++) {
    for (let e = -2; e <= 2; e++) {
      let n = 0, sp = 0, sq = 0, spp = 0, sqq = 0, spq = 0;
      for (let i = Math.min(0, d); i < Math.max(pw, qw + d); i++) {
        for (let j = 0; j < ROWS; j++) {
          const u = i >= 0 && i < pw ? p[i * ROWS + j] : 0, k = i - d, l = j - e, v = k >= 0 && k < qw && l >= 0 && l < ROWS ? q[k * ROWS + l] : 0;
          n++;
          sp += u;
          sq += v;
          spp += u * u;
          sqq += v * v;
          spq += u * v;
        }
      }
      const c = (spq - (sp * sq) / n) / Math.sqrt((spp - (sp * sp) / n) * (sqq - (sq * sq) / n) || 1);
      if (c > best) best = c;
    }
  }
  return Math.round(best * 1000) / 1000;
}
/** From there on it is the same name. */
export const SAME_NAME = 0.84;

/** How much of a card has to be dark in its three colours, and how dark: a strong ink has one or two with no light at all, and was taken for a card (1.9.7). */
const GROUND = 0.6, BLACK = 100;
function onDark(px, x, y) {
  let n = 0, dark = 0;
  for (let i = 0; i < WIDEST; i += 3) for (let j = 0; j < ROWS; j += 2, n++) {
    const p = (Math.round(y + (j - CAP) / CARD) * WHOLE.w + Math.round(x + i / CARD)) * 4;
    if (Math.max(px[p], px[p + 1], px[p + 2]) < BLACK) dark++;
  }
  return dark > n * GROUND;
}
/** The name written on a card, when one is there: white on dark, and nothing else, for the ground of a match has every light in between. */
function cardAt(px, x, y) {
  if (!onDark(px, x, y)) return null;
  const line = lineAt(px, WHOLE.w, x, y - CAP / CARD, 1 / CARD, WIDEST);
  let dark = 0, white = 0;
  for (const v of line) v < DARK ? dark++ : v > WHITE ? white++ : 0;
  return dark / line.length > 0.62 && dark + white > line.length * 0.86 && white / line.length > 0.012 && white / line.length < 0.36 ? line : null;
}
/** Points looked at on each bar; how much lighter they are than what is above and under, on the average; how many of them have to be. */
const POINTS = 26, APART = 9, LIGHTER = 38, NEARLY_ALL = 0.8;

/** Whether that part of the picture is crossed out, from corner to corner. @param {ArrayLike<number>} px @param {number} x @param {number} y @param {number} w @param {number} h */
export function barred(px, x, y, w, h) {
  const light = (/** @type {number} */ u, /** @type {number} */ v) => {
    const p = (Math.round(v) * WHOLE.w + Math.round(u)) * 4;
    return Math.max(px[p], px[p + 1], px[p + 2]);
  };
  return [0, 1].every((way) => {
    let n = 0;
    for (let i = 0; i < POINTS; i++) {
      const f = 0.05 + (0.9 * (i + 0.5)) / POINTS, u = x + w * f, v = way ? y + h * (1 - f) : y + h * f, on = (light(u, v - 1) + light(u, v) + light(u, v + 1)) / 3;
      // Where the two bars meet, one is above the other.
      if (Math.abs(f - 0.5) < 0.12 ? on > 100 : on - Math.min(light(u, v - APART), light(u, v + APART)) > LIGHTER && on > 90) n++;
    }
    return n >= NEARLY_ALL * POINTS;
  });
}
/** The two bars of a card whose player waits: from where to where, next to where its name starts. */
const BAR = { x: -26, y: -2, w: 220, h: 54 };
/** @param {ArrayLike<number>} px @param {{ x: number, y: number }} at one of CARDS */
export const crossedCard = (px, { x, y }) => barred(px, x + BAR.x, y + BAR.y, BAR.w, BAR.h);
/** The cards of the opened map, when it is: whose it is told by their places. @param {ArrayLike<number>} px the whole picture, 1280 x 720, RGBA
 * @returns {{ kind: "cast" | "own", lines: (Float32Array | null)[], inks: ([number, number, number] | null)[] } | null} */
export function cardsIn(px) {
  for (const kind of /** @type {const} */ (["cast", "own"])) {
    const lines = CARDS[kind].map(({ x, y }) => cardAt(px, x, y));
    // The card of whoever is down is crossed out, yours as well while you wait (1.9.7): it hides the name, and it is a card all the same (1.9.8). The map is mostly opened just then.
    const n = lines.filter((l, i) => l || crossedCard(px, CARDS[kind][i])).length;
    if (n < (kind === "cast" ? 6 : 3)) continue;
    return { kind, lines, inks: CARDS[kind].map(({ x, y }) => inkAt(px, x + 82.5, y + 42)) };
  }
  return null;
}
/** Whose map may be open, as soon as two of its cards can be read, or four of a cast. @param {ArrayLike<number>} px @returns {"cast" | "own" | null} */
export const openKind = (px) => {
  const n = (/** @type {"cast" | "own"} */ kind) => CARDS[kind].filter(({ x, y }) => cardAt(px, x, y)).length;
  return n("own") > 1 ? "own" : n("cast") > 3 ? "cast" : null;
};
/** Whether the map is open: the match goes on behind it (1.9.7). @param {ArrayLike<number>} px */
export const mapOpen = (px) => openKind(px) !== null;
/** The ink of a card: its special is drawn with it. */
function inkAt(px, x, y) {
  let n = 0;
  const s = [0, 0, 0];
  for (let v = -11; v <= 11; v++) for (let u = -11; u <= 11; u++) {
    const p = (Math.round(y + v) * WHOLE.w + Math.round(x + u)) * 4, hi = Math.max(px[p], px[p + 1], px[p + 2]), lo = Math.min(px[p], px[p + 1], px[p + 2]);
    if (hi < 110 || hi - lo < 60) continue;
    for (let c = 0; c < 3; c++) s[c] += px[p + c];
    n++;
  }
  return n < 12 ? null : /** @type {[number, number, number]} */ (s.map((v) => v / n));
}

const angle = (c) => {
  const [r, g, b] = c, hi = Math.max(r, g, b), d = hi - Math.min(r, g, b) || 1;
  return 60 * (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4);
};
const apart = (a, b) => Math.abs(((angle(a) - angle(b) + 540) % 360) - 180);

/** The cards of a side are where its strip is: they change sides with the camera, so the ink tells. @param {NonNullable<ReturnType<typeof cardsIn>>} c @param {([number, number, number] | null)[] | null} inks */
export function sidesOf(c, inks) {
  if (c.kind === "own" || !inks?.[0] || !inks[1]) return false;
  const [a, b] = [0, 1].map((s) => c.inks.slice(s * 4, s * 4 + 4).reduce((v, k) => (k ? v + Math.sign(apart(k, inks[1 - s]) - apart(k, inks[s])) : v), 0));
  return a + b < 0;
}

/** Cards that wait for the match to come back: a page left open for an hour does not fill the memory. */
const MOST = 150;
/** The names seen on the opened map all along a match, each one the sum of its pictures. */
export class Cards {
  /** @type {Map<string, { sum: Float32Array, n: number }>} */
  list = new Map();
  /** The three discs of each card, summed the same way (stuff.js). @type {Map<string, { sum: Float32Array[], n: number }>} */
  discs = new Map();
  /** What was read since the map opened. It counts once the match is seen again behind it: the end of a match brings other pages with cards and names on them, its result and the
   * battles before it (1.9.7). @type {{ key: string, line: Float32Array | null, three: Float32Array[] }[]} */
  wait = [];
  /** @param {string} key @param {Float32Array[]} three */
  put(key, three) {
    const had = this.discs.get(key);
    if (!had) this.discs.set(key, { sum: three, n: 1 });
    else if (had.n < 16) {
      had.n++;
      three.forEach((s, i) => s.forEach((v, q) => (had.sum[i][q] += v)));
    }
  }
  /** The match is on the picture again. @param {boolean} [same] and not another one */
  back(same = true) {
    for (const { key, line, three } of same ? this.wait : []) {
      this.put(key, three);
      const had = this.list.get(key);
      if (!line) continue;
      if (!had) this.list.set(key, { sum: Float32Array.from(line), n: 1 });
      else if (had.n < 40) {
        for (let q = 0; q < line.length; q++) had.sum[q] += line[q];
        had.n++;
      }
    }
    this.wait = [];
  }
  /** @param {ArrayLike<number> | null} px the whole picture @param {([number, number, number] | null)[] | null} [inks] of the two sides, as far as they are known */
  add(px, inks = null) {
    const c = px && cardsIn(px);
    if (!c) return null;
    const turned = sidesOf(c, inks);
    if (this.wait.length > MOST) return c.kind;
    c.lines.forEach((line, i) => {
      const at = CARDS[c.kind][i];
      if (line) this.wait.push({ key: c.kind === "own" ? `own${i}` : `cast${turned ? (i + 4) % 8 : i}`, line, three: cardStuff(px, at.x, at.y) });
    });
    if (c.kind === "own") tableStuff(px).forEach((three, i) => this.wait.push({ key: `them${i}`, line: null, three }));
    return c.kind;
  }
  /** @param {string} key @returns {Pic | null} */
  pic(key) {
    const c = this.list.get(key);
    if (!c) return null;
    const line = c.sum.map((v) => v / c.n), at = letters(line);
    return at && pack(line, at[0], at[1]);
  }
  /**
   * The main abilities of each of the eight, from the head down; null for one that was not seen well. @param {number | null} me the place whose own map it is
   * @param {Map<string, Float32Array>} art the abilities, ready to be compared @returns {((string | null)[] | null)[]}
   */
  stuff(me, art) {
    const read = (key) => {
      const d = this.discs.get(key), three = d && art.size ? d.sum.map((s) => abilityOf(s.map((v) => v / d.n), art)) : [];
      return three.some(Boolean) ? three : null;
    }, out = Array.from({ length: 8 }, (_, k) => read(`cast${k}`)), mates = [0, 1, 2, 3].filter((k) => k !== me);
    if (me !== null && me < 4) [mates[0], mates[1], mates[2], me].forEach((k, i) => (out[k] ??= read(`own${i}`)));
    for (let k = 4; k < 8; k++) out[k] ??= read(`them${k - 4}`);
    return out;
  }
  /** The eight names of the banners before this match, in larger letters (banners.js, 1.9.8); null when they were not seen. @type {(Pic | null)[] | null} */
  lineup = null;
  /** How the name of the mode was written with them (mode_name.js). @type {string | null} */
  mode = null;
  /**
   * The name of each of the eight, as the opened map writes it. @param {number | null} me the place whose own map it is, when it is a player's
   * @returns {(Pic | null)[]}
   */
  written(me) {
    const out = Array(8).fill(null), mates = [0, 1, 2, 3].filter((k) => k !== me);
    for (let k = 0; k < 8; k++) out[k] = this.pic(`cast${k}`);
    // On a player's own map the others stand left, up and right, in the order of the strip.
    if (me !== null && me < 4) [mates[0], mates[1], mates[2], me].forEach((k, i) => (out[k] ??= this.pic(`own${i}`)));
    return out;
  }
  /** The names to show: those of the banners, there from the first second, else those of the map. @param {number | null} me @returns {(Pic | null)[]} */
  names(me) {
    return both(this.lineup, this.written(me)).tags;
  }
}

/** A gap this wide between two letters is a space; as wide as a tag can be; a letter; how far the words of two bars are still the same. */
const SPACE = 5, TAG = 45, LETTER = 12, WINDOW = 7, OTHER = 0.36, START = 14;
/** How different two stretches of `n` columns are, 0 to 1, the second one moved by `dy` rows. */
const differ = (a, b, i, j, dy, n = WINDOW) => {
  let d = 0, s = 0;
  for (let u = 0; u < n; u++) for (let v = 0; v < ROWS; v++) {
    const w = v + dy, p = Math.max(0, (a[(i + u) * ROWS + v] ?? 0) - DARK), q = w < 0 || w >= ROWS ? 0 : Math.max(0, (b[(j + u) * ROWS + w] ?? 0) - DARK);
    d += Math.abs(p - q);
    s += p + q;
  }
  return s < 400 ? 0 : d / s;
};
/** Columns that are the same at the start of two lines, or at their end; null when they are the same all along. A bar that comes in is not quite in its place yet. */
function shared(a, b, end) {
  const n = Math.min(a.length, b.length) / ROWS, at = (l, i, w = WINDOW) => (end ? l.length / ROWS - i - w : i), few = end ? 5 : START;
  let best = 9, dx = 0, dy = 0;
  for (let x = -1; x <= 1; x++) for (let y = -2; y <= 2; y++) {
    const d = differ(a, b, at(a, 1, few), at(b, 1, few) + x, y, few);
    if (d < best) best = d, dx = x, dy = y;
  }
  if (best > OTHER) return 0;
  // Each letter falls where it falls, a point more or less to the side.
  let i = 0;
  for (; i + WINDOW < n; i++) {
    const l = [dx, dx - 1, dx + 1].map((x) => ({ x, d: Math.abs(x) > 3 ? 9 : differ(a, b, at(a, i), at(b, i) + x, dy) })).sort((p, q) => p.d - q.d)[0];
    if (l.d >= OTHER) break;
    dx = l.x;
  }
  // The window sees the change before it stands in the middle of it.
  return i >= n - WINDOW - 1 ? null : i ? i + 4 : 0;
}
const blank = (l, i) => {
  for (let v = 1; v < ROWS - 1; v++) if ((l[i * ROWS + v] ?? 0) > 130) return false;
  return true;
};
/** Two bars with the same words: nothing changes from one to the other, or no more than a spot on a letter. @param {Float32Array} a @param {Float32Array} b @returns {[number, number] | null} how
 * much they share at their start and at their end, null when they are the same */
function unlike(a, b) {
  const p = shared(a, b, false), q = shared(a, b, true);
  return p === null || q === null || (Math.abs(a.length - b.length) <= 2 * ROWS && p + q > a.length / ROWS - LETTER) ? null : [p, q];
}
/** Back to the last space before `i`, when there is one close enough: a name starts after it, even one whose first letters another one has. Without a space, back to where the letter
 * that stands there starts: a name is made of whole ones. */
const afterSpace = (l, i, end) => {
  const n = l.length / ROWS, at = (k) => (end ? n - 1 - k : k);
  let run = 0, whole = i;
  for (let k = Math.min(i + 1, n - 1); k >= Math.max(0, i - TAG); k--) {
    if (blank(l, at(k))) run++;
    else {
      if (run >= SPACE) return k + run + 1;
      if (run && whole === i && i - k <= LETTER + 2) whole = k + run + 1;
      run = 0;
    }
  }
  return whole;
};
/** The value that comes back the most, a column more or less; of two, the smallest one that is not zero: a bar badly seen has nothing in common with the others. */
const typical = (list) => {
  const count = new Map();
  for (const v of list) for (const d of [-1, 0, 1]) count.set(v + d, (count.get(v + d) ?? 0) + (d ? 1 : 1.01));
  return [...count].filter(([v]) => v >= 0).sort((p, q) => q[1] - p[1] || +!p[0] - +!q[0] || p[0] - q[0])[0]?.[0] ?? null;
};
/** How much of the letters of a line is really white: half of it once two places are laid over each other, or something passes over them. */
const sharp = (l) => {
  let white = 0, ink = 0;
  for (const v of l) if (v > DARK) ink++, white += +(v > WHITE);
  return white / (ink || 1);
};
/** A bar has a say from this share of the sharpness of the others; in every language the words around a name are at least this wide together (1.9.7). */
const CLEAR = 0.8, LEAST = 30;
/** Matches whose words are remembered; names compared in one match, more than there are players. */
const PAST = 9, SAID = 12;
/** @typedef {{ pre: number, post: number }} Words how wide the words around the names are, before and after them */
/** The words of one more match, after those of the ones before it. @param {any} seen @param {Words | null} own @returns {{ pre: number[], post: number[] } | null} */
export function remember(seen, own) {
  const had = recall(seen) ? seen : { pre: [], post: [] };
  if (!own) return recall(seen) ? seen : null;
  return { pre: [...had.pre, own.pre].slice(-PAST), post: [...had.post, own.post].slice(-PAST) };
}
/** What most of these matches said; null when nothing was kept, or something else was. @param {any} seen @returns {Words | null} */
export function recall(seen) {
  const l = (/** @type {any} */ v) => Array.isArray(v) && v.length > 0 && v.every(Number.isFinite);
  return l(seen?.pre) && l(seen?.post) ? { pre: typical(seen.pre) ?? 0, post: typical(seen.post) ?? 0 } : null;
}

/**
 * The names in the bars "X was splatted": what changes from one bar to another, between words that never do.
 * @param {(Float32Array | null)[]} bars one per splat, the light of a whole line @param {Words | null} [known] how wide those words are, from earlier matches: a team that
 *   shares a tag would hide it otherwise
 * @returns {{ pics: (Pic | null)[], words: Words | null, own: Words | null }} `own`: as wide as these bars alone say
 */
export function namesInBars(bars, known = null) {
  const lines = bars.map((l) => {
    const at = l && letters(l);
    return at ? l.slice(at[0] * ROWS, at[1] * ROWS) : null;
  }), pre = [], post = [], clear = lines.map((l) => l && sharp(l)), usual = clear.filter(Boolean).sort((a, b) => a - b), middle = usual[usual.length >> 1] ?? 0, says = clear.map((v) => v && v >= middle * CLEAR);
  // The same name twice says nothing: each one is compared with the others once, and two that start alike do not weigh more for coming back (1.9.7).
  /** @type {Float32Array[]} */
  const each = [];
  lines.forEach((a, i) => {
    if (!a || !says[i] || each.length >= SAID) return;
    const all = each.map((b) => unlike(b, a));
    if (all.includes(null)) return;
    all.forEach((v, k) => {
      const [p, q] = /** @type {[number, number]} */ (v);
      pre.push(afterSpace(each[k], p, false));
      post.push(afterSpace(each[k], q, true));
    });
    each.push(a);
  });
  const told = pre.length ? { pre: typical(pre) ?? 0, post: typical(post) ?? 0 } : null, own = told && told.pre + told.post >= LEAST ? told : null;
  const near = (v, k) => (k !== undefined && k <= v + 1 && v - k <= TAG ? k : v), words = own ? { pre: near(own.pre, known?.pre), post: near(own.post, known?.post) } : known;
  if (!words) return { pics: lines.map(() => null), words: null, own };
  return { words, own, pics: lines.map((l) => {
    if (!l) return null;
    const cut = l.slice(words.pre * ROWS, l.length - words.post * ROWS), at = letters(cut);
    return at && pack(cut, at[0], at[1]);
  }) };
}

/** A name is this much wider on a banner than anywhere else, for the game has other letters there: give or take a few columns, and a part of its width. */
const WIDER = 1.34, COLS = 3, PART = 0.045;
/** Places needed to say that the banners were another match's, or the other way round; what share of them is enough, how much better the other way has to be. */
const SAID_BY = 3, ENOUGH = 0.5, TURNED = 0.35;
/** Whether these banners were those of this match: where a name was seen elsewhere as well, it has the same length. @param {(Pic | null)[]} lineup @param {(Pic | null)[]} written */
function fits(lineup, written) {
  const l = lineup.flatMap((p, k) => (p && written[k] ? [Math.abs(p.w - WIDER * written[k].w) <= COLS + PART * p.w] : []));
  return { n: l.length, share: l.filter(Boolean).length / (l.length || 1) };
}
/** The names of the banners and those seen during the match, by place: one to show, and the other one, for the same name in other letters is learned as well.
 * @param {(Pic | null)[] | null} lineup @param {(Pic | null)[]} written @returns {{ tags: (Pic | null)[], also: (Pic | null)[] }} */
export function both(lineup, written) {
  const other = lineup && [...lineup.slice(4), ...lineup.slice(0, 4)], as = lineup && fits(lineup, written), back = other && fits(other, written);
  // Filmed from the other side, the two teams have changed places; another match's banners say nothing here.
  const l = !as || !back || as.n < SAID_BY ? lineup : back.n >= SAID_BY && back.share >= as.share + TURNED ? other : as.share >= ENOUGH ? lineup : null;
  return { tags: written.map((p, k) => l?.[k] ?? p), also: written.map((p, k) => (l?.[k] ? p : null)) };
}

/**
 * One name for each of the eight, from the cards and from the bars of whoever films. @param {(Pic | null)[]} cards @param {[number, Pic | null][]} fell the place that
 * went down with each bar, and the name in it
 */
export function eightNames(cards, fell) {
  return cards.map((c, k) => {
    if (c) return c;
    // The name that comes back the most for this place: one bar can be somebody else's.
    const l = fell.flatMap(([p, pic]) => (p === k && pic ? [pic] : [])), votes = l.map((a) => l.reduce((n, b) => n + (a === b || sameName(a, b) >= SAME_NAME ? 1 : 0), 0)), top = Math.max(0, ...votes);
    return top && (l.length < 3 || top >= l.length * 0.5) ? l[votes.indexOf(top)] : null;
  });
}

/**
 * Who each bar is about, once the names have had their say (1.9.7): when two go down at the same moment, the closest fall is a guess, and the other times the same name is written
 * tell which one it was. A name nothing settles is given to nobody. @param {[number, number | null][]} kills @param {(Pic | null)[]} pics the name of each one
 * @param {[number, number][][]} down of the eight places @returns {{ kills: [number, number | null][], pics: (Pic | null)[] }}
 */
function byName(kills, pics, down) {
  const out = kills.map(([t, k]) => /** @type {[number, number | null]} */ ([t, k])), said = [...pics], done = new Set();
  pics.forEach((pic, i) => {
    if (!pic || done.has(i)) return;
    const same = pics.flatMap((p, j) => (p && !done.has(j) && (j === i || sameName(pic, p) >= SAME_NAME) ? [j] : []));
    same.forEach((j) => done.add(j));
    const places = [...new Set(same.map((j) => out[j][1]).filter((k) => k !== null))];
    if (places.length < 2) return;
    const fits = places.map((k) => {
      const d = same.map((j) => fallAt(down[k], out[j][0]));
      return { k, n: d.filter((v) => v !== null).length, far: d.reduce((n, v) => n + (v ?? 0), 0) };
    }).sort((a, b) => b.n - a.n || a.far - b.far), [one, two] = fits;
    if (one.n === two.n) return same.forEach((j) => (said[j] = null));
    for (const j of same) {
      const was = out[j][1];
      if (was === one.k) continue;
      if (fallAt(down[one.k], out[j][0]) === null) {
        said[j] = null;
        continue;
      }
      // Whoever had that fall takes the other one.
      const other = out.findIndex(([t, k], q) => q !== j && k === one.k && Math.abs(t - out[j][0]) < 2 && !same.includes(q));
      if (other >= 0) out[other][1] = was;
      out[j][1] = one.k;
    }
  });
  return { kills: out, pics: said };
}

/**
 * The names of a match, one for each of the eight places, and who fell with each bar once they are read. @param {{ words?: { t: number, line: Float32Array | null }[], cards?: Cards | null }} raw
 * what the reading kept, times from the clock's 0:00 @param {{ kills: [number, number | null][], who: number | null, L: number, down?: [number, number][][] }} o who fell with each bar, in
 * seconds of the match; whose eyes it was; how long the match is; when each place was down @param {Words | null} [known]
 */
export function namesOf(raw, { kills, who, L, down }, known = null) {
  const l = raw.words ?? [], r = namesInBars(l.map((x) => x.line), known);
  const pics = kills.map(([t]) => {
    // Two splats in a row have their bars a third of a second apart: the nearest one is this one's.
    const far = l.map((x) => Math.abs(t - x.t - L)), i = far.indexOf(Math.min(...far));
    return far[i] < 0.35 ? r.pics[i] : null;
  }), told = down ? byName(kills, pics, down) : { kills, pics };
  const fell = told.kills.flatMap(([, k], i) => (k === null ? [] : [/** @type {[number, Pic | null]} */ ([k, told.pics[i]])]));
  return { ...both(raw.cards?.lineup ?? null, eightNames(raw.cards?.written(who) ?? Array(8).fill(null), fell)), words: r.words, own: r.own, kills: told.kills };
}
