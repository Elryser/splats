// Anarchy Series (1.3.8): your rank and points, CALCULATED and marked so, from the value you give or a promotion
// won; the Series in progress; the history of the Series with what SplatNet says of each (points, promotion,
// rank after). A value SplatNet did not give shows "—", never a guess.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { L, num, pager, pageSize, projectionBasis, projectionText, tintPage } from "./common.js";
import { setDots } from "./home.js";
import { linePath } from "../charts.js";
import { weaponIcon } from "../img.js";

let page = 0;

const day = (iso) => new Date(iso).toLocaleDateString(L(), { day: "numeric", month: "long" });
const signed = (n) => (n == null ? "—" : `${n >= 0 ? "+" : "−"}${num(Math.abs(n))}`);

/** Your rank and points (calculated), how far the next rank is, and the form to give or correct your value. */
function rankCard(d, ctx, redraw) {
  const p = d.progress;
  const sel = h("select", { class: "input", "aria-label": t("series.rank") },
    d.ranks.map((r) => h("option", { value: r, selected: (p?.rank ?? d.start?.rank ?? "S+0") === r ? "" : null }, r)));
  const pts = h("input", { class: "input", type: "number", min: 0, max: 9999, step: 1, value: p?.points ?? d.start?.points ?? "", "aria-label": t("series.points"), style: { width: "120px" } });
  const error = h("p", { class: "neg small-note", hidden: true });
  const save = async () => {
    try {
      await ctx.api.post("/api/anarchy/start", { rank: sel.value, points: Math.round(Number(pts.value)) });
      redraw();
    } catch (e) {
      error.hidden = false;
      error.textContent = e.code === "out_of_range"
        ? t("series.outOfRange", { rank: sel.value, lo: num(e.data.lo), hi: num(e.data.hi) })
        : t("series.badValue");
    }
  };
  const form = h("div", { class: "set-inline", style: { flexWrap: "wrap", gap: "8px", marginTop: "12px" } },
    sel, pts, h("button", { type: "button", class: "btn-small primary", onClick: save }, t("series.save")),
    d.start ? h("button", { type: "button", class: "btn-small", onClick: async () => { await ctx.api.del("/api/anarchy/start"); redraw(); } }, t("series.clear")) : null,
    error);
  if (!p) {
    return h("section", { class: "card" }, h("h2", {}, t("series.rankTitle")), h("p", { class: "muted" }, t("series.explain")), form);
  }
  const share = Math.max(0, Math.min(1, (p.points - p.lo) / Math.max(1, p.hi - p.lo)));
  return h("section", { class: "card" },
    h("div", { class: "between" }, h("h2", {}, t("series.rankTitle")),
      h("span", { class: "set-inline", style: { gap: "6px" } },
        h("span", { class: "badge" }, t("series.calculated")),
        p.estimated && !p.stopped ? h("span", { class: "badge" }, t("series.estimated")) : null)),
    h("div", { class: "set-inline", style: { alignItems: "baseline", gap: "14px" } },
      h("span", { class: "rank-big" }, p.rank),
      h("strong", { class: "num", style: { fontSize: "22px" } }, t("series.pts", { n: num(p.points) }))),
    h("div", { class: "progress", style: { margin: "10px 0 6px" }, role: "img", "aria-label": `${num(p.points)} / ${num(p.hi)}` },
      h("div", { style: { width: `${share * 100}%`, background: "var(--led)" } })),
    p.stopped ? null : h("p", { class: "muted num", style: { margin: 0 } },
      p.promoReady ? t("series.promoReady") : t("series.toNext", { n: num(Math.max(0, p.hi - p.points)), lo: num(p.lo), hi: num(p.hi) })),
    !p.stopped && d.projection
      ? h("p", { class: "num", style: { margin: "6px 0 0", fontWeight: 700 } }, projectionText(d.projection),
        h("span", { class: "muted small-note", style: { display: "block", fontWeight: 400 } }, projectionBasis(d.projection)))
      : null,
    h("p", { class: "muted small-note" },
      t(p.from === "promotion" ? "series.fromPromo" : p.from === "reset" ? "series.fromReset" : "series.fromInput", { date: day(p.since) })),
    p.estimated && !p.stopped ? h("p", { class: "muted small-note" }, t("series.estimatedNote", { date: day(p.estimated.at), rank: p.estimated.rank })) : null,
    p.stopped
      ? h("p", { class: "neg small-note" }, stopText(p.stopped))
      : null,
    h("p", { class: "muted small-note" }, t("series.explain")),
    form);
}

/** Why the count waits, and how it starts again. */
function stopText(st) {
  const date = day(st.at);
  if (st.reason === "mismatch") return t("series.mismatch", { date, rank: st.seen ?? "?" });
  if (st.reason === "gap") return t("series.gap", { date });
  if (st.reason === "manual") return t("series.manualReset", { date, rank: st.seen ?? "?" });
  return t("series.stopped", { date });
}

/** 1.3.11: the season's points curve (the calculated total after each match), each rank change marked. */
function curveCard(p) {
  const tr = p?.trail ?? [];
  const head = h("h2", {}, t("series.curveTitle"));
  if (tr.length < 2) return h("section", { class: "card grow" }, head, h("p", { class: "muted" }, t("series.curveEmpty")));
  // A narrower drawing on a phone, so its labels stay readable once scaled to the screen.
  const phone = globalThis.matchMedia?.("(max-width: 720px)").matches;
  const w = phone ? 400 : 800, hgt = phone ? 240 : 230;
  const left = 48; // the y labels' gutter
  const lp = linePath(tr.map((e, i) => ({ x: i, y: e.points })), { w, h: hgt, pad: 18, left });
  const marks = tr.flatMap((e, i) => (i && e.rank !== tr[i - 1].rank ? [{ x: lp.x(i), y: lp.y(e.points), rank: e.rank }] : []));
  const last = tr[tr.length - 1];
  return h("section", { class: "card grow" },
    h("div", { class: "between" }, head, h("span", { class: "muted num" }, `${tr[0].rank} → ${last.rank}`)),
    h("svg", { viewBox: `0 0 ${w} ${hgt + 4}`, width: "100%", role: "img", "aria-label": t("series.curveTitle"), style: { display: "block" } },
      lp.yTicks.map((tk) => [
        h("line", { class: "ax-line", x1: left, x2: w, y1: tk.y, y2: tk.y }),
        h("text", { class: "ax-label", x: left - 8, y: tk.y + 4, "text-anchor": "end" }, num(tk.label)),
      ]),
      marks.map((m) => [
        h("line", { x1: m.x, x2: m.x, y1: 0, y2: hgt, stroke: "#B794F6", "stroke-dasharray": "3 4", "stroke-opacity": 0.6 }),
        h("text", { x: m.x + 4, y: 12, fill: "#B794F6", "font-size": 11, "font-weight": 800 }, m.rank),
      ]),
      h("path", { d: lp.d, fill: "none", stroke: "var(--win)", "stroke-width": 3, "stroke-linejoin": "round", "stroke-linecap": "round" }),
      h("circle", { cx: lp.x(tr.length - 1), cy: lp.y(last.points), r: 6, fill: "var(--win)", stroke: "var(--surface)", "stroke-width": 2.5 })),
    h("p", { class: "muted small-note" }, t("series.curveHelp", { date: day(tr[0].at), n: tr.length - 1 })));
}

/** 1.3.11: a rank to reach this season, and the pace it takes from what your Series and Open wins earn. */
function goalCard(d, ctx, redraw) {
  const p = d.progress, g = d.insights?.goal ?? null, plan = d.insights?.plan ?? null;
  const at = p ? d.ranks.indexOf(p.rank) : -1;
  const above = d.ranks.filter((_, i) => i > at);
  const pick = h("select", { class: "input small", "aria-label": t("series.goalPick") },
    above.map((r, i) => h("option", { value: r, selected: (g ? r === g.rank : i === Math.min(4, above.length - 1)) ? true : null }, r)));
  const form = above.length
    ? h("div", { class: "set-inline", style: { flexWrap: "wrap", gap: "8px", marginTop: "10px" } },
      pick,
      h("button", { type: "button", class: "btn-small primary", onClick: async () => { await ctx.api.post("/api/anarchy/goal", { rank: pick.value }); redraw(); } }, t("series.goalSet")),
      g ? h("button", { type: "button", class: "btn-small", onClick: async () => { await ctx.api.del("/api/anarchy/goal"); redraw(); } }, t("series.goalClear")) : null)
    : null;
  let body;
  if (!g) body = h("p", { class: "muted" }, t("series.goalNone"));
  else if (p && d.ranks.indexOf(p.rank) >= d.ranks.indexOf(g.rank)) body = h("p", { class: "pos", style: { fontWeight: 800 } }, t("series.goalReached"));
  else if (!plan) body = h("p", { class: "muted" }, t("series.goalPaused"));
  else {
    const what = [
      plan.series == null ? null : plan.series === 1 ? t("series.projSeriesOne") : t("series.projSeriesMany", { n: plan.series }),
      plan.open == null ? null : plan.open === 1 ? t("series.projOpenOne") : t("series.projOpenMany", { n: plan.open }),
    ].filter(Boolean).join(t("series.projOr"));
    body = h("div", { class: "goal-plan" },
      h("div", { class: "set-inline", style: { alignItems: "baseline", gap: "12px" } },
        h("span", { class: "rank-big" }, g.rank),
        h("strong", { class: "num" }, t("series.goalPoints", { n: num(plan.points) }),
          plan.promotions ? ` ${plan.promotions === 1 ? t("series.goalPromoOne") : t("series.goalPromoMany", { n: plan.promotions })}` : "")),
      what ? h("p", { class: "num", style: { margin: "8px 0 0", fontWeight: 700 } }, `≈ ${what}`) : h("p", { class: "muted" }, t("series.goalNoHistory")),
      h("p", { class: "muted num", style: { margin: "4px 0 0" } },
        t("series.goalDays", { n: plan.days }),
        plan.perDay != null ? ` · ${t(plan.perDay < 2 ? "series.goalPaceOne" : "series.goalPaceMany", { n: num(plan.perDay, 1) })}` : ""));
  }
  return h("section", { class: "card side" }, h("h2", {}, t("series.goalTitle")), body, form);
}

/** 1.3.11: where your points come from this season, per rule or per weapon: Series (net, entry cost taken off) and
 * Open, average per Series and per match, with how many. */
function sourcesCard(title, lines, label, nameOf, help = true) {
  const avg = (x) => (x.n ? signed(Math.round(x.net / x.n)) : "—");
  return h("section", { class: "card grow" },
    h("h2", {}, title),
    lines.length
      ? h("div", { class: "table-wrap" }, h("table", { class: "data num src-table stack-table" },
        h("thead", {}, h("tr", {}, [label, t("series.srcSeries"), t("series.srcOpen"), t("series.srcNet")].map((c) => h("th", {}, c)))),
        h("tbody", {}, lines.map((l) => {
          const total = l.series.net + l.open.net;
          return h("tr", {},
            h("td", {}, nameOf(l)),
            h("td", { "data-l": t("series.srcSeries") }, avg(l.series), l.series.n ? h("span", { class: "dim" }, ` · ${l.series.n}`) : null),
            h("td", { "data-l": t("series.srcOpen") }, avg(l.open), l.open.n ? h("span", { class: "dim" }, ` · ${l.open.n}`) : null),
            h("td", { "data-l": t("series.srcNet"), class: total >= 0 ? "pos" : "neg", style: { fontWeight: 800 } }, signed(total)));
        }))))
      : h("p", { class: "muted" }, t("series.srcNone")),
    help ? h("p", { class: "muted small-note" }, t("series.srcHelp")) : null);
}

/** 1.3.11: promotion attempts, per season and rank, the latest first. */
function promotionsCard(list) {
  if (!list?.length) return null;
  return h("section", { class: "card" },
    h("h2", {}, t("series.promoTitle")),
    h("ul", { class: "rank-list promo-list" }, list.map((x) =>
      h("li", { class: "between" },
        h("span", {}, h("strong", { class: "num" }, `${x.from} → ${x.to}`), h("span", { class: "muted" }, ` · ${day(x.last)}`)),
        h("span", { class: "num" }, x.tries === 1 ? t("series.promoTriesOne") : t("series.promoTriesMany", { n: x.tries }), " ",
          h("span", { class: ["pill", x.won ? "win" : "loss"] }, x.won ? t("series.promoUp") : t("series.promoFail")))))));
}

/** 1.3.11: past seasons, the latest first: best rank, net points, Series won, best rule. */
function seasonsCard(list) {
  if (!list?.length) return null;
  return h("section", { class: "card" },
    h("h2", {}, t("series.seasonsTitle")),
    h("div", { class: "table-wrap" }, h("table", { class: "data num stack-table" },
      h("thead", {}, h("tr", {}, [t("season.label"), t("series.seasonRank"), t("series.srcNet"), t("series.seasonSeries"), t("series.seasonBest")].map((c) => h("th", {}, c)))),
      h("tbody", {}, list.map((x) => h("tr", {},
        h("td", {}, `${t(`season.${x.name.toLowerCase()}`)} ${x.year}`),
        h("td", { "data-l": t("series.seasonRank"), style: { fontWeight: 800 } }, x.rankMax ?? "—"),
        h("td", { "data-l": t("series.srcNet"), class: x.net >= 0 ? "pos" : "neg" }, signed(x.net)),
        h("td", { "data-l": t("series.seasonSeries") }, `${x.seriesWon} / ${x.seriesTotal}`),
        h("td", { "data-l": t("series.seasonBest") }, x.bestRule ? `${t(`rulesShort.${x.bestRule.rule}`)} (${signed(x.bestRule.net)})` : "—")))))),
    h("p", { class: "muted small-note" }, t("series.seasonsHelp")));
}

function historyCard(d, redraw) {
  const size = pageSize("series");
  return h("section", { class: "card" },
    h("h2", {}, t("series.history")),
    h("p", { class: "muted set-help" }, t("series.historyHelp")),
    d.items.length
      ? h("div", { class: "table-wrap" }, h("table", { class: "data num" },
        h("thead", {}, h("tr", {}, [t("series.end"), t("series.result"), t("series.promo"), t("series.pointsCol"), t("series.rankCol")].map((c) => h("th", {}, c)))),
        h("tbody", {}, d.items.map((s) => h("tr", {},
          h("td", {}, fmtDateTime(s.end, L())),
          h("td", {},
            h("span", { class: ["pill", s.won ? "win" : "loss"] }, s.won ? t("series.won") : t("series.lost")), " ",
            `${s.wins} ${t("common.winShort")} – ${s.losses} ${t("common.lossShort")}`,
            s.whole ? null : h("span", { class: "dim" }, ` · ${t("series.partial")}`)),
          h("td", {}, s.promo ? h("span", { class: s.rankUp ? "pos" : "neg" }, s.rankUp == null ? "✓" : s.rankUp ? t("series.promoUp") : t("series.promoFail")) : h("span", { class: "dim" }, "—")),
          h("td", { class: s.points == null ? "dim" : s.points >= 0 ? "pos" : "neg" }, signed(s.points)),
          h("td", {}, s.rankBefore ?? "—", s.rankAfter && s.rankAfter !== s.rankBefore ? ` → ${s.rankAfter}` : ""))))))
      : h("p", { class: "muted" }, t("series.none")),
    d.total > 10
      ? pager({ list: "series", page, size, total: d.total, onPage: (x) => { page = x; redraw(); }, onSize: () => { page = 0; redraw(); } })
      : null);
}

export async function render(root, ctx) {
  tintPage("anarchy");
  const draw = async () => {
    const size = pageSize("series");
    let d = await ctx.api.get(`/api/anarchy?limit=${size}&offset=${page * size}&insights=1`);
    if (!d.items.length && page > 0) {
      page = 0;
      d = await ctx.api.get(`/api/anarchy?limit=${size}&offset=0&insights=1`);
    }
    const ins = d.insights ?? {};
    mount(root,
      h("a", { href: "#/home", style: { fontWeight: 800 } }, `← ${t("nav.home")}`),
      h("h1", { class: "page-title" }, t("modes.anarchy_series")),
      h("div", { class: "stack" },
        rankCard(d, ctx, draw),
        h("div", { class: "row" }, curveCard(d.progress), goalCard(d, ctx, draw)),
        h("div", { class: "row" },
          sourcesCard(t("series.byRuleTitle"), ins.byRule ?? [], t("series.srcRule"), (l) => t(`rules.${l.id}`)),
          sourcesCard(t("series.byWeaponTitle"), ins.byWeapon ?? [], t("series.srcWeapon"),
            (l) => h("span", { class: "with-thumb" }, weaponIcon(l.img, l.name, 24), l.name), false)),
        promotionsCard(ins.promotions),
        d.current ? h("section", { class: "card" }, h("h2", {}, t("series.current")), setDots(d.current)) : null,
        historyCard(d, draw),
        seasonsCard(ins.seasons)));
  };
  await draw();
}
