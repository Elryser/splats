// À retenir (1.3.25), the first tab of Analysis: the findings that matter most under the page's filters (server:
// app/analyze/insights.ts), each with the page that explains it, and what unlocks soon. Same words as every page
// on how sure a finding is (reliability.js).
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { pct } from "./common.js";
import { why } from "./why.js";
import { whyQuery } from "../why_rules.js";
import { levelClass } from "../reliability.js";
import { emptyState } from "./states.js";
import { img, weaponIcon } from "../img.js";

const SEEN = "splats.retenirSeen", HELP = "splats.retenirHelp";
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode: nothing kept */ } },
};

/** The findings' ids: the tab's dot shows until this changes and is opened. */
const keyOf = (d) => d.findings.map((f) => f.id).join("|");
export const hasNew = (d) => !!d?.findings?.length && store.get(SEEN) !== keyOf(d);
export const markSeen = (d) => d?.findings && store.set(SEEN, keyOf(d));

/** Where each kind is explained: the page's name, and a route or an Analysis tab. */
const WHERE = {
  map: { page: () => t("nav.maps"), sub: () => null, go: "#/maps" },
  enemy: { page: () => t("analysis.tabMatchups"), sub: () => null, tab: "matchups" },
  tilt: { page: () => t("nav.sessions"), sub: () => t("sessions.fatigue"), go: "#/sessions" },
  length: { page: () => t("nav.sessions"), sub: () => t("sessions.ideal"), go: "#/sessions" },
  warmup: { page: () => t("nav.sessions"), sub: () => t("sessions.warmup"), go: "#/sessions" },
  trial: { page: () => t("analysis.tabBuilds"), sub: () => null, tab: "builds" },
};

function texts(f) {
  const v = { rate: pct(f.wr.rate), ref: pct(f.ref), n: f.wr.n };
  switch (f.kind) {
    case "map": return [t("retenir.map.title", { ...v, stage: f.stageName, rule: t(`rules.${f.rule}`) }), t("retenir.map.text", v)];
    case "enemy": return [t("retenir.enemy.title", { ...v, weapon: f.weaponName }), t("retenir.enemy.text", v)];
    case "tilt": return [t("retenir.tilt.title", v), t("retenir.tilt.text", v)];
    case "length": return [t("retenir.length.title", { ...v, len: f.length }), t("retenir.length.text", v)];
    case "warmup": return [t("retenir.warmup.title", { ...v, k: f.first }), t("retenir.warmup.text", v)];
    default: return [t("retenir.trial.title", v), t("retenir.trial.text", v)];
  }
}

function item(f, onTab) {
  const where = WHERE[f.kind] ?? WHERE.trial;
  const [title, text] = texts(f);
  const sure = f.verdict !== "unsure";
  const good = f.impact > 0;
  const wins = Math.max(1, Math.round(Math.abs(f.impact)));
  const pic = f.kind === "map" ? f.stageImg : f.kind === "enemy" ? f.weaponImg : null;
  const go = () => (where.tab ? onTab(where.tab) : (location.hash = where.go));
  const place = [where.page(), where.sub()].filter(Boolean).join(" › ");
  return h("div", { class: ["ar-item", `k-${f.kind}`, sure ? (good ? "good" : "bad") : "unsure"] },
    h("div", { class: "ar-ico", "aria-hidden": "true" }, pic ? img(pic, "", "", "ar-pic") : null, h("span", { class: "ar-glyph" }, sure ? (good ? "+" : "!") : "?")),
    h("div", { class: "ar-body" },
      h("div", { class: "ar-title" }, title),
      h("div", { class: "ar-text" }, text),
      h("div", { class: "ar-meta" },
        h("span", { class: ["ar-tag", good ? "good" : "bad"] }, t(good ? "retenir.up" : "retenir.down", { n: wins })),
        h("span", { class: ["ar-tag", sure ? "sure" : "unsure"] }, t(sure ? "rel.sure" : "rel.unsure")),
        h("span", { class: "ar-src" }, t("retenir.from", { place })))),
    h("button", { type: "button", class: "btn-small ar-go", onClick: go }, `${t("retenir.go", { page: where.page() })} →`));
}

function soonCard(list) {
  if (!list.length) return null;
  const label = (s) => (s.id === "factors" ? t("analysis.factors") : t("retenir.soonTrial"));
  const page = (s) => (s.id === "factors" ? t("analysis.tabPerf") : t("analysis.tabBuilds"));
  return h("section", { class: "card" },
    h("h2", { class: "ar-side-title" }, t("retenir.soon")),
    h("div", { class: "ar-soon" }, list.map((s) => {
      const left = s.need - s.have;
      return h("div", { class: "ar-soon-row" },
        h("div", { class: "ar-soon-top" }, h("b", {}, label(s)), h("span", {}, page(s))),
        h("div", { class: "ar-track", role: "img", "aria-label": `${s.have} / ${s.need}` }, h("i", { style: { width: `${Math.round((s.have / s.need) * 100)}%` } })),
        h("span", { class: "ar-soon-left" }, [t("retenir.left", { n: left }), s.sessions ? t("retenir.sessions", { n: s.sessions }) : null].filter(Boolean).join(" · ")));
    })),
    h("p", { class: "ar-note" }, t("retenir.soonNote")));
}

const howList = () => h("ul", { class: "ar-how" }, ["how1", "how2", "how3"].map((k) => h("li", {}, t(`retenir.${k}`))));

/** 1.9.4: nothing stands out: what holds, what goes down, one thing to try. Each figure opens the matches behind it. */
function calmList(s, q) {
  const name = (x) => (x.kind === "rule" ? t(`rules.${x.id}`) : x.name), here = (x) => (x.kind === "rule" ? { rule: x.id } : { stage: x.id });
  const fig = (wr, more, label) => h("strong", { class: ["num", levelClass(wr)], ...why(whyQuery(q, more), label, wr.n) }, pct(wr.rate));
  const card = (kind, ...body) => h("section", { class: `card calm calm-${kind}` }, h("span", { class: "calm-k" }, t(`retenir.${kind}`)), body);
  const { solid, watch, tryIt: tr } = s;
  return [
    solid
      ? card("solid", h("h3", {}, t("retenir.solidTitle", { name: name(solid) })),
        h("p", {}, fig(solid.wr, here(solid), name(solid)), " ", h("span", { class: "muted" }, t("common.matches", { n: solid.wr.n }))),
        solid.blocks.length > 1 ? [h("div", { class: "calm-blocks num" }, solid.blocks.map((b) => h("span", { class: b.rate >= 0.5 ? "up" : null }, pct(b.rate)))), h("p", { class: "dim small-note" }, t("retenir.blocks", { n: solid.blocks[0].n }))] : null)
      : null,
    watch
      ? card("watch", h("h3", {}, t("retenir.watchTitle", { name: name(watch) })),
        h("p", { class: "calm-steps num" }, watch.steps.map((b, i) => [i ? h("span", { class: "dim", "aria-hidden": "true" }, "→") : null, h("strong", {}, pct(b.rate))])),
        h("p", { class: "dim small-note" }, t("retenir.steps", { n: watch.steps[2].n })))
      : null,
    tr
      ? card("try", h("h3", { class: "calm-try-t" }, tr.weaponId ? weaponIcon(tr.weaponImg, tr.weaponName, 40) : null, tr.weaponId ? t("retenir.tryWeapon", { weapon: tr.weaponName, rule: t(`rules.${tr.rule}`) }) : t("retenir.tryRule", { rule: t(`rules.${tr.rule}`) })),
        h("p", {}, tr.usual
          ? [fig(tr.wr, { rule: tr.rule, weapon: tr.weaponId }, `${tr.weaponName} · ${t(`rules.${tr.rule}`)}`), " ", h("span", { class: "muted" }, t("retenir.tryVs", { n: tr.wr.n, rate: pct(tr.usual.wr.rate), weapon: tr.usual.weaponName }))]
          : h("span", { class: "muted" }, t("retenir.tryFew", { n: tr.wr.n }))),
        h("p", { class: "calm-need" }, t("retenir.tryNeed", { n: tr.need })))
      : null,
  ];
}

/** The tab's content. onTab(id) opens another Analysis tab; q: the page's filters, for the figures that open. */
export function retenirTab(d, onTab, q = "") {
  markSeen(d);
  let helpOpen = store.get(HELP) === "1";
  const help = h("div", { class: "ar-help", hidden: !helpOpen }, howList());
  const toggle = h("button", { type: "button", class: "btn-small ar-help-btn", "aria-expanded": String(helpOpen) }, t("retenir.how"));
  toggle.addEventListener("click", () => {
    helpOpen = !helpOpen;
    help.hidden = !helpOpen;
    toggle.setAttribute("aria-expanded", String(helpOpen));
    store.set(HELP, helpOpen ? "1" : "0");
  });
  const few = d.n < 20, empty = few || !d.findings.length, calm = !few && d.steady && (d.steady.solid || d.steady.watch || d.steady.tryIt) ? calmList(d.steady, q) : null;
  return h("div", { class: "ar-grid" },
    h("div", { class: "ar-side" }, h("section", { class: "card ar-main" },
      h("div", { class: "ar-head" },
        h("div", {}, h("h2", {}, t("retenir.title")), h("p", { class: "muted ar-lead" }, t("retenir.lead"))),
        toggle),
      help,
      few ? emptyState({ title: t("state.more", { n: 20 - d.n }), have: d.n, need: 20, text: t("retenir.fewMatches") }) : empty ? h("p", { class: "muted" }, t("retenir.none")) : h("div", { class: "ar-list" }, d.findings.map((f) => item(f, onTab))),
      empty ? null : h("p", { class: "ar-note" }, t("retenir.note"))),
      calm ? h("div", { class: "calm-list" }, calm) : null),
    h("div", { class: "ar-side" },
      soonCard(d.soon),
      h("section", { class: "card ar-howcard" }, h("h2", { class: "ar-side-title" }, t("retenir.howTitle")), howList())));
}
