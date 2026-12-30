import { EYE, eyeAt, SIZE } from "../app/ui/js/vision/steps.js";

// A small invented place: a floor with blots of two inks, crates of several sizes, walls far away. Seen by an eye 5 behind and 1.9 above whoever walks there.
const W = SIZE.w, H = SIZE.h, LENS = (H / 2) / Math.tan((55 * Math.PI) / 360);
const noise = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const soft = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (noise(i, j) * (1 - a) + noise(i + 1, j) * a) * (1 - b) + (noise(i, j + 1) * (1 - a) + noise(i + 1, j + 1) * a) * b; };
export const CRATES = [[8, 3, 2, 2, 1.6], [14, -4, 3, 2, 2.4], [22, 6, 2, 4, 3], [5, -7, 2, 2, 2], [30, -10, 6, 3, 4], [30, 12, 4, 4, 5], [-8, 6, 3, 3, 3], [-10, -9, 4, 2, 4], [16, 14, 5, 2, 3], [44, 0, 2, 30, 7], [-22, 0, 2, 40, 7], [10, 26, 60, 2, 7], [10, -26, 60, 2, 7]];
export type Pose = { x: number; y: number; look: number; tilt: number };
/** One picture: x to the right and y down on the ground, a look of 0 to the right, clockwise. `fine`: made of so many smaller ones each way, for lines as clean as those of a video; `seams`: a floor of slabs. */
export function picture(pose: Pose, fine = 1, seams = false) {
  if (fine === 1) return one(pose, 0, 0, seams);
  const sum = new Float32Array(W * H * 4), n = fine * fine;
  for (let k = 0; k < n; k++) one(pose, ((k % fine) + 0.5) / fine - 0.5, (Math.floor(k / fine) + 0.5) / fine - 0.5, seams).forEach((v, i) => sum[i] += v / n);
  return Uint8ClampedArray.from(sum);
}
function one({ x, y, look, tilt }: Pose, su: number, sv: number, seams: boolean) {
  const out = new Uint8ClampedArray(W * H * 4), c = Math.cos(tilt), s = Math.sin(tilt), fx = Math.cos(look), fy = Math.sin(look), up = eyeAt(tilt), ex = x - fx * EYE.back * c, ey = y - fy * EYE.back * c;
  for (let v = 0, i = 0; v < H; v++) for (let u = 0; u < W; u++, i += 4) {
    const a = (u + su - W / 2) / LENS, b = (v + sv - H / 2) / LENS, ahead = c - b * s, down = b * c + s, dx = fx * ahead - fy * a, dy = fy * ahead + fx * a;
    let best = down > 1e-4 ? up / down : 1e9, r = 150, g = 190, l = 225;
    if (best < 1e9) { const px = ex + dx * best, py = ey + dy * best, n = soft(px * 0.55, py * 0.55) + 0.4 * soft(px * 1.7, py * 1.7), k = 0.9 + 0.2 * soft(px * 4, py * 4); [r, g, l] = n > 0.75 ? [226 * k, 60 * k, 120 * k] : n > 0.6 ? [120 * k, 118 * k, 112 * k] : [30 * k, 165 * k, 150 * k]; if (seams && best < 40 && Math.min(Math.abs(px / 5 - Math.round(px / 5)), Math.abs(py / 5 - Math.round(py / 5))) < 0.03) [r, g, l] = [40, 40, 44]; }
    for (const [cx, cy, w, d, h] of CRATES) {
      let t0 = 0.05, t1 = best, side = 0;
      for (const [o, q, lo, hi, m] of [[ex, dx, cx - w / 2, cx + w / 2, 1], [ey, dy, cy - d / 2, cy + d / 2, 2], [up, -down, 0, h, 3]]) {
        const p = 1 / (Math.abs(q) < 1e-9 ? 1e-9 : q), n = Math.min((lo - o) * p, (hi - o) * p), f = Math.max((lo - o) * p, (hi - o) * p);
        if (n > t0) t0 = n, side = m;
        t1 = Math.min(t1, f);
      }
      if (side && t0 < t1 && t0 < best) { best = t0; const px = ex + dx * t0, py = ey + dy * t0, pz = up - down * t0, k = (side === 1 ? 0.7 : side === 2 ? 0.95 : 1.15) * (0.8 + 0.4 * soft((px + py) * 2 + cx, pz * 2 + cy)); [r, g, l] = [(90 + 60 * noise(cx, 1)) * k, (90 + 60 * noise(cy, 2)) * k, (90 + 60 * noise(cx, 3)) * k]; }
    }
    out[i] = r, out[i + 1] = g, out[i + 2] = l, out[i + 3] = 255;
  }
  return out;
}
