// Anarchy Series (1.3.8): your rank and points, CALCULATED and marked so, from the value you give or a promotion
// won; the Series in progress; the history of the Series with what SplatNet says of each (points, promotion,
// rank after). A value SplatNet did not give shows "—", never a guess.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { L, num, pager, pageSize, projectionBasis, projectionText } from "./common.js";
import { setDots } from "./home.js";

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
  const draw = async () => {
    const size = pageSize("series");
    let d = await ctx.api.get(`/api/anarchy?limit=${size}&offset=${page * size}`);
    if (!d.items.length && page > 0) {
      page = 0;
      d = await ctx.api.get(`/api/anarchy?limit=${size}&offset=0`);
    }
    mount(root,
      h("a", { href: "#/home", style: { fontWeight: 800 } }, `← ${t("nav.home")}`),
      h("h1", { class: "page-title" }, t("modes.anarchy_series")),
      h("div", { class: "stack" },
        rankCard(d, ctx, draw),
        d.current ? h("section", { class: "card" }, h("h2", {}, t("series.current")), setDots(d.current)) : null,
        historyCard(d, draw)));
  };
  await draw();
}
