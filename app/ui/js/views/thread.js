// The thread of a session (1.4): the ink of your wins minus losses over the evening, green above zero and orange
// below, each match a dot that opens it, the breaks and the rules along the way. The drawing stretches; the dots
// and the words are HTML over it, so they keep their size on a phone.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtTime } from "../format.js";
import { delta, L, medalMarks, xpDelta } from "./common.js";
import { counted, thread } from "../session_thread.js";

const W = 1000, H = 400;
let seq = 0;

/** A curve that is flat at every point, like ink levels moving from one match to the next. */
const curve = (pts) => pts.map(([x, y], i) => {
  if (!i) return `M${x.toFixed(1)} ${y.toFixed(1)}`;
  const [px, py] = pts[i - 1], mid = ((px + x) / 2).toFixed(1);
  return `C${mid} ${py.toFixed(1)} ${mid} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
}).join(" ");

const signed = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : "0");

/** The little card of a match, over the thread. */
function matchCard(m) {
  const dx = xpDelta(m);
  return [
    h("strong", {}, `${fmtTime(m.playedAt, L())} · ${m.stageName}`),
    h("span", { class: "num" }, [
      t(m.outcome === "win" ? "outcome.winLong" : m.outcome === "loss" ? "outcome.lossLong" : "outcome.excludedLong") + (m.knockout ? ` · ${t("outcome.ko")}` : ""),
      `${m.kills ?? "–"} / ${m.assists ?? "–"} / ${m.deaths ?? "–"}`,
      m.form == null ? null : `${t("form.label").toLowerCase()} ${m.form}`,
      dx == null ? null : delta(dx),
    ].filter(Boolean).join(" · "), " ", medalMarks(m.medals)),
  ];
}

export function threadCard(matches) {
  const th = thread(matches);
  if (th.points.length < 2) return null;
  const hi = Math.max(1, th.hi), lo = Math.min(-1, th.lo);
  // Room for the dots at both ends of the scale.
  const y = (v) => 0.11 + ((hi - v) / (hi - lo)) * 0.78;
  const step = hi - lo > 14 ? 5 : hi - lo > 5 ? 2 : 1;
  const ticks = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
  const id = `th${++seq}`, y0 = y(0) * H;
  const pts = [[th.points[0].x * W * 0.35, y0], ...th.points.map((p) => [p.x * W, y(p.balance) * H])];
  const last = pts[pts.length - 1];
  pts.push([Math.min(W, last[0] + (W - last[0]) * 0.7), last[1]]);
  const area = `${curve(pts)} L${pts[pts.length - 1][0].toFixed(1)} ${y0.toFixed(1)} L${pts[0][0].toFixed(1)} ${y0.toFixed(1)} Z`;
  const pc = (v) => `${(v * 100).toFixed(2)}%`;

  const tip = h("div", { class: "th-card", hidden: true });
  let shown = null;
  const show = (p, dot) => {
    if (shown === p) return;
    shown = p;
    mount(tip, matchCard(p.m));
    tip.hidden = false;
    tip.style.top = pc(y(p.balance));
    // The card stays inside the drawing: it leans to the side that has room.
    tip.style.left = pc(p.x);
    tip.style.setProperty("--lean", `${(-100 * Math.min(1, Math.max(0, p.x))).toFixed(0)}%`);
    tip.classList.toggle("below", y(p.balance) < 0.35);
    for (const el of dots) el.classList.toggle("on", el === dot);
  };
  const hide = () => {
    shown = null;
    tip.hidden = true;
    for (const el of dots) el.classList.remove("on");
  };
  const dots = th.points.map((p) => {
    const m = p.m, letter = t(`outcome.${m.outcome}`);
    const dot = h("a", {
      class: ["th-dot", m.outcome], href: `#/match/${encodeURIComponent(m.key)}`, style: { left: pc(p.x), top: pc(y(p.balance)) },
      "aria-label": `${fmtTime(m.playedAt, L())} · ${m.stageName} · ${t(`outcome.${m.outcome}Long`)} · ${signed(p.balance)}`,
      onPointerenter: (e) => e.pointerType === "mouse" && show(p, dot),
      onFocus: () => show(p, dot),
      // A finger has no hover: the first tap shows the match, the second opens it.
      onPointerdown: (e) => {
        dot.dataset.first = e.pointerType !== "mouse" && shown !== p ? "1" : "";
      },
      onClick: (e) => {
        if (dot.dataset.first !== "1") return;
        e.preventDefault();
        dot.dataset.first = "";
        show(p, dot);
      },
    }, letter);
    return dot;
  });

  const run = (r) => {
    const a = th.points[r.from], b = th.points[r.to], under = r.kind === "loss";
    // Beside the ink, never on it: a run of losses is named on its lower side, a run of wins above.
    const at = under ? Math.max(y(a.balance), y(b.balance)) : Math.min(y(a.balance), y(b.balance));
    return h("span", { class: ["th-run", r.kind], style: { left: pc((a.x + b.x) / 2), top: pc(under ? Math.min(at + 0.07, 0.97) : Math.max(at - 0.07, 0.03)) } },
      t(under ? "session.lossStreak" : "session.winStreak", { n: r.n }));
  };
  const every = Math.max(1, Math.ceil(th.points.length / 6));
  const plot = h("div", { class: ["th-plot", th.points.length > 34 ? "dense" : th.points.length > 14 ? "many" : null], onPointerleave: hide },
    h("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", "aria-hidden": "true" },
      h("defs", {},
        h("clipPath", { id: `${id}u` }, h("rect", { width: W, height: y0 })),
        h("clipPath", { id: `${id}d` }, h("rect", { y: y0, width: W, height: H - y0 }))),
      th.pauses.map((p) => h("rect", { class: "th-pause", x: p.x0 * W, width: (p.x1 - p.x0) * W, y: H * 0.02, height: H * 0.96, rx: 8 })),
      h("path", { class: "th-up", d: area, "clip-path": `url(#${id}u)` }),
      h("path", { class: "th-down", d: area, "clip-path": `url(#${id}d)` }),
      h("line", { class: "th-zero", x1: 0, x2: W, y1: y0, y2: y0 })),
    ticks.map((v) => h("span", { class: ["th-tick", "num", v === 0 ? "zero" : null], style: { top: pc(y(v)) } }, signed(v))),
    th.pauses.map((p) => h("span", { class: "th-pause-t", style: { left: pc((p.x0 + p.x1) / 2) } }, t("thread.pause"), h("br"), h("span", { class: "num" }, t("sessions.minutes", { n: p.min })))),
    th.runs.map(run), dots, tip);

  return h("section", { class: "card th" },
    h("div", { class: "between" }, h("h2", {}, t("thread.title")), h("span", { class: "dim small-note" }, t("thread.help"))),
    plot,
    h("div", { class: "th-axis" },
      th.segments.map((s) => h("span", { class: "th-seg", style: { left: pc(s.x0), width: pc(s.x1 - s.x0) }, title: `${t(`modes.${s.mode}`)} · ${t(`rules.${s.rule}`)}` }, h("span", {}, t(`rulesShort.${s.rule}`)))),
      th.points.map((p, i) => (i % every === 0 ? h("span", { class: "th-hour num", style: { left: pc(p.x) } }, fmtTime(p.m.playedAt, L())) : null))));
}

/** "Ce qui a compté": the one thing that weighed on the evening, said as one evening, not as a rule. */
export function countedLine(matches) {
  const c = counted(thread(matches));
  if (!c) return null;
  const rec = (r) => h("strong", { class: ["num", r.w > r.l ? "pos" : r.w < r.l ? "neg" : null] }, t("common.wins", { w: r.w, l: r.l }));
  return h("div", { class: "th-counted" },
    c.kind === "pause"
      ? [h("p", {}, `${t("thread.after", { n: c.min })} `, rec(c.after)), h("p", {}, `${t("thread.before")} `, rec(c.before))]
      : h("p", {}, `${t(`rules.${c.rule}`)} : `, rec(c), " ", t(c.w > c.l ? "thread.ruleUp" : "thread.ruleDown")),
    h("span", { class: "tag-pill" }, t("thread.one")));
}
