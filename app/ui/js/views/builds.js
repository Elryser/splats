// Builds tab of the Analysis (1.3.20, ex-Lab): what your gear changes in your game, measured on your matches.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { chips, L, num, pct } from "./common.js";
import { img, initials, weaponIcon } from "../img.js";
import { BAND_COLORS, BAND_GREY, bandColors, bandPeriod, bandSegments, runXp } from "../buildband.js";

const el = (tag, attrs, ...kids) => {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs ?? {})) if (v != null) e.setAttribute(k, String(v));
  for (const k of kids.flat(Infinity)) if (k != null) e.append(k);
  return e;
};

/** The page's own state: view, the two picks, the curve's period, rule and highlighted build, opened builds. */
const st = { view: "builds", a: null, b: null, period: "season", rule: null, focus: null, open: new Set() };
const STAT_KEYS = ["specials", "deaths", "paint"];
const MIN_WR = 10;

const day = (iso) => new Date(iso).toLocaleDateString(L(), { day: "numeric", month: "short" });
const statVal = (s, v) => v == null ? "—" : s === "paint" ? num(v) : num(v, 2);
const signedPct = (d) => `${d > 0 ? "+" : d < 0 ? "−" : "±"}${num(Math.abs(d) * 100)} %`;
const tone = (v) => v === "better" ? "pos" : v === "worse" ? "neg" : "dim";

function abilityChip(a, { signed = false } = {}) {
  const val = signed ? `${a.ap > 0 ? "+" : "−"}${Math.abs(a.ap)}` : a.ap;
  return h("span", { class: `ab-ap${signed ? (a.ap > 0 ? " up" : " down") : ""}`, title: `${a.name} · ${val}` },
    h("span", { class: "ability main" }, img(a.img, a.name, initials(a.name))), h("span", { class: "num" }, val));
}
const abilityRow = (list, max = 6) => h("span", { class: "ability-row" }, list.slice(0, max).map((a) => abilityChip(a)),
  list.length > max ? h("span", { class: "dim ab-more" }, t("builds.more", { n: list.length - max })) : null);

/** The win % with its 95 % range on a 0–100 bar, and what can be said about it. */
function wrBar(wr, verdict) {
  if (wr.n < MIN_WR) return h("span", { class: "bd-tag warn" }, t("builds.wr.tooFew", { n: MIN_WR }));
  const lo = wr.ci.lo * 100, hi = wr.ci.hi * 100, r = wr.rate * 100;
  return h("div", { class: "bd-wr", title: `${t("common.wins", { w: wr.wins, l: wr.losses })} · ${t("common.ci", { lo: pct(wr.ci.lo), hi: pct(wr.ci.hi) })}` },
    h("span", { class: "bd-wr-top" }, h("strong", { class: "num" }, pct(wr.rate)), h("span", { class: `bd-tag ${verdict === "better" ? "good" : verdict === "worse" ? "bad" : ""}` }, t(`builds.wr.${verdict}`))),
    h("span", { class: "bd-bar", role: "img", "aria-label": t("common.ci", { lo: pct(wr.ci.lo), hi: pct(wr.ci.hi) }) },
      h("span", { class: "bd-mid" }), h("span", { class: "bd-range", style: { left: `${lo}%`, width: `${hi - lo}%` } }), h("span", { class: "bd-dot", style: { left: `${r}%` } })));
}

/** One stat per minute and how it compares with your average with the weapon. */
function statCell(s, c, n) {
  const sub = c.verdict === "few" ? t(n >= MIN_WR ? "builds.stat.noRef" : "builds.stat.few") : c.verdict === "same" ? t("builds.stat.same") : t("builds.stat.vs", { d: signedPct(c.delta ?? 0) });
  return h("td", { class: "bd-st", "data-label": t(`builds.stat.${s}`) }, h("span", { class: "bd-stat" }, h("strong", { class: `num ${tone(c.verdict)}` }, statVal(s, c.a)), h("small", { class: "dim" }, sub)));
}

function legendHelp() {
  return h("p", { class: "bd-help" },
    h("span", {}, h("b", { class: "pos" }, t("builds.help.greenW")), " ", t("builds.help.green")),
    h("span", {}, h("b", { class: "neg" }, t("builds.help.orangeW")), " ", t("builds.help.orange")),
    h("span", {}, h("b", {}, t("builds.help.barW")), " ", t("builds.help.bar")),
    h("span", {}, h("b", {}, t("builds.help.sureW")), " ", t("builds.help.sure")));
}

function trialCard(tr) {
  const kpi = (label, value, note, cls) => h("div", { class: "bd-kpi" }, h("span", { class: "dim" }, label), h("strong", { class: `num ${cls ?? ""}` }, value), h("small", { class: "dim" }, note));
  const statKpi = (s) => {
    const c = tr.stats[s];
    const early = tr.n < 5 || c.verdict === "few";
    return kpi(t(`builds.stat.${s}`), c.delta == null ? "—" : signedPct(c.delta), early ? t("builds.trial.early") : c.verdict === "same" ? t("builds.trial.confirm") : t("builds.trial.visible"),
      early || c.verdict === "same" ? "" : tone(c.verdict));
  };
  return h("section", { class: "card bd-trial" },
    h("div", { class: "bd-trial-grid" },
      h("div", {},
        h("h2", {}, t("builds.trial.title")),
        h("div", { class: "ability-row", style: { display: "flex", margin: "8px 0 4px" } }, tr.diff.slice(0, 4).map((a) => abilityChip(a, { signed: true }))),
        h("div", { class: "dim" }, t("builds.trial.vsUsual")),
        h("div", { class: "bd-prog", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": tr.target, "aria-valuenow": tr.n }, h("i", { style: { width: `${Math.min(100, (tr.n / tr.target) * 100)}%` } })),
        h("span", { class: "dim" }, t("builds.trial.progress", { n: tr.n, target: tr.target, date: day(tr.since) }))),
      ...STAT_KEYS.slice(0, 2).map(statKpi),
      kpi(t("builds.col.wr"), t("common.wins", { w: tr.wins, l: tr.losses }), tr.wrVerdict === "few" ? t("builds.trial.early") : t(`builds.wr.${tr.wrVerdict}`))));
}

function buildsTable(d, redraw) {
  const pick = (id, which) => {
    if (which === "a") st.a = st.a === id ? null : id;
    else st.b = st.b === id ? null : id;
    redraw();
  };
  const rows = [];
  for (const b of d.builds) {
    const open = st.open.has(b.id);
    rows.push(h("tr", { id: `build-${b.id}` },
      h("td", { class: "bd-pick", "data-label": "A" }, h("input", { type: "checkbox", checked: st.a === b.id, "aria-label": t("builds.pickA"), onChange: () => pick(b.id, "a") })),
      h("td", { class: "bd-pick", "data-label": "B" }, h("input", { type: "checkbox", checked: st.b === b.id, "aria-label": t("builds.pickB"), onChange: () => pick(b.id, "b") })),
      h("td", { class: "bd-ab" }, abilityRow(b.abilities), b.variants > 1 ? h("small", { class: "dim bd-variants" }, t("builds.variants", { n: b.variants })) : null),
      h("td", { class: "bd-n" }, h("span", { class: "num" }, t("common.matches", { n: b.n })), h("br"),
        h("button", { type: "button", class: "link-btn", "aria-expanded": String(open), onClick: () => { open ? st.open.delete(b.id) : st.open.add(b.id); redraw(); } },
          open ? t("builds.hideMatches") : t("builds.seeMatches"))),
      h("td", { class: "bd-wrc" }, wrBar(b.wr, b.wrVerdict)),
      ...STAT_KEYS.map((s) => b.n < MIN_WR ? h("td", { class: "dim bd-st", "data-label": t(`builds.stat.${s}`) }, "—") : statCell(s, b.stats[s], b.n))));
    if (open) {
      rows.push(h("tr", { class: "bd-matches" }, h("td", { colspan: 8, class: "bd-ab" },
        h("div", { class: "bd-match-list" }, b.recent.map((m) => h("a", { href: `#/match/${encodeURIComponent(m.key)}`, class: `bd-match ${m.outcome}` },
          h("span", { class: m.outcome === "win" ? "pos" : m.outcome === "loss" ? "neg" : "dim" }, t(`outcome.${m.outcome}Long`)),
          h("span", {}, t(`rules.${m.rule}`)), h("span", { class: "dim" }, day(m.playedAt))))),
        b.n > b.recent.length ? h("small", { class: "dim" }, t("builds.lastOnly", { n: b.recent.length })) : null)));
    }
  }
  return h("section", { class: "card" },
    h("h2", {}, t("builds.title")),
    h("p", { class: "muted set-help" }, t("builds.lead")),
    d.builds.length
      ? h("div", { class: "table-wrap" }, h("table", { class: "data bd-table" },
        h("thead", {}, h("tr", {}, ["A", "B", t("builds.col.build"), t("builds.col.matches"), t("builds.col.wr"), ...STAT_KEYS.map((s) => t(`builds.stat.${s}`))].map((c) => h("th", {}, c)))),
        h("tbody", {}, rows)))
      : h("p", { class: "muted" }, t("analysis.empty")),
    h("p", { class: "muted small-note" }, t("builds.mergedNote")));
}

function verdictLabel(v) {
  return h("span", { class: `bd-verdict ${tone(v)}` }, t(`builds.cmp.${v}`));
}

/** A against B (builds or weapons): what changes, each stat, the win %, by rule, and one sentence. */
function compareCard(d, kind) {
  const c = d.compare;
  const head = h("h2", {}, t("builds.cmp.title"));
  if (!c) return h("section", { class: "card" }, head, h("p", { class: "muted" }, t(kind === "weapons" ? "builds.weapons.pickTwo" : "builds.pickTwo")));
  const sure = STAT_KEYS.filter((s) => c.stats[s].verdict === "better" || c.stats[s].verdict === "worse");
  const sentence = [
    sure.length ? `${t("builds.cmp.withB")} ${sure.map((s) => `${t(`builds.stat.${s}`).toLowerCase()} ${signedPct(c.stats[s].delta ?? 0)}`).join(", ")}.` : t("builds.cmp.noStat"),
    " ", t(`builds.cmp.wr.${c.wr.verdict}`),
  ];
  const rules = c.byRule.filter((r) => r.a || r.b);
  return h("section", { class: "card" }, head,
    c.diff.length ? [h("p", { class: "muted set-help" }, t("builds.cmp.diff")), h("div", { class: "ability-row bd-diff" }, c.diff.slice(0, 6).map((a) => abilityChip(a, { signed: true })))] : null,
    h("div", { class: "table-wrap" }, h("table", { class: "data bd-cmp" },
      h("thead", {}, h("tr", {}, [t("builds.cmp.effect"), "A", "B", t("builds.cmp.verdict")].map((x) => h("th", {}, x)))),
      h("tbody", {},
        STAT_KEYS.map((s) => h("tr", {}, h("td", {}, t(`builds.stat.${s}`)), h("td", { class: "num" }, statVal(s, c.stats[s].b)), h("td", { class: "num" }, statVal(s, c.stats[s].a)),
          h("td", {}, c.stats[s].verdict === "better" || c.stats[s].verdict === "worse" ? h("span", { class: `bd-verdict ${tone(c.stats[s].verdict)}` }, t("builds.cmp.sureDelta", { d: signedPct(c.stats[s].delta ?? 0) })) : verdictLabel(c.stats[s].verdict)))),
        h("tr", {}, h("td", {}, t("builds.col.wr")), h("td", { class: "num" }, c.wr.a.n ? pct(c.wr.a.rate) : "—"), h("td", { class: "num" }, c.wr.b.n ? pct(c.wr.b.rate) : "—"), h("td", {}, verdictLabel(c.wr.verdict)))))),
    h("p", { class: "bd-sentence" }, sentence),
    rules.length ? h("div", { class: "bd-rules" }, rules.map((r) => h("div", {}, h("span", { class: "dim" }, t(`rules.${r.rule}`)),
      h("strong", { class: "num" }, `A ${r.a ? pct(r.a.rate) : "—"} · B ${r.b ? pct(r.b.rate) : "—"}`),
      r.verdict === "better" || r.verdict === "worse" ? h("small", { class: tone(r.verdict) }, t(`builds.cmp.rule.${r.verdict}`)) : null))) : null,
    h("p", { class: "muted small-note" }, t("builds.cmp.rulesNote", { n: MIN_WR })));
}

function othersCard(d) {
  const o = d.others;
  const head = h("h2", {}, t("builds.others.title", { weapon: d.weapon?.name ?? "" }));
  if (!o.groups.length) return h("section", { class: "card" }, head, h("p", { class: "muted" }, t("builds.others.none")));
  const vs = o.vs ? STAT_KEYS.filter((s) => o.vs[s].verdict === "better" || o.vs[s].verdict === "worse") : [];
  return h("section", { class: "card" }, head,
    h("p", { class: "muted set-help" }, t("builds.others.lead", { n: o.n })),
    h("div", { class: "table-wrap" }, h("table", { class: "data" },
      h("thead", {}, h("tr", {}, [t("builds.col.build"), t("builds.others.share"), t("builds.stat.specials"), t("builds.col.wr")].map((x) => h("th", {}, x)))),
      h("tbody", {}, o.groups.map((g) => h("tr", { class: g.id === o.mineId ? "bd-you" : "" },
        h("td", {}, abilityRow(g.abilities), g.id === o.mineId ? h("span", { class: "bd-you-tag" }, t("builds.others.you")) : null),
        h("td", { class: "num" }, pct(g.share)),
        h("td", { class: "num" }, statVal("specials", g.specials)),
        h("td", { class: "num" }, g.wr.n >= MIN_WR ? pct(g.wr.rate) : "—")))))),
    h("p", { class: "bd-sentence" }, vs.length
      ? [t("builds.others.vs"), " ", vs.map((s, i) => [i ? ", " : "", h("strong", { class: tone(o.vs[s].verdict) }, `${signedPct(o.vs[s].delta ?? 0)} ${t(`builds.statShort.${s}`)}`)])]
      : t("builds.others.same")),
    h("p", { class: "muted small-note" }, t("builds.others.note")));
}

function effectsCard(d) {
  const fmt = (e) => {
    const v = e.stat === "paint" ? num(e.perTen) : num(e.perTen, 2);
    return `${e.perTen > 0 ? "+" : "−"}${String(v).replace(/^[-−]/, "")} ${t(`builds.effects.unit.${e.stat}`)}`;
  };
  return h("section", { class: "card" },
    h("h2", {}, t("builds.effects.title")),
    h("p", { class: "muted set-help" }, t("builds.effects.lead", { n: d.n })),
    d.effects.length ? h("ul", { class: "bd-effects" }, d.effects.slice(0, 10).map((e) => h("li", {},
      h("span", { class: "icon-row" }, h("span", { class: "ability main" }, img(e.img, e.name, initials(e.name))), t("builds.effects.per", { name: e.name })),
      e.verdict === "effect" ? h("strong", { class: e.better ? "pos" : "neg" }, fmt(e)) : h("span", { class: "dim" }, t(`builds.effects.${e.verdict}`)))))
      : h("p", { class: "muted" }, t("analysis.empty")),
    h("p", { class: "muted small-note" }, t("builds.effects.note")));
}

/** The XP curve of one rule with the band of builds under it; hover a run for its build, click a build to isolate it. */
function curveCard(d, redraw) {
  const box = h("section", { class: "card bd-curve" });
  const c = d.curve;
  const head = h("div", { class: "between" },
    h("div", {}, h("h2", {}, t("builds.curve.title")),
      c.metric ? h("p", { class: "bd-metric" }, t(`builds.curve.metric.${c.metric}`)) : null,
      h("p", { class: "muted set-help" }, t("builds.curve.lead"))),
    h("div", { class: "filters bd-curve-filters" },
      c.rules.length > 1 ? chips(c.rules.map((r) => ({ id: r, label: t(`rules.${r}`) })), c.rule, (r) => { st.rule = r; redraw(); }, t("common.rule")) : null,
      chips(["season", "month", "last"].map((p) => ({ id: p, label: t(`builds.curve.period.${p}`) })), st.period, (p) => { st.period = p; redraw(); }, t("builds.curve.periodLabel"))));
  const points = bandPeriod(d.curve.points, st.period);
  if (!c.metric) return mount(box, head, h("p", { class: "muted" }, t("builds.curve.noMode"))), box;
  if (points.length < 2) return mount(box, head, h("p", { class: "muted" }, t("builds.curve.none"))), box;
  const fmtV = (v) => c.metric === "net" ? `${v > 0 ? "+" : ""}${num(v)}` : num(v, 1);
  const runs = bandSegments(points);
  // Colours and legend follow the band as drawn: a try melted into a run is not listed.
  const shown = runs.flatMap((r) => Array.from({ length: r.to - r.from }, () => ({ build: r.build })));
  const colors = bandColors(shown);
  const legendOf = new Map(d.legend.map((b) => [b.id, b]));
  const colorOf = (id) => colors.has(id) ? BAND_COLORS[colors.get(id)] : BAND_GREY;
  const narrow = matchMedia("(max-width: 720px)").matches;
  const W = narrow ? 400 : 900, H = narrow ? 200 : 220, pad = 14, bandY = H + 12;
  const xs = points.map((p) => p.xp);
  const lo = Math.min(...xs) - 5, hi = Math.max(...xs) + 5;
  const X = (i) => pad + (i / Math.max(1, points.length - 1)) * (W - 2 * pad);
  const Y = (v) => 8 + ((hi - v) / (hi - lo)) * (H - 16);
  const path = (from, to) => points.slice(from, to).map((p, k) => `${k ? "L" : "M"}${X(from + k).toFixed(1)},${Y(p.xp).toFixed(1)}`).join(" ");
  const focus = st.focus;
  // The card stays while the mouse goes from the band to it (its link can be clicked), and a click pins it.
  const tip = h("div", { class: "bd-tip", hidden: true });
  let hideTimer = null, pinned = null;
  const hideSoon = () => {
    clearTimeout(hideTimer);
    if (!pinned) hideTimer = setTimeout(() => (tip.hidden = true), 400);
  };
  const keep = () => clearTimeout(hideTimer);
  tip.addEventListener("mouseenter", keep);
  tip.addEventListener("mouseleave", hideSoon);
  tip.addEventListener("focusin", keep);
  tip.addEventListener("focusout", hideSoon);
  const showTip = (run, x) => {
    keep();
    const b = legendOf.get(run.build);
    const xp = runXp(points, run);
    mount(tip,
      h("div", { class: "dim" }, t("builds.curve.tipHead", { from: day(points[run.from].at), to: day(points[run.to - 1].at), n: run.to - run.from })),
      b ? abilityRow(b.abilities, 3) : h("span", { class: "dim" }, "—"),
      h("div", { class: "between" }, h("span", {}, t(`builds.curve.delta.${c.metric}`)), h("strong", { class: `num ${xp > 0 ? "pos" : xp < 0 ? "neg" : ""}` }, `${xp > 0 ? "+" : ""}${c.metric === "net" ? num(xp) : num(xp, 1)}`)),
      b ? h("a", { href: `#build-${b.id}`, class: "link-btn", onClick: (e) => { e.preventDefault(); document.getElementById(`build-${b.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); } }, t("builds.curve.see")) : null);
    tip.hidden = false;
    tip.style.left = `${Math.min(70, Math.max(0, (x / W) * 100 - 15))}%`;
  };
  const svg = el("svg", { viewBox: `0 0 ${W} ${bandY + 22}`, width: "100%", role: "img", "aria-label": t("builds.curve.title") },
    [hi - 5, lo + 5].map((v) => [el("line", { x1: pad, x2: W - pad, y1: Y(v), y2: Y(v), stroke: "var(--border)" }),
      el("text", { x: pad, y: Y(v) - 6, fill: "var(--muted)", "font-size": 14, "font-weight": 700 }, fmtV(c.metric === "net" ? Math.round(v) : v))]),
    el("path", { d: path(0, points.length), fill: "none", stroke: "var(--text)", "stroke-opacity": focus ? 0.3 : 1, "stroke-width": 2.5, "stroke-linejoin": "round" }),
    focus ? runs.filter((r) => r.build === focus).map((r) => el("path", { d: path(Math.max(0, r.from - 1), r.to), fill: "none", stroke: colorOf(focus), "stroke-width": 4.5, "stroke-linejoin": "round", "stroke-linecap": "round" })) : null,
    runs.map((r) => {
      const x0 = X(r.from) - (r.from ? (X(1) - X(0)) / 2 : 0), x1 = X(r.to - 1) + (r.to < points.length ? (X(1) - X(0)) / 2 : 0);
      const rect = el("rect", { x: x0 + 1, y: bandY, width: Math.max(2, x1 - x0 - 2), height: 14, rx: 4, fill: colorOf(r.build), opacity: !focus || r.build === focus ? 1 : 0.18, tabindex: 0, class: "bd-run" });
      rect.addEventListener("mouseenter", () => { if (!pinned || pinned === r) showTip(r, (x0 + x1) / 2); });
      rect.addEventListener("focus", () => showTip(r, (x0 + x1) / 2));
      rect.addEventListener("click", () => {
        pinned = pinned === r ? null : r;
        showTip(r, (x0 + x1) / 2);
        if (!pinned) hideSoon();
      });
      rect.addEventListener("keydown", (e) => { if (e.key === "Escape") { pinned = null; tip.hidden = true; } });
      rect.addEventListener("mouseleave", hideSoon);
      rect.addEventListener("blur", hideSoon);
      return rect;
    }));
  const greyIds = [...new Set(runs.map((r) => r.build))].filter((id) => id && !colors.has(id));
  const legend = h("div", { class: "bd-legend" },
    [...colors.keys()].map((id) => {
      const b = legendOf.get(id);
      return h("button", { type: "button", class: `bd-lg${focus === id ? " on" : ""}${focus && focus !== id ? " off" : ""}`, "aria-pressed": String(focus === id),
        style: { "--lg": colorOf(id) }, onClick: () => { st.focus = st.focus === id ? null : id; redraw(); } },
        h("i", {}), b ? abilityRow(b.abilities, 2) : "—");
    }),
    greyIds.length ? h("span", { class: "bd-lg static" }, h("i", { style: { background: BAND_GREY } }), t("builds.curve.others", { n: greyIds.length })) : null);
  mount(box, head, h("div", { class: "bd-curve-wrap" }, svg, tip), legend, h("p", { class: "muted small-note" }, t("builds.curve.note")));
  return box;
}

function weaponsView(d, redraw) {
  const pick = (id, which) => {
    if (which === "a") st.a = st.a === id ? null : id;
    else st.b = st.b === id ? null : id;
    redraw();
  };
  return [
    h("section", { class: "card" },
      h("h2", {}, t("builds.weapons.title")),
      h("p", { class: "muted set-help" }, t("builds.weapons.lead")),
      h("div", { class: "table-wrap" }, h("table", { class: "data bd-table" },
        h("thead", {}, h("tr", {}, ["A", "B", t("builds.weapons.col"), t("builds.col.matches"), t("builds.col.wr"), ...STAT_KEYS.map((s) => t(`builds.stat.${s}`))].map((c) => h("th", {}, c)))),
        h("tbody", {}, d.rows.map((w) => h("tr", {},
          h("td", { class: "bd-pick", "data-label": "A" }, h("input", { type: "checkbox", checked: st.a === w.id, "aria-label": t("builds.pickA"), onChange: () => pick(w.id, "a") })),
          h("td", { class: "bd-pick", "data-label": "B" }, h("input", { type: "checkbox", checked: st.b === w.id, "aria-label": t("builds.pickB"), onChange: () => pick(w.id, "b") })),
          h("td", { class: "bd-ab" }, h("span", { class: "icon-row" }, weaponIcon(w.img, w.name, 28), w.name)),
          h("td", { class: "bd-n num" }, t("common.matches", { n: w.n })),
          h("td", { class: "bd-wrc" }, wrBar(w.wr, w.wrVerdict)),
          ...STAT_KEYS.map((s) => w.n < MIN_WR ? h("td", { class: "dim bd-st", "data-label": t(`builds.stat.${s}`) }, "—") : statCell(s, w.stats[s], w.n)))))))),
    compareCard(d, "weapons"),
  ];
}

function tagsCard(tags, wrCell, verdictText) {
  return h("section", { class: "card" },
    h("h2", {}, t("analysis.tags")),
    h("p", { class: "muted set-help" }, t("analysis.tagsHelp")),
    tags.length
      ? h("div", { class: "table-wrap" }, h("table", { class: "data" },
        h("thead", {}, h("tr", {}, ["", t("analysis.withTag"), t("analysis.withoutTag"), ""].map((c) => h("th", {}, c)))),
        h("tbody", {}, tags.map((x) => h("tr", {},
          h("td", {}, h("strong", {}, x.tag)), h("td", {}, wrCell(x.with)), h("td", {}, wrCell(x.without)), h("td", { class: "muted" }, verdictText(x.verdict)))))))
      : h("p", { class: "muted" }, t("analysis.noTags")));
}

/** The weapon row: your 3 most played weapons, the page's weapon search, and "Weapon vs weapon". */
function weaponBar(ctx, d, redraw, search) {
  const top = d.weapons.slice(0, 3);
  const cur = st.view === "weapons" ? null : d.weapon?.id;
  const set = (id) => { st.view = "builds"; st.a = st.b = null; st.focus = null; st.rule = null; ctx.setWeapon(id); redraw(); };
  return h("div", { class: "bd-weapons" },
    h("div", { class: "chip-group", role: "group", "aria-label": t("builds.weapon") },
      top.map((w) => h("button", { type: "button", class: "btn-small bd-wbtn", "aria-pressed": String(cur === w.id), onClick: () => set(w.id) },
        weaponIcon(w.img, w.name, 22), w.name)),
      cur && !top.some((w) => w.id === cur) ? h("span", { class: "btn-small bd-wbtn", "aria-pressed": "true" }, weaponIcon(d.weapon.img, d.weapon.name, 22), d.weapon.name) : null),
    search,
    h("button", { type: "button", class: "btn-small bd-wbtn", "aria-pressed": String(st.view === "weapons"),
      onClick: () => { st.view = st.view === "weapons" ? "builds" : "weapons"; st.a = st.b = null; redraw(); } }, t("builds.weapons.toggle")));
}

export async function buildsTab(ctx, q, redraw, helpers, search) {
  const params = new URLSearchParams(q);
  if (st.view === "weapons") params.set("view", "weapons");
  if (st.a) params.set("a", st.a);
  if (st.b) params.set("b", st.b);
  if (st.rule) params.set("rule", st.rule);
  const d = await ctx.api.get(`/api/builds?${params}`);
  if (d.view === "weapons") return [weaponBar(ctx, d, redraw, search), legendHelp(), ...weaponsView(d, redraw), tagsCard(d.tags, helpers.wrCell, helpers.verdictText)];
  // A pick left over from another weapon is dropped.
  if (st.a && !d.builds.some((b) => b.id === st.a)) st.a = null;
  if (st.b && !d.builds.some((b) => b.id === st.b)) st.b = null;
  if (d.missing) {
    return [weaponBar(ctx, d, redraw, search),
      h("section", { class: "card" }, h("h2", {}, t("builds.title")), h("p", { class: "muted" }, t("builds.missing", { weapon: d.weapon.name })))];
  }
  return [
    weaponBar(ctx, d, redraw, search),
    legendHelp(),
    d.trial ? trialCard(d.trial) : null,
    buildsTable(d, redraw),
    h("div", { class: "bd-grid" }, compareCard(d, "builds"), othersCard(d)),
    h("div", { class: "bd-grid wide-right" }, effectsCard(d), curveCard(d, redraw)),
    tagsCard(d.tags, helpers.wrCell, helpers.verdictText),
  ];
}

/** Opens the Builds tab on one weapon (links from a match, a weapon sheet, the home page, a session). */
export function openBuilds(ctx, weaponId) {
  st.view = "builds";
  st.a = st.b = st.focus = st.rule = null;
  if (weaponId) ctx.setWeapon(weaponId);
  for (const m of document.querySelectorAll(".modal-back")) m.remove(); // from a weapon sheet or a player card
  document.body.classList.remove("modal-open");
  if (location.hash === "#/analysis/builds") window.dispatchEvent(new HashChangeEvent("hashchange"));
  else ctx.navigate("#/analysis/builds");
}

/** A link to the Builds tab on one weapon. */
export function buildsLink(ctx, weaponId, label) {
  return h("a", { href: "#/analysis/builds", class: "link-btn bd-link", onClick: (e) => { e.preventDefault(); openBuilds(ctx, weaponId); } }, label);
}

/** The trial in progress, in one line with its link (home session card, session page); null when none. */
export function trialLine(ctx, trial, key = "builds.trialHome") {
  if (!trial) return null;
  return h("p", { class: "bd-trial-line" },
    weaponIcon(trial.weaponImg, trial.weaponName, 22),
    h("span", {}, t(key, { weapon: trial.weaponName, n: trial.n, target: trial.target })),
    buildsLink(ctx, trial.weaponId, t("builds.curve.see")));
}
