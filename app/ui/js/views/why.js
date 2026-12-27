// "Where does this number come from" (1.9.4): a click on a win % opens the matches it counts, one square each, between what and
// what the real figure is, and how many more matches would settle it. The figures come from the page's own filters
// (why_rules.js), so they are the ones on the page.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { L, modal, num, pct } from "./common.js";
import { trustOf } from "../why_rules.js";
import { rateClass } from "../reliability.js";

/** What makes a number open: to spread in its element's properties. Nothing when there is nothing behind it. */
export const why = (query, label, n = 1) => (n ? { "data-why": JSON.stringify([query, label]), role: "button", tabindex: "0", "aria-haspopup": "dialog", "aria-description": t("why.open") } : {});

function content(ctx, b, query, label, close) {
  const trust = trustOf(b.n), last = b.results.at(-1), say = (m) => `${m.stageName} · ${t(`outcome.${m.outcome}Long`)} · ${fmtDateTime(m.playedAt, L())}`;
  const open = (m) => () => {
    ctx.matchList({ query }); // the arrows of the match then go through these very matches
    close();
    ctx.navigate(`#/match/${encodeURIComponent(m.key)}`);
  };
  const at = (r) => `${Math.round(r * 1000) / 10}%`;
  return h("div", { class: "why" },
    h("p", { class: "why-l" }, label),
    h("div", { class: "why-top" }, h("strong", { class: ["why-big num", b.rate == null ? "dim" : rateClass(b.rate)] }, b.rate == null ? "—" : pct(b.rate)),
      h("span", { class: "muted num" }, t("common.wins", { w: num(b.wins), l: num(b.losses) }))),
    b.results.length
      ? [
        h("h2", {}, t(b.n === 1 ? "why.behindOne" : "why.behind", { n: num(b.n) })),
        h("div", { class: "why-sq" }, b.results.map((m) => h("button", { type: "button", class: m.outcome, title: say(m), "aria-label": say(m), onClick: open(m) }))),
        b.n + b.excluded > b.results.length ? h("p", { class: "dim small-note" }, t("why.latest", { n: num(b.results.length) })) : null,
        b.excluded ? h("p", { class: "dim small-note" }, t("why.excluded", { n: num(b.excluded) })) : null,
      ]
      : null,
    b.n
      ? h("div", { class: "why-range" },
        h("p", {}, t("why.between", { lo: num(b.lo * 100), hi: num(b.hi * 100) })),
        h("div", { class: "why-track", role: "img", "aria-label": t("common.ci", { lo: pct(b.lo), hi: pct(b.hi) }) },
          h("i", { class: "band", style: { left: at(b.lo), width: at(b.hi - b.lo) } }), h("i", { class: "mid" }), h("i", { class: "here", style: { left: at(b.rate) } })),
        h("div", { class: "why-scale dim num" }, ["0 %", "50 %", "100 %"].map((x) => h("span", {}, x))))
      : null,
    h("p", { class: `why-trust ${trust.key}` }, h("strong", {}, t(`why.${trust.key}`)), " ", trust.need ? t(trust.need === 1 ? "why.needOne" : "why.need", { n: num(trust.need) }) : t("why.enough")),
    h("div", { class: "why-go" },
      last ? h("button", { type: "button", class: "btn-small", onClick: open(last) }, t("why.see")) : null,
      h("button", { type: "button", class: "btn-small primary", onClick: () => close() }, t("why.ok"))));
}

let busy = false;
export async function openWhy(ctx, data) {
  if (busy) return;
  busy = true;
  try {
    const [query, label] = JSON.parse(data), b = await ctx.api.get(`/api/why?${query}`).catch(() => null);
    if (b) modal((close) => content(ctx, b, query, label, close), { class: "modal-why", label });
  } finally {
    busy = false;
  }
}

/** One listener for every number of every page. */
export function followWhy(ctx) {
  const found = (e) => e.target.closest?.("[data-why]");
  document.addEventListener("click", (e) => {
    const el = found(e);
    if (!el || e.defaultPrevented) return;
    e.preventDefault();
    openWhy(ctx, el.dataset.why);
  });
  document.addEventListener("keydown", (e) => {
    if ((e.key !== "Enter" && e.key !== " ") || !e.target.dataset?.why) return;
    e.preventDefault();
    openWhy(ctx, e.target.dataset.why);
  });
}
