// Advanced analysis: performance (per minute, team share, win factors, patches), matchups and comps, build lab.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { chips, crownChip, crownIcon, L, medalIcon, num, PAGE_SIZES, pager, pageSize, pct } from "./common.js";
import { fmtDateTime, splitColumns } from "../format.js";
import { weaponPicker, weaponQuery } from "./weaponpicker.js";
import { patchPicker, patchQuery, seasonPicker, seasonQuery } from "./seasonpicker.js";
import { img, initials, weaponIcon } from "../img.js";

const MIN_N = 10;
let tab = "perf";
let group = "x";
let pickA = null, pickB = null;

const STATS = ["kills", "assists", "deaths", "specials", "paint"];
const wrText = (wr) => wr.n ? `${pct(wr.rate)} · ${t("common.n", { n: wr.n })}` : "—";
const low = (wr) => wr.n < MIN_N;

function wrCell(wr) {
  const tip = wr.n ? `${t("common.wins", { w: wr.wins, l: wr.losses })} · ${t("common.ci", { lo: pct(wr.ci.lo), hi: pct(wr.ci.hi) })}` : "";
  return h("span", { class: `wr-cell num${wr.n && low(wr) ? " low" : ""}`, title: tip },
    h("strong", { class: wr.rate == null ? "" : wr.rate >= 0.5 ? "pos" : "neg" }, wr.n ? pct(wr.rate) : "—"),
    h("span", { class: "dim" }, wr.n ? (low(wr) ? `${t("common.n", { n: wr.n })} · ${t("common.lowSample")}` : t("common.n", { n: wr.n })) : ""));
}

const stat = (label, value, sub) =>
  h("div", { class: "stat" }, h("span", { class: "stat-label" }, label), h("span", { class: "stat-value num" }, value ?? "—"), sub ? h("span", { class: "dim", style: { fontSize: "12px" } }, sub) : null);

function shareBar(label, v) {
  const w = Math.max(0, Math.min(1, v ?? 0));
  return h("div", { class: "share-row" },
    h("span", { class: "share-label" }, label),
    h("div", { class: "share-track", role: "img", "aria-label": `${label} : ${pct(v)}` },
      h("div", { class: "share-fill", style: { width: `${w * 100}%` } }),
      h("div", { class: "share-mark", style: { left: "25%" } })),
    h("strong", { class: "num" }, pct(v)));
}

/** Forest plot: one row per stat, the coefficient and its bootstrap interval around zero. */
function factorsPlot(f) {
  const W = 640, row = 34, left = 120, right = 90, H = f.factors.length * row + 26;
  const m = Math.max(0.5, ...f.factors.flatMap((x) => [Math.abs(x.lo), Math.abs(x.hi)]));
  const x = (v) => left + ((v + m) / (2 * m)) * (W - left - right);
  const svgNS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs, text) => {
    const n = document.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    if (text != null) n.textContent = text;
    return n;
  };
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "factors", role: "img", "aria-label": t("analysis.factors") });
  svg.append(el("line", { x1: x(0), x2: x(0), y1: 4, y2: H - 20, stroke: "var(--border-strong)", "stroke-width": 2 }));
  svg.append(el("text", { x: x(-m), y: H - 4, fill: "var(--dim)", "font-size": 11 }, "−"));
  svg.append(el("text", { x: x(m) - 8, y: H - 4, fill: "var(--dim)", "font-size": 11 }, "+"));
  f.factors.forEach((fa, i) => {
    const y = 18 + i * row;
    const clear = fa.lo > 0 || fa.hi < 0;
    const col = !clear ? "var(--dim)" : fa.coef > 0 ? "var(--win)" : "var(--loss)";
    svg.append(el("text", { x: 0, y: y + 4, fill: "var(--text)", "font-size": 13, "font-weight": 700 }, t(`analysis.${fa.stat}`)));
    svg.append(el("line", { x1: x(fa.lo), x2: x(fa.hi), y1: y, y2: y, stroke: col, "stroke-width": 6, "stroke-linecap": "round", opacity: 0.55 }));
    svg.append(el("circle", { cx: x(fa.coef), cy: y, r: 7, fill: col }));
    svg.append(el("text", { x: W - right + 12, y: y + 4, fill: col, "font-size": 12, "font-weight": 800 }, clear ? t("analysis.clear") : t("analysis.unclear")));
  });
  return svg;
}

function perfTab(a, settings) {
  const p = a.performance;
  if (!p.n) return h("section", { class: "card" }, h("p", { class: "muted" }, t("analysis.empty")));
  const fmtDate = (iso) => new Date(iso).toLocaleDateString(L(), { day: "numeric", month: "long", year: "numeric" });
  const first = settings.patches[0]?.version;
  return [
    h("div", { class: "grid-2" },
      h("section", { class: "card" },
        h("h2", {}, t("analysis.perMin")),
        h("p", { class: "muted set-help" }, t("analysis.perMinHelp", { n: p.n })),
        h("div", { class: "stat-grid" }, STATS.map((s) => stat(t(`analysis.${s}`), num(p.perMin[s], s === "paint" ? 0 : 2), t("analysis.perMinUnit"))))),
      h("section", { class: "card" },
        h("h2", {}, t("analysis.share")),
        h("p", { class: "muted set-help" }, t("analysis.shareHelp")),
        ["kills", "deaths", "paint"].map((s) => shareBar(t(`analysis.${s}`), p.share[s])))),
    h("section", { class: "card" },
      h("h2", {}, t("analysis.factors")),
      h("p", { class: "muted set-help" }, t("analysis.factorsHelp")),
      a.factors.enough
        ? [factorsPlot(a.factors), h("p", { class: "dim", style: { fontSize: "12px", margin: 0 } }, t("analysis.factorsN", { n: a.factors.n }))]
        : h("p", { class: "muted" }, t("analysis.factorsLocked", { n: a.factors.n }))),
    decisiveCard(a.decisive),
    lossCard(a.lossProfile),
    medalsCard(a.medals),
    h("section", { class: "card" },
      h("h2", {}, t("analysis.byPatch")),
      h("p", { class: "muted set-help" }, t("analysis.byPatchHelp")),
      a.patches.length
        ? h("ul", { class: "rank-list" }, a.patches.map((b) =>
          h("li", {},
            h("span", { class: "grow-text" }, b.version ? t("analysis.patchSince", { v: b.version, d: fmtDate(b.from) }) : t("analysis.beforeFirst", { v: first })),
            wrCell(b.wr))))
        : h("p", { class: "muted" }, t("analysis.empty"))),
  ];
}

/** Sort of each matchup card: worst and best among the weapons met often enough, or most met first. */
const matchSort = { enemies: "worst", allies: "best" };
const matchPage = { enemies: 0, allies: 0 };

function sortedWeapons(list, sort) {
  if (sort === "most") return list; // the server sends them most met first
  const solid = list.filter((e) => e.n >= MIN_N && e.wr.rate != null);
  const by = sort === "worst" ? (x, y) => x.wr.rate - y.wr.rate : (x, y) => y.wr.rate - x.wr.rate;
  return solid.sort((x, y) => by(x, y) || y.n - x.n);
}

/** One weapon: its win %, green above your overall win % and orange below, and how many matches. */
function matchupRow(e, overall) {
  const r = e.wr.rate;
  const tip = `${t("common.wins", { w: e.wr.wins, l: e.wr.losses })} · ${t("common.ci", { lo: pct(e.wr.ci.lo), hi: pct(e.wr.ci.hi) })}`;
  return h("li", { title: tip },
    weaponIcon(e.weaponImg, e.weaponName, 30),
    h("span", { class: "grow-text" }, e.weaponName),
    h("span", { class: ["mu-cell", "num", e.n < MIN_N ? "low" : null] },
      h("strong", { class: r == null || overall == null ? "" : r >= overall ? "pos" : "neg" }, pct(r)),
      h("span", { class: "dim" }, t("common.matches", { n: e.n }))));
}

/** "Against these weapons" or "With these weapons": sorted, paged, with what the numbers mean. */
function matchupCard(side, m) {
  const box = h("section", { class: "card" });
  const overall = m.overall?.rate ?? null;
  const draw = () => {
    const sort = matchSort[side];
    const items = sortedWeapons(m[side], sort);
    const size = pageSize("matchups");
    if (matchPage[side] * size >= items.length) matchPage[side] = 0;
    const shown = items.slice(matchPage[side] * size, (matchPage[side] + 1) * size);
    mount(box,
      h("div", { class: "between mu-head" }, h("h2", {}, t(`analysis.${side}`)),
        chips([{ id: "worst", label: t("analysis.sortWorst") }, { id: "best", label: t("analysis.sortBest") }, { id: "most", label: t("analysis.sortMost") }],
          sort, (x) => { matchSort[side] = x; matchPage[side] = 0; draw(); }, t("analysis.sortBy"))),
      h("p", { class: "muted set-help" }, t(`analysis.${side}Help`, { rate: pct(overall) }),
        sort === "most" ? "" : ` ${t("analysis.minNote", { n: MIN_N })}`),
      shown.length
        ? h("ul", { class: "weapon-list mu-list" }, shown.map((e) => matchupRow(e, overall)))
        : h("p", { class: "muted" }, t("analysis.noneYet")),
      items.length > PAGE_SIZES[0]
        ? pager({ list: "matchups", page: matchPage[side], size, total: items.length,
          onPage: (p) => { matchPage[side] = p; draw(); }, onSize: () => { matchPage[side] = 0; draw(); } })
        : null);
  };
  draw();
  return box;
}

/** A composition bucket: its win % when it has enough matches, otherwise a dash and how many it has (never a
 *  verdict; the card's help says where the line is). */
function compCell(b) {
  return b.enough ? wrCell(b.wr)
    : h("span", { class: "wr-cell num few", title: `${t("comp.few", { n: b.wr.n })} · ${t("comp.fewHelp")}` },
      h("strong", {}, "—"), h("span", { class: "dim" }, t("common.n", { n: b.wr.n })));
}

/** The specials: you and the other side, one table per column (1.3.16: two columns, not one long table). */
function specialsTable(list) {
  return h("div", { class: "table-wrap" }, h("table", { class: "data num" },
    h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", {}, t("comp.you")), h("th", {}, t("comp.them")))),
    h("tbody", {}, list.map((s) => h("tr", {},
      h("td", {}, h("span", { class: "with-thumb" }, h("span", { class: "ability main" }, img(s.specialImg, s.specialName, initials(s.specialName))), s.specialName)),
      h("td", {}, compCell({ wr: s.mine, enough: s.enoughMine })),
      h("td", {}, compCell({ wr: s.theirs, enough: s.enoughTheirs })))))));
}

/** One descriptor: a row per bucket, your side and the other side (or one column). */
function compTable(title, mine, theirs = null) {
  return h("div", {},
    h("h3", {}, title),
    h("table", { class: "data num" },
      h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", {}, theirs ? t("comp.you") : t("analysis.wr")), theirs ? h("th", {}, t("comp.them")) : null)),
      h("tbody", {}, mine.map((b, i) => h("tr", {}, h("td", {}, t(`comp.l.${b.label}`)), h("td", {}, compCell(b)), theirs ? h("td", {}, compCell(theirs[i])) : null)))));
}

/** Composition by descriptors (1.3.8): the game's ranges, never exact lineups. */
function compsCard(c) {
  return h("section", { class: "card comp-card" },
    h("h2", {}, t("comp.title")),
    h("p", { class: "muted set-help" }, t("comp.help", { min: c.min, n: c.n })),
    group === "x" ? h("p", { class: "muted small-note" }, t("comp.xNote")) : null,
    c.n
      ? [
        h("div", { class: "comp-grid" },
          compTable(t("comp.long"), c.long.mine, c.long.theirs),
          compTable(t("comp.longGap"), c.long.gap),
          compTable(t("comp.short"), c.short.mine, c.short.theirs),
          compTable(t("comp.charger"), c.charger.mine, c.charger.theirs),
          compTable(t("comp.avgRange"), c.avgRange),
          compTable(t("comp.paint"), c.paint.mine, c.paint.theirs)),
        h("h3", {}, t("comp.specials")),
        c.specials.length
          ? h("div", { class: "comp-specials" }, splitColumns(c.specials, 2).map(specialsTable))
          : h("p", { class: "muted" }, t("analysis.noneYet")),
      ]
      : h("p", { class: "muted" }, t("comp.noData")));
}

function matchupsTab(a) {
  if (!a.performance.n) return h("section", { class: "card" }, h("p", { class: "muted" }, t("analysis.empty")));
  return [
    risingCard(a.rising, a.matchups.overall?.rate ?? null),
    h("div", { class: "grid-2" }, matchupCard("enemies", a.matchups), matchupCard("allies", a.matchups)),
    compsCard(a.comps),
    crownsCard(a.crowns),
    h("section", { class: "card" },
      h("h2", {}, t("analysis.recurring")),
      h("p", { class: "muted set-help" }, t("analysis.recurringHelp")),
      a.recurring.length
        ? h("div", { class: "table-wrap" }, h("table", { class: "data" },
          h("thead", {}, h("tr", {}, [t("analysis.player"), t("analysis.against"), t("analysis.with"), t("analysis.weapon")].map((c) => h("th", {}, c)))),
          h("tbody", {}, a.recurring.map((r) => h("tr", {},
            h("td", {}, h("a", { href: `#/player/${encodeURIComponent(r.id)}`, style: { color: "var(--text)", fontWeight: 800 } }, r.name),
              r.nameId ? h("span", { class: "dim" }, ` #${r.nameId}`) : null),
            h("td", {}, wrCell(r.against)),
            h("td", {}, wrCell(r.with)),
            h("td", {}, h("span", { class: "icon-row" }, r.weapons.map((w) => weaponIcon(w.weaponImg, w.weaponName, 26)))))))))
        : h("p", { class: "muted" }, t("analysis.noRecurring"))),
    h("section", { class: "card" },
      h("h2", {}, t("analysis.teammates")),
      h("p", { class: "muted set-help" }, t("analysis.teammatesHelp")),
      a.teammates?.length
        ? h("div", { class: "table-wrap" }, h("table", { class: "data" },
          h("thead", {}, h("tr", {}, [t("analysis.player"), t("analysis.with"), t("modes.anarchy_open"), t("modes.challenge"), t("analysis.weapon")].map((c) => h("th", {}, c)))),
          h("tbody", {}, a.teammates.map((r) => h("tr", {},
            h("td", {}, h("a", { href: `#/player/${encodeURIComponent(r.id)}`, style: { color: "var(--text)", fontWeight: 800 } }, r.name),
              r.nameId ? h("span", { class: "dim" }, ` #${r.nameId}`) : null),
            h("td", {}, wrCell(r.with)),
            h("td", {}, r.open.n ? wrCell(r.open) : h("span", { class: "dim" }, "—")),
            h("td", {}, r.league.n ? wrCell(r.league) : h("span", { class: "dim" }, "—")),
            h("td", {}, h("span", { class: "icon-row" }, r.weapons.map((w) => weaponIcon(w.weaponImg, w.weaponName, 26)))))))))
        : h("p", { class: "muted" }, t("analysis.noTeammates"))),
  ];
}

const LOSS_KINDS = ["koFast", "koLate", "timeClose", "timeWide"];

/** 1.3.15: how you lose on the ranked rules (fast or late knockouts, close or wide on time), by rule and by map. */
function lossCard(p) {
  const head = [h("h2", {}, t("loss.title")), h("p", { class: "muted set-help" }, t("loss.help"))];
  if (!p?.total.n) return h("section", { class: "card" }, head, h("p", { class: "muted" }, t("loss.none")));
  const bar = (c) => h("div", { class: "loss-bar", role: "img", "aria-label": LOSS_KINDS.map((k) => `${t(`loss.${k}`)} ${c[k]}`).join(", ") },
    LOSS_KINDS.map((k) => c[k] ? h("span", { class: `loss-${k}`, style: { flexGrow: String(c[k]) }, title: `${t(`loss.${k}`)} : ${c[k]}` }, String(c[k])) : null));
  const row = (label, c) => h("li", {}, h("span", { class: "loss-label" }, label), bar(c), h("span", { class: "dim num" }, t("loss.n", { n: c.n })));
  const hl = p.headline;
  return h("section", { class: "card" }, head,
    hl ? h("p", { class: "loss-headline" }, t(`loss.headline.${hl.kind}`, { rule: t(`rules.${hl.rule}`), n: hl.n, of: hl.of })) : null,
    h("div", { class: "loss-legend" }, LOSS_KINDS.map((k) => h("span", {}, h("i", { class: `loss-${k}` }), t(`loss.${k}`)))),
    h("div", { class: "grid-2" },
      h("div", {}, h("h3", {}, t("loss.byRule")), h("ul", { class: "loss-list" }, p.byRule.map((r) => row(t(`rules.${r.rule}`), r)))),
      h("div", {}, h("h3", {}, t("loss.byStage")), h("ul", { class: "loss-list" }, p.byStage.slice(0, 8).map((s) => row(s.stageName, s))))),
    h("p", { class: "muted small-note" }, t("loss.note", { min: 3, gap: 15 })));
}

/** 1.3.15: the weapons gaining ground in your division's Top 500 this week, next to your win % against them. */
function risingCard(r, overall) {
  const head = h("h2", {}, t("rising.title"));
  if (!r?.since) return h("section", { class: "card" }, head, h("p", { class: "muted" }, t("rising.wait")));
  const since = new Date(r.since).toLocaleDateString(L(), { day: "numeric", month: "long" });
  return h("section", { class: "card" }, head,
    h("p", { class: "muted set-help" }, t("rising.help", { division: t(`crowns.div.${r.region}`), since })),
    r.list.length
      ? h("ul", { class: "weapon-list rising-list" }, r.list.map((w) =>
        h("li", {},
          weaponIcon(w.weaponImg, w.weaponName, 30),
          h("span", { class: "grow-text" }, h("strong", {}, w.weaponName),
            h("span", { class: "dim rising-rules" }, w.rises.map((x) => t("rising.rise", { pts: num(x.delta * 100, 1), rule: t(`rulesShort.${x.rule}`), share: num(x.share * 100, 1) })).join(" · "))),
          w.against
            ? h("span", { class: "mu-cell num" },
              h("strong", { class: overall == null || w.against.rate == null ? "" : w.against.rate >= overall ? "pos" : "neg" }, pct(w.against.rate)),
              h("span", { class: "dim" }, t("common.matches", { n: w.against.n })))
            : h("span", { class: "dim small-note" }, t("rising.notMet")),
          w.worse ? h("span", { class: "rising-flag" }, t("rising.watch")) : null)))
      : h("p", { class: "muted" }, t("rising.none")));
}

/** 1.3.15: your results against and with players wearing the top 500 crown, and the crowned players you met. */
function crownsCard(c) {
  const head = h("h2", { class: "with-icon" }, crownIcon(20), t("crowns.title"));
  if (!c?.withCrowns) return h("section", { class: "card" }, head, h("p", { class: "muted" }, t("crowns.none")));
  const side = (title, buckets) =>
    h("div", { class: "crown-group" },
      h("h3", {}, title),
      h("div", { class: "crown-buckets" }, buckets.map((b) =>
        h("div", { class: "stat" }, h("span", { class: "stat-label" }, t(`crowns.bucket.${b.id}`)), wrCell(b)))));
  return h("section", { class: "card" },
    head,
    h("p", { class: "muted set-help" }, t("crowns.help")),
    h("p", {}, t("crowns.share", { n: c.withCrowns, total: c.matches })),
    h("div", { class: "grid-2" }, side(t("crowns.against"), c.against), side(t("crowns.with"), c.with)),
    h("h3", {}, t("crowns.players")),
    h("div", { class: "table-wrap" }, h("table", { class: "data" },
      h("thead", {}, h("tr", {}, [t("analysis.player"), t("crowns.division"), t("analysis.against"), t("analysis.with"), t("crowns.last")].map((x) => h("th", {}, x)))),
      h("tbody", {}, c.players.map((p) => h("tr", {},
        h("td", {}, h("a", { href: `#/player/${encodeURIComponent(p.id)}`, style: { color: "var(--text)", fontWeight: 800 } }, p.name),
          p.nameId ? h("span", { class: "dim" }, ` #${p.nameId}`) : null),
        h("td", {}, crownChip(p.info, c.divisionLogos)),
        h("td", {}, p.against.n ? wrCell(p.against) : h("span", { class: "dim" }, "—")),
        h("td", {}, p.with.n ? wrCell(p.with) : h("span", { class: "dim" }, "—")),
        h("td", { class: "num muted" }, fmtDateTime(p.last, L()))))))));
}

/** X and Series: win % when the next result decides the set, and how the sets ended. */
function decisiveCard(list) {
  const blocks = (list ?? []).filter((d) => SET_KINDS.some((k) => d.kinds[k].n));
  return h("section", { class: "card" },
    h("h2", {}, t("decisive.title")),
    h("p", { class: "muted set-help" }, t("decisive.help")),
    blocks.length
      ? h("div", { class: "grid-2" }, blocks.map((d) => h("div", {},
        h("h3", {}, t(`modes.${d.mode}`)),
        h("ul", { class: "rank-list" }, SET_KINDS.filter((k) => d.kinds[k].n).map((k) =>
          h("li", {}, h("span", { class: "grow-text" }, t(`decisive.${k}`)), wrCell(d.kinds[k])))),
        d.setsWon + d.setsLost
          ? h("p", { class: "muted num", style: { fontSize: "12px" } },
            `${t("decisive.sets")} · ${t("decisive.record", { w: d.setsWon, l: d.setsLost })} · ${d.sets.slice(0, 6).map((s) => `${s.result} ×${s.n}`).join(" · ")}`)
          : null)))
      : h("p", { class: "muted" }, t("decisive.none")));
}
const SET_KINDS = ["matchPoint", "elimination", "final", "other"];

/** Medals (1.3.7): win % when you make the first splat, and the objective medals earned on each rule. */
function medalsCard(m) {
  if (!m) return null;
  return h("section", { class: "card" },
    h("h2", {}, t("medals.title")),
    h("p", { class: "muted set-help" }, t("medals.help")),
    h("ul", { class: "rank-list" },
      h("li", {},
        h("span", { class: "grow-text medal-label" }, medalIcon("firstKo"), t("medals.firstKoWin", { all: pct(m.overall.rate) })),
        h("span", { class: "mu-cell num" },
          h("strong", { class: m.firstKo.rate == null || m.overall.rate == null ? "" : m.firstKo.rate >= m.overall.rate ? "pos" : "neg" }, m.firstKo.n ? pct(m.firstKo.rate) : "—"),
          h("span", { class: "dim" }, t("common.matches", { n: m.firstKo.n })))),
      m.objective.map((o) => h("li", {},
        h("span", { class: "grow-text medal-label" }, medalIcon("objective"), t("medals.objectiveOn", { rule: t(`rules.${o.rule}`) })),
        h("span", { class: "mu-cell num" }, h("strong", {}, pct(o.with / o.matches)), h("span", { class: "dim" }, t("medals.of", { w: o.with, n: o.matches })))))));
}

function verdictText(v) {
  if (!v || v.diff == null) return "";
  const d = t("analysis.pts", { v: `${v.diff > 0 ? "+" : ""}${num(v.diff * 100, 1)}` });
  if (!v.enough) return t("analysis.verdictLow");
  return v.significant ? t("analysis.verdictYes", { d }) : t("analysis.verdictNone", { d });
}

/** Same test as the server's compare(): two-proportion z-test, 20 matches on each side. */
function compareWr(a, b) {
  const diff = a.rate != null && b.rate != null ? a.rate - b.rate : null;
  const enough = a.n >= 20 && b.n >= 20;
  let z = null;
  if (diff != null) {
    const p = (a.wins + b.wins) / (a.n + b.n);
    const se = Math.sqrt(p * (1 - p) * (1 / a.n + 1 / b.n));
    z = se ? diff / se : 0;
  }
  return { diff, enough, significant: enough && z != null && Math.abs(z) >= 1.96 };
}

function labTab(lab, redraw) {
  const A = lab.builds.find((b) => b.id === pickA), B = lab.builds.find((b) => b.id === pickB);
  const pick = (id, which) => {
    if (which === "A") pickA = pickA === id ? null : id;
    else pickB = pickB === id ? null : id;
    redraw();
  };
  return [
    h("section", { class: "card" },
      h("h2", {}, t("analysis.builds")),
      h("p", { class: "muted set-help" }, t("analysis.buildsHelp")),
      h("p", { class: "verdict", "aria-live": "polite" },
        A && B ? [h("strong", {}, "A "), wrText(A.wr), h("strong", {}, " · B "), wrText(B.wr), " — ", verdictText(compareWr(A.wr, B.wr))] : t("analysis.pickTwo")),
      lab.builds.length
        ? h("div", { class: "table-wrap" }, h("table", { class: "data" },
          h("thead", {}, h("tr", {}, ["A", "B", t("analysis.weapon"), t("analysis.build"), t("analysis.wr")].map((c) => h("th", {}, c)))),
          h("tbody", {}, lab.builds.map((b) => h("tr", {},
            h("td", {}, h("input", { type: "checkbox", checked: b.id === pickA, "aria-label": `A : ${b.weaponName}`, onChange: () => pick(b.id, "A") })),
            h("td", {}, h("input", { type: "checkbox", checked: b.id === pickB, "aria-label": `B : ${b.weaponName}`, onChange: () => pick(b.id, "B") })),
            h("td", {}, h("span", { class: "icon-row" }, weaponIcon(b.weaponImg, b.weaponName, 28), b.weaponName)),
            h("td", {}, h("span", { class: "ability-row" }, b.abilities.map((ab) =>
              h("span", { class: "ab-ap", title: `${ab.name} · ${ab.ap}` },
                h("span", { class: "ability main" }, img(ab.img, ab.name, initials(ab.name))), h("span", { class: "num" }, ab.ap))))),
            h("td", {}, wrCell(b.wr)))))))
        : h("p", { class: "muted" }, t("analysis.empty"))),
    h("section", { class: "card" },
      h("h2", {}, t("analysis.tags")),
      h("p", { class: "muted set-help" }, t("analysis.tagsHelp")),
      lab.tags.length
        ? h("div", { class: "table-wrap" }, h("table", { class: "data" },
          h("thead", {}, h("tr", {}, ["", t("analysis.withTag"), t("analysis.withoutTag"), ""].map((c) => h("th", {}, c)))),
          h("tbody", {}, lab.tags.map((x) => h("tr", {},
            h("td", {}, h("strong", {}, x.tag)),
            h("td", {}, wrCell(x.with)),
            h("td", {}, wrCell(x.without)),
            h("td", { class: "muted" }, verdictText(x.verdict)))))))
        : h("p", { class: "muted" }, t("analysis.noTags"))),
  ];
}

/** The rolling window and the rule of the trend card (1.3.8); its mode is the page's. */
let trendWindow = 20, trendRule = null;

/**
 * Trend: the win % over the last 20 or 50 decided matches, match after match, with its 95 % band and the season's
 * average as a dashed line. Only for X, Anarchy or Turf, which never mix. A view: no alert.
 */
function trendCard(ctx) {
  const box = h("section", { class: "card" });
  const draw = async () => {
    const head = h("h2", {}, t("trend.title"));
    if (!["x", "anarchy", "turf"].includes(group)) {
      mount(box, head, h("p", { class: "muted" }, t("trend.pickMode", { x: t("modes.x"), a: t("modes.anarchy"), t: t("modes.turf") })));
      return;
    }
    const d = await ctx.api.get(`/api/trend?group=${group}&window=${trendWindow}${trendRule ? `&rule=${trendRule}` : ""}`);
    const controls = h("div", { class: "set-inline", style: { flexWrap: "wrap", marginBottom: "10px" } },
      chips(d.rules.length > 1 ? [{ id: "all", label: t("team.allModes") }, ...d.rules.map((r) => ({ id: r, label: t(`rules.${r}`) }))] : [],
        d.rule ?? "all", (x) => { trendRule = x === "all" ? null : x; draw(); }, t("common.rule")),
      chips([20, 50].map((w) => ({ id: String(w), label: t("trend.window", { n: w }) })), String(d.window),
        (x) => { trendWindow = Number(x); draw(); }, t("trend.windowLabel")));
    if (!d.points.length) {
      mount(box, head, controls, h("p", { class: "muted" }, t("trend.need", { n: d.need, w: d.window })));
      return;
    }
    // On a phone the same 800×220 would shrink to some 70 px high: a narrower, taller drawing there.
    const narrow = matchMedia("(max-width: 720px)").matches;
    const w = narrow ? 400 : 800, hgt = narrow ? 260 : 220, pad = 16;
    const xs = d.points.map((p) => p.i);
    const x0 = xs[0], x1 = Math.max(x0 + 1, xs[xs.length - 1]);
    const X = (i) => pad + ((i - x0) / (x1 - x0)) * (w - 2 * pad);
    const Y = (r) => hgt - pad - r * (hgt - 2 * pad);
    const line = d.points.map((p, k) => `${k ? "L" : "M"}${X(p.i).toFixed(1)},${Y(p.rate).toFixed(1)}`).join(" ");
    const band = [...d.points.map((p) => `${X(p.i).toFixed(1)},${Y(p.hi).toFixed(1)}`), ...[...d.points].reverse().map((p) => `${X(p.i).toFixed(1)},${Y(p.lo).toFixed(1)}`)].join(" ");
    const last = d.points[d.points.length - 1];
    const svg = h("svg", { viewBox: `0 0 ${w} ${hgt}`, width: "100%", role: "img", "aria-label": t("trend.title"), style: { display: "block" } },
      [0, 0.25, 0.5, 0.75, 1].map((r) => [
        h("line", { x1: 0, x2: w, y1: Y(r), y2: Y(r), stroke: r === 0.5 ? "#3A3048" : "#2A2236" }),
        h("text", { x: 4, y: Y(r) - 4, fill: "#9A90AB", "font-size": 11 }, `${r * 100} %`),
      ]),
      h("polygon", { points: band, fill: "#D6F53D", "fill-opacity": 0.12 }),
      d.season ? h("line", { x1: pad, x2: w - pad, y1: Y(d.season.rate), y2: Y(d.season.rate), stroke: "#8FD3FF", "stroke-width": 1.5, "stroke-dasharray": "6 5" }) : null,
      h("path", { d: line, fill: "none", stroke: "#D6F53D", "stroke-width": 2.5, "stroke-linejoin": "round" }),
      h("circle", { cx: X(last.i), cy: Y(last.rate), r: 5, fill: "#D6F53D", stroke: "#1C1726", "stroke-width": 2 }));
    mount(box, head, controls,
      h("p", { class: "muted set-help" }, t("trend.help", { w: d.window })),
      h("div", { class: "stat-row", style: { display: "flex", gap: "24px", flexWrap: "wrap", margin: "0 0 8px" } },
        h("span", {}, t("trend.now", { w: d.window }), " ", h("strong", { class: "num" }, pct(last.rate)),
          h("span", { class: "dim num" }, ` (${pct(last.lo)} – ${pct(last.hi)})`)),
        d.season ? h("span", {}, h("span", { style: { color: "#8FD3FF" } }, "– – "), t("trend.season"), " ", h("strong", { class: "num" }, pct(d.season.rate)),
          h("span", { class: "dim" }, ` · ${t("common.n", { n: d.season.n })}`)) : null),
      svg,
      h("p", { class: "muted small-note" }, t("trend.count", { n: d.n })));
  };
  draw();
  return box;
}

export async function render(root, ctx) {
  const draw = async () => {
    const [seasons, picker, settings, patchSel] = await Promise.all([
      seasonPicker(ctx, draw), weaponPicker(ctx, draw), ctx.api.get("/api/settings"), patchPicker(ctx, draw),
    ]);
    const q = `${group === "all" ? "" : `group=${group}`}${seasonQuery(ctx)}${weaponQuery(ctx)}${patchQuery(ctx)}`;
    const body = tab === "lab"
      ? labTab(await ctx.api.get(`/api/lab?${q}`), draw)
      : tab === "matchups" ? matchupsTab(await ctx.api.get(`/api/analysis?${q}`))
      : h("div", { class: "stack" }, trendCard(ctx), perfTab(await ctx.api.get(`/api/analysis?${q}`), settings));
    mount(root,
      h("div", { class: "between" }, h("h1", { class: "page-title" }, t("analysis.title")),
        h("div", { class: "filters" },
          seasons, patchSel, picker,
          chips([{ id: "x", label: t("modes.x") }, { id: "anarchy", label: t("modes.anarchy") }, { id: "turf", label: t("modes.turf") }, { id: "private", label: t("modes.private") }, { id: "all", label: t("common.all") }],
            group, (g) => { group = g; draw(); }, t("common.mode")))),
      h("div", { style: { marginBottom: "16px" } },
        chips([{ id: "perf", label: t("analysis.tabPerf") }, { id: "matchups", label: t("analysis.tabMatchups") }, { id: "lab", label: t("analysis.tabLab") }],
          tab, (x) => { tab = x; draw(); }, t("analysis.tabs"))),
      body);
  };
  await draw();
}
