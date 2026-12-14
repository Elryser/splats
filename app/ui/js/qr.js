// The phone link as a QR code (1.3.15), drawn on the page: no website involved. qrcode-generator (MIT) encodes it.
import qrcode from "./vendor/qrcode.js";

/** The QR code's modules, row by row (true: dark). Error correction M, the smallest version that fits. */
export function qrModules(text) {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)));
}

/**
 * An SVG of the code, `px` wide, dark on light with the quiet zone readers need (4 modules), drawn as one path.
 * h: the page's element builder (dom.js).
 */
export function qrSvg(h, text, px = 132, label = "") {
  const m = qrModules(text);
  const n = m.length, quiet = 4, size = n + quiet * 2;
  let d = "";
  m.forEach((row, r) => row.forEach((dark, c) => {
    if (dark) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
  }));
  return h("svg", { class: "qr", width: px, height: px, viewBox: `0 0 ${size} ${size}`, role: "img", "aria-label": label, "shape-rendering": "crispEdges" },
    h("rect", { width: size, height: size, fill: "#FFFFFF", rx: 2 }),
    h("path", { d, fill: "#120E18" }));
}
