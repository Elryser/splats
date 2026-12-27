// The Performance tab (1.4): one screen of tiles, each a question, its answer and a small picture. A click opens the
// full card it comes from (views/analysis.js), so nothing is lost. The answers come from perf_answers.js.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { modal, num, pct } from "./common.js";
import { decisiveAnswer, factorAnswer, koAnswer, koBins, lossAnswer, medalAnswer, patchAnswer, shareAnswer } from "../perf_answers.js";
import { cutOf, levelClass, rateClass, REL_MIN, relWordKey } from "../reliability.js";
import { fmtDuration } from "../format.js";
import { toneClass, vial } from "./vial.js";
import { needGauge } from "./states.js";

const cap = (s) => s.charAt(0).toLocaleUpperCase() + s.slice(1);
const LOSS = ["koFast", "koLate", "timeClose", "timeWide"];

/** A tile: what it answers, the answer, a picture, a line of context. `open` shows the full card. */
export function tile({ q, answer, view, foot, open, wide = false }) {
  return h("button", { type: "button", class: ["pt", "wave-on", wide ? "wide" : null], "aria-haspopup": "dialog", onClick: () => modal(open, { class: "modal-wide", label: q }) },
    h("span", { class: "pt-q" }, q, h("span", { class: "pt-go", "aria-hidden": "true" }, "›")),
    h("strong", { class: "pt-a" }, answer),
    h("span", { class: "pt-v" }, view),
    foot ? h("span", { class: "pt-f num" }, foot) : null);
}

/** Four small vials with their figure and their name. */
const vials = (list) => h("span", { class: "pt-vials", style: { "--n": list.length } }, list.map((x) =>
  h("span", { class: "map-vial" }, h("span", { class: "vial-box" }, vial({ w: 60, h: 62, rate: x.rate, ref: x.ref, cls: x.cls, rc: 11 })),
    h("strong", { class: ["num", x.few ? "few" : x.tone] }, x.rate == null ? "—" : pct(x.rate)), h("span", { class: "mv-rule" }, x.label))));

function trendTile(d, open) {
  const W = 1000, H = 200, last = d.points[d.points.length - 1];
  if (!last) {
    const have = d.window - d.need;
    return tile({ q: t("trend.title"), answer: t("state.more", { n: d.need }), view: needGauge(have, d.window), foot: t("trend.window", { n: d.window }), open });
  }
  const rates = d.points.map((p) => p.rate).concat(d.season ? [d.season.rate] : []);
  const lo = Math.max(0, Math.min(...rates) - 0.05), hi = Math.min(1, Math.max(...rates) + 0.05);
  const x = (i) => (i / Math.max(1, d.points.length - 1)) * W, y = (r) => ((hi - r) / (hi - lo)) * H;
  const wr = { n: d.window, rate: last.rate, ci: { lo: last.lo, hi: last.hi } }, ref = d.season?.rate ?? null;
  return tile({
    q: t("trend.title"),
    answer: [`${cap(t(relWordKey(wr, ref)))} : `, h("span", { class: ["num", levelClass(wr)] }, pct(last.rate))],
    view: h("span", { class: "pt-spark" },
      h("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", "aria-hidden": "true" },
        ref == null ? null : h("line", { class: "vial-ref", x1: 0, x2: W, y1: y(ref), y2: y(ref) }),
        h("path", { class: "pt-line", d: d.points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.rate).toFixed(1)}`).join(" ") })),
      h("i", { class: "pt-end", style: { top: `${(y(last.rate) / H) * 100}%` } })),
    foot: [t("trend.now", { w: d.window }).replace(/\s*[:：]\s*$/, ""), ref == null ? null : `${t("trend.season")} ${pct(ref)}`].filter(Boolean).join(" · "),
    open,
  });
}

function shareTile(p, open) {
  const max = Math.max(0.5, p.share.kills, p.share.deaths, p.share.paint);
  const row = (stat, good) => {
    const v = p.share[stat], gap = v - 0.25;
    const cls = Math.abs(gap) < 0.015 || good == null ? null : (gap > 0) === good ? "win" : "loss";
    return h("span", { class: "pt-bar" }, h("span", {}, t(`analysis.${stat}`)),
      h("span", { class: "pt-track" }, h("i", { class: cls, style: { width: `${(v / max) * 100}%` } }), h("b", { style: { left: `${(0.25 / max) * 100}%` } })),
      h("strong", { class: "num" }, pct(v)));
  };
  return tile({
    q: t("analysis.share"), answer: cap(shareAnswer(p.share).map((k) => t(`perf.share.${k}`)).join(t("perf.and"))),
    view: h("span", { class: "pt-bars" }, row("kills", true), row("deaths", false), row("paint", null)), foot: t("perf.shareFoot"), open,
  });
}

function minuteTile(p, open) {
  return tile({
    q: t("analysis.perMin"), answer: t("perf.minute", { k: num(p.perMin.kills, 2), d: num(p.perMin.deaths, 2) }),
    view: h("span", { class: "pt-figs" }, ["kills", "assists", "deaths", "specials", "paint"].map((s) =>
      h("span", {}, h("strong", { class: "num" }, num(p.perMin[s], s === "paint" ? 0 : 2)), h("span", {}, t(`analysis.${s}`))))),
    foot: t("analysis.perMinHelp", { n: p.n }), open,
  });
}

function factorTile(f, open) {
  const a = factorAnswer(f);
  if (a.kind === "need") return tile({ q: t("analysis.factors"), answer: t("state.more", { n: Math.max(1, a.need - a.have) }), view: needGauge(a.have, a.need), foot: t("analysis.factorsLocked", { n: a.have }), open });
  const m = Math.max(0.5, ...f.factors.flatMap((x) => [Math.abs(x.lo), Math.abs(x.hi)])), at = (v) => `${((v + m) / (2 * m)) * 100}%`;
  return tile({
    q: t("analysis.factors"),
    answer: a.kind === "none" ? t("perf.factorNone") : t("perf.factorClear", { what: `${t(`analysis.${a.stat}`)} ${a.up ? "↑" : "↓"}` }),
    view: h("span", { class: "pt-forest" }, f.factors.slice(0, 5).map((x) => {
      const cls = x.lo > 0 ? "win" : x.hi < 0 ? "loss" : null;
      return h("span", { class: "pt-bar" }, h("span", {}, t(`analysis.${x.stat}`)),
        h("span", { class: "pt-axis" }, h("b", {}), h("i", { class: cls, style: { left: at(x.lo), width: `${((x.hi - x.lo) / (2 * m)) * 100}%` } }), h("u", { class: cls, style: { left: at(x.coef) } })));
    })),
    foot: t("perf.factorFoot"), open,
  });
}

function decisiveTile(a, open) {
  const ref = a.kinds.other.rate, cut = cutOf(["matchPoint", "elimination", "final"].map((k) => a.kinds[k]), ref);
  return tile({
    q: t("decisive.title"), answer: a.word === "need" ? t("rel.fewShort").replace(/^./, (c) => c.toLocaleUpperCase()) : t(`perf.pressure.${a.word}`),
    view: vials(["matchPoint", "elimination", "final", "other"].map((k) => {
      const wr = a.kinds[k], base = k === "other" ? null : ref;
      return { rate: wr.n ? wr.rate : null, ref: wr.n ? base : null, cls: toneClass(wr, base ?? wr.rate, cut), few: wr.n < REL_MIN, tone: levelClass(wr), label: t(`decisive.${k}`) };
    })),
    foot: a.setsWon + a.setsLost ? `${t("decisive.sets")} · ${t("decisive.record", { w: a.setsWon, l: a.setsLost })}` : null, open,
  });
}

function lossTile(p, open) {
  const a = lossAnswer(p), c = p.total;
  return tile({
    q: t("loss.title"), answer: a === "need" ? t("perf.lossFew") : t(`perf.loss.${a}`),
    view: h("span", { class: "pt-loss" },
      h("span", { class: "loss-bar" }, LOSS.map((k) => (c[k] ? h("span", { class: `loss-${k}`, style: { flexGrow: String(c[k]) } }, String(c[k])) : null))),
      h("span", { class: "pt-legend" }, LOSS.map((k) => (c[k] ? h("span", {}, h("i", { class: `loss-${k}` }), t(`loss.${k}`)) : null)))),
    foot: `${t("perf.losses", { n: c.n })} · ${t("perf.koFast", { min: 3 })}`, open,
  });
}

/** Every knockout taken, stacked at its moment, and the losses on time apart: also the tile's full card, larger. */
function koPlot(p) {
  const bins = koBins(p.koAt), max = Math.max(4, ...bins.map((b) => b.n)), shown = (n) => Math.min(n, 60);
  return h("span", { class: "ko" },
    h("span", { class: "ko-bins" }, bins.map((b, i) =>
      h("span", { class: "ko-bin", title: b.n ? `${fmtDuration(b.from)} : ${t("perf.kos", { n: b.n })}` : null },
        h("span", { class: "ko-stack", style: { "--max": max } }, Array.from({ length: shown(b.n) }, () => h("i", { class: b.from < 180 ? "early" : "late" }))),
        h("span", { class: "ko-t num" }, i % 2 === 0 ? fmtDuration(b.from) : "")))),
    h("span", { class: "ko-time" }, h("strong", { class: "num" }, p.onTime), h("span", {}, t("perf.onTime"))));
}

function koTile(p) {
  const a = koAnswer(p.koAt);
  const answer = a.kind === "need" ? t(p.koAt.length ? "perf.koFew" : "perf.koNone") : a.kind === "spread" ? t("perf.koSpread") : t("perf.koBetween", { a: a.a, b: a.b });
  return tile({
    q: t("perf.koTitle"), answer, view: koPlot(p), foot: t("perf.koFoot"),
    open: () => h("section", { class: "card ko-card" }, h("h2", {}, t("perf.koTitle")), h("p", { class: "loss-headline" }, answer),
      koPlot(p), h("p", { class: "muted set-help" }, t("perf.koHelp")),
      a.kind === "between" ? h("p", { class: "muted small-note num" }, t("perf.koOf", { n: a.n, of: a.of })) : null),
  });
}

/** "Me or them?" (1.9.4): kills and assists for one death, won and lost, me and an average teammate. */
function mateSlope(m) {
  const all = [m.me.win, m.me.loss, m.them.win, m.them.loss], lo = Math.min(...all), hi = Math.max(...all, lo + 0.3), y = (v) => 14 + ((hi - v) / (hi - lo)) * 62;
  // Two figures closer than a line of text are pushed apart, the higher one up.
  const pair = (a, b) => (Math.abs(y(a) - y(b)) >= 17 ? [0, 0] : a >= b ? [-(17 - Math.abs(y(a) - y(b))) / 2, (17 - Math.abs(y(a) - y(b))) / 2] : [(17 - Math.abs(y(a) - y(b))) / 2, -(17 - Math.abs(y(a) - y(b))) / 2]);
  const w = pair(m.me.win, m.them.win), l = pair(m.me.loss, m.them.loss), line = (v, k, i) => [
    h("path", { class: k, d: `M96 ${y(v.win)}L244 ${y(v.loss)}` }), h("circle", { class: k, cx: 96, cy: y(v.win), r: 6 }), h("circle", { class: k, cx: 244, cy: y(v.loss), r: 6 }),
    h("text", { x: 82, y: y(v.win) + 6 + w[i], "text-anchor": "end" }, num(v.win, 1)), h("text", { x: 258, y: y(v.loss) + 6 + l[i] }, num(v.loss, 1))];
  return h("span", { class: "mt" },
    h("svg", { viewBox: "0 0 340 110", role: "img", "aria-label": `${t("mate.you")} ${num(m.me.win, 1)}, ${num(m.me.loss, 1)} ; ${t("mate.ally")} ${num(m.them.win, 1)}, ${num(m.them.loss, 1)}` },
      line(m.them, "them", 1), line(m.me, "me", 0), h("text", { class: "l", x: 96, y: 106, "text-anchor": "middle" }, t("mate.won")), h("text", { class: "l", x: 244, y: 106, "text-anchor": "middle" }, t("mate.lost"))),
    h("span", { class: "pt-legend" }, h("span", {}, h("i", { class: "mt-me" }), t("mate.you")), h("span", {}, h("i", { class: "mt-them" }), t("mate.ally"))));
}

function mateTile(m) {
  const c = m.change;
  return tile({
    q: t("mate.title"), answer: t(`mate.${m.verdict}`), view: mateSlope(m), foot: t("mate.foot", { n: m.n }),
    open: () => h("section", { class: "card mt-card" }, h("h2", {}, t("mate.title")), h("p", { class: "loss-headline" }, t(`mate.${m.verdict}`)), mateSlope(m),
      h("p", { class: "mt-say" }, c ? t(`mate.change.${c.what}`, { a: num(c.me, 1), b: num(c.them, 1) }) : t("mate.nothing")),
      h("p", { class: "muted set-help" }, t("mate.help", { w: m.wins, l: m.losses })), h("a", { class: "btn-small", href: "#/analysis/review" }, t("mate.review"))),
  });
}

function medalTile(m, open) {
  const a = medalAnswer(m.objective);
  return tile({
    q: t("medals.objectiveMany"), answer: a ? t("perf.medalBest", { rule: t(`rules.${a.rule}`) }) : t("perf.medalFew"),
    view: vials(m.objective.map((o) => ({ rate: o.matches ? o.with / o.matches : null, ref: null, cls: o.matches < REL_MIN ? ["ink-tone", "few"] : ["ink-plain"], few: o.matches < REL_MIN, label: t(`rulesShort.${o.rule}`) }))),
    foot: t("perf.medalFoot"), open,
  });
}

function patchTile(patches, avg, open) {
  const a = patchAnswer(patches, avg), list = patches.filter((p) => p.version).slice(-4);
  return tile({
    q: t("analysis.byPatch"), answer: a.kind === "none" ? t("perf.patchNone") : t(a.kind === "best" ? "perf.patchBest" : "perf.patchWorst", { v: a.version }),
    view: h("span", { class: "pt-bars" }, list.map((p) => {
      return h("span", { class: "pt-bar" }, h("span", { class: "num" }, p.version),
        h("span", { class: "pt-track" }, h("i", { class: p.wr.n < REL_MIN ? null : rateClass(p.wr.rate), style: { width: `${(p.wr.rate ?? 0) * 100}%` } }), avg == null ? null : h("b", { style: { left: `${avg * 100}%` } })),
        h("strong", { class: "num" }, p.wr.n ? pct(p.wr.rate) : "—"), h("span", { class: "dim num" }, t("common.n", { n: p.wr.n })));
    })),
    foot: avg == null ? null : t("perf.patchFoot", { rate: pct(avg) }), open,
  });
}

/**
 * The tiles that have something to say under the filters: no loss profile in Turf War, no trend over mixed modes.
 * @param {Node | null} extra the marks in time, next to the trend (views/marks.js)
 * @param {object} cards the full cards of views/analysis.js, by name: each a function that draws one
 */
export function perfTiles(a, trend, cards, extra = null) {
  const p = a.performance, decisive = decisiveAnswer(a.decisive);
  return h("div", { class: "pt-grid" },
    trend ? trendTile(trend, cards.trend) : null,
    extra,
    p.n ? shareTile(p, cards.share) : null,
    p.n ? minuteTile(p, cards.minute) : null,
    factorTile(a.factors, cards.factors),
    decisive ? decisiveTile(decisive, cards.decisive) : null,
    a.lossProfile?.total.n ? lossTile(a.lossProfile, cards.loss) : null,
    a.lossProfile?.total.n ? koTile(a.lossProfile) : null,
    a.meOrThem ? mateTile(a.meOrThem) : null,
    a.medals?.objective.some((o) => o.matches) ? medalTile(a.medals, cards.medals) : null,
    a.patches.some((x) => x.version) ? patchTile(a.patches, a.matchups.overall?.rate ?? null, cards.patches) : null);
}
