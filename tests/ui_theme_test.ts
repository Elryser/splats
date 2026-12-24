import { assert_ as assert, assertEquals } from "./_assert.ts";
import { COLORS, THEMES } from "../app/ui/js/theme.js";
import * as config from "../app/config.ts";

// 1.6: every background keeps its text readable, and the "safe" pair stays apart for the three kinds of colour
// blindness (Machado 2009, full severity; distance in OKLab).
const css = await Deno.readTextFile(new URL("../app/ui/css/tokens.css", import.meta.url));
const block = (sel: string) => {
  const i = css.indexOf(sel);
  return i < 0 ? {} : Object.fromEntries([...css.slice(i, css.indexOf("}", i)).matchAll(/(--[\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]));
};
const base = block(":root {");
type V3 = [number, number, number];
const lin = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as V3;
const lum = (c: V3) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(lin(a)), lum(lin(b))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const SEE: Record<string, V3[]> = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const oklab = (c: V3) => {
  const [r, g, b] = c.map((x) => Math.max(0, x));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const apart = (a: string, b: string, k: string) => {
  const see = (h: string) => oklab(SEE[k].map((row) => row.reduce((n, v, i) => n + v * lin(h)[i], 0)) as V3);
  const [x, y] = [see(a), see(b)];
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};
const pair = (id: string) => ({ ...base, ...block(`[data-colors="${id}"]`) });

Deno.test("black first, and text stays readable on every background with every pair", () => {
  assertEquals([THEMES[0], COLORS[0]], ["black", "lime"]);
  assertEquals([[...config.THEMES], [...config.COLORS]], [THEMES, COLORS]); // the engine keeps the same names
  assertEquals([THEMES.length, COLORS.includes("safe")], [6, true]);
  for (const th of THEMES) {
    const v = { ...base, ...block(`[data-theme="${th}"]`) };
    if (th !== "black") assert(Object.keys(block(`[data-theme="${th}"]`)).length >= 6, `${th} is written in tokens.css`);
    for (const on of ["--bg", "--surface", "--surface-2"]) for (const c of ["--text", "--muted", "--dim"]) assert(contrast(v[c], v[on]) >= 4.5, `${th} ${c} on ${on}: ${contrast(v[c], v[on])}`);
    for (const c of COLORS) for (const k of ["--win", "--loss", "--mid", "--low"]) assert(contrast(pair(c)[k], v["--surface-2"]) >= 4.5, `${th} ${c} ${k}`);
  }
});

Deno.test("the colour-blind pair: a win and a loss as far apart whatever the eye, more than the usual pair", () => {
  const safe = pair("safe"), usual = pair("lime");
  for (const k of Object.keys(SEE)) assert(apart(safe["--win"], safe["--loss"], k) > 25, `${k}: ${apart(safe["--win"], safe["--loss"], k)}`);
  assert(apart(safe["--win"], safe["--loss"], "deutan") > apart(usual["--win"], usual["--loss"], "deutan"));
});

Deno.test("the three levels of a win % stay apart, for the colour-blind pair whatever the eye (1.9.3)", () => {
  for (const c of COLORS) for (const [a, b] of [["--win", "--mid"], ["--mid", "--low"], ["--win", "--low"]]) assert(apart(pair(c)[a], pair(c)[b], "normal") > 9, `${c} ${a} ${b}: ${apart(pair(c)[a], pair(c)[b], "normal")}`);
  const safe = pair("safe");
  for (const k of Object.keys(SEE)) for (const [a, b] of [["--win", "--mid"], ["--mid", "--low"], ["--win", "--low"]]) assert(apart(safe[a], safe[b], k) > 13, `${k} ${a} ${b}: ${apart(safe[a], safe[b], k)}`);
});
