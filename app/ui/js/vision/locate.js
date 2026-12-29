// Finding the game inside a picture (1.9.5): most recordings are the game itself, but a stream's scene shows it smaller, with things
// around. The clock gives it away: a black box with bright digits, always in the same place of the game's picture and of the same size.
import { readClock, SPACINGS, spacingScores, STOPS, STRIP } from "./hud.js";

/** The clock's box in a 1280 x 720 game: the dark frame around the digits, and the digits. */
const FRAME = { x: 360, y: 32, w: 77, h: 36 }, DIGITS = { x: 371, y: 39, w: 56, h: 21 };
const SIZES = [1, 0.94, 0.89, 0.84, 0.8, 0.75, 0.71, 2 / 3, 0.62, 0.58, 0.54, 0.5];
/** In a window with a stream among other things it may be smaller still. */
const SMALLER = [0.46, 0.43, 0.4, 0.37, 0.34];
/** Darker than the first, a point is black; brighter than the second, white (1.9.8): in a clear video, in a pale one, in a dark one. */
const TONES = [[78, 165], [125, 195], [45, 105]];

/**
 * @param {Uint8ClampedArray} px a small version of the picture, RGBA
 * @returns {{ x: number, y: number, w: number, score: number }[]} where the game could be, as parts of the picture's width (x, w) and
 * height (y); the best first. A game keeps the shape of the picture (16:9). `sizes`: the ones tried, as parts of the width; `cut`: a video whose
 * bottom or sides go out of the window is looked for too, as long as the clock and the eight icons are in it; `tones`: what is black and what is white in it
 */
export function candidates(px, w, h, sizes = SIZES, cut = false, tones = TONES[0]) {
  // Sums of the dark and of the bright points above and left of each point: any rectangle is then four look-ups.
  const dark = new Int32Array((w + 1) * (h + 1)), bright = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let d = 0, b = 0;
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4, hi = Math.max(px[p], px[p + 1], px[p + 2]);
      if (hi < tones[0]) d++;
      else if (hi > tones[1]) b++;
      const i = (y + 1) * (w + 1) + x + 1;
      dark[i] = dark[i - w - 1] + d;
      bright[i] = bright[i - w - 1] + b;
    }
  }
  const sum = (m, x0, y0, x1, y1) => m[y1 * (w + 1) + x1] - m[y0 * (w + 1) + x1] - m[y1 * (w + 1) + x0] + m[y0 * (w + 1) + x0];
  const out = [], k0 = w / 1280;
  for (const z of sizes) {
    const k = k0 * z, gw = w * z, gh = h * z, step = 1;
    const fx = (STRIP.x + FRAME.x) * k, fy = FRAME.y * k, fw = FRAME.w * k, fh = FRAME.h * k, dx = (STRIP.x + DIGITS.x) * k, dy = DIGITS.y * k, dw = DIGITS.w * k, dh = DIGITS.h * k;
    const [x0, x1, y0, y1] = cut ? [-0.14 * gw, w - 0.84 * gw, -0.01 * gh, h - 0.2 * gh] : [0, w - gw, 0, h - gh];
    for (let y = Math.ceil(y0); y <= y1 + 0.5; y += step) {
      for (let x = Math.ceil(x0); x <= x1 + 0.5; x += step) {
        const X0 = Math.round(x + fx), Y0 = Math.round(y + fy), X1 = Math.round(x + fx + fw), Y1 = Math.round(y + fy + fh), U0 = Math.round(x + dx), V0 = Math.round(y + dy), U1 = Math.round(x + dx + dw), V1 = Math.round(y + dy + dh);
        if (X0 < 0 || Y0 < 0 || X1 > w || Y1 > h) continue;
        const inner = (U1 - U0) * (V1 - V0), ring = (X1 - X0) * (Y1 - Y0) - inner;
        const lit = sum(bright, U0, V0, U1, V1) / inner;
        if (lit < 0.16 || lit > 0.62) continue;
        const black = (sum(dark, X0, Y0, X1, Y1) - sum(dark, U0, V0, U1, V1)) / ring;
        if (black < 0.86) continue;
        out.push({ x: x / w, y: y / h, w: z, score: black - Math.abs(lit - 0.36) * 0.4 });
      }
    }
  }
  // One answer per neighbourhood.
  out.sort((a, b) => b.score - a.score);
  const kept = [];
  for (const c of out) {
    if (kept.length >= (cut ? 60 : 40)) break;
    if (!kept.some((q) => Math.abs(q.w - c.w) < 0.03 && Math.abs(q.x - c.x) < 0.012 && Math.abs(q.y - c.y) < 0.02)) kept.push(c);
  }
  return kept;
}

/** The four sides of the clock's black box, where they are in the game: how much darker the inside is, 0 to 1 for each. */
function box(px) {
  const W = STRIP.w, light = (x0, y0, x1, y1) => {
    let n = 0, v = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++, n++) {
        const p = (y * W + x) * 4;
        v += Math.max(px[p], px[p + 1], px[p + 2]);
      }
    }
    return v / n;
  };
  const side = (out, inn) => Math.min(Math.max(out - inn, 0), 90) / 90;
  return side(light(353, 33, 356, 46), light(357, 33, 360, 46)) + side(light(442, 33, 445, 46), light(438, 33, 441, 46)) + side(light(362, 25, 436, 28), light(362, 29, 436, 32)) +
    side(light(362, 74, 436, 77), light(362, 70, 436, 73));
}

/** How much a strip looks like the game's: the clock is read, its box and the sides of the eight icons fall in place. */
export function trial(px) {
  const c = readClock(px);
  if (!c || c.sure < 0.75) return null;
  return { sec: c.sec, sure: c.sure, score: c.sure + Math.max(...spacingScores(px)) / 260 + box(px) * 0.3 };
}

/** What the search looks at in the strip: the clock with its box, and the line where the sides of the icons are. */
const PARTS = [[350, 24, 448, 79], [0, 60, 800, 71]];
/**
 * A picture kept whole, and from it the strip of any rectangle, as far as the search needs it: hundreds are tried, and each is drawn in a moment.
 * The same array comes back every time. @param {Uint8ClampedArray} px RGBA @param {number} w @param {number} h @param {number} [wide] the width of the 16:9 picture it is the top left of
 */
export function sampler(px, w, h, wide = w) {
  const out = new Uint8ClampedArray(STRIP.w * STRIP.h * 4).fill(255), us = new Int32Array(STRIP.w), fs = new Float32Array(STRIP.w);
  return (rect) => {
    const k = (rect.w * wide) / 1280, X = rect.x * wide, Y = (rect.y * wide * 9) / 16;
    for (let x = 0; x < STRIP.w; x++) {
      const u = X + (STRIP.x + x + 0.5) * k - 0.5;
      us[x] = Math.floor(u);
      fs[x] = u - us[x];
    }
    for (const [x0, y0, x1, y1] of PARTS) {
      for (let y = y0; y < y1; y++) {
        const v = Y + (STRIP.y + y + 0.5) * k - 0.5, vi = Math.floor(v), fv = v - vi, there = vi >= 0 && vi < h - 1;
        for (let x = x0, o = (y * STRIP.w + x0) * 4; x < x1; x++, o += 4) {
          const ui = us[x], fu = fs[x];
          if (!there || ui < 0 || ui >= w - 1) {
            out[o] = out[o + 1] = out[o + 2] = 0;
            continue;
          }
          const p = (vi * w + ui) * 4, q = p + w * 4, a = (1 - fu) * (1 - fv), b = fu * (1 - fv), c = (1 - fu) * fv, d = fu * fv;
          out[o] = px[p] * a + px[p + 4] * b + px[q] * c + px[q + 4] * d;
          out[o + 1] = px[p + 1] * a + px[p + 5] * b + px[q + 1] * c + px[q + 5] * d;
          out[o + 2] = px[p + 2] * a + px[p + 6] * b + px[q + 2] * c + px[q + 6] * d;
        }
      }
    }
    return out;
  };
}

const FULL = { x: 0, y: 0, w: 1 };
/** A clock that runs in every picture, in its black box, between eight icons: no need to look elsewhere. */
const SURE = 2.2;
/** Where else it is tried, in dots of a 1280 x 720 game (1.9.7): the centre of the clock is only known to a dot or two, and nobody reads one that is off by more. */
const AROUND = [[0, -1], [-1.6, -1], [1.6, -1], [0, -3.5], [0, 1.5]];
/** The middle of the clock, as a part of the height. */
const CLOCK_Y = 50 / 720;
/** The middle of the clock of a game put there. @param {{ x: number, y: number, w: number }} r */
const middle = (r) => [r.x + r.w / 2, r.y + r.w * CLOCK_Y];
const near = (a, b, k = 1) => Math.abs(a.w - b.w) < 0.035 * k && Math.abs(a.x + a.w / 2 - b.x - b.w / 2) < 0.012 * k && Math.abs(a.y - b.y) < 0.014 * k;

/** Where a clock waits before a match: five minutes, three in Turf War. */
const TOPS = [300, 180];
/** The clocks read at several moments could be those of a video being watched, whatever its speed: they go down, and not faster than one can watch; or they wait for the start. */
export function runs(reads) {
  const l = reads.filter((r) => r.sec !== null).sort((a, b) => a.t - b.t), ok = l.slice(1).filter((r, i) => l[i].sec >= r.sec && l[i].sec - r.sec <= (r.t - l[i].t) * 3.2 + 1).length;
  return l.length >= 3 && l.length >= reads.length * 0.6 && ok === l.length - 1 && (l[0].sec > l.at(-1).sec || TOPS.includes(l[0].sec)) ? l.at(-1).t + l.at(-1).sec + 0.5 : null;
}
/** The clocks read at several moments agree: what each shows plus its time gives the same sum. */
export function agree(reads) {
  const z = reads.filter((r) => r.sec !== null).map((r) => r.t + r.sec).sort((a, b) => a - b), mid = z[z.length >> 1];
  return z.length >= 3 && z.filter((v) => Math.abs(v - mid) <= 1.2).length >= Math.max(3, z.length * 0.7) ? mid + 0.5 : null;
}

/**
 * The game's place in the pictures of one match, taken a few seconds apart: it does not move, so what holds in all of them is right.
 * @param {{ t: number, small: Uint8ClampedArray, strip: (rect: { x: number, y: number, w: number }) => Uint8ClampedArray }[]} frames
 * `strip` gives the strip of the full picture for a rectangle: x and w as parts of the width, y of the height
 * @param {number} w @param {number} h of the small pictures
 * @param {{ first?: { x: number, y: number, w: number } | null, rest?: (() => Promise<unknown>) | null, live?: boolean, tell?: (reads: { t: number, sec: number | null }[]) => number | null }} [o] `first`: where it was
 * last time; `rest`: lets the page breathe between two tries; `live`: a stream in a window, where the game may be smaller and the video at any speed
 * @returns {Promise<{ rect: { x: number, y: number, w: number }, zero: number } | null>} `zero`: when the clock shows 0:00
 */
export async function locate(frames, w, h, { first = null, rest = null, live = false, tell = live ? runs : agree } = {}) {
  const sizes = live ? [...SIZES, ...SMALLER] : SIZES, least = live ? 0.3 : 0.42;
  const test = (rect) => {
    const reads = frames.map((f) => ({ t: f.t, r: trial(f.strip(rect)) }));
    return { rect, score: reads.reduce((a, x) => a + (x.r?.score ?? 0), 0) / frames.length, zero: tell(reads.map((x) => ({ t: x.t, sec: x.r?.sec ?? null }))) };
  };
  for (const rect of [first, FULL]) {
    const r = rect && test(rect);
    // In a window it may have moved by a few dots since the last time, or not fill it wholly (1.9.8).
    if (r && r.zero !== null) return { rect: live ? await sharpen(rect, frames, rest) : rect, zero: r.zero };
  }
  for (const tones of TONES) {
    const out = await search(tones);
    if (out) return { rect: live ? await sharpen(out.rect, frames, rest) : out.rect, zero: out.zero };
  }
  return null;

  async function search(tones) {
    // The likely clocks of each picture; the real one comes back in most of them, at the same place.
    const groups = [], clocks = [];
    frames.forEach((f, i) => {
      for (const c of candidates(f.small, w, h, sizes, live, tones)) {
        clocks.push(middle(c));
        const g = groups.find((x) => near(x, c));
        if (g) {
          if (!g.in.has(i)) g.sum += c.score;
          g.in.add(i);
        } else groups.push({ ...c, sum: c.score, in: new Set([i]) });
      }
    });
    const best = [];
    for (const g of groups.sort((a, b) => b.in.size - a.in.size || b.sum - a.sum).slice(0, 24)) {
      best.push(test({ x: g.x, y: g.y, w: g.w }));
      await rest?.();
    }
    best.sort((a, b) => b.score - a.score);
    // Three different places, whatever the sizes found there.
    const apart = [];
    for (const c of best) {
      const [x, y] = middle(c.rect);
      if (apart.length < 3 && !apart.some((o) => Math.abs(o.x - x) < 0.012 && Math.abs(o.y - y) < 0.012)) apart.push({ c, x, y });
    }
    let out = null;
    for (const { c, x: x0, y: y0 } of apart) {
      // Each picture gives the clock's centre to a dot of a small picture: together they give it better. Its size is only roughly known: every size
      // around that centre, then small steps, as fine as the game is small.
      const same = clocks.filter(([x, y]) => Math.abs(x - x0) < 0.008 && Math.abs(y - y0) < 0.008), cx = same.reduce((n, p) => n + p[0], 0) / same.length, cy = same.reduce((n, p) => n + p[1], 0) / same.length;
      let b = c;
      for (let z = Math.max(least, c.rect.w * 0.74); z <= Math.min(1.02, c.rect.w * 1.36); z *= 1.024) {
        for (const [d, e] of AROUND) {
          const r = test({ x: cx + (d * z) / 1280 - z / 2, y: cy + (e * z) / 720 - z * CLOCK_Y, w: z });
          if (r.score > b.score) b = r;
        }
        await rest?.();
      }
      const fine = b.rect.w;
      for (let step = 0.006 * fine; step > 0.0009 * fine; step /= 2) {
        for (let moved = true, n = 0; moved && n < 10; n++) {
          moved = false;
          const { x, y, w: z } = b.rect;
          for (const [d, e, f] of [[-0.5, -CLOCK_Y, 1], [0.5, CLOCK_Y, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]]) {
            const r = test({ x: x + d * step, y: y + e * step, w: z + f * step });
            if (r.score > b.score + 0.001) {
              b = r;
              moved = true;
            }
          }
          await rest?.();
        }
      }
      if (b.zero !== null && (!out || b.score > out.score)) out = b;
      if (out && out.score > SURE) break;
    }
    return out;
  }
}

/** Where the game puts its icons when nothing moves: any other spacing would make up for a size that is not the right one (1.9.8). */
const STAND = STOPS.map((s) => SPACINGS.indexOf(s)), BETTER = 1.05;
/**
 * Small in a window, the game's size is only roughly told by its clock: the sixteen sides of the eight icons, far on both sides of it, tell it to a
 * few thousandths. @param {{ x: number, y: number, w: number }} rect @param {{ strip: (rect: { x: number, y: number, w: number }) => Uint8ClampedArray }[]} frames
 */
async function sharpen(rect, frames, rest) {
  const some = frames.slice(0, 4), sum = (r, f) => some.reduce((n, x) => n + f(x.strip(r)), 0), edges = (r) => sum(r, (px) => {
    const l = spacingScores(px);
    return Math.max(...STAND.map((i) => l[i]));
  });
  // Around the middle of the clock, wider or narrower, a little to each side, then a little up or down.
  const move = (r, z, dx, dy) => {
    const w = r.w * z;
    return { x: r.x + (r.w - w) / 2 + (dx * r.w) / 1280, y: r.y + (r.w - w) * CLOCK_Y + (dy * r.w) / 720, w };
  };
  const was = edges(rect);
  let best = { r: rect, v: was };
  for (const [wide, step, side, by] of [[0.05, 0.005, 8, 2], [0.004, 0.001, 1.5, 0.5]]) {
    const from = best.r;
    for (let z = 1 - wide; z <= 1 + wide + 1e-9; z += step) {
      for (let dx = -side; dx <= side; dx += by) {
        const r = move(from, z, dx, 0), v = edges(r);
        if (v > best.v) best = { r, v };
      }
      await rest?.();
    }
  }
  // About as good as it was: it was right.
  if (best.v < was * BETTER) best = { r: rect, v: was };
  let tall = { r: best.r, v: sum(best.r, box) };
  for (let dy = -4; dy <= 4; dy++) {
    const r = move(best.r, 1, 0, dy), v = sum(r, box);
    if (v > tall.v + 0.05) tall = { r, v };
  }
  return tall.r;
}
