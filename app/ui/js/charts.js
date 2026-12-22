// Pure chart helpers: no DOM, so they are unit-tested under Deno.

export function scale([d0, d1], [r0, r1]) {
  if (d1 === d0) return () => (r0 + r1) / 2;
  return (v) => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
}

function niceTicks(lo, hi, count = 4) {
  const span = Math.max(1, hi - lo);
  const raw = span / (count - 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const start = Math.floor(lo / step) * step;
  return Array.from({ length: count }, (_, i) => Math.round(start + i * step));
}

/**
 * points: [{x, y}] in data units (y may be null: skipped). box: {w, h, pad, left}; left (default pad) is where the
 * line starts: a chart with y labels leaves them a gutter there (1.4), so the line never runs over them.
 * domain: optional {x: [min, max], y: [min, max]}; by default the y domain is widened to 4 round ticks.
 */
export function linePath(points, box, domain) {
  const pts = points.filter((p) => p.y !== null && p.y !== undefined && Number.isFinite(p.y));
  if (!pts.length) return { d: "", yTicks: [], x: () => 0, y: () => 0 };
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const xDom = domain?.x ?? [Math.min(...xs), Math.max(...xs)];
  let yDom = domain?.y;
  let yTicks;
  if (!yDom) {
    const ticks = niceTicks(Math.min(...ys), Math.max(...ys));
    while (ticks[ticks.length - 1] < Math.max(...ys)) ticks.push(ticks[ticks.length - 1] + (ticks[1] - ticks[0])), ticks.shift();
    yDom = [ticks[0], ticks[ticks.length - 1]];
    yTicks = ticks;
  }
  const x = scale(xDom, [box.left ?? box.pad, box.w - box.pad]);
  const y = scale(yDom, [box.h - box.pad, box.pad]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`).join(" ");
  const labels = yTicks ?? niceTicks(yDom[0], yDom[1]);
  return { d, yTicks: labels.map((label) => ({ y: y(label), label })), x, y };
}

const lin = (c) => {
  c /= 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const DARK = [18, 14, 24], LIGHT = [244, 241, 248];

/** Diverging color for a win rate: orange below 50 %, lime above, with the more readable text color. */
export function heatColor(rate) {
  const t = Math.max(-1, Math.min(1, (rate - 0.5) / 0.2));
  const base = [38, 32, 53], target = t >= 0 ? [214, 245, 61] : [255, 138, 76];
  const a = Math.abs(t);
  const c = base.map((b, i) => Math.round(b + (target[i] - b) * a));
  const L = luminance(c);
  const onDark = contrast(L, luminance(DARK)), onLight = contrast(L, luminance(LIGHT));
  return { bg: `rgb(${c.join(",")})`, fg: onDark >= onLight ? "#120E18" : "#F4F1F8", contrast: Math.max(onDark, onLight) };
}
