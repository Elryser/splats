// Which weapon is on an icon of the strip (1.9.5): the picture read, averaged over the match, against the weapons' own pictures
// (the ones SplatNet gave, already on the PC). What is compared is what differs from the team's ink, so the colours of the match
// do not matter.
import { onIcon } from "./hud.js";
import { ICON } from "./track.js";

const N = ICON, PAD = 6, M = N + 2 * PAD;
/** Where the weapon's picture sits on the icon, for an icon N wide: measured on real footage. */
const SIZE = (66 / 64) * N, CX = N / 2, CY = (36 / 64) * N;

/** The part of the square that belongs to the icon. */
const INSIDE = Uint8Array.from({ length: N * N }, (_, i) => (onIcon(((i % N) + 0.5) * (64 / N), (Math.floor(i / N) + 0.5) * (64 / N)) ? 1 : 0));

/** A weapon's picture made ready: brought to the icon's size, colours multiplied by their opacity. */
export function prepare({ data, width, height }) {
  const out = new Float32Array(M * M * 4), k = width / SIZE, kv = height / SIZE;
  for (let y = 0; y < M; y++) {
    for (let x = 0; x < M; x++) {
      const u0 = (x - PAD - CX) * k + width / 2 - 0.25 * k, u1 = u0 + 1.5 * k, v0 = (y - PAD - CY) * kv + height / 2 - 0.25 * kv, v1 = v0 + 1.5 * kv;
      let n = 0, a = 0, r = 0, g = 0, b = 0;
      const su = Math.max(1, Math.floor((u1 - u0) / 3)), sv = Math.max(1, Math.floor((v1 - v0) / 3));
      for (let v = Math.floor(v0); v < v1; v += sv) {
        for (let u = Math.floor(u0); u < u1; u += su) {
          n++;
          if (u < 0 || v < 0 || u >= width || v >= height) continue;
          const p = (v * width + u) * 4, o = data[p + 3] / 255;
          a += o;
          r += data[p] * o;
          g += data[p + 1] * o;
          b += data[p + 2] * o;
        }
      }
      const q = (y * M + x) * 4;
      out[q] = r / n;
      out[q + 1] = g / n;
      out[q + 2] = b / n;
      out[q + 3] = a / n;
    }
  }
  return out;
}

function scoreAt(px, ink, art, dx, dy) {
  let num = 0, pp = 0, tt = 0;
  for (let y = 0, i = 0; y < N; y++) {
    for (let x = 0; x < N; x++, i++) {
      const q = ((y + PAD - dy) * M + x + PAD - dx) * 4, o = art[q + 3];
      if (!INSIDE[i] && o < 0.6) continue;
      for (let c = 0; c < 3; c++) {
        const p = px[i * 3 + c] - ink[c], t = art[q + c] - o * ink[c];
        num += p * t;
        pp += p * p;
        tt += t * t;
      }
    }
  }
  return num / Math.sqrt(pp * tt + 1);
}

/** 0 (nothing in common) to 1. */
export function likeness(px, ink, art) {
  let best = -1;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) best = Math.max(best, scoreAt(px, ink, art, dx, dy));
  return best;
}

/** Shifts tried for every weapon; how many are then looked at closely, and those this near the best of them. */
const NEAR = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]], CLOSELY = 14, WITHIN = 0.12;
/** How much an icon looks like each weapon (1.9.7): all of them a first time, then closely those it could be. @param {ArrayLike<number>} px @param {number[]} ink @param {Iterable<[string, Float32Array]>} art @returns {Record<string, number>} */
export function likeEach(px, ink, art) {
  const l = [...art].map(([id, pic]) => ({ id, pic, v: Math.max(...NEAR.map(([dx, dy]) => scoreAt(px, ink, pic, dx, dy))) })).sort((a, b) => b.v - a.v), most = l[0]?.v ?? 0;
  l.forEach((x, i) => (i < CLOSELY || most - x.v < WITHIN) && (x.v = likeness(px, ink, x.pic)));
  return Object.fromEntries(l.map((x) => [x.id, Math.round(x.v * 1000) / 1000]));
}

/** Under this an icon is nobody's weapon; from there on it is the one it looks like the most; in between that one must be ahead of the others by this much. */
const SEEN = 0.5, PLAIN = 0.62, AHEAD = 0.04;
/** The same weapon with other bombs has another number, ten apart from the next one. @param {string} id */
const mainOf = (id) => {
  try {
    return Math.floor(Number(atob(id).split("-").at(-1)) / 10) || id;
  } catch {
    return id;
  }
};
/** The weapon of an icon, null while it could as well be another one. @param {Record<string, number> | null | undefined} like @returns {string | null} */
export function gunOf(like) {
  if (!like) return null;
  let id = "", v = 0;
  for (const k in like) if (like[k] > v) v = like[id = k];
  if (v < SEEN) return null;
  if (v >= PLAIN) return id;
  const main = mainOf(id);
  for (const k in like) if (v - like[k] < AHEAD && mainOf(k) !== main) return null;
  return id;
}
