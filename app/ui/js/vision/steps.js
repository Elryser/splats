// How the player moved between two pictures of the game, from the pictures alone (1.9.6). Points of the scenery are followed from one picture to the
// next: the ground says how far the eye went, everything else says which way it turned. The eye stands a known height above the feet and a known
// distance behind, so that all of it comes out in the game's own units. Nothing of the screen (counters, names, the player's own body) is followed.
//
// The world here: x to the right of the look, z ahead, y down. `tilt` is how far the eye looks down, in radians; a turn to the right is above 0.

/** The size of the pictures this file wants: the game's picture alone, shrunk. */
export const SIZE = { w: 480, h: 270 };
const W = SIZE.w, H = SIZE.h, CX = W / 2, CY = H / 2, LEVELS = 4;
/** The eye: length of the lens in pixels (55° from top to bottom), height of what it turns around, and how far behind. In units of the game. */
const LENS = CY / Math.tan((55 * Math.PI) / 360);
export const EYE = { up: 1.9, back: 5 };
/** The lens of a swimmer next to it: 60° from top to bottom. */
const SWIM = Math.tan((55 * Math.PI) / 360) / Math.tan(Math.PI / 6);
/** How high the eye stands above the ground under the player. @param {number} tilt */
export const eyeAt = (tilt) => Math.max(0.6, EYE.up + EYE.back * Math.sin(tilt));

/** What the game writes over the picture, and the player's own body: [left, top, right, bottom], out of 1280 × 720. */
const OVER = [[230, 0, 960, 178], [1096, 0, 1280, 162], [0, 575, 145, 720], [345, 615, 845, 720], [582, 276, 744, 432], [548, 400, 722, 690]];
const FREE = (() => {
  const m = new Uint8Array(W * H);
  for (let y = 8; y < H - 8; y++) for (let x = 8; x < W - 8; x++) m[y * W + x] = OVER.some(([a, b, c, d]) => x * (1280 / W) >= a && x * (1280 / W) < c && y * (720 / H) >= b && y * (720 / H) < d) ? 0 : 1;
  return m;
})();

/** One picture in grey, then three times half as wide. @param {Uint8ClampedArray | Uint8Array} rgba */
export function greys(rgba) {
  let w = W, h = H, a = new Float32Array(w * h);
  for (let i = 0, j = 0; i < a.length; i++, j += 4) a[i] = rgba[j] * 0.299 + rgba[j + 1] * 0.587 + rgba[j + 2] * 0.114;
  const all = [{ w, h, a }];
  while (all.length < LEVELS) {
    const W2 = w >> 1, H2 = h >> 1, b = new Float32Array(W2 * H2);
    for (let y = 0; y < H2; y++) for (let x = 0, i = y * W2, j = 2 * y * w; x < W2; x++, i++, j += 2) b[i] = (a[j] + a[j + 1] + a[j + w] + a[j + w + 1]) / 4;
    all.push({ w: w = W2, h: h = H2, a: a = b });
  }
  return all;
}

const CELL = 15, R = 3;
/** The points worth following: at most one in each square of the picture, where something changes both ways. @returns {Float32Array} x, y, x, y… */
function corners({ a }) {
  const xx = new Float32Array(W * H), xy = new Float32Array(W * H), yy = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) {
      const gx = a[i + 1] - a[i - 1], gy = a[i + W] - a[i - W];
      xx[i] = gx * gx, xy[i] = gx * gy, yy[i] = gy * gy;
    }
  }
  const out = [];
  for (let cy = 8; cy < H - 8; cy += CELL) {
    for (let cx = 8; cx < W - 8; cx += CELL) {
      let best = 900, bx = -1, by = -1;
      for (let y = cy; y < Math.min(H - 8, cy + CELL); y += 3) {
        for (let x = cx; x < Math.min(W - 8, cx + CELL); x += 3) {
          if (!FREE[y * W + x]) continue;
          let sxx = 0, sxy = 0, syy = 0;
          for (let v = -R; v <= R; v += 2) for (let u = -R, i = (y + v) * W + x - R; u <= R; u += 2, i += 2) sxx += xx[i], sxy += xy[i], syy += yy[i];
          const low = (sxx + syy) / 2 - Math.sqrt(((sxx - syy) / 2) ** 2 + sxy * sxy);
          if (low > best) best = low, bx = x, by = y;
        }
      }
      if (bx >= 0) out.push(bx, by);
    }
  }
  return Float32Array.from(out);
}

/** Further than that from the lean of a line, in radians, a tilt gets nothing from it. */
const NEAR_LEAN = Math.sqrt(6 / 900);
const LOW = -32, HIGH = 66, TILTS = Array.from({ length: HIGH - LOW + 1 }, (_, i) => Math.tan(((LOW + i) * Math.PI) / 180));
/**
 * How far the eye looks down, from the upright lines of the scenery alone: walls, posts and crates all point at the place right under the eye, and the further
 * down it looks, the more they lean. Nothing drifts here: each picture is asked anew.
 * @param {{ a: Float32Array }} g the biggest grey picture @returns {{ tilt: number, clear: number } | null} `clear`: how much better than any other tilt; null when nothing stands upright
 */
export function plumb({ a: sharp }) {
  // Softened first: the way of a line drawn too sharply comes out wrong.
  const votes = new Float64Array(TILTS.length), soft = new Float32Array(W * H), a = new Float32Array(W * H);
  for (let i = 2; i < soft.length - 2; i++) soft[i] = (sharp[i - 2] + sharp[i + 2] + 4 * (sharp[i - 1] + sharp[i + 1]) + 6 * sharp[i]) / 16;
  for (let i = 2 * W; i < a.length - 2 * W; i++) a[i] = (soft[i - 2 * W] + soft[i + 2 * W] + 4 * (soft[i - W] + soft[i + W]) + 6 * soft[i]) / 16;
  let n = 0;
  for (let y = 12; y < H - 12; y += 2) {
    for (let x = 9; x < W - 9; x++) {
      const i = y * W + x, gx = a[i + 1] - a[i - 1];
      if (gx < 11 && gx > -11 || !FREE[i] || Math.abs(x - CX) < 24) continue;
      // The strongest of its row only, then the lean of the line over a few rows.
      const g1 = Math.abs(gx);
      if (Math.abs(a[i + 2] - a[i]) > g1 || Math.abs(a[i] - a[i - 2]) >= g1) continue;
      let xx = 0, xy = 0, yy = 0;
      for (let v = -5; v <= 5; v++) for (let u = -1; u <= 1; u++) {
        const j = i + v * W + u, p = a[j + 1] - a[j - 1], q = a[j + W] - a[j - W];
        xx += p * p, xy += p * q, yy += q * q;
      }
      const whole = Math.sqrt((xx - yy) ** 2 + 4 * xy * xy);
      // One line and nothing else around, and close enough to upright.
      if (whole < 0.86 * (xx + yy) || xx < 1.6 * yy) continue;
      const lean = -0.5 * Math.atan2(2 * xy, xx - yy), dx = x - CX, dy = y - CY, w = Math.min(1, Math.abs(dx) / 75) * Math.min(1, xx / 20000 + 0.3);
      n++;
      // The lean goes one way as the eye looks further down: only the tilts around the one that has it are asked.
      const up = dx > 0, at = (/** @type {number} */ k) => lean - Math.atan2(-dx * TILTS[k], LENS - dy * TILTS[k]);
      let lo = 0, hi = TILTS.length;
      while (lo < hi) {
        const k = (lo + hi) >> 1, e = at(k);
        if (up ? e < -NEAR_LEAN : e > NEAR_LEAN) lo = k + 1;
        else hi = k;
      }
      for (let k = lo; k < TILTS.length; k++) {
        const e = at(k), d = e * e * 900;
        if (up ? e > NEAR_LEAN : e < -NEAR_LEAN) break;
        if (d < 6) votes[k] += w / (1 + d * d);
      }
    }
  }
  if (n < 30) return null;
  let best = 0, sum = 0;
  for (let k = 1; k < votes.length; k++) if (votes[k] > votes[best]) best = k;
  for (const v of votes) sum += v;
  const l = votes[best - 1] ?? 0, m = votes[best], r = votes[best + 1] ?? 0, off = l && r ? (r - l) / (2 * (2 * m - l - r) || 1) : 0;
  return { tilt: ((LOW + best + off) * Math.PI) / 180, clear: m / (sum / votes.length + 1) };
}

const TURN = 180;
/**
 * Which ways the level lines of the scenery run, next to where the eye looks: the edges of floors, walls and crates, whatever their height. With the lines of
 * the plan of the stage they say where the eye looks on it, and that does not drift either. The borders of the ink run every way and cancel out.
 * @param {{ a: Float32Array }} g the biggest grey picture @param {number} tilt @param {number} [lens]
 * @returns {Float32Array} how much runs each way, one place for each degree from 0 (across, from left to right) to 179, clockwise seen from above
 */
export function level({ a: sharp }, tilt, lens = 1) {
  const ways = new Float32Array(TURN), soft = new Float32Array(W * H), a = new Float32Array(W * H), f = LENS * lens, c = Math.cos(tilt), top = -f * Math.tan(tilt), nadir = Math.tan(tilt);
  for (let i = 1; i < soft.length - 1; i++) soft[i] = (sharp[i - 1] + sharp[i + 1] + 2 * sharp[i]) / 4;
  for (let i = W; i < a.length - W; i++) a[i] = (soft[i - W] + soft[i + W] + 2 * soft[i]) / 4;
  const force = new Float32Array(W * H);
  for (let y = 2; y < H - 2; y++) for (let x = 2, i = y * W + 2; x < W - 2; x++, i++) {
    const p = a[i + 1] - a[i - 1], q = a[i + W] - a[i - W];
    force[i] = Math.sqrt(p * p + q * q);
  }
  // Where a line that runs so meets the line of the sky.
  const run = (x, y, u, v) => Math.abs(v) < 1e-4 ? (u * v >= 0 ? Math.PI / 2 : -Math.PI / 2) : Math.atan(((x + ((top - y) * u) / v) * c) / f);
  for (let y = 10; y < H - 10; y++) {
    for (let x = 10, i = y * W + 10; x < W - 10; x++, i++) {
      const g = force[i];
      if (g < 14 || !FREE[i]) continue;
      const gx = a[i + 1] - a[i - 1], gy = a[i + W] - a[i - W], ox = Math.round(gx / g), oy = Math.round(gy / g);
      if (force[i + oy * W + ox] > g || force[i - oy * W - ox] >= g) continue;
      let xx = 0, xy = 0, yy = 0;
      for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) {
        const j = i + v * W + u, p = a[j + 1] - a[j - 1], q = a[j + W] - a[j - W];
        xx += p * p, xy += p * q, yy += q * q;
      }
      if (Math.sqrt((xx - yy) ** 2 + 4 * xy * xy) < 0.9 * (xx + yy)) continue;
      const way = 0.5 * Math.atan2(2 * xy, xx - yy) + Math.PI / 2, X = x - CX, Y = y - CY, u = Math.cos(way), v = Math.sin(way);
      // Upright ones are no level lines.
      const down = Math.atan2(f - Y * nadir, -X * nadir), off = Math.abs(((way - down + 2.5 * Math.PI) % Math.PI) - Math.PI / 2);
      if (off < 0.09) continue;
      const th = run(X, Y, u, v), e = 0.035, t1 = run(X, Y, Math.cos(way + e), Math.sin(way + e)), wide = Math.min(Math.abs(t1 - th), Math.PI - Math.abs(t1 - th));
      if (wide > 0.2) continue;
      // From straight ahead to across: 0 is across.
      const at = ((th * 180) / Math.PI + 90 + TURN) % TURN, w = Math.min(1, g / 50) / (1 + (wide / 0.05) ** 2), k = Math.floor(at), r = at - k;
      ways[k % TURN] += w * (1 - r), ways[(k + 1) % TURN] += w * r;
    }
  }
  return ways;
}

/** The slide of the whole picture, on the smallest one: where most of the top of it went. @returns {[number, number]} in pixels of the biggest */
function slide(A, B) {
  const { w, h, a } = A[LEVELS - 1], b = B[LEVELS - 1].a, top = 7, end = h - 9;
  /** How much the two differ once moved by that; no more is asked as soon as it is above `most`. */
  const differ = (/** @type {number} */ dx, /** @type {number} */ dy, /** @type {number} */ most) => {
    const y0 = Math.max(top, -dy), y1 = Math.min(end, h - dy), x0 = Math.max(1, -dx), x1 = Math.min(w - 1, w - dx), n = Math.max(0, y1 - y0) * Math.max(0, Math.ceil((x1 - x0) / 2)), far = 0.02 * Math.sqrt(dx * dx + dy * dy);
    if (n < 260) return Infinity;
    let s = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0, i = y * w + x, j = (y + dy) * w + x + dx; x < x1; x += 2, i += 2, j += 2) {
        const d = Math.abs(a[i] - b[j]);
        s += d < 40 ? d : 40;
      }
      if (s > (most - far) * n) return Infinity;
    }
    return s / n + far;
  };
  // Most pictures hardly move from the one before: that is what the others have to beat.
  let best = Infinity, sx = 0, sy = 0, most = differ(0, 0, Infinity) + 1e-9;
  for (let dy = -7; dy <= 7; dy++) {
    for (let dx = -26; dx <= 26; dx++) {
      const m = differ(dx, dy, most);
      if (m < best) best = most = m, sx = dx, sy = dy;
    }
  }
  return [sx * 8, sy * 8];
}

const T = 6, N = (2 * T + 1) ** 2;
const pi = new Float32Array(N), pd = new Float32Array(N), gx = new Float32Array(N), gy = new Float32Array(N);
/**
 * Follow one point from A to B, the small pictures first. What is around it leans and stretches as the eye turns, near the feet above all: `lie` says how, so that like is compared with like.
 * @param {[number, number]} guess how far it should have gone @param {number[]} lie one pixel to the right of it, then one below, where they are in B next to it @returns {boolean} whether it was found; `to` holds where
 */
function follow(A, B, x, y, guess, lie, to) {
  const [ja, jc, jb, jd] = lie, dj = ja * jd - jb * jc || 1;
  let dx = guess[0] / (1 << (LEVELS - 1)), dy = guess[1] / (1 << (LEVELS - 1)), off = 0;
  for (let l = LEVELS - 1; l >= 0; l--) {
    const { w, h, a } = A[l], b = B[l].a, k = 1 / (1 << l), px = (x + 0.5) * k - 0.5, py = (y + 0.5) * k - 0.5, x0 = Math.floor(px), y0 = Math.floor(py), t = Math.min(T, x0 - 1, y0 - 1, w - 3 - x0, h - 3 - y0);
    if (t < 2) {
      dx *= 2, dy *= 2;
      continue;
    }
    const fx = px - x0, fy = py - y0, w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
    let n = 0, sxx = 0, sxy = 0, syy = 0;
    for (let v = -t; v <= t; v++) {
      for (let u = -t, i = (y0 + v) * w + x0 - t; u <= t; u++, i++, n++) {
        pi[n] = a[i] * w00 + a[i + 1] * w10 + a[i + w] * w01 + a[i + w + 1] * w11;
        const ex = ((a[i + 1] - a[i - 1]) * w00 + (a[i + 2] - a[i]) * w10 + (a[i + w + 1] - a[i + w - 1]) * w01 + (a[i + w + 2] - a[i + w]) * w11) / 2;
        const ey = ((a[i + w] - a[i - w]) * w00 + (a[i + w + 1] - a[i - w + 1]) * w10 + (a[i + 2 * w] - a[i]) * w01 + (a[i + 2 * w + 1] - a[i + 1]) * w11) / 2;
        const hx = (jd * ex - jc * ey) / dj, hy = (ja * ey - jb * ex) / dj;
        gx[n] = hx, gy[n] = hy, sxx += hx * hx, sxy += hx * hy, syy += hy * hy;
      }
    }
    const det = sxx * syy - sxy * sxy;
    if (det < 1e-3 * n * n) {
      if (l) dx *= 2, dy *= 2;
      else return false;
      continue;
    }
    const reach = t * Math.max(Math.abs(ja) + Math.abs(jb), Math.abs(jc) + Math.abs(jd)) + 1;
    for (let it = 0; it < 8; it++) {
      const qx = px + dx, qy = py + dy;
      if (qx - reach < 0 || qy - reach < 0 || qx + reach + 1 >= w || qy + reach + 1 >= h) {
        if (!l) return false;
        break;
      }
      let bx = 0, by = 0, m = 0, mean = 0;
      // The light of the whole patch may change (a flash, a shadow): only what stays once it is taken off counts.
      for (let v = -t; v <= t; v++) {
        for (let u = -t, X = qx + jb * v - ja * t, Y = qy + jd * v - jc * t; u <= t; u++, X += ja, Y += jc, m++) {
          const c = X | 0, r = Y | 0, ax = X - c, ay = Y - r, i = r * w + c, d = pi[m] - ((b[i] * (1 - ax) + b[i + 1] * ax) * (1 - ay) + (b[i + w] * (1 - ax) + b[i + w + 1] * ax) * ay);
          pd[m] = d, mean += d;
        }
      }
      mean /= m, off = 0;
      for (let i = 0; i < m; i++) {
        const d = pd[i] - mean;
        bx += d * gx[i], by += d * gy[i], off += Math.abs(d);
      }
      off /= m;
      const ex = (syy * bx - sxy * by) / det, ey = (sxx * by - sxy * bx) / det;
      dx += Math.max(-4, Math.min(4, ex)), dy += Math.max(-4, Math.min(4, ey));
      if (Math.abs(ex) + Math.abs(ey) < 0.04) break;
    }
    if (l) dx *= 2, dy *= 2;
  }
  to[0] = x + dx, to[1] = y + dy;
  return off < 14 && to[0] > 2 && to[1] > 2 && to[0] < W - 3 && to[1] < H - 3;
}

/** @typedef {number[]} Move tilt, its change, the turn, how far to the right and ahead, how much higher (these three in heights of the eye), how much longer the lens */
const AWAY = 0.35, NEAR = 15 / LENS, out = new Float64Array(4);
/** How far a point may be from where the move puts it and still count: a lot to begin with, so that a first idea far from the truth is led to it. In pixels. */
const FITS = [14, 9, 6, 4, 2.8, 2, 1.5, 1.1, 1, 1, 1].map((v) => v / LENS);
/** The same for the ground, less at first: what stands on it is nearer, all on one side, and would drag the turn along. */
const LAND = [14, 9, 6, 4, 2.8, 2, 1.5, 1.1, 1, 1, 1].map((v) => v / LENS);
/** Where a point goes under a move: on the ground (out 0, 1), and if it were at the end of the world (out 2, 3). Above the line of the sky there is no ground: far away on the same ray then. */
function goes(px, py, m, T1) {
  const { c, s, c2, s2, cy, sy } = T1, f = c - py * s, d = py * c + s, k = 1 / Math.max(d, 0.02);
  let X = px * k - m[3], Z = f * k - m[4], x = X * cy - Z * sy, z = X * sy + Z * cy, D = d * k + m[5], u = c2 * z + s2 * D;
  if (u > 0.05) out[0] = (x / u) * m[6], out[1] = ((c2 * D - s2 * z) / u) * m[6];
  else out[0] = out[1] = 9;
  X = px, Z = f, x = X * cy - Z * sy, z = X * sy + Z * cy, u = Math.max(0.05, c2 * z + s2 * d);
  out[2] = (x / u) * m[6], out[3] = ((c2 * d - s2 * z) / u) * m[6];
}
const turned = (m) => ({ c: Math.cos(m[0]), s: Math.sin(m[0]), c2: Math.cos(m[0] + m[1]), s2: Math.sin(m[0] + m[1]), cy: Math.cos(m[2]), sy: Math.sin(m[2]) });
/** What is left between where a point went and where the move puts it: on the ground (0, 1), and off it, anywhere nearer than the end of the world (2, 3). */
function left(px, py, qx, qy, m, T1, r) {
  goes(px, py, m, T1);
  r[0] = qx - out[0], r[1] = qy - out[1];
  let ex = out[0] - out[2], ey = out[1] - out[3];
  const wx = qx - out[2], wy = qy - out[3], l = Math.sqrt(ex * ex + ey * ey);
  if (l < 1e-4) r[2] = wx, r[3] = wy;
  else {
    ex /= l, ey /= l;
    const k = Math.max(0, wx * ex + wy * ey);
    r[2] = wx - ex * k, r[3] = wy - ey * k;
  }
}
const P = 7, r0 = new Float64Array(4), r1 = new Float64Array(4), J = new Float64Array(4 * P), AA = new Float64Array(P * P), bb = new Float64Array(P), EPS = 1e-4;
/** How stiff each part is: the tilt goes on from the last picture, a player hardly leaves the ground, the lens only changes when they dive or come up. */
const STIFF = [2e4, 0, 0, 0.04, 0.04, 90, 4e4], REST = [0, 0, 0, 0, 0, 0, 1];
function solve7() {
  for (let i = 0; i < P; i++) {
    const d = AA[i * P + i] || 1e-12;
    for (let j = i + 1; j < P; j++) {
      const k = AA[j * P + i] / d;
      if (!k) continue;
      for (let c = i; c < P; c++) AA[j * P + c] -= k * AA[i * P + c];
      bb[j] -= k * bb[i];
    }
  }
  for (let i = P - 1; i >= 0; i--) {
    let v = bb[i];
    for (let c = i + 1; c < P; c++) v -= AA[i * P + c] * bb[c];
    bb[i] = v / (AA[i * P + i] || 1e-12);
  }
}
/** The move that explains the points best, from a first idea of it. @param {number} tilt how far the eye looked down at first @param {{ tilt: number, firm: number }} [then] how far it does now, and how surely @returns {{ m: Move, score: number, low: number, held: number, fit: number }} */
export function settle({ n, p, q }, first, tilt, then = { tilt: 0, firm: 0 }, rounds = FITS.length - 1) {
  const m = [...first];
  let score = 0, low = 0, held = 0, fit = 0;
  for (let it = 0; it <= rounds; it++) {
    const FIT = FITS[it], ON = LAND[it], T0 = turned(m), last = it === rounds, moved = last ? null : Array.from({ length: P }, (_, j) => {
      const k = [...m];
      k[j] += EPS;
      return [k, turned(k)];
    }), line = -Math.tan(m[0]) + NEAR;
    AA.fill(0), bb.fill(0), score = low = held = fit = 0;
    for (let i = 0; i < 2 * n; i += 2) {
      left(p[i], p[i + 1], q[i], q[i + 1], m, T0, r0);
      const under = p[i + 1] > line, g = under ? 1 / (1 + (r0[0] * r0[0] + r0[1] * r0[1]) / (ON * ON)) : 0, e = AWAY / (1 + (r0[2] * r0[2] + r0[3] * r0[3]) / (FIT * FIT));
      // How well it holds: what the turn and the way ahead explain, the same points for every tilt.
      score += e / AWAY + 0.5 * g * (p[i + 1] > 0.12 ? 1 : 0);
      if (under) low++;
      if (g > 0.4) held++;
      if (e > 0.4 * AWAY) fit++;
      if (last) continue;
      for (let j = 0; j < P; j++) {
        left(p[i], p[i + 1], q[i], q[i + 1], moved[j][0], moved[j][1], r1);
        // Walls are nearer than the ground would be: taken for it, they would tip the eye down. Only the way things turn and open up tells the tilt.
        for (let k = 0; k < 4; k++) J[k * P + j] = j === 0 && k < 2 ? 0 : (r1[k] - r0[k]) / EPS;
      }
      for (let k = 0; k < 4; k++) {
        const w = k < 2 ? g / (ON * ON) : e / (FIT * FIT);
        if (w < 1e-9) continue;
        for (let j = 0; j < P; j++) {
          const v = J[k * P + j] * w;
          bb[j] -= v * r0[k];
          for (let c = 0; c < P; c++) AA[j * P + c] += v * J[k * P + c];
        }
      }
    }
    if (last) break;
    // The eye goes up and down around the player as it looks down or up.
    const rise = eyeAt(m[0] + m[1]) / eyeAt(m[0]) - 1;
    for (let j = 0; j < P; j++) AA[j * P + j] += STIFF[j] + 1e-6, bb[j] -= STIFF[j] * (m[j] - (j === 0 ? tilt : j === 5 ? rise : REST[j]));
    const over = then.firm * (m[0] + m[1] - then.tilt);
    AA[0] += then.firm, AA[1] += then.firm, AA[P] += then.firm, AA[P + 1] += then.firm, bb[0] -= over, bb[1] -= over;
    solve7();
    let far = 0;
    for (let j = 0; j < P; j++) {
      const d = Math.max(-0.15, Math.min(0.15, bb[j]));
      m[j] += d, far = Math.max(far, Math.abs(d));
    }
    if (far < 2e-5 && it > 6) it = rounds - 1;
  }
  return { m, score, low, held, fit };
}

/** The turn alone, from the top of the picture: what most points agree on. @returns {[number, number]} the turn and the change of tilt */
function spin({ n, p, q }) {
  let best = 0, x = 0, y = 0;
  const up = [];
  for (let i = 0; i < 2 * n; i += 2) if (p[i + 1] < 0.05) up.push(i);
  const all = up.length > 14 ? up : Array.from({ length: n }, (_, i) => 2 * i), step = Math.max(1, Math.floor(all.length / 40));
  for (let k = 0; k < all.length; k += step) {
    const i = all[k], dx = q[i] - p[i], dy = q[i + 1] - p[i + 1];
    let c = 0;
    for (const j of all) if (Math.abs(q[j] - p[j] - dx) + Math.abs(q[j + 1] - p[j + 1] - dy) < 5 / LENS) c++;
    if (c > best) best = c, x = dx, y = dy;
  }
  return [-Math.atan(x), -Math.atan(y)];
}

/**
 * One step of the eye in the game's units, seen from where it looked before; `from`: its tilt before, `sure` from 0 (lost) to 1, `ways`: a few times a second, which ways the level lines run,
 * `aloft`: nothing is followed, and the lines have said for a while that the eye looks up: so it is high above the stage (1.9.8).
 * @typedef {{ t: number, dt: number, turn: number, right: number, ahead: number, from: number, tilt: number, sure: number, ways: Float32Array | null, aloft?: boolean }} Step
 */
/** A picture is the mark the next ones are measured from for so long at most, and as long as so many of its points are still in sight. */
const MARK = 0.5, KEEP = 0.55, NORTH = 0.18, NONE = [0, 0, 0, 0, 0, 0, 1];
/** Seconds during which upright lines have to say the same tilt, far from the one that was thought, to be believed: when the last pictures were not followed; when they were for sure, for the edge of a wall
 * right beside the player says anything for a moment (1.9.8). And when they say that the eye looks up, this far: in the air above the base the floor runs away from the player as such lines do. In radians. */
const LOST = 0.4, SURE = 2, UP = -0.15;
/**
 * Follows the eye from picture to picture. Each one is measured from the same mark for a while, not from the one before: a small mistake is then made once, and not thirty times a second.
 */
export class Steps {
  /** @type {ReturnType<typeof greys> | null} */
  #last = null;
  #t = 0;
  /** The mark: when, its points there and where they are now (in pixels), how many there were, its tilt, and what moved since. */
  #mark = { t: 0, from: new Float32Array(0), now: new Float32Array(0), n: 0, tilt: 0.25, move: NONE };
  /** When the level lines were last asked. */
  #north = -1;
  /** The lens, next to the one of a player on foot: a swimmer sees wider. */
  #lens = 1;
  #speed = [0, 0];
  /** How far down the eye looks, and how far off that may be; `odd`: for how many seconds the upright lines have said something else, and what. */
  #down = { tilt: 0.2, wide: 0.5, last: 0.2, odd: 0, said: 0 };
  #aloft = false;
  /** How well the last step held, from 0 to 1. */
  #held = 0;

  /** A cut, a jump in time, a picture that is not the game's: nothing links the next picture to the last one. */
  cut() {
    this.#last = null, this.#north = -1, this.#lens = 1, this.#speed = [0, 0], this.#down.wide = 0.5, this.#held = 0, this.#aloft = false;
  }
  get tilt() {
    return this.#down.tilt;
  }
  /** The tilt of the last picture, where the points put it, set right by the upright lines. */
  #look(pic, tilt, dt) {
    const d = this.#down, p = plumb(pic[0]);
    d.tilt = tilt, d.wide = Math.min(0.5, d.wide + 0.05 * dt + 0.02 * Math.abs(tilt - d.last)), d.last = tilt;
    if (!p || p.clear < 2.4) return;
    const off = p.tilt - tilt, noise = 0.024 + 0.05 * Math.max(0, 3.4 - p.clear), far = Math.abs(off) > 2.6 * Math.hypot(noise, d.wide);
    // Far from what was thought: a line that only looks upright. It has to say the same again and again to be believed.
    d.odd = far && Math.abs(off - d.said) < 0.08 ? d.odd + dt : 0, d.said = off;
    const up = p.tilt < UP;
    if (far && up && this.#held <= 0.5 && d.odd >= LOST) this.#aloft = true;
    if (far && d.odd < (this.#held > 0.5 || up ? SURE : LOST)) return;
    this.#aloft = false;
    const k = far ? 1 : d.wide ** 2 / (d.wide ** 2 + noise ** 2);
    d.tilt += k * off, d.wide = Math.max(0.012, far ? noise : d.wide * Math.sqrt(1 - k)), d.odd = 0, d.last = d.tilt;
  }
  get lens() {
    return this.#lens;
  }
  #setMark(t, pic, tilt) {
    const from = corners(pic[0]);
    this.#mark = { t, from, now: from.slice(), n: from.length / 2, tilt, move: NONE };
  }
  /** The points of the mark followed from the last picture into this one, each from where `idea` puts it; the lens is as it was. */
  #track(was, pic, idea, f) {
    const m = this.#mark, to = [0, 0], g = [0, 0], lie = [1, 0, 0, 1], from = [], now = [], k = 1 / f, d = 4 / f, T0 = turned(idea), line = CY - f * Math.tan(idea[0]) + 12;
    for (let i = 0; i < m.now.length; i += 2) {
      const x = m.now[i], y = m.now[i + 1], o = y > line ? 0 : 2, X = (x - CX) * k, Y = (y - CY) * k;
      goes(X + d, Y, idea, T0);
      const ax = out[o], ay = out[o + 1];
      goes(X, Y + d, idea, T0);
      const bx = out[o], by = out[o + 1];
      goes(X, Y, idea, T0);
      const cx = out[o], cy = out[o + 1];
      g[0] = CX + cx * f - x, g[1] = CY + cy * f - y;
      lie[0] = (ax - cx) / d, lie[1] = (ay - cy) / d, lie[2] = (bx - cx) / d, lie[3] = (by - cy) / d;
      if (lie.some((v) => Math.abs(v) > 2.2) || Math.abs(lie[0] * lie[3] - lie[1] * lie[2]) < 0.2) lie[0] = lie[3] = 1, lie[1] = lie[2] = 0;
      if (follow(was, pic, x, y, g, lie, to)) from.push(m.from[i], m.from[i + 1]), now.push(to[0], to[1]);
    }
    const flat = (l) => Float64Array.from(l, (v, i) => (v - (i % 2 ? CY : CX)) * k);
    return { n: from.length / 2, p: flat(from), q: flat(now), from, now };
  }
  /** The next picture. @param {number} t in seconds @param {Uint8ClampedArray | Uint8Array} rgba 480 × 270 @returns {Step | null} null for the first one */
  next(t, rgba) {
    const pic = greys(rgba), was = this.#last, dt = t - this.#t, tilt0 = this.tilt;
    this.#last = pic, this.#t = t;
    if (!was || dt <= 0) return this.#look(pic, tilt0, 0), this.#setMark(t, pic, this.tilt), null;
    const m = this.#mark, old = m.move, f = LENS * this.#lens, back = EYE.back * Math.cos(tilt0), high0 = eyeAt(tilt0), h0 = eyeAt(m.tilt), v = this.#speed, c0 = Math.cos(old[2]), s0 = Math.sin(old[2]), all = m.now.length / 2;
    // Where each point should be by now: the slide of the picture tells the turn, the eye goes around the player with it, and the player goes on as before.
    const [sx, sy] = slide(was, pic), turn0 = -Math.atan(sx / f);
    let idea = [tilt0, -Math.atan(sy / f), turn0, (v[0] * dt - back * Math.sin(turn0)) / high0, (v[1] * dt + back * (1 - Math.cos(turn0))) / high0, 0, 1], best = null, looked = false;
    for (let go = 0; go < 3; go++) {
      const two = this.#track(was, pic, idea, f);
      if (two.n < 24) break;
      // The same for the whole way since the mark: a first idea to start from, and the picture's own word for the turn.
      const [turn, nod] = spin(two), rx = idea[3] * high0, rz = idea[4] * high0, firsts = [[old[2] + idea[2], old[3] + (rx * c0 + rz * s0) / h0, old[4] + (rz * c0 - rx * s0) / h0]];
      if (Math.abs(turn - firsts[0][0]) > 0.02) firsts.push([turn, old[3] - (back * (Math.sin(turn) - Math.sin(old[2]))) / h0, old[4] + (back * (Math.cos(old[2]) - Math.cos(turn))) / h0]);
      if (!looked) this.#look(pic, m.tilt + nod, dt), looked = true;
      const then = { tilt: this.tilt, firm: Math.min(2e4, 12 / this.#down.wide ** 2) };
      let got = null;
      for (const [w, a, b] of firsts) {
        const one = settle(two, [m.tilt, this.tilt - m.tilt, w, a, b, old[5], old[6]], m.tilt, then);
        if (!got || one.score > got.score) got = one;
      }
      if (best && got.score <= best.score * 1.02) break;
      best = { ...got, two };
      if (got.fit > 0.72 * all) break;
      // Many went astray: once more, from what was found.
      const mv = got.m, dx = ((mv[3] - old[3]) * h0) / high0, dz = ((mv[4] - old[4]) * h0) / high0;
      idea = [tilt0, mv[0] + mv[1] - tilt0, mv[2] - old[2], dx * c0 - dz * s0, dx * s0 + dz * c0, 0, 1];
    }
    if (!best) {
      if (!looked) this.#look(pic, tilt0, dt);
      this.#setMark(t, pic, this.tilt);
      this.#held = 0;
      return { t, dt, turn: 0, right: 0, ahead: 0, from: tilt0, tilt: this.tilt, sure: 0, ways: null, aloft: this.#aloft };
    }
    const { m: mv, two } = best, high = eyeAt(mv[0]), dx = (mv[3] - old[3]) * high, dz = (mv[4] - old[4]) * high, sure = this.#held = Math.min(1, best.fit / (0.6 * two.n)) * Math.min(1, best.held / 14);
    m.from = Float32Array.from(two.from), m.now = Float32Array.from(two.now);
    // Seen from where the eye looked at the last picture.
    const step = { t, dt, turn: mv[2] - old[2], right: dx * c0 - dz * s0, ahead: dx * s0 + dz * c0, from: tilt0, tilt: mv[0] + mv[1], sure, ways: null, aloft: this.#aloft };
    // How fast the player goes, seen from their own look: what is left once the turn around them is taken off.
    const b1 = EYE.back * Math.cos(step.tilt), c1 = Math.cos(step.turn), s1 = Math.sin(step.turn), px = step.right + b1 * s1, pz = step.ahead + b1 * c1 - back, go = Math.hypot(px, pz) / dt, slow = go > 16 ? 16 / go : 1;
    this.#speed = sure > 0.3 ? [((px * c1 - pz * s1) / dt) * slow, ((px * s1 + pz * c1) / dt) * slow] : [v[0] * 0.7, v[1] * 0.7];
    m.move = mv, m.tilt = Math.max(-0.5, Math.min(1.15, mv[0])), this.#down.tilt = this.#down.last = Math.max(-0.5, Math.min(1.15, step.tilt));
    if (two.n < KEEP * m.n || t - m.t > MARK || sure < 0.3) {
      if (sure > 0.3) this.#lens = Math.max(SWIM, Math.min(1, this.#lens * mv[6]));
      this.#setMark(t, pic, this.tilt);
    }
    if (t - this.#north >= NORTH) this.#north = t, step.ways = level(pic[0], step.tilt, this.#lens);
    return step;
  }
}
