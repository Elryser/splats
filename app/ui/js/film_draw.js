// Drawing on a stopped picture (1.9.5): a line, an arrow, a circle, in four colours. Kept as points between 0 and 1000, so that a
// note weighs next to nothing and comes back at the right place on a phone as on the full screen.
import { h, mount } from "./dom.js";
import { t } from "./i18n.js";
import { glyph } from "./glyphs.js";

export const INKS = { win: "--win", loss: "--loss", white: "#ffffff", yellow: "#ffd84a" };
const TOOLS = ["pen", "arrow", "ring"], W = 1600, H = 900;

/** The outline of one stroke, in a box of `w` × `h`. */
export function outline({ k, p }, w = W, hgt = H) {
  const x = (i) => ((p[i * 2] / 1000) * w).toFixed(1), y = (i) => ((p[i * 2 + 1] / 1000) * hgt).toFixed(1), n = p.length / 2;
  if (k === "ring") {
    const cx = (Number(x(0)) + Number(x(n - 1))) / 2, cy = (Number(y(0)) + Number(y(n - 1))) / 2, rx = Math.max(4, Math.abs(x(n - 1) - x(0)) / 2), ry = Math.max(4, Math.abs(y(n - 1) - y(0)) / 2);
    return `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0Z`;
  }
  if (k === "arrow") {
    const [ax, ay, bx, by] = [x(0), y(0), x(n - 1), y(n - 1)].map(Number), a = Math.atan2(by - ay, bx - ax), l = Math.min(w * 0.035, Math.hypot(bx - ax, by - ay) * 0.5);
    const wing = (d) => `M${bx} ${by}L${(bx - l * Math.cos(a + d)).toFixed(1)} ${(by - l * Math.sin(a + d)).toFixed(1)}`;
    return `M${ax} ${ay}L${bx} ${by}${wing(0.5)}${wing(-0.5)}`;
  }
  return Array.from({ length: n }, (_, i) => `${i ? "L" : "M"}${x(i)} ${y(i)}`).join("") + (n === 1 ? "l.1 0" : "");
}

const colour = (name, el) => (INKS[name].startsWith("--") ? getComputedStyle(el).getPropertyValue(INKS[name]).trim() : INKS[name]);

/** The same strokes on a picture that leaves the page. */
export function paint(g, strokes, w, hgt, el) {
  g.lineCap = g.lineJoin = "round";
  for (const s of strokes) {
    const p = new Path2D(outline(s, w, hgt));
    g.strokeStyle = "rgba(0,0,0,.55)";
    g.lineWidth = w * 0.0078;
    g.stroke(p);
    g.strokeStyle = colour(s.c, el);
    g.lineWidth = w * 0.0048;
    g.stroke(p);
  }
}

export function drawingPad() {
  let on = false, list = [], shown = null, tool = "pen", ink = "win", now = null;
  const el = h("svg", { class: "vp-ink", viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", "aria-hidden": "true" }), tools = h("div", { class: "vp-tools", role: "toolbar", "aria-label": t("film.k.draw") });
  const draw = () => mount(el, (on ? [...list, ...(now ? [now] : [])] : shown ?? []).map((s) => [
    h("path", { d: outline(s), class: "under" }), h("path", { d: outline(s), style: { stroke: INKS[s.c].startsWith("--") ? `var(${INKS[s.c]})` : INKS[s.c] } })]));
  const point = (e) => {
    const r = el.getBoundingClientRect(), f = (a) => Math.round(Math.min(1, Math.max(0, a)) * 1000);
    return [f((e.clientX - r.left) / r.width), f((e.clientY - r.top) / r.height)];
  };
  el.addEventListener("pointerdown", (e) => {
    if (!on || e.button) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    now = { k: tool, c: ink, p: point(e) };
    draw();
  });
  el.addEventListener("pointermove", (e) => {
    if (!now) return;
    const [x, y] = point(e), p = now.p;
    if (now.k !== "pen") now.p = [p[0], p[1], x, y];
    else if (Math.hypot(x - p.at(-2), y - p.at(-1)) > 5 && p.length < 500) p.push(x, y);
    draw();
  });
  const end = () => {
    if (now && (now.k === "pen" || (now.p.length > 2 && Math.hypot(now.p[2] - now.p[0], now.p[3] - now.p[1]) > 12)) && list.length < 40) list.push(now);
    now = null;
    draw();
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  const bar = () => mount(tools,
    TOOLS.map((k) => h("button", { type: "button", class: "vp-b", "aria-pressed": String(tool === k), "aria-label": t(`film.t.${k}`), title: t(`film.t.${k}`), onClick: () => {
      tool = k;
      bar();
    } }, glyph(k, 20))),
    h("span", { class: "vp-inks" }, Object.keys(INKS).map((c) => h("button", { type: "button", class: "vp-dot", "aria-pressed": String(ink === c), "aria-label": t(`film.c.${c}`), title: t(`film.c.${c}`), style: { "--dot": INKS[c].startsWith("--") ? `var(${INKS[c]})` : INKS[c] }, onClick: () => {
      ink = c;
      bar();
    } }))),
    h("button", { type: "button", class: "vp-b", "aria-label": t("film.t.undo"), title: t("film.t.undo"), onClick: () => {
      list.pop();
      draw();
    } }, glyph("undo", 20)));
  return {
    el, get on() {
      return on;
    },
    set(v, start = []) {
      on = v;
      list = v ? structuredClone(start ?? []) : [];
      el.classList.toggle("on", v);
      draw();
    },
    show(strokes) {
      if (on || shown === strokes) return;
      shown = strokes;
      draw();
    },
    strokes: () => (on ? list : shown ?? []),
    tools() {
      bar();
      return tools;
    },
  };
}
