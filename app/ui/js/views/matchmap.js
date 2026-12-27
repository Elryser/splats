// The matchups map (1.4): every weapon met 10 times or more, by how often and how much you win; the grey band is
// what chance alone explains, a weapon outside it is sure. A click opens it on the right, rule by rule.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { num, pct } from "./common.js";
import { weaponIcon } from "../img.js";
import { layout, matchMap } from "../matchmap.js";
import { isSure, levelClass, rateClass, REL_MIN, relVerdict, relWordKey, sureCut } from "../reliability.js";
import { viewSwitch } from "./filterbar.js";
import { why } from "./why.js";
import { whyQuery } from "../why_rules.js";
import { emptyState } from "./states.js";
import { toneClass, vial } from "./vial.js";

const W = 1000, H = 520;
let side = "enemies";

/** The mark of a sure weapon: a wobbly disc with a drop, so it stands out by its shape and not by its colour alone. */
const blot = (seed) => {
  const d = Array.from({ length: 48 }, (_, k) => {
    const a = (2 * Math.PI * k) / 48, r = 20 + 2.4 * Math.sin(5 * a + seed) + 1.5 * Math.sin(8 * a + seed * 2);
    return `${(26 + r * Math.cos(a)).toFixed(1)} ${(26 + r * Math.sin(a)).toFixed(1)}`;
  }).join(" L");
  const a = seed * 1.3;
  return h("svg", { class: "mm-blot", viewBox: "0 0 52 52", "aria-hidden": "true" }, h("path", { d: `M${d} Z` }),
    h("circle", { cx: (26 + 23.5 * Math.cos(a)).toFixed(1), cy: (26 + 23.5 * Math.sin(a)).toFixed(1), r: 2.4 }));
};

/** The weapon chosen: what it costs or brings, per rule against your usual there, and the maps that weigh. */
async function detail(box, ctx, q, e, avg, cut) {
  const sure = isSure(relVerdict(e.wr, avg, cut)), word = relWordKey(e.wr, avg, cut), wins = Math.round((e.wr.rate - avg) * e.n);
  const head = [
    h("div", { class: "mm-who" }, weaponIcon(e.weaponImg, e.weaponName, 48),
      h("div", {}, h("h3", {}, e.weaponName), h("span", { class: "muted small-note num" }, `${t("common.matches", { n: e.n })} · ${t("common.wins", { w: e.wr.wins, l: e.wr.losses })}`)),
      h("strong", { class: ["mm-big", "num", levelClass(e.wr)], ...why(whyQuery(q, { [side === "allies" ? "ally" : "enemy"]: e.weaponId }), `${t(side === "allies" ? "mm.with" : "mm.against")} · ${e.weaponName}`) }, pct(e.wr.rate))),
    h("div", { class: "mm-verdict" }, h("span", { class: ["tag-pill", sure ? "sure" : null] }, t(word)),
      word !== "rel.usual" && Math.abs(wins) >= 1 ? h("strong", { class: "num" }, t(wins > 0 ? "mm.more" : "mm.less", { n: Math.abs(wins) })) : null),
  ];
  mount(box, head, h("div", { class: "bone block", style: { height: "150px" } }));
  const d = await ctx.api.get(`/api/matchup?side=${side}&other=${encodeURIComponent(e.weaponId)}&${q}`).catch(() => null);
  if (!d || box.dataset.for !== e.weaponId) return;
  const bad = e.wr.rate < avg, inRule = sureCut(d.rules.map((r) => [r.wr, r.ref]));
  const maps = d.stages.filter((s) => s.wr.n >= 2 && (bad ? s.wr.losses > s.wr.wins : s.wr.wins > s.wr.losses)).slice(0, 3);
  mount(box, head,
    h("div", { class: "map-vials", style: { "--n": Math.max(4, d.rules.length) } }, d.rules.map((r) =>
      h("div", { class: "map-vial", title: `${t(`rules.${r.rule}`)} · ${t("common.wins", { w: r.wr.wins, l: r.wr.losses })}${r.ref == null ? "" : ` · ${t("rel.vsRef", { rate: pct(r.ref) })}`}` },
        h("div", { class: "vial-box" }, vial({ w: 60, h: 80, rate: r.wr.rate, ref: r.ref, cls: toneClass(r.wr, r.ref, inRule) })),
        h("strong", { class: ["num", levelClass(r.wr)], ...why(whyQuery(q, { [side === "allies" ? "ally" : "enemy"]: e.weaponId, rule: r.rule }), `${t(side === "allies" ? "mm.with" : "mm.against")} · ${e.weaponName} · ${t(`rules.${r.rule}`)}`) }, pct(r.wr.rate)),
        h("span", { class: "mv-rule" }, t(`rulesShort.${r.rule}`)),
        h("span", { class: "mv-n num" }, t("common.n", { n: r.wr.n }))))),
    maps.length ? h("div", { class: "mm-maps" }, h("strong", {}, t(bad ? "mm.hurts" : "mm.helps")),
      maps.map((s) => h("div", {}, h("span", { class: "muted" }, s.stageName), h("strong", { class: "num" }, t("common.wins", { w: s.wr.wins, l: s.wr.losses }))))) : null);
}

/**
 * @param {string} q the page's filters, for the detail of a weapon
 * @param {Node | null} more what follows the chosen weapon in the right column (1.5: the page's other subjects)
 */
export function matchMapBlock(m, ctx, q, more = null) {
  const box = h("div", { class: "mm" });
  const avg = m.overall?.rate ?? null;
  const draw = () => {
    const data = matchMap(m[side], avg);
    const pickSide = viewSwitch([{ id: "enemies", label: t("mm.against") }, { id: "allies", label: t("mm.with") }], side, (s) => { side = s; draw(); }, t("mm.title"));
    const title = h("div", { class: "between" }, h("h2", {}, t(side === "enemies" ? "mm.titleAgainst" : "mm.titleWith")), pickSide);
    if (!data) {
      const top = m[side][0];
      mount(box, h("section", { class: "card" }, title, emptyState({ title: t("state.more", { n: REL_MIN - (top?.n ?? 0) }), text: t("mm.few", { n: REL_MIN }), have: top?.n ?? 0, need: REL_MIN })),
        more ? h("div", { class: "mm-right" }, more) : null);
      return;
    }
    const plot = h("div", { class: "mm-plot" });
    const side1 = h("section", { class: "card mm-side", "aria-live": "polite" });
    const others = h("section", { class: "card mm-others" });
    let chosen = null;
    const dots = new Map();
    const pick = (id) => {
      chosen = id;
      for (const [k, el] of dots) el.setAttribute("aria-pressed", k === id ? "true" : "false");
      const e = data.dots.find((d) => d.e.weaponId === id).e;
      side1.dataset.for = id;
      detail(side1, ctx, q, e, avg, data.cut);
      const rest = data.sure.filter((d) => d.e.weaponId !== id).slice(0, 5);
      others.hidden = !rest.length;
      mount(others, h("h3", {}, t("mm.others")), rest.map(({ e: o }) =>
        h("button", { type: "button", class: "mm-other", onClick: () => pick(o.weaponId) }, weaponIcon(o.weaponImg, o.weaponName, 34),
          h("span", {}, h("strong", {}, o.weaponName), h("span", { class: "dim num" }, t("common.matches", { n: o.n }))),
          h("strong", { class: ["num", levelClass(o.wr)] }, pct(o.wr.rate)))));
    };
    const pc = (v) => `${(v * 100).toFixed(2)}%`;
    const line = (pts) => pts.map(([x, y]) => `${(x * W).toFixed(1)} ${(y * H).toFixed(1)}`).join(" L");
    // Placed once the size on screen is known, so the dots never cover each other whatever the width.
    const place = () => {
      const w = plot.clientWidth || 900, hgt = plot.clientHeight || 480, gap = w < 520 ? 29 : 40;
      const at = layout(data.dots, { w, h: hgt, gap });
      dots.clear();
      mount(plot,
        h("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", "aria-hidden": "true" },
          h("path", { class: "mm-band", d: `M${line(data.band.up)} L${line([...data.band.down].reverse())} Z` }),
          h("line", { class: "vial-ref", x1: 0, x2: W, y1: data.avgY * H, y2: data.avgY * H })),
        data.ticksY.map((k) => h("span", { class: "th-tick num", style: { top: pc(k.y) } }, pct(k.v))),
        data.ticksX.map((k) => h("span", { class: "mm-x num", style: { left: pc(k.x) } }, num(k.n))),
        h("span", { class: "mm-avg" }, t("mm.avg", { rate: pct(avg) })),
        h("span", { class: "mm-zone up" }, t(side === "enemies" ? "mm.youBeat" : "mm.goodWith")),
        h("span", { class: "mm-zone down" }, t(side === "enemies" ? "mm.theyBeat" : "mm.badWith")),
        data.dots.map((d, i) => {
          const e = d.e, sure = isSure(d.verdict);
          const label = `${e.weaponName} · ${pct(e.wr.rate)} · ${t("common.matches", { n: e.n })} · ${t(relWordKey(e.wr, avg, data.cut))}`;
          const el = h("button", { type: "button", class: ["mm-dot", sure ? "sure" : null, rateClass(e.wr.rate)], title: label, "aria-label": label, "aria-pressed": e.weaponId === chosen ? "true" : "false",
            style: { left: pc(at[i].x), top: pc(at[i].y) }, onClick: () => pick(e.weaponId) }, sure ? blot(i + 1) : null, weaponIcon(e.weaponImg, e.weaponName, gap < 35 ? 22 : 28));
          dots.set(e.weaponId, el);
          return el;
        }));
    };
    mount(box,
      h("section", { class: "card mm-card" }, title, h("p", { class: "muted set-help" }, t("mm.help")), plot,
        h("p", { class: "dim small-note mm-foot" }, t("mm.axis"), data.few ? ` · ${t("mm.left", { n: data.few, min: REL_MIN })}` : "")),
      h("div", { class: "mm-right" }, side1, others, more));
    pick(data.pick);
    requestAnimationFrame(place);
    let width = 0;
    new ResizeObserver(() => {
      if (!plot.isConnected || plot.clientWidth === width) return;
      width = plot.clientWidth;
      place();
    }).observe(plot);
  };
  draw();
  return box;
}
