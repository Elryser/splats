// Advanced analysis: performance (per minute, team share, win factors, patches), matchups and comps, builds.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { chips, crownChip, crownIcon, L, medalIcon, num, PAGE_SIZES, pager, pageSize, pct, tintPage } from "./common.js";
import { fmtDateTime, splitColumns } from "../format.js";
import { weaponQuery } from "./weaponpicker.js";
import { barQuery, filterBar, filterState, openAll, pageHead, remembered } from "./filterbar.js";
import { noMatch } from "./states.js";
import { img, initials, weaponIcon } from "../img.js";
import { buildsTab } from "./builds.js";
import { cutOf, isSure, levelClass, relVerdict, relWordKey } from "../reliability.js";
import { hasNew, retenirTab } from "./retenir.js";
import { matchMapBlock } from "./matchmap.js";
import { perfTiles } from "./perf.js";
import { marksTile } from "./marks.js";
import { reviewTab } from "./review.js";
import { filmsCard } from "./film_review.js";
import { why } from "./why.js";
import { whyQuery } from "../why_rules.js";

const MIN_N = 10;
const TABS = [["retenir", "analysis.tabRetenir"], ["perf", "analysis.tabPerf"], ["matchups", "analysis.tabMatchups"], ["builds", "analysis.tabBuilds"], ["review", "analysis.tabReview"]];
const TAB_KEY = "splats.analysisTab";
/** The tab last opened, kept between launches (1.3.25); À retenir the very first time. */
let tab = (() => {
  try {
    const s = localStorage.getItem(TAB_KEY);
    return TABS.some(([id]) => id === s) ? s : "retenir";
  } catch {
    return "retenir";
  }
})();
function setTab(x) {
  tab = x;
  try {
    localStorage.setItem(TAB_KEY, x);
  } catch { /* private mode: not kept */ }
}
/** The mode of the page, its half (Series or Open) and its rule (1.4: the filter bar shared by the pages). */
const filter = filterState();

const STATS = ["kills", "assists", "deaths", "specials", "paint"];
const wrText = (wr) => wr.n ? `${pct(wr.rate)} · ${t("common.n", { n: wr.n })}` : "—";
/** Your win % under the page's filters: what every win % of the Performance and Matchups tabs is judged against. */
let REF = null;

/** A win % in the colour of its level (reliability.js, 1.9.3), small and grey under 10 matches; "sure" is in its title. */
function wrCell(wr, ref = REF) {
  const v = relVerdict(wr, ref);
  const tip = wr.n
    ? [t("common.wins", { w: wr.wins, l: wr.losses }), t("common.ci", { lo: pct(wr.ci.lo), hi: pct(wr.ci.hi) }),
      ref != null ? t("rel.vsRef", { rate: pct(ref) }) : null, ref != null || v === "few" ? t(relWordKey(wr, ref)) : null]
      .filter(Boolean).join(" · ")
    : "";
  return h("span", { class: ["wr-cell", "num", wr.n && v === "few" ? "low" : null], title: tip },
    h("strong", { class: levelClass(wr) }, wr.n ? pct(wr.rate) : "—"),
    h("span", { class: "dim" }, wr.n ? (v === "few" ? `${t("common.n", { n: wr.n })} · ${t("rel.fewShort")}` : t("common.n", { n: wr.n })) : ""));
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

/** 1.9.4: what the last patch changes for this player, once Nintendo's page has been read. */
function patchButton(ctx) {
  const box = h("div", { class: "op-again" });
  ctx.api.get("/api/patch-notes").then((p) => p && box.append(h("button", { type: "button", class: "btn-small", onClick: async () => (await import("./openers.js")).showPatch(ctx, p) }, t("patch.open")))).catch(() => {});
  return box;
}

/** The full cards behind the tiles of Performance (views/perf.js), each drawn when its tile is opened. */
function perfCards(a, settings, ctx) {
  const p = a.performance;
  const fmtDate = (iso) => new Date(iso).toLocaleDateString(L(), { day: "numeric", month: "long", year: "numeric" });
  const first = settings.patches[0]?.version;
  return {
    trend: () => trendCard(ctx),
    minute: () => h("section", { class: "card" },
      h("h2", {}, t("analysis.perMin")),
      h("p", { class: "muted set-help" }, t("analysis.perMinHelp", { n: p.n })),
      h("div", { class: "stat-grid" }, STATS.map((s) => stat(t(`analysis.${s}`), num(p.perMin[s], s === "paint" ? 0 : 2), t("analysis.perMinUnit"))))),
    share: () => h("section", { class: "card" },
      h("h2", {}, t("analysis.share")),
      h("p", { class: "muted set-help" }, t("analysis.shareHelp")),
      ["kills", "deaths", "paint"].map((s) => shareBar(t(`analysis.${s}`), p.share[s]))),
    factors: () => h("section", { class: "card" },
      h("h2", {}, t("analysis.factors")),
      h("p", { class: "muted set-help" }, t("analysis.factorsHelp")),
      a.factors.enough
        ? [factorsPlot(a.factors), h("p", { class: "dim", style: { fontSize: "12px", margin: 0 } }, t("analysis.factorsN", { n: a.factors.n }))]
        : h("p", { class: "muted" }, t("analysis.factorsLocked", { n: a.factors.n }))),
    decisive: () => decisiveCard(a.decisive),
    loss: () => lossCard(a.lossProfile),
    medals: () => medalsCard(a.medals),
    patches: () => h("section", { class: "card" },
      h("h2", {}, t("analysis.byPatch")),
      h("p", { class: "muted set-help" }, t("analysis.byPatchHelp")),
      patchButton(ctx),
      h("ul", { class: "rank-list" }, a.patches.map((b) =>
        h("li", {},
          h("span", { class: "grow-text" }, b.version ? t("analysis.patchSince", { v: b.version, d: fmtDate(b.from) }) : t("analysis.beforeFirst", { v: first })),
          wrCell(b.wr))))),
  };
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

/** One weapon: its win % in the colour of its level, how many matches, and "sure" when the gap with your overall win % is. */
function matchupRow(e, overall, cut, side, q) {
  const tip = [t("common.wins", { w: e.wr.wins, l: e.wr.losses }), t("common.ci", { lo: pct(e.wr.ci.lo), hi: pct(e.wr.ci.hi) }),
    t(relWordKey(e.wr, overall, cut))].join(" · ");
  return h("li", { title: tip },
    weaponIcon(e.weaponImg, e.weaponName, 30),
    h("span", { class: "grow-text" }, e.weaponName),
    h("span", { class: ["mu-cell", "num", e.n < MIN_N ? "low" : null] },
      h("strong", { class: levelClass(e.wr), ...(q == null ? {} : why(whyQuery(q, { [side === "allies" ? "ally" : "enemy"]: e.weaponId }), `${t(side === "allies" ? "mm.with" : "mm.against")} · ${e.weaponName}`)) }, pct(e.wr.rate)),
      h("span", { class: "dim" }, t("common.matches", { n: e.n }), isSure(relVerdict(e.wr, overall, cut)) ? h("b", { class: "sure-w" }, ` · ${t("rel.sure")}`) : null)));
}

/** "Against these weapons" or "With these weapons": sorted, paged, with what the numbers mean. */
function matchupCard(side, m, q = null) {
  const box = h("section", { class: "card" });
  const overall = m.overall?.rate ?? null, cut = cutOf(m[side].map((e) => e.wr), overall);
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
        ? h("ul", { class: "weapon-list mu-list" }, shown.map((e) => matchupRow(e, overall, cut, side, q)))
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
    filter.group === "x" ? h("p", { class: "muted small-note" }, t("comp.xNote")) : null,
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

const recurringCard = (a) =>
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
        : h("p", { class: "muted" }, t("analysis.noRecurring")));

const teammatesCard = (a) =>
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
        : h("p", { class: "muted" }, t("analysis.noTeammates")));

/** The subject open under the map, kept on this device; "" when all are folded. */
const TOPICS = ["", "enemies", "allies", "rising", "comps", "crowns", "recurring", "teammates"];
const openTopic = remembered("matchupsOpen", TOPICS, "");

/**
 * What the page holds besides the map (1.5: folded, the page was six screens high): one line each, with the figure
 * that stands out, so it is worth opening or not.
 */
function matchupTopics(a, q) {
  const m = a.matchups, avg = m.overall?.rate ?? null;
  const fig = (wr) => (wr?.n ? h("strong", { class: ["num", levelClass(wr)] }, pct(wr.rate)) : null);
  const top = (side) => {
    const e = sortedWeapons(m[side], side === "enemies" ? "worst" : "best")[0];
    return e ? { hint: e.weaponName, fig: fig(e.wr) } : { hint: t("analysis.noneYet") };
  };
  const far = (list) => list.filter((x) => x.wr.n >= MIN_N && x.wr.rate != null && avg != null).sort((x, y) => Math.abs(y.wr.rate - avg) - Math.abs(x.wr.rate - avg))[0];
  const gap = far(a.comps?.n ? a.comps.long.gap : []);
  const crown = a.crowns?.withCrowns ? [...a.crowns.against].reverse().find((b) => b.n) : null;
  const rising = a.rising?.list ?? [];
  const player = (p, wr) => (p ? { hint: p.name, fig: fig(wr) } : null);
  return [
    { id: "enemies", title: t("analysis.enemies"), ...top("enemies"), draw: () => matchupCard("enemies", m, q) },
    { id: "allies", title: t("analysis.allies"), ...top("allies"), draw: () => matchupCard("allies", m, q) },
    { id: "rising", title: t("mu.rising"), hint: rising.length ? rising.slice(0, 3).map((w) => w.weaponName).join(", ") : t("mu.nothing"), draw: () => risingCard(a.rising, avg) },
    { id: "comps", title: t("comp.title"), ...(gap ? { hint: t(`mu.gap.${gap.label}`), fig: fig(gap.wr) } : { hint: t("rel.fewShort") }), draw: () => compsCard(a.comps) },
    { id: "crowns", title: t("crowns.title"), ...(crown ? { hint: `${t("crowns.against")} : ${t(`crowns.bucket.${crown.id}`)}`, fig: fig(crown) } : { hint: t("mu.nothing") }), draw: () => crownsCard(a.crowns) },
    { id: "recurring", title: t("analysis.recurring"), hint: t("mu.nothing"), ...player(a.recurring[0], a.recurring[0]?.against), draw: () => recurringCard(a) },
    { id: "teammates", title: t("mu.teammates"), hint: t("mu.nothing"), ...player(a.teammates?.[0], a.teammates?.[0]?.with), draw: () => teammatesCard(a) },
  ];
}

function matchupsTab(a, ctx, q) {
  REF = a.matchups.overall?.rate ?? null;
  if (!a.performance.n) return h("section", { class: "card" }, h("p", { class: "muted" }, t("analysis.empty")));
  const topics = matchupTopics(a), rows = new Map(), body = h("div", { class: "mu-open", id: "mu-open" });
  const smooth = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
  const show = (id, move = true) => {
    openTopic.set(id);
    for (const [k, el] of rows) el.setAttribute("aria-expanded", k === id ? "true" : "false");
    const x = topics.find((o) => o.id === id);
    mount(body, x ? [x.draw(), h("button", { type: "button", class: "btn-small mu-fold", onClick: () => { show(""); rows.get(id).focus({ preventScroll: true }); list.scrollIntoView({ block: "center", behavior: smooth() }); } }, t("mu.fold"))] : null);
    if (x && move) body.scrollIntoView({ block: "nearest", behavior: smooth() });
  };
  const list = h("section", { class: "card mu-topics" }, h("h2", {}, t("mu.more")), topics.map((x) => {
    const el = h("button", { type: "button", class: "mu-topic", "aria-controls": "mu-open", onClick: () => show(openTopic.get() === x.id ? "" : x.id) },
      h("span", {}, h("strong", {}, x.title), h("span", { class: "muted" }, x.hint)), x.fig ?? null,
      h("svg", { viewBox: "0 0 12 8", "aria-hidden": "true" }, h("path", { d: "M1.5 1.5 6 6l4.5-4.5" })));
    rows.set(x.id, el);
    return el;
  }));
  show(openTopic.get(), false);
  return [matchMapBlock(a.matchups, ctx, q, list), body];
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
              h("strong", { class: levelClass(w.against) }, pct(w.against.rate)),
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
        h("td", {}, crownChip(p.info, { past: p.past })),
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
          h("strong", { class: levelClass(m.firstKo) }, m.firstKo.n ? pct(m.firstKo.rate) : "—"),
          h("span", { class: "dim" }, t("common.matches", { n: m.firstKo.n })))),
      m.objective.map((o) => h("li", {},
        h("span", { class: "grow-text medal-label" }, medalIcon("objective"), t("medals.objectiveOn", { rule: t(`rules.${o.rule}`) })),
        h("span", { class: "mu-cell num" }, h("strong", {}, pct(o.with / o.matches)), h("span", { class: "dim" }, t("medals.of", { w: o.with, n: o.matches })))))));
}

/** The words of a win % against your usual rate, as a small tag (lit only when sure). */
const relTag = (wr, ref) => h("span", { class: ["rel-tag", isSure(relVerdict(wr, ref)) ? "sure" : null] }, t(relWordKey(wr, ref)));

function verdictText(v) {
  if (!v || v.diff == null) return "";
  const d = t("analysis.pts", { v: `${v.diff > 0 ? "+" : ""}${num(v.diff * 100, 1)}` });
  if (!v.enough) return t("rel.fewSides", { n: 20 });
  return `${d}, ${t(v.significant ? "rel.sure" : "rel.unsure")}`;
}

/** The rolling window of the trend card (1.3.8); its mode and its rule are the page's. */
let trendWindow = 20;

/**
 * Trend: the win % over the last 20 or 50 decided matches, match after match, and the season's average as a dashed
 * line; the last window's 95 % interval is written next to its win %. No band (1.3.30): one was coded but never drawn
 * until 1.3.28 made "polygon" an SVG tag, and the chart reads better without it. Only for X, Anarchy or Turf,
 * which never mix; with a weapon chosen, only its matches (1.3.30). A view: no alert.
 */
function trendCard(ctx) {
  const box = h("section", { class: "card" });
  const draw = async () => {
    const head = h("h2", {}, t("trend.title"));
    if (!TREND_GROUPS.includes(filter.group)) {
      mount(box, head, h("p", { class: "muted" }, t("trend.pickMode", { x: t("modes.x"), a: t("modes.anarchy"), t: t("modes.turf") })));
      return;
    }
    // 1.3.30: the weapon chosen at the top of the page narrows the curve, like every other card.
    const d = await ctx.api.get(trendUrl(ctx));
    const weapon = d.weaponId ? (ctx.weapons ?? []).find((w) => w.id === d.weaponId)?.name ?? null : null;
    const controls = h("div", { class: "set-inline", style: { flexWrap: "wrap", marginBottom: "10px" } },
      chips([20, 50].map((w) => ({ id: String(w), label: t("trend.window", { n: w }) })), String(d.window),
        (x) => { trendWindow = Number(x); draw(); }, t("trend.windowLabel")));
    if (!d.points.length) {
      mount(box, head, controls, h("p", { class: "muted" }, t("trend.need", { n: d.need, w: d.window })));
      return;
    }
    // On a phone the same 800×220 would shrink to some 70 px high: a narrower, taller drawing there.
    const narrow = matchMedia("(max-width: 720px)").matches;
    const w = narrow ? 400 : 1200, hgt = narrow ? 260 : 280, pad = 16, left = 52; // left: the y labels' gutter (1.4)
    const xs = d.points.map((p) => p.i);
    const x0 = xs[0], x1 = Math.max(x0 + 1, xs[xs.length - 1]);
    const X = (i) => left + ((i - x0) / (x1 - x0)) * (w - left - pad);
    const Y = (r) => hgt - pad - r * (hgt - 2 * pad);
    const line = d.points.map((p, k) => `${k ? "L" : "M"}${X(p.i).toFixed(1)},${Y(p.rate).toFixed(1)}`).join(" ");
    const last = d.points[d.points.length - 1];
    // The last window against the season's average, in the words of every page (1.3.25).
    const trendWr = { n: d.window, rate: last.rate, ci: { lo: last.lo, hi: last.hi } };
    const svg = h("svg", { viewBox: `0 0 ${w} ${hgt}`, width: "100%", role: "img", "aria-label": t("trend.title"), style: { display: "block" } },
      [0, 0.25, 0.5, 0.75, 1].map((r) => [
        h("line", { class: ["ax-line", r === 0.5 ? "mid" : null], x1: left, x2: w, y1: Y(r), y2: Y(r) }),
        h("text", { class: "ax-label", x: left - 8, y: Y(r) + 4, "text-anchor": "end" }, pct(r)),
      ]),
      d.season ? h("line", { x1: left, x2: w - pad, y1: Y(d.season.rate), y2: Y(d.season.rate), stroke: "#8FD3FF", "stroke-width": 1.5, "stroke-dasharray": "6 5" }) : null,
      h("path", { d: line, fill: "none", stroke: "var(--win)", "stroke-width": 2.5, "stroke-linejoin": "round" }),
      h("circle", { cx: X(last.i), cy: Y(last.rate), r: 5, fill: "var(--win)", stroke: "var(--surface)", "stroke-width": 2 }));
    mount(box, head, controls,
      h("p", { class: "muted set-help" }, t("trend.help", { w: d.window })),
      h("div", { class: "stat-row", style: { display: "flex", gap: "24px", flexWrap: "wrap", margin: "0 0 8px" } },
        h("span", {}, t("trend.now", { w: d.window }), " ", h("strong", { class: "num" }, pct(last.rate)),
          h("span", { class: "dim num" }, ` (${pct(last.lo)} – ${pct(last.hi)})`), relTag(trendWr, d.season?.rate ?? null)),
        d.season ? h("span", {}, h("span", { style: { color: "#8FD3FF" } }, "– – "), t("trend.season"), " ", h("strong", { class: "num" }, pct(d.season.rate)),
          h("span", { class: "dim" }, ` · ${t("common.n", { n: d.season.n })}`)) : null),
      svg,
      h("p", { class: "muted small-note" }, weapon ? t("trend.countWeapon", { n: d.n, weapon }) : t("trend.count", { n: d.n })));
  };
  draw();
  return box;
}

/** The trend the page's filters ask for: X, Anarchy or Turf only, which never mix. */
const TREND_GROUPS = ["x", "anarchy", "turf"];
const trendUrl = (ctx) =>
  `/api/trend?group=${filter.group}${filter.sub ? `&modes=${filter.sub}` : ""}&window=${trendWindow}${filter.rule ? `&rule=${filter.rule}` : ""}${weaponQuery(ctx)}`;

async function perfTab(a, settings, ctx, q) {
  REF = a.matchups.overall?.rate ?? null;
  const [trend, marks] = await Promise.all([
    TREND_GROUPS.includes(filter.group) ? ctx.api.get(trendUrl(ctx)).catch(() => null) : null,
    ctx.api.get(`/api/marks?${q}`).catch(() => null),
  ]);
  return perfTiles(a, trend, perfCards(a, settings, ctx), marks ? marksTile(ctx, q, marks) : null);
}

export async function render(root, ctx, arg) {
  if (TABS.some(([id]) => id === arg)) setTab(arg);
  const draw = async () => {
    // Builds compares the rules itself and has its own weapon: its bar holds neither.
    const own = tab === "builds";
    const [bar, settings] = await Promise.all([
      filterBar(ctx, filter, draw, { rule: !own, weapon: !own }), ctx.api.get("/api/settings"),
    ]);
    const q = barQuery(ctx, filter, { rule: !own });
    const widen = () => {
      openAll(ctx, filter);
      draw();
    };
    // À retenir's findings: its content, or the dot on its tab when they changed since it was last opened.
    const insightsP = ctx.api.get(`/api/insights?${q}`).catch(() => null);
    const analysis = () => ctx.api.get(`/api/analysis?${q}`);
    let body;
    if (tab === "retenir") {
      body = retenirTab((await insightsP) ?? { n: 0, findings: [], soon: [] }, (x) => {
        setTab(x);
        draw();
      }, q);
    } else if (tab === "review") {
      body = [filmsCard(ctx, q), ...reviewTab(await ctx.api.get(`/api/deaths?${q}`), ctx)];
    } else if (own) {
      body = await buildsTab(ctx, q, {
        wrCell: (wr) => wrCell(wr, null), verdictText,
        // "No match with this weapon": open the filters to every mode, season and patch.
        widen: () => {
          const w = ctx.weaponId;
          openAll(ctx, filter);
          ctx.setWeapon(w);
          draw();
        },
      });
    } else {
      const a = await analysis();
      body = !a.performance?.n && !a.matchups?.overall?.n
        ? h("section", { class: "card" }, noMatch(widen))
        : tab === "matchups" ? matchupsTab(a, ctx, q) : await perfTab(a, settings, ctx, q);
    }
    const fresh = tab !== "retenir" && hasNew(await insightsP);
    tintPage(filter.group);
    mount(root,
      // 1.3.25: real tabs, the look of Match X's, so they are not taken for filters.
      pageHead(t("analysis.title"), h("div", { class: "mx-tabs an-tabs", role: "tablist", "aria-label": t("analysis.tabs") },
        TABS.map(([id, key]) =>
          h("button", { type: "button", role: "tab", class: "mx-tab", "aria-selected": id === tab ? "true" : "false", onClick: () => { setTab(id); draw(); } },
            t(key), id === "retenir" && fresh ? h("span", { class: "tab-dot", role: "img", "aria-label": t("retenir.new") }) : null)))),
      bar,
      body);
  };
  await draw();
}
