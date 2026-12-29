// The main abilities of the eight players (1.9.6): the opened map shows them, on each card and in the table of the other team. Each round picture is
// compared with those of the abilities that are on this PC.

/** A round picture as it is compared: its side, and the part of it that counts. */
const N = 24, RADIUS = 0.45 * N;
/** The disc on a card and in the table of the other team, in a 1280 x 720 picture: how wide it is drawn. */
const CARD = 32, TABLE = 30, W = 1280;
/** Room around it: a picture is never quite in its place. */
const ROOM = 2, SIDE = N + 2 * ROOM;
/** From the start of a name to the three discs of its card. */
const BESIDE = [128.3, 160.3, 192.4], UNDER = 42.2;
/** The table of the other team, on a player's own map: one line for each of the four, in the order of the strip. */
const ROWS = [55, 98.8, 142.6, 186.4], COLS = [1154, 1185.8, 1218];
/** Like enough to be that one, and ahead enough of the second one. */
const LIKE = 0.7, AHEAD = 0.1;

const spots = (() => {
  const out = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (Math.hypot(i + 0.5 - N / 2, j + 0.5 - N / 2) < RADIUS) out.push([i, j]);
  return out;
})();

/** A square of the picture around a disc, brought to the size it is compared at. @param {ArrayLike<number>} px RGBA, 1280 wide @returns {Float32Array} */
function around(px, x, y, wide) {
  const k = wide / N, out = new Float32Array(SIDE * SIDE * 3);
  for (let j = 0, q = 0; j < SIDE; j++) {
    const v = y + (j + 0.5 - SIDE / 2) * k - 0.5, vi = Math.floor(v), fv = v - vi;
    for (let i = 0; i < SIDE; i++, q += 3) {
      const u = x + (i + 0.5 - SIDE / 2) * k - 0.5, ui = Math.floor(u), fu = u - ui, p = (vi * W + ui) * 4, r = p + W * 4;
      for (let c = 0; c < 3; c++) out[q + c] = ((px[p + c] ?? 0) * (1 - fu) + (px[p + 4 + c] ?? 0) * fu) * (1 - fv) + ((px[r + c] ?? 0) * (1 - fu) + (px[r + 4 + c] ?? 0) * fu) * fv;
    }
  }
  return out;
}
/** The three discs of a card. @param {ArrayLike<number>} px @param {number} x where its name starts @param {number} y the top of its capitals */
export const cardStuff = (px, x, y) => BESIDE.map((dx) => around(px, x + dx, y + UNDER, CARD));
/** Those of the other team's table, line after line. @param {ArrayLike<number>} px */
export const tableStuff = (px) => ROWS.map((y) => COLS.map((x) => around(px, x, y, TABLE)));

/** The picture of an ability, made ready to be compared: on the dark of a card. @param {{ width: number, height: number, data: ArrayLike<number> }} img @returns {Float32Array} */
export function readyAbility({ width, height, data }) {
  const sum = new Float32Array(N * N * 3), n = new Float32Array(N * N);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = (y * width + x) * 4, a = data[p + 3] / 255, q = Math.min(N - 1, Math.floor((y / height) * N)) * N + Math.min(N - 1, Math.floor((x / width) * N));
    n[q]++;
    for (let c = 0; c < 3; c++) sum[q * 3 + c] += data[p + c] * a + 12 * (1 - a);
  }
  const out = new Float32Array(spots.length * 3);
  spots.forEach(([i, j], s) => {
    const q = j * N + i;
    for (let c = 0; c < 3; c++) out[s * 3 + c] = sum[q * 3 + c] / (n[q] || 1);
  });
  return level(out);
}
/** Each colour around its mean, and the whole of length one: two of them multiplied give how much they are alike. */
function level(v) {
  for (let c = 0; c < 3; c++) {
    let m = 0;
    for (let i = c; i < v.length; i += 3) m += v[i];
    m /= v.length / 3;
    for (let i = c; i < v.length; i += 3) v[i] -= m;
  }
  let d = 0;
  for (const x of v) d += x * x;
  d = Math.sqrt(d) || 1;
  for (let i = 0; i < v.length; i++) v[i] /= d;
  return v;
}
/** Which ability a disc shows; null when nothing is close enough: a cross drawn over it, something else there. @param {Float32Array} square @param {Map<string, Float32Array>} art @returns {string | null} */
export function abilityOf(square, art) {
  let one = null, best = 0, second = 0;
  const views = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const v = new Float32Array(spots.length * 3);
    spots.forEach(([i, j], s) => {
      const q = ((j + ROOM + dy) * SIDE + i + ROOM + dx) * 3;
      for (let c = 0; c < 3; c++) v[s * 3 + c] = square[q + c];
    });
    views.push(level(v));
  }
  for (const [id, a] of art) {
    let top = 0;
    for (const v of views) {
      let d = 0;
      for (let i = 0; i < a.length; i++) d += a[i] * v[i];
      if (d > top) top = d;
    }
    if (top > best) {
      second = best;
      best = top;
      one = id;
    } else if (top > second) second = top;
  }
  return best >= LIKE && best - second >= AHEAD ? one : null;
}
