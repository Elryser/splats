// The special gauge at the top right of the picture (1.9.5): how far it is, and whether it is ready. It belongs to the player whose
// eyes the picture shows, so it also tells whose view a recording is: theirs is the icon that turns pale when this gauge is full.

/** The square read, in a 1280 x 720 picture, and the ring in it. */
export const GAUGE = { x: 1122, y: 14, w: 130, h: 130 };
const CX = 64.5, CY = 65, IN = 37, OUT = 47;
/** The bars go clockwise from the top; the end of the ring is under the badge of the special. In degrees. */
const FROM = 6, TO = 282, STEP = 3, N = Math.floor((TO - FROM) / STEP) + 1;

/** @returns {{ fill: number, ready: boolean, sure: number, ink: number[] } | null} `fill` 0 to 1; null when there is no gauge there */
export function readGauge(px) {
  const lit = new Array(N), warm = new Array(N);
  let dark = 0, face = 0;
  for (let i = 0; i < N; i++) {
    const a = ((FROM + i * STEP) * Math.PI) / 180, s = Math.sin(a), c = -Math.cos(a);
    let best = 0, r0 = 0, g0 = 0, b0 = 0;
    // The bars have thin gaps between them: the brightest of the ring at this angle, a little to each side.
    for (let r = IN; r <= OUT; r += 2.5) {
      for (const d of [-0.022, 0, 0.022]) {
        const x = Math.round(CX + r * (s * Math.cos(d) - c * Math.sin(d))), y = Math.round(CY + r * (c * Math.cos(d) + s * Math.sin(d))), p = (y * GAUGE.w + x) * 4, v = Math.max(px[p], px[p + 1], px[p + 2]);
        if (v > best) {
          best = v;
          r0 = px[p];
          g0 = px[p + 1];
          b0 = px[p + 2];
        }
      }
    }
    lit[i] = best;
    warm[i] = r0 - b0;
    // The face of the dial, inside the ring, is nearly black whatever is behind it.
    const x = Math.round(CX + 30 * s), y = Math.round(CY + 30 * c), p = (y * GAUGE.w + x) * 4, v = Math.max(px[p], px[p + 1], px[p + 2]);
    face++;
    if (v < 95) dark++;
    void g0;
  }
  if (dark / face < 0.72) return null;
  // Lit up to an angle, dark after it: the cut that leaves the fewest on the wrong side.
  const on = lit.map((v) => v > 150);
  let err = on.filter(Boolean).length, cut = 0, low = err;
  for (let i = 0; i < N; i++) {
    err += on[i] ? -1 : 1;
    if (err < low) {
      low = err;
      cut = i + 1;
    }
  }
  const sure = 1 - low / N;
  if (sure < 0.8) return null;
  const mean = cut ? warm.slice(0, cut).reduce((a, b) => a + b, 0) / cut : 200;
  const ink = [0, 0, 0];
  let n = 0;
  for (let y = 54; y < 76; y++) {
    for (let x = 52; x < 78; x++) {
      const p = (y * GAUGE.w + x) * 4, hi = Math.max(px[p], px[p + 1], px[p + 2]);
      if (hi - Math.min(px[p], px[p + 1], px[p + 2]) < 70 || hi < 90) continue;
      n++;
      for (let q = 0; q < 3; q++) ink[q] += px[p + q];
    }
  }
  return { fill: cut / N, ready: cut / N > 0.93 && mean < 90, sure, ink: n > 30 ? ink.map((v) => Math.round(v / n)) : [0, 0, 0] };
}
