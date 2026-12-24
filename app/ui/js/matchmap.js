// The matchups map (1.4): each weapon by how often you met it and how much you win, over the funnel chance alone
// draws around your average. A weapon outside the funnel is one the rest of SPLATS calls sure (same test, seen from
// the other side). Pure, so it is tested (tests/ui_matchmap_test.ts); views/matchmap.js draws it.
import { cutOf, isSure, REL_MIN, relVerdict, SURE_MIN, zOf } from "./reliability.js";

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

/**
 * [low, high]: the win % that chance alone explains over n matches, around the average p; all of them under SURE_MIN
 * matches (1.9.3). `cut`: the threshold of the list (reliability.js), so the band is wider when there are more weapons.
 */
export function funnel(p, n, cut = 0.05) {
  const m = zOf(cut) * Math.sqrt((p * (1 - p)) / n);
  return n < SURE_MIN ? [0, 1] : [clamp(p - m), clamp(p + m)];
}

/**
 * dots: { e, x, y, verdict } (0 to 1, y down), the weapons met REL_MIN times or more; sure: the ones outside the
 * funnel, the heaviest first; pick: the one to open first; band: the funnel's two edges; few: how many are left out.
 */
export function matchMap(list, avg) {
  const solid = list.filter((e) => e.n >= REL_MIN && e.wr.rate != null);
  if (avg == null || !solid.length) return null;
  const nMax = Math.max(REL_MIN * 2, ...solid.map((e) => e.n)) * 1.12;
  const lx = (n) => (Math.log(n) - Math.log(REL_MIN)) / (Math.log(nMax) - Math.log(REL_MIN));
  // The scale holds every weapon and most of the funnel, by steps of 10 points.
  const rates = solid.map((e) => e.wr.rate), cut = cutOf(solid.map((e) => e.wr), avg), [flo, fhi] = funnel(avg, SURE_MIN, cut);
  const lo = clamp(Math.floor((Math.min(...rates, flo) - 0.02) * 10) / 10), hi = clamp(Math.ceil((Math.max(...rates, fhi) + 0.02) * 10) / 10);
  const y = (r) => (hi - r) / (hi - lo);
  const x = (n) => 0.03 + 0.94 * lx(n);
  const weight = (d) => Math.abs(d.e.wr.rate - avg) * d.e.n;
  const dots = solid.map((e) => ({ e, x: x(e.n), y: y(e.wr.rate), verdict: relVerdict(e.wr, avg, cut) }));
  const sure = dots.filter((d) => isSure(d.verdict)).sort((a, b) => weight(b) - weight(a));
  // The band is a full column up to SURE_MIN matches, then a funnel.
  const from = Math.min(SURE_MIN, nMax), edge = (side) => [...(nMax > SURE_MIN ? [] : [[x(nMax), side]]), [x(REL_MIN), side], [x(from), side]].sort((a, b) => a[0] - b[0]);
  const steps = nMax > SURE_MIN ? Array.from({ length: 41 }, (_, i) => SURE_MIN * (nMax / SURE_MIN) ** (i / 40)) : [];
  return {
    dots, sure, lo, hi, avgY: y(avg), few: list.length - solid.length,
    pick: (sure.find((d) => d.verdict === "worse") ?? sure[0] ?? [...dots].sort((a, b) => b.e.n - a.e.n)[0]).e.weaponId,
    band: { up: [...edge(0), ...steps.map((n) => [x(n), clamp(y(funnel(avg, n, cut)[1]))])], down: [...edge(1), ...steps.map((n) => [x(n), clamp(y(funnel(avg, n, cut)[0]))])] },
    cut,
    ticksY: Array.from({ length: Math.round((hi - lo) * 10) + 1 }, (_, i) => Math.round((lo + i / 10) * 10) / 10).map((v) => ({ v, y: y(v) })),
    ticksX: [10, 20, 50, 100, 200, 500, 1000].filter((n) => n <= nMax).map((n) => ({ n, x: x(n) })),
  };
}

/** The dots pushed apart until none covers another (`gap` px between centres), mostly sideways: the height is the win %. */
export function layout(points, { w, h, gap }) {
  const p = points.map((q, i) => ({ x: q.x * w, y: q.y * h, ox: q.x * w, i }));
  for (let turn = 0; turn < 160; turn++) {
    let moved = false;
    for (let i = 0; i < p.length; i++) {
      for (let j = i + 1; j < p.length; j++) {
        let dx = p[j].x - p[i].x;
        const dy = p[j].y - p[i].y, d = Math.hypot(dx, dy);
        if (d >= gap - 0.5) continue;
        moved = true;
        if (Math.abs(dx) < 0.01) dx = (p[j].i - p[i].i) % 2 ? 0.6 : -0.6;
        const push = (gap - d) / 2, len = Math.hypot(dx, dy * 0.35) || 1;
        const ux = dx / len, uy = (dy * 0.35) / len;
        p[i].x -= ux * push;
        p[j].x += ux * push;
        p[i].y -= uy * push;
        p[j].y += uy * push;
        for (const q of [p[i], p[j]]) {
          q.x = clamp(q.x, gap / 2, w - gap / 2);
          q.y = clamp(q.y, gap / 2, h - gap / 2);
        }
      }
    }
    if (!moved) break;
  }
  return p.map((q) => ({ x: q.x / w, y: q.y / h }));
}
