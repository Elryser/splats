// A match found in any recording (1.9.5): a teammate's, or the game's replay filmed later, with its pauses, its jumps, and several
// passes through other eyes. A few pictures here and there are enough: the clock says when, and how many stand on each side says
// which match it is.
import { alive } from "./facts.js";

/** A stretch shorter than this shows nothing. */
const SHORT = 8;
const round = (x) => Math.round(x * 100) / 100;

/**
 * Pictures whose clocks tell the same story, in stretches. The clock shows whole seconds: each picture leaves one second for the moment
 * it will reach 0:00, and together they leave almost nothing.
 * @param {{ t: number, sec: number, dead: boolean[] }[]} looks in order
 * @returns {{ from: number, to: number, zero: number, looks: { t: number, sec: number, dead: boolean[] }[] }[]}
 */
export function stretches(looks) {
  /** @type {any[]} */
  const out = [];
  for (const l of looks) {
    const lo = l.t + l.sec, hi = lo + 1, s = out.at(-1);
    if (s && lo < s.hi + 0.12 && hi > s.lo - 0.12 && l.sec < s.sec) {
      s.lo = Math.min(Math.max(s.lo, lo), s.hi);
      s.hi = Math.max(Math.min(s.hi, hi), s.lo);
      s.to = l.t;
      s.sec = l.sec;
      s.looks.push(l);
    } else out.push({ lo, hi, from: l.t, to: l.t, sec: l.sec, looks: [l] });
  }
  return out.filter((s) => s.looks.length > 1 && s.to - s.from >= SHORT / 2).map((s) => ({ from: s.from, to: s.to, zero: (s.lo + s.hi) / 2, looks: s.looks }));
}

/**
 * How well a stretch agrees with a film: the share of its pictures where as many stand on each side. `swapped`: seen from the other
 * side, whose own team is then on the left.
 * @param {{ zero: number, looks: { t: number, dead: boolean[] }[] }} s @param {import("./facts.js").Film} film @param {number} L what the clock shows at the start
 */
export function agreement(s, film, L) {
  const full = [0, 1].map((q) => film.who.slice(q * 4, q * 4 + 4).filter((x) => x !== null).length);
  const score = (flip) => {
    let ok = 0, told = 0;
    for (const l of s.looks) {
      const m = l.t - s.zero + L;
      if (m < 0 || m > film.len) continue;
      const left = 4 - l.dead.slice(0, 4).filter(Boolean).length, right = 4 - l.dead.slice(4).filter(Boolean).length, seen = flip ? [right, left] : [left, right];
      // Somebody goes down or comes back between two pictures: half a second either way.
      const fits = [0, -0.6, 0.6].some((d) => [0, 1].every((q) => alive(film, q, m + d) + (4 - full[q]) === seen[q]));
      const w = seen[0] + seen[1] < 8 || !fits ? 1 : 0.35; // eight standing says little
      told += w;
      if (fits) ok += w;
    }
    return told ? { v: ok / told, n: told } : { v: 0, n: 0 };
  };
  const a = score(false), b = score(true);
  return b.v > a.v + 0.05 ? { agree: b.v, told: b.n, swapped: true } : { agree: a.v, told: a.n, swapped: false };
}

/**
 * The stretches of a recording that show this match. Without a film to compare with, the longest one is all that can be told.
 * @param {ReturnType<typeof stretches>} all @param {import("./facts.js").Film | null} film @param {{ L: number, len: number, step: number, end: number }} o `step`: seconds between two looks; `end`: of the recording
 * @returns {{ segs: [number, number, number][], swapped: boolean, agree: number } | null}
 */
export function placeMatch(all, film, { L, len, step, end }) {
  const kept = [];
  for (const s of all) {
    const m0 = s.from - s.zero + L, m1 = s.to - s.zero + L;
    if (m1 < 2 || m0 > len + 3) continue;
    const a = film ? agreement(s, film, L) : { agree: 1, told: s.looks.length, swapped: false };
    if (a.agree >= 0.7 && (a.told >= 2 || !film)) kept.push({ s, a });
  }
  if (!kept.length) return null;
  const list = film ? kept : [kept.sort((x, y) => y.s.to - y.s.from - (x.s.to - x.s.from))[0]], w = list.reduce((n, k) => n + k.a.told, 0);
  const segs = list.sort((x, y) => x.s.from - y.s.from).map(({ s }, i, l) => {
    // Its true edges are somewhere before the next look: as far as the match goes, and no further than halfway to the next stretch.
    const start = s.zero - L, before = i ? (l[i - 1].s.to + s.from) / 2 : 0, after = i < l.length - 1 ? (s.to + l[i + 1].s.from) / 2 : end;
    const from = Math.max(before, start - 2, s.from - step), to = Math.min(after, start + len + 6, s.to + step);
    return /** @type {[number, number, number]} */ ([round(from), round(to), round(from - start)]);
  }).filter(([a, b]) => b - a >= 3);
  return segs.length ? { segs, swapped: list.filter((k) => k.a.swapped).reduce((n, k) => n + k.a.told, 0) > w / 2, agree: round(list.reduce((n, k) => n + k.a.agree * k.a.told, 0) / Math.max(w, 0.01)) } : null;
}

/** The time of the match shown at `t` seconds of the file, or null between two stretches. @param {[number, number, number][]} segs @param {number} t */
export function matchTime(segs, t) {
  const s = segs.find(([a, b]) => t >= a - 0.05 && t <= b + 0.05);
  return s ? s[2] + t - s[0] : null;
}
/** Where a time of the match is in the file: in the stretch being watched when it holds it, else in the first that does; null when it was not filmed. @param {[number, number, number][]} segs @param {number} m @param {number} [now] */
export function fileTime(segs, m, now = -1) {
  const has = ([a, b, m0]) => m >= m0 - 0.05 && m <= m0 + b - a + 0.05, s = segs.find((x) => now >= x[0] && now <= x[1] && has(x)) ?? segs.find((x) => x[0] >= now && has(x)) ?? segs.find(has);
  return s ? s[0] + Math.max(0, m - s[2]) : null;
}
