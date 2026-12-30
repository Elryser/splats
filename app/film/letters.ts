// A name nobody has met before, read letter by letter (1.9.8). The letters are learned on this PC, from the names SplatNet gives for the player's own matches: a name of
// eight letters whose picture has eight pieces shows how the game draws each of them, on the banners as well as anywhere else. Nothing of the game's letters
// comes with SPLATS, and nothing leaves the PC. A name that is not read for sure is not read at all: its picture is shown.
import { ROWS, unpack } from "../ui/js/vision/names.js";
import type { Pic } from "./pic.ts";

/** Columns of ink between two empty ones, 0 to 3 for each point, and how far the one before is. */
type Piece = { w: number; dots: Uint8Array; gap: number };
/** One way the game draws a letter: the sum of the pictures that showed it. */
type Shape = { ch: string; w: number; sum: Float32Array; n: number };
/** What the name of a player says of it: `text` when every letter was read, `like` a pattern for the names it could be. */
export type Reading = { text: string | null; like: RegExp | null; sure: number };

/** Empty columns that make a space: two letters are never that far apart. */
const SPACE = 6;
/** The same letter drawn the same way, from there on; one that is read; how much closer than any other letter it is; two letters nobody can tell apart. */
const SAME = 0.84, READ = 0.86, AHEAD = 0.025, TWINS = 0.955;
/** Seen that many times more than another letter drawn the same way, it is that one: the other name was not what its picture said. */
const RATHER = 3;
/** Parts of one letter that stand side by side: how many, how far apart at most. */
const PARTS = 3, INSIDE = 4;
/** The widest letter there is; two that touch each other are that much wider than most of a name, and each of them as clear as one that stands alone. */
const WIDE = 24, TWO = 1.5;

/** The pieces of a name. */
export function pieces(pic: Pic): Piece[] {
  const d = unpack(pic), out: Piece[] = [];
  let a = -1, last = 0;
  for (let i = 0; i <= pic.w; i++) {
    let on = false;
    for (let j = 0; j < ROWS && i < pic.w && !on; j++) on = d[i * ROWS + j] > 1;
    if (on && a < 0) a = i;
    if (on || a < 0) continue;
    out.push({ w: i - a, dots: d.slice(a * ROWS, i * ROWS), gap: out.length ? a - last : 0 });
    last = i;
    a = -1;
  }
  return out;
}
/** How much two drawings look the same, 0 to 1, one of them up to a dot aside. */
function alike(a: ArrayLike<number>, aw: number, b: ArrayLike<number>, bw: number): number {
  if (Math.abs(aw - bw) > 2) return 0;
  let best = 0;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    let n = 0, sp = 0, sq = 0, spp = 0, sqq = 0, spq = 0;
    for (let i = Math.min(0, dx); i < Math.max(aw, bw + dx); i++) for (let j = 0; j < ROWS; j++) {
      const k = i - dx, l = j - dy, p = i >= 0 && i < aw ? a[i * ROWS + j] : 0, q = k >= 0 && k < bw && l >= 0 && l < ROWS ? b[k * ROWS + l] : 0;
      n++;
      sp += p;
      sq += q;
      spp += p * p;
      sqq += q * q;
      spq += p * q;
    }
    const c = (spq - (sp * sq) / n) / Math.sqrt((spp - (sp * sp) / n) * (sqq - (sq * sq) / n) || 1);
    if (c > best) best = c;
  }
  return best;
}
/** Columns around a letter that go with it, and how far from its place it can be. */
const AROUND = 1, ASIDE = 4;
/** How well the letters of this name are found in another picture, each at its place: the worst of them, 0 to 1 (1.9.8). As a whole, a name seen in a small window and a name with one other letter look the
 * same; letter by letter, only the first one has them all. */
export function worstLetter(name: Pic, seen: Pic): number {
  const p = unpack(name), q = unpack(seen);
  let x = 0, worst = 1;
  for (const l of pieces(name)) {
    const a = x + l.gap - AROUND, b = x + l.gap + l.w + AROUND, n = (b - a) * ROWS;
    x += l.gap + l.w;
    let best = 0;
    for (let dx = -ASIDE; dx <= ASIDE; dx++) for (let dy = -1; dy <= 1; dy++) {
      let sp = 0, sq = 0, spp = 0, sqq = 0, spq = 0;
      for (let i = a; i < b; i++) for (let j = 0; j < ROWS; j++) {
        const k = i + dx, m = j + dy, u = i >= 0 && i < name.w ? p[i * ROWS + j] : 0, v = k >= 0 && k < seen.w && m >= 0 && m < ROWS ? q[k * ROWS + m] : 0;
        sp += u;
        sq += v;
        spp += u * u;
        sqq += v * v;
        spq += u * v;
      }
      best = Math.max(best, (spq - (sp * sq) / n) / Math.sqrt((spp - (sp * sp) / n) * (sqq - (sq * sq) / n) || 1));
    }
    worst = Math.min(worst, best);
  }
  return worst;
}
const esc = (c: string) => c.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");

/** The letters this PC has seen, each with the ways the game draws it. */
export class Letters {
  private shapes: Shape[] = [];
  /** Letters drawn like this one, which nobody can tell from it. */
  private twins = new Map<Shape, string[]>();

  constructor(names: { name: string; pic: Pic }[]) {
    const left = names.filter((x) => !this.learn(x.name, x.pic));
    this.sort();
    // Then the letters made of two parts, one per name: those around it say where it is.
    for (const x of left) this.around(x.name, x.pic);
    if (left.length) this.sort();
  }
  get size() {
    return new Set(this.shapes.map((s) => s.ch)).size;
  }
  private learn(name: string, pic: Pic): boolean {
    const { letters, spaces } = spelled(name), l = pieces(pic);
    // As many pieces as letters, and as many spaces: each piece is its letter.
    if (!letters.length || l.length !== letters.length || l.filter((p) => p.gap >= SPACE).length !== spaces) return false;
    l.forEach((p, i) => this.keep(letters[i], p));
    return true;
  }
  private keep(ch: string, p: { w: number; dots: Uint8Array }) {
    if (p.w > WIDE) return;
    const near = this.shapes.filter((s) => s.ch === ch).map((s) => ({ s, v: alike(p.dots, p.w, s.sum, s.w) })).sort((x, y) => y.v - x.v)[0];
    if (!near || near.v < SAME) return void this.shapes.push({ ch, w: p.w, sum: Float32Array.from(p.dots), n: 1 });
    near.s.n++;
    for (let q = 0; q < Math.min(near.s.sum.length, p.dots.length); q++) near.s.sum[q] += p.dots[q];
  }
  /** A name with one letter that is not known: every other one is read from both ends, and what is left between them is that letter. */
  private around(name: string, pic: Pic) {
    const { letters } = spelled(name), l = pieces(pic), is = (ch: string, p: { w: number; dots: Uint8Array }) => this.shapes.some((s) => s.ch === ch && alike(p.dots, p.w, s.sum, s.w) >= READ);
    const walk = (way: 1 | -1) => {
      let i = way > 0 ? 0 : letters.length - 1, j = way > 0 ? 0 : l.length - 1;
      for (; i >= 0 && i < letters.length; i += way) {
        const n = [1, 2, 3].find((k) => j + way * (k - 1) >= 0 && j + way * (k - 1) < l.length && is(letters[i], joined(l, way > 0 ? j : j - k + 1, k)));
        if (!n) break;
        j += way * n;
      }
      return { i, j };
    }, a = walk(1), b = walk(-1), k = b.j - a.j + 1;
    if (a.i !== b.i || a.i >= letters.length || k < 1 || k > PARTS || l.slice(a.j + 1, b.j + 1).some((p) => p.gap > INSIDE)) return;
    this.keep(letters[a.i], joined(l, a.j, k));
  }
  /** The same drawing for two letters: the one seen far more often, else neither can be told. */
  private sort() {
    const out = new Set<Shape>();
    this.twins.clear();
    for (const a of this.shapes) for (const b of this.shapes) {
      if (a.ch >= b.ch || out.has(a) || out.has(b) || alike(a.sum, a.w, b.sum, b.w) < TWINS) continue;
      if (a.n >= b.n * RATHER) out.add(b);
      else if (b.n >= a.n * RATHER) out.add(a);
      else for (const [x, y] of [[a, b], [b, a]]) this.twins.set(x, [...new Set([...(this.twins.get(x) ?? []), y.ch])]);
    }
    this.shapes = this.shapes.filter((s) => !out.has(s));
  }
  /** Which letters a piece can be: one, two that are drawn alike, or none. */
  private of(dots: ArrayLike<number>, w: number): { set: string[]; v: number } | null {
    let one: Shape | null = null, v = 0, next = 0;
    for (const s of this.shapes) {
      const x = alike(dots, w, s.sum, s.w);
      if (x > v) {
        if (one && one.ch !== s.ch) next = v;
        one = s, v = x;
      } else if (one && s.ch !== one.ch && x > next) next = x;
    }
    if (!one || v < READ) return null;
    const twins = this.twins.get(one) ?? [];
    return twins.length ? { set: [one.ch, ...twins], v } : v - next >= AHEAD ? { set: [one.ch], v } : null;
  }
  /** Two letters that touch each other: the first one is known by its left part, the second one by what remains. */
  private split(p: Piece): { set: string[]; v: number }[] | null {
    let best: { l: { set: string[]; v: number }[]; v: number } | null = null;
    for (const s of this.shapes) {
      if (s.w >= p.w - 2) continue;
      const v = alike(p.dots.subarray(0, s.w * ROWS), s.w, s.sum, s.w);
      if (v < READ) continue;
      for (const from of [s.w, s.w - 1, s.w - 2]) {
        const rest = this.of(p.dots.subarray(from * ROWS), p.w - from);
        if (rest && (!best || v + rest.v > best.v)) best = { v: v + rest.v, l: [{ set: [s.ch, ...(this.twins.get(s) ?? [])], v }, rest] };
      }
    }
    return best && best.l;
  }

  /** What a picture says. */
  read(pic: Pic): Reading {
    const l = pieces(pic), all: ({ set: string[]; v: number } | null | " ")[] = [], most = l.map((p) => p.w).sort((a, b) => a - b)[l.length >> 1] ?? 0;
    for (let i = 0; i < l.length; i++) {
      const p = l[i];
      if (p.gap >= SPACE) all.push(" ");
      // Two or three parts side by side that make a letter are that letter, whatever each of them looks like.
      let n = PARTS, one: { set: string[]; v: number } | null = null;
      for (; n > 0; n--) {
        if (i + n > l.length || l.slice(i + 1, i + n).some((q) => q.gap > INSIDE)) continue;
        const x = joined(l, i, n);
        if (x.w <= WIDE && (one = this.of(x.dots, x.w))) break;
      }
      if (one) {
        all.push(one);
        i += n - 1;
        continue;
      }
      const two = p.w < most * TWO ? null : this.split(p);
      if (two) all.push(...two);
      else all.push(null);
    }
    const letters = all.filter((x) => x !== " "), known = letters.filter(Boolean).length;
    if (!known) return { text: null, like: null, sure: 0 };
    let text: string | null = "";
    all.forEach((x, i) => {
      if (text === null) return;
      if (x === null) return void (text = null);
      text += x === " " ? " " : x.set.length === 1 ? x.set[0] : rather(x.set, text.at(-1) ?? " ", all[i + 1] === " " ? null : all[i + 1] as { set: string[] } | null | undefined);
    });
    return { text, like: known * 3 >= letters.length * 2 ? new RegExp(`^${all.map((x) => (x === " " ? "\\s+" : x === null ? "." : x.set.length > 1 ? `[${x.set.map(esc).join("")}]` : esc(x.set[0]))).join("")}$`, "u") : null, sure: known / letters.length };
  }
}
/** The letters of a name, and its spaces. */
function spelled(name: string) {
  const words = name.normalize("NFC").trim().split(/\s+/u);
  return { letters: words.flatMap((w) => [...w]), spaces: words.length - 1 };
}
/** `n` pieces from the i-th one on, with what is between them. */
function joined(l: Piece[], i: number, n: number): { w: number; dots: Uint8Array } {
  if (n === 1) return l[i];
  const all = l.slice(i, i + n), w = all.reduce((s, p, k) => s + p.w + (k ? p.gap : 0), 0), dots = new Uint8Array(w * ROWS);
  let x = 0;
  all.forEach((p, k) => {
    if (k) x += p.gap;
    dots.set(p.dots, x * ROWS);
    x += p.w;
  });
  return { w, dots };
}
/** Of letters drawn alike, the one its neighbours have the shape of: a small one after a small one, a figure next to figures, a capital at the start. */
function rather(set: string[], before: string, after: { set: string[] } | null | undefined) {
  const kind = (c: string) => (/\p{Nd}/u.test(c) ? "n" : /\p{Lu}/u.test(c) ? "A" : /\p{Ll}/u.test(c) ? "a" : "?"), next = after?.set[0] ?? " ", want = before.trim() ? kind(before) : kind(next) === "n" ? "n" : "A";
  return set.find((c) => kind(c) === (want === "A" && before.trim() && kind(next) === "a" ? "a" : want)) ?? set[0];
}
