// Match X, the Season tab (1.4): the four rules as gauges that choose the rule, one point per set, what a set is
// worth, and the sets themselves with their matches. The drawing stretches; words and dots are HTML over it.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtTime } from "../format.js";
import { delta, L, num, pct, RANKED } from "./common.js";
import { gauge, niceTicks, setCurve } from "../xsets.js";

const day = (iso, style = "short") => new Date(iso).toLocaleDateString(L(), { day: "numeric", month: style });
const xpText = (v) => (Number.isInteger(v) ? num(v) : num(v, 1));

/** One gauge per rule: the ink climbs from where the season started to the goal (or the peak). A click picks it. */
export function ruleGauges({ rule, overview, goals, sets, current, onPick }) {
  return h("div", { class: "xg", role: "group", "aria-label": t("common.rule") }, RANKED.map((r) => {
    const o = current ? overview.rules.find((x) => x.rule === r) : null;
    const s = sets?.rules?.[r] ?? {};
    const goal = current ? goals.rules[r]?.goal ?? null : null;
    const now = o ? o.xp : s.now ?? null;
    const peak = o ? Math.max(o.peakSeason ?? 0, s.peak ?? 0) || null : s.peak ?? null;
    const g = gauge({ start: s.start ?? null, now, peak, goal });
    const d = o?.delta7d ?? null;
    return h("button", { type: "button", class: "xg-card", "aria-pressed": r === rule ? "true" : "false", "data-k": r, onClick: () => onPick(r) },
      h("span", { class: "xg-top" }, h("span", {}, t(`rules.${r}`)),
        d == null || !o ? null : h("strong", { class: ["num", d > 0 ? "pos" : d < 0 ? "neg" : "dim"], title: t("home.sevenDays") }, `${delta(d)}`)),
      h("strong", { class: "xg-now num" }, now == null ? "—" : num(now, 1)),
      h("span", { class: "xg-bar", "aria-hidden": "true" }, g ? h("i", { class: g.fill === 1 ? "full" : null, style: { width: `${g.fill * 100}%` } }) : null),
      h("span", { class: "xg-ends num" },
        g ? [h("span", {}, t("xs.start", { v: xpText(g.from) })), h("span", {}, g.reached ? t("xs.reached") : t(g.kind === "goal" ? "xs.goal" : "xs.peak", { v: xpText(g.to) }))]
          : o?.measuring ? h("span", {}, t("xp.measuring", { w: o.measuring.wins, l: o.measuring.losses, max: o.measuring.max }))
          : o?.lastSeasonXp != null ? h("span", {}, t("xp.lastSeason", { xp: num(o.lastSeasonXp, 1) }))
          : h("span", {}, t("mx.notPlayed").split(":")[0].trim())));
  }));
}

const W = 1000, H = 400;

/** The curve of a rule, one point per set; null under two sets (the match by match curve then takes over). */
export function setChart(list, goal) {
  const c = setCurve(list, goal);
  if (!c) return null;
  const x = (i) => 0.015 + (i / (c.values.length - 1)) * 0.97;
  const y = (v) => (c.hi - v) / (c.hi - c.lo);
  const pc = (v) => `${(v * 100).toFixed(2)}%`;
  const line = c.values.map((v, i) => `${i ? "L" : "M"}${(x(i) * W).toFixed(1)} ${(y(v) * H).toFixed(1)}`).join(" ");
  const tip = h("div", { class: "th-card", hidden: true });
  let shown = null;
  const dots = c.points.map((p, k) => {
    const s = p.set, at = { left: pc(x(p.i)), top: pc(y(s.after)) };
    const label = `${day(s.at)} · ${t(s.won ? "xs.won" : "xs.lost", { score: s.score })}`;
    const show = () => {
      shown = k;
      mount(tip, h("strong", {}, label), h("span", { class: "num" }, s.xp == null ? num(s.after, 1) : `${delta(s.xp)} → ${num(s.after, 1)}`),
        h("span", { class: "dim-on-light" }, [...new Set(s.matches.map((m) => m.stageName))].join(" · ")));
      tip.hidden = false;
      Object.assign(tip.style, at);
      tip.style.setProperty("--lean", `${(-100 * x(p.i)).toFixed(0)}%`);
      tip.classList.toggle("below", y(s.after) < 0.4);
      dots.forEach((el, i) => el.classList.toggle("on", i === k));
    };
    return h("button", { type: "button", class: ["th-dot", "small", s.won ? "win" : "loss"], style: at, "aria-label": `${label} · ${num(s.after, 1)}`,
      onPointerenter: (e) => e.pointerType === "mouse" && show(), onFocus: show, onClick: () => (shown === k && !tip.hidden ? null : show()) });
  });
  const hide = () => {
    tip.hidden = true;
    dots.forEach((el) => el.classList.remove("on"));
  };
  const every = Math.max(1, Math.ceil(c.points.length / 5));
  const top = c.points[c.peak];
  const won = c.points.filter((p) => p.set.won).length;
  return {
    count: t("xs.count", { n: c.points.length, w: won, l: c.points.length - won }),
    node: h("div", {},
      h("div", { class: ["th-plot", "xs-plot", c.points.length > 40 ? "dense" : null], onPointerleave: hide },
        h("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", "aria-hidden": "true" },
          niceTicks(c.lo, c.hi).map((v) => h("line", { class: "ax-line", x1: 0, x2: W, y1: y(v) * H, y2: y(v) * H, "vector-effect": "non-scaling-stroke" })),
          h("path", { class: "xs-area", d: `${line} L${x(c.values.length - 1) * W} ${H} L${x(0) * W} ${H} Z` }),
          c.goalShown ? h("line", { class: "xs-goal", x1: 0, x2: W, y1: y(goal) * H, y2: y(goal) * H }) : null,
          h("path", { class: "xs-line", d: line })),
        niceTicks(c.lo, c.hi).map((v) => h("span", { class: "th-tick num", style: { top: pc(y(v)) } }, num(v))),
        c.goalShown ? h("span", { class: "xs-goal-t", style: { top: pc(y(goal)) } }, t("xs.yourGoal")) : null,
        h("span", { class: "xs-peak", style: { left: pc(x(top.i)), top: pc(y(top.set.after)) } }, t("xs.peakWord")),
        dots, tip),
      h("div", { class: "th-axis dates" }, c.points.map((p, i) => (i % every === 0 ? h("span", { class: "th-hour num", style: { left: pc(x(p.i)) } }, day(p.set.at)) : null)))),
  };
}

/** What a set is worth: a bar per final score, right of the line when it brings X Power, left when it costs some. */
export function worthCard(s) {
  const max = Math.max(1, ...s.scores.map((x) => Math.abs(x.xp ?? 0))), total = s.won + s.lost;
  const starred = s.scores.some((x) => x.n && x.from === "all");
  return h("section", { class: "card xs-worth" },
    h("h2", {}, t("stakes.title")),
    // Before the first sets, bars without a length would say nothing.
    s.scores.every((x) => x.xp == null) ? null : h("div", { class: "xw", role: "list" }, s.scores.map((x) => {
      const v = x.xp, w = v == null ? 0 : (Math.abs(v) / max) * 100;
      return h("div", { class: "xw-row", role: "listitem", title: x.n ? t("xs.basis", { n: x.n }) : "" },
        h("strong", { class: "num" }, x.score),
        h("span", { class: "xw-half l" }, v != null && v < 0 ? [h("b", { class: "num" }, delta(v)), h("i", { style: { width: `${w}%` } })] : null),
        h("span", { class: "xw-half r" }, v != null && v >= 0 ? [h("i", { style: { width: `${w}%` } }), h("b", { class: "num" }, delta(v))] : v == null ? h("b", { class: "dim" }, "—") : null),
        h("span", { class: "xw-n dim num" }, x.n ? `${x.n}${x.from === "all" ? "*" : ""}` : ""));
    })),
    h("p", { class: "xw-read" }, s.breakEven == null
      ? h("span", { class: "muted" }, t("stakes.notEnough"))
      : [t("stakes.breakEven", { p: pct(s.breakEven) }), " ", h("strong", { class: s.won / total > s.breakEven ? "pos" : "neg" }, t("stakes.yours", { won: s.won, lost: s.lost, rate: pct(s.won / total) }))]),
    h("p", { class: "dim small-note" }, t("stakes.help", { week: s.week + 1 }), starred ? ` ${t("stakes.note")}` : ""));
}

const SHOWN = 6;

/** The sets, newest first: a coloured square per match that opens it, the maps, the X Power it moved. */
export function setsCard(list, { total, matchTable }) {
  const sets = [...list].reverse();
  const box = h("section", { class: "card" });
  // Matches kept before SPLATS stored their set (or none finished yet): straight to the matches.
  let all = false, matches = !sets.length;
  const pips = (s) => h("span", { class: "pips" }, s.matches.map((m) =>
    h("a", { class: ["pip", m.outcome], href: `#/match/${encodeURIComponent(m.key)}`, title: `${m.stageName}${m.knockout ? ` · ${t("outcome.ko")}` : ""}`,
      "aria-label": `${m.stageName} · ${t(`outcome.${m.outcome}Long`)}` }, t(`outcome.${m.outcome}`))));
  const draw = () => {
    const shown = all ? sets : sets.slice(0, SHOWN);
    mount(box,
      h("div", { class: "between" }, h("h2", {}, t(matches ? "history.count" : "xs.last", { n: total })),
        !sets.length ? null : h("button", { type: "button", class: "link-btn", "aria-expanded": matches ? "true" : "false", onClick: () => { matches = !matches; draw(); } }, t(matches ? "xs.backToSets" : "xs.seeMatches", { n: total }))),
      matches ? matchTable() : h("div", { class: "xsets" },
        h("div", { class: "xset head" }, ["xs.colSet", "xs.colMatches", "xs.colMaps", "xp.xp", "xs.colAfter"].map((k) => h("span", {}, t(k)))),
        shown.map((s) => h("div", { class: "xset" },
          h("strong", { title: fmtTime(s.start, L()) }, day(s.at)),
          pips(s),
          h("span", { class: "xset-maps muted" }, [...new Set(s.matches.map((m) => m.stageName))].join(" · ")),
          h("strong", { class: ["num", s.won == null || !s.xp ? "dim" : s.xp > 0 ? "pos" : "neg"] },
            // Only the latest set can still be going; an older one without a result lost its end (SplatNet keeps 50 matches).
            s.won == null ? h("span", { class: "tag-pill" }, t(s === sets[0] ? "xs.going" : "xs.cut")) : s.placement ? h("span", { class: "tag-pill" }, t("xs.placement")) : s.xp == null ? "—" : delta(s.xp)),
          h("span", { class: "num xset-after" }, s.after == null ? "—" : num(s.after, 1)))),
        sets.length > SHOWN ? h("button", { type: "button", class: "btn-small xs-more", onClick: () => { all = !all; draw(); } }, t(all ? "xs.less" : "xs.all", { n: sets.length })) : null));
  };
  draw();
  return box;
}
