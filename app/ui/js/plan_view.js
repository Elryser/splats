// A plan on the page (1.9.5): the map seen from above in the colours of SPLATS, the objective of the mode in the ink of whoever has it, the eight with
// their weapons, what is drawn over it. It turns so that either side can be at home on the left, or the map upright on a phone. The same is
// painted on a canvas for the pictures that are shared, with the name of the one who drew the plan.
import { h, mount } from "./dom.js";
import { t } from "./i18n.js";
import { INKS, outline, paint } from "./film_draw.js";
import { towerAt } from "./plans.js";

/** The drawings are by Sunfish; their licence asks for this name wherever they are shown. */
export const AUTHOR = "Sunfish (まんぼう)", LICENCE = "CC BY-NC-SA 4.0";
/** The shapes from the bottom to the top, with their class; the walls come over the objective. */
const UNDER = [["f", "floor"], ["w", "water"], ["p", "slope"], ["g", "grate"], ["s", "solid"], ["e", "edge"]], OVER = [["m", "wall"]];
/** Half the size of a player's mark, in dots of the screen; smaller on a map that is shown small. */
const MARK = 17, FULL = 760, LEAST = 0.62;
const poly = (l) => `M${l.map((p) => p.join(" ")).join("L")}Z`, way = (l) => `M${l.map((p) => p.join(" ")).join("L")}`;

/** @param {number[]} p @param {number[]} c @param {number} a in quarter turns */
export function turned([x, y], [cx, cy], a) {
  const dx = x - cx, dy = y - cy, q = ((a % 4) + 4) % 4;
  return q === 0 ? [x, y] : q === 1 ? [cx - dy, cy + dx] : q === 2 ? [cx - dx, cy - dy] : [cx + dy, cy - dx];
}

/**
 * @param {{ onDrop?: (k: number, x: number, y: number) => void, onTap?: (k: number | null, x: number, y: number) => void, onDraw?: (strokes: any[]) => void, onGrab?: () => void, label?: string }} o
 * a mark was let go somewhere; a mark or the map was touched; something was drawn; somebody was taken. The places are those of the plan, however it is turned
 */
export function planView({ onDrop, onTap, onDraw, onGrab, label = "" } = {}) {
  const base = h("g", {}), goal = h("g", {}), top = h("g", {}), ink = h("g", { class: "pm-ink" }), signs = h("g", { class: "pm-signs" }), marks = h("g", {}), ranges = h("g", { class: "pm-ranges" }), some = h("g", { class: "pm-some" });
  const el = h("svg", { class: "plan", role: "group", "aria-label": label }, base, goal, top, ranges, ink, signs, some, marks);
  /** @type {any} */
  let p = null, ones = new Map(), state = {}, strokes = [], ways = [], pen = null, now = null, hold = null, unit = 1, big = 1, tower = null;
  const centre = () => [p.info.box[0] + p.info.box[2] / 2, p.info.box[1] + p.info.box[3] / 2], view = (q) => turned(q, centre(), p.turn), plan = (q) => turned(q, centre(), -p.turn);
  const at = (e) => {
    const m = el.getScreenCTM()?.inverse();
    return m ? plan([e.clientX * m.a + m.e, e.clientY * m.d + m.f]) : [0, 0];
  };
  const inside = (e) => {
    const r = el.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  };
  const colour = (side) => (side === null || side === undefined ? "none" : side ? "them" : "us");
  /** Which team starts at each end: `ours` is the end where the four on the left are at home. */
  const teamAt = (end) => (end === p.ours ? 0 : 1);

  function layout() {
    if (!p) return;
    const [x, y, w, hgt] = p.info.box, [cx, cy] = centre(), side = p.turn % 2 !== 0, W = side ? hgt : w, H = side ? w : hgt;
    el.setAttribute("viewBox", `${cx - W / 2} ${cy - H / 2} ${W} ${H}`);
    el.style.aspectRatio = `${W} / ${H}`;
    const spin = `rotate(${p.turn * 90} ${cx} ${cy})`;
    for (const g of [base, goal, top]) g.setAttribute("transform", spin);
    ink.setAttribute("transform", `${spin} translate(${x} ${y})`);
    size();
  }
  /** The marks and the words keep their size on the screen, whatever the size of the map. */
  function size() {
    const r = el.getBoundingClientRect(), b = el.viewBox.baseVal;
    // The map may be lower than its place is wide: the bigger of the two is the one that counts.
    unit = r.width && b?.width ? Math.max(b.width / r.width, r.height ? b.height / r.height : 0) : 1;
    big = r.width ? Math.min(1, Math.max(LEAST, Math.max(r.width, r.height) / FULL)) : 1;
    el.style.setProperty("--u", String(unit));
    signsNow();
    for (const o of ones.values()) set(o);
  }
  const set = (o) => o.el.setAttribute("transform", `translate(${view([o.x, o.y]).map((v) => v.toFixed(1)).join(" ")}) scale(${(unit * big).toFixed(3)})`);

  /** The objective: the zones, the way of the tower, the gates of the Rainmaker, the baskets; and where each team starts. */
  function goalNow() {
    const g = p.goal ?? {}, held = state.hold ?? null;
    mount(goal, (g.zones ?? []).map((z) => h("path", { class: ["pm-zone", colour(held)], d: poly(z) })),
      g.path ? g.path.map((w, i) => h("path", { class: ["pm-way", colour(teamAt(1 - i))], d: way(w) })) : null,
      g.gates ? [h("path", { class: "pm-star", d: star(g.start, 9) }), g.gates.map(([, x, y]) => h("circle", { class: "pm-gate", cx: x, cy: y, r: 7.5 })), g.goals.map((q, i) => h("circle", { class: ["pm-goal", colour(teamAt(1 - i))], cx: q[0], cy: q[1], r: 9 }))] : null,
      g.baskets ? g.baskets.map((q, i) => h("circle", { class: ["pm-goal", colour(teamAt(i))], cx: q[0], cy: q[1], r: 9 })) : null,
      p.info.base.map((q, i) => h("circle", { class: ["pm-base", colour(teamAt(i))], cx: q[0], cy: q[1], r: 13 })));
    signsNow();
  }
  function signsNow() {
    if (!p) return;
    const g = p.goal ?? {}, word = (q, text, cls = null) => {
      const [x, y] = view(q);
      return h("text", { class: cls, transform: `translate(${x} ${y}) scale(${unit})`, "text-anchor": "middle", dy: "0.36em" }, String(text));
    };
    // How many wait at each start for their return.
    const wait = p.info.base.flatMap((q, i) => (state.down?.[teamAt(i)] ? [word(q, state.down[teamAt(i)], `pm-wait ${colour(teamAt(i))}`)] : []));
    tower = g.path ? h("rect", { x: -11, y: -11, width: 22, height: 22, rx: 6 }) : null;
    mount(signs, g.path ? g.path.flatMap((w) => g.stops.map(([i], n) => [stop(view(w[i])), word(w[i], n + 1)])) : null, g.gates?.map(([n, x, y]) => word([x, y], n)), wait, tower);
    towerNow();
  }
  /** The tower on its way; in the middle when nothing is known of it. */
  function towerNow() {
    if (!tower) return;
    const g = p.goal, w = state.tower, q = w ? towerAt(g, w.side === p.ours ? 0 : 1, w.left) : g.path[0][0];
    tower.setAttribute("class", ["pm-tower", w ? colour(w.side) : null].filter(Boolean).join(" "));
    tower.setAttribute("transform", `translate(${view(q).map((v) => v.toFixed(1)).join(" ")}) scale(${unit})`);
  }
  const stop = ([x, y]) => h("circle", { class: "pm-stop", r: 10, transform: `translate(${x} ${y}) scale(${unit})` });

  const strokesNow = () => mount(ink, [...strokes, ...(now ? [now] : [])].map((s) => {
    const d = outline(s, p.info.box[2], p.info.box[3]);
    return [h("path", { class: "under", d }), h("path", { d, style: { stroke: INKS[s.c].startsWith("--") ? `var(${INKS[s.c]})` : INKS[s.c] } })];
  }));
  const spot = (e) => {
    const [x, y] = at(e), b = p.info.box, f = (v) => Math.round(Math.min(1, Math.max(0, v)) * 1000);
    return [f((x - b[0]) / b[2]), f((y - b[1]) / b[3])];
  };

  // ---- the finger, the pen or the mouse
  function grab(k, e, from) {
    if (hold || e.button) return;
    onGrab?.();
    hold = { k, x: e.clientX, y: e.clientY, moved: false, from };
    from.setPointerCapture?.(e.pointerId);
    e.preventDefault();
    const move = (v) => {
      if (!hold.moved && Math.hypot(v.clientX - hold.x, v.clientY - hold.y) < 5) return;
      hold.moved = true;
      from.classList.add("held");
      if (inside(v)) ghost(k, at(v));
    }, end = (v) => {
      from.removeEventListener("pointermove", move);
      from.removeEventListener("pointerup", end);
      from.removeEventListener("pointercancel", end);
      from.classList.remove("held");
      const was = hold;
      hold = null;
      if (v.type === "pointercancel") return;
      if (!was.moved) return onTap?.(k, ...at(v));
      if (inside(v)) onDrop?.(k, ...at(v).map((q) => Math.round(q * 10) / 10));
    };
    from.addEventListener("pointermove", move);
    from.addEventListener("pointerup", end);
    from.addEventListener("pointercancel", end);
  }
  /** The mark follows the finger; one that was not on the map yet appears under it. */
  function ghost(k, [x, y]) {
    const o = ones.get(k) ?? add({ k, x, y, ...(state.like?.(k) ?? {}) });
    Object.assign(o, { x, y });
    set(o);
  }
  el.addEventListener("pointerdown", (e) => {
    if (!p || e.button) return;
    if (pen) {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      now = { k: pen.k, c: pen.c, p: spot(e) };
      return strokesNow();
    }
    const one = e.target.closest?.(".pm-one");
    if (one) grab(Number(one.dataset.k), e, one);
    else hold = { k: null, x: e.clientX, y: e.clientY };
  });
  el.addEventListener("pointermove", (e) => {
    if (!now) return;
    const [x, y] = spot(e), q = now.p;
    if (now.k !== "pen") now.p = [q[0], q[1], x, y];
    else if (Math.hypot(x - q.at(-2), y - q.at(-1)) > 5 && q.length < 500) q.push(x, y);
    strokesNow();
  });
  el.addEventListener("pointerup", (e) => {
    if (now) {
      const s = now;
      now = null;
      if (s.k === "pen" || (s.p.length > 2 && Math.hypot(s.p[2] - s.p[0], s.p[3] - s.p[1]) > 12)) onDraw?.([...strokes, s].slice(-40));
      else strokesNow();
    } else if (hold?.k === null) {
      const still = Math.hypot(e.clientX - hold.x, e.clientY - hold.y) < 9;
      hold = null;
      if (still) onTap?.(null, ...at(e));
    }
  });
  el.addEventListener("pointercancel", () => {
    now = null;
    if (hold?.k === null) hold = null;
  });

  /** One of the eight. @param {any} o */
  function add(o) {
    const body = h("g", { class: "pm-one", "data-k": o.k, tabindex: "0", role: "button", "aria-label": o.name ?? "?" }, h("title", {}, o.name ?? "?"), h("circle", { class: "pm-dot", r: MARK }),
      o.img ? h("image", { href: o.img, x: -14, y: -14, width: 28, height: 28 }) : h("text", { "text-anchor": "middle", dy: "0.36em" }, String((o.k % 4) + 1)), h("path", { class: "pm-cross", d: "M-9-9 9 9M9-9-9 9" }));
    body.addEventListener("keydown", (e) => {
      const step = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, -6], ArrowDown: [0, 6] }[e.key];
      if (!step && e.key !== "Enter") return;
      e.preventDefault();
      const v = view([one.x, one.y]);
      if (!step) onTap?.(o.k, one.x, one.y);
      else onDrop?.(o.k, ...plan([v[0] + step[0], v[1] + step[1]]).map((q) => Math.round(q * 10) / 10));
    });
    const one = { ...o, el: body };
    ones.set(o.k, one);
    marks.append(body);
    return one;
  }

  const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => p && size());
  watch?.observe(el);
  return {
    el, grab, view: (q) => view(q),
    /** @param {{ info: any, shapes: any, rule: string, turn?: number, ours?: number }} o `turn` in quarter turns; `ours`: 0 when the four on the left start at the left end */
    load(o) {
      // Each mode has its own starts on some maps.
      const goal = o.info.rules[o.rule];
      p = { turn: 0, ours: 0, ...o, goal, info: { ...o.info, base: goal.base } };
      mount(base, UNDER.map(([k, c]) => (o.shapes[k] ? h("path", { class: `pm-${c}`, d: o.shapes[k] }) : null)));
      mount(top, OVER.map(([k, c]) => (o.shapes[k] ? h("path", { class: `pm-${c}`, d: o.shapes[k] }) : null)));
      layout();
      goalNow();
      strokesNow();
    },
    turn(q, ours = p.ours) {
      Object.assign(p, { turn: q, ours });
      layout();
      goalNow();
    },
    /** Who has the objective, where the tower is, how many of each side wait for their return. @param {{ hold?: 0 | 1 | null, tower?: { side: 0 | 1, left: number } | null, down?: [number, number], like?: (k: number) => any }} v */
    now(v) {
      const same = state.hold === v.hold && (!v.down || (state.down?.[0] === v.down[0] && state.down?.[1] === v.down[1]));
      state = { ...state, ...v };
      if (!p) return;
      if (!same) goalNow();
      else towerNow();
    },
    /** The eight: those given are on the map, the others are not. @param {{ k: number, x: number, y: number, team: number, img?: string | null, name?: string, cls?: string | null, range?: number | null, look?: number | null, reach?: number, zone?: number | null }[]} list `look`: which way they look, in degrees; `reach`: how far that is drawn;
     * `zone`: they are somewhere around there, up to that far (1.9.8) */
    marks(list) {
      const here = new Set(list.map((o) => o.k));
      for (const [k, o] of ones) if (!here.has(k) && hold?.k !== k) {
        o.el.remove();
        ones.delete(k);
      }
      for (const o of list) {
        const had = ones.get(o.k), one = had && had.img === o.img ? had : (had?.el.remove(), add(o));
        if (hold?.k !== o.k || !hold.moved) Object.assign(one, { x: o.x, y: o.y });
        Object.assign(one, { range: o.range, team: o.team });
        one.el.setAttribute("class", ["pm-one", o.team ? "them" : "us", o.cls].filter(Boolean).join(" "));
        set(one);
      }
      mount(ranges, list.filter((o) => o.zone).map((o) => h("circle", { class: ["zone", o.team ? "them" : "us"], cx: view([o.x, o.y])[0].toFixed(1), cy: view([o.x, o.y])[1].toFixed(1), r: o.zone })), list.filter((o) => typeof o.look === "number").map((o) => {
        const [x, y] = view([o.x, o.y]), a = ((o.look + p.turn * 90) * Math.PI) / 180, r = o.reach ?? 40, end = (b) => `${(x + r * Math.cos(b)).toFixed(1)} ${(y + r * Math.sin(b)).toFixed(1)}`;
        return h("path", { class: ["pm-look", o.team ? "them" : "us"], d: `M${x.toFixed(1)} ${y.toFixed(1)}L${end(a - 0.42)}A${r} ${r} 0 0 1 ${end(a + 0.42)}Z` });
      }), list.filter((o) => o.range).map((o) => h("circle", { class: o.team ? "them" : "us", cx: view([o.x, o.y])[0], cy: view([o.x, o.y])[1], r: o.range })));
    },
    /** Those the map showed and nobody could name (1.9.8). @param {{ x: number, y: number, side: number, old?: boolean }[]} list */
    strangers(list) {
      if (!list.length && !some.childElementCount) return;
      mount(some, list.map((o) => h("circle", { class: [o.side ? "them" : "us", o.old ? "old" : null], r: 9, transform: `translate(${view([o.x, o.y]).map((v) => v.toFixed(1)).join(" ")}) scale(${(unit * big).toFixed(3)})` })));
    },
    /** Ways walked, under the marks; `fell`: a cross where somebody fell, `all`: a way of long ago. @param {{ team: number, d: number[][], fell?: boolean, all?: boolean }[]} list */
    trails(list) {
      ways = list;
      for (const e of ranges.parentNode.querySelectorAll(".pm-trail")) e.remove();
      for (const l of list) ranges.before(h("path", { class: ["pm-trail", l.team ? "them" : "us", l.fell ? "fell" : null, l.all ? "all" : null], d: l.fell ? cross(view(l.d[0]), 6 * unit) : way(l.d.map(view)) }));
    },
    strokes(list) {
      strokes = list ?? [];
      if (p) strokesNow();
    },
    /** @param {{ k: string, c: string } | null} v what the finger draws, or nothing */
    pen(v) {
      pen = v;
      el.classList.toggle("draws", !!v);
    },
    /** What is on the map, for the picture that is shared. */
    snapshot: () => ({ ...p, state, strokes, ways, ones: [...ones.values()].map(({ el: _, ...o }) => o) }),
    stop: () => watch?.disconnect(),
  };
}

const cross = ([x, y], r) => `M${x - r} ${y - r}l${2 * r} ${2 * r}m0 ${-2 * r}l${-2 * r} ${2 * r}`;
function star([x, y], r) {
  return `M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}Z`;
}

const picture = (src) => new Promise((ok) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = () => ok(null);
  i.src = src;
});
/**
 * The same on a canvas, in a rectangle of it, always with the map lying down.
 * @param {CanvasRenderingContext2D} g @param {ReturnType<ReturnType<typeof planView>["snapshot"]>} s @param {{ x: number, y: number, w: number, h: number }} r @param {HTMLElement} el whose colours are used
 */
export async function paintPlan(g, s, r, el) {
  const css = getComputedStyle(el), v = (n) => css.getPropertyValue(n).trim(), [bx, by, bw, bh] = s.info.box, turn = s.turn % 4 >= 2 ? 2 : 0, c = [bx + bw / 2, by + bh / 2], k = Math.min(r.w / bw, r.h / bh);
  const X = r.x + (r.w - bw * k) / 2, Y = r.y + (r.h - bh * k) / 2, to = (q) => {
    const [x, y] = turned(q, c, turn);
    return [X + (x - bx) * k, Y + (y - by) * k];
  };
  const team = (side) => v(side ? "--loss" : "--win"), at = (end) => (end === s.ours ? 0 : 1), goal = s.goal ?? {};
  g.save();
  g.translate(X + bw * k / 2, Y + bh * k / 2);
  g.rotate(turn * Math.PI / 2);
  g.scale(k, k);
  g.translate(-c[0], -c[1]);
  g.lineCap = g.lineJoin = "round";
  const draw = (d, { fill, stroke, w = 1, dash = [], a = 1 }) => {
    const path = new Path2D(d);
    g.globalAlpha = a;
    g.setLineDash(dash);
    if (fill) {
      g.fillStyle = fill;
      g.fill(path, "evenodd");
    }
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = w;
      g.stroke(path);
    }
    g.globalAlpha = 1;
  };
  const S = s.shapes;
  draw(S.f, { fill: "#2f2f37", stroke: "#4b4b55", w: 0.8 });
  if (S.w) draw(S.w, { fill: "#17566b" });
  if (S.p) draw(S.p, { stroke: "#787884", w: 0.5, dash: [1.6, 1.6] });
  if (S.g) draw(S.g, { stroke: "#62626d", w: 0.4 });
  if (S.s) draw(S.s, { fill: "#131316", stroke: "#5a5a66", w: 0.35 });
  if (S.e) draw(S.e, { stroke: "#8f8f9c", w: 0.45 });
  for (const z of goal.zones ?? []) draw(poly(z), { fill: s.state.hold === 0 || s.state.hold === 1 ? team(s.state.hold) : "#ffffff", a: 0.24 }), draw(poly(z), { stroke: s.state.hold === 0 || s.state.hold === 1 ? team(s.state.hold) : "#ffffff", w: 1.8 });
  (goal.path ?? []).forEach((w, i) => draw(way(w), { stroke: team(at(1 - i)), w: 4, a: 0.65 }));
  if (S.m) draw(S.m, { stroke: "#dcdce4", w: 0.95 });
  const ring = ([x, y], rr, o) => draw(`M${x - rr} ${y}a${rr} ${rr} 0 1 0 ${rr * 2} 0a${rr} ${rr} 0 1 0 ${-rr * 2} 0`, o);
  s.info.base.forEach((q, i) => ring(q, 13, { stroke: team(at(i)), w: 3 }));
  if (goal.gates) {
    draw(star(goal.start, 9), { fill: "#ffd84a" });
    for (const [, x, y] of goal.gates) ring([x, y], 7.5, { fill: "#131316", stroke: "#ffffff", w: 1.4 });
    goal.goals.forEach((q, i) => ring(q, 9, { stroke: team(at(1 - i)), w: 3 }));
  }
  goal.baskets?.forEach((q, i) => ring(q, 9, { fill: "#131316", stroke: team(at(i)), w: 3 }));
  for (const o of s.ones) if (o.range) ring([o.x, o.y], o.range, { fill: team(o.team), a: 0.12 }), ring([o.x, o.y], o.range, { stroke: team(o.team), w: 1.2, a: 0.8 });
  for (const l of s.ways) if (!l.fell) draw(way(l.d), { stroke: team(l.team), w: 2.4, dash: [1, 6], a: 0.85 });
  // What was drawn.
  g.setLineDash([]);
  g.translate(bx, by);
  paint(g, s.strokes, bw, bh, el);
  g.restore();
  const words = (q, text, size, color = "#fff") => {
    const [x, y] = to(q);
    g.font = `800 ${size}px Montserrat, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = color;
    g.fillText(String(text), x, y + size * 0.06);
  };
  const m = Math.max(20, r.w / 58), disc = (q, rr, fill, stroke, w) => {
    const [x, y] = to(q);
    g.beginPath();
    g.arc(x, y, rr, 0, 7);
    g.fillStyle = fill;
    g.fill();
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = w;
      g.stroke();
    }
  };
  for (const w of goal.path ?? []) goal.stops.forEach(([i], n) => (disc(w[i], m * 0.55, "#131316", "#fff", 2), words(w[i], n + 1, m * 0.62)));
  goal.gates?.forEach(([n, x, y]) => words([x, y], n, m * 0.42));
  const pics = await Promise.all(s.ones.map((o) => (o.img ? picture(o.img) : null)));
  s.ones.forEach((o, i) => {
    g.globalAlpha = /\bold\b|\bdown\b/.test(o.el?.getAttribute?.("class") ?? o.cls ?? "") ? 0.5 : 1;
    disc([o.x, o.y], m, "#0b0b0d", team(o.team), m * 0.2);
    const [x, y] = to([o.x, o.y]);
    if (pics[i]) g.drawImage(pics[i], x - m * 0.82, y - m * 0.82, m * 1.64, m * 1.64);
    else words([o.x, o.y], (o.k % 4) + 1, m);
    g.globalAlpha = 1;
  });
}

/** The line under every plan: who drew it, and under which terms. */
export const credit = () => h("p", { class: "pm-credit" }, t("plan.by", { name: AUTHOR, licence: LICENCE }));
/** What each kind of line means. */
export const legend = () => h("ul", { class: "pm-legend" }, ["solid", "water", "slope", "grate", "base"].map((k) => h("li", {}, h("i", { class: k }), t(`plan.l.${k}`))));
