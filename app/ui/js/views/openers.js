// The window of the opening (1.9.4): "You're back" after some days without a match, or what a new patch changes for this player.
// Each of them once (app/coach/openers_api.ts), one at a time. The patch stays within reach in Analysis > Performance.
import { h } from "../dom.js";
import { L, modal, num, pct } from "./common.js";
import { weaponIcon } from "../img.js";
import { t } from "../i18n.js";
import { fmtTime } from "../format.js";

const day = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString(L(), { day: "numeric", month: "long" });
const head = (kicker, title, under) => h("header", { class: "op-head" }, h("p", {}, kicker), h("h2", {}, title), under ? h("p", {}, under) : null);
const seen = (ctx, what) => ctx.api.post("/api/openers/seen", what).catch(() => {});

/** The level before the break, then the first matches after it, five by five. */
function curve(s) {
  const W = 480, H = 128, all = [s.level, ...s.blocks.map((b) => b.rate)], lo = Math.min(...all), hi = Math.max(...all, lo + 0.08);
  const y = (r) => 34 + (1 - (r - lo) / (hi - lo)) * 46, x = (i) => 212 + i * 112, lv = y(s.level);
  return h("svg", { class: "op-curve", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": [`${t("back.before")} ${pct(s.level)}`, ...s.blocks.map((b) => `${b.from}–${b.to} ${pct(b.rate)}`)].join(", ") },
    h("path", { d: `M8 ${lv}H132`, class: "op-was" }), h("path", { d: `M132 ${lv}L${x(0)} ${y(s.blocks[0].rate)}`, class: "op-gap" }),
    h("path", { d: s.blocks.map((b, i) => `${i ? "L" : "M"}${x(i)} ${y(b.rate)}`).join(""), class: "op-line" }),
    h("text", { x: 8, y: lv - 12, class: "op-v" }, pct(s.level)), h("text", { x: 8, y: H - 8, class: "op-l" }, t("back.before")),
    s.blocks.flatMap((b, i) => [h("circle", { cx: x(i), cy: y(b.rate), r: 8 }), h("text", { x: x(i), y: y(b.rate) - 17, "text-anchor": "middle", class: "op-v" }, pct(b.rate)), h("text", { x: x(i), y: H - 8, "text-anchor": "middle", class: "op-l" }, `${b.from}–${b.to}`)]));
}

function sinceText(x) {
  switch (x.kind) {
    case "patch": return t("back.patch", { v: x.version, d: day(x.date) });
    case "season": return t("back.season", { s: t(`season.${x.id.split("-")[1]}`) });
    case "top500": return t("back.top500", { rule: t(`rules.${x.rule}`), n: `${x.delta > 0 ? "+" : "−"}${num(Math.abs(x.delta))}` });
    default: return t("back.rising", { list: x.weapons.join(", ") });
  }
}

export function showBack(ctx, d, patch) {
  const s = d.settling, go = d.start;
  const remind = () => {
    const done = () => h("p", { class: "op-done", role: "status" }, t("back.reminded", { time: fmtTime(go.start, L()) }));
    if (go.set) return done();
    const b = h("button", { type: "button", class: "op-go", onClick: async () => {
      b.disabled = true;
      const r = await ctx.api.post("/api/remind", { mode: go.mode, rule: go.rule, start: go.start }).catch(() => null);
      if (r?.ok) b.replaceWith(done());
      else b.disabled = false;
    } }, t("back.remind", { time: fmtTime(go.start, L()) }));
    return b;
  };
  seen(ctx, { back: d.lastAt });
  return modal((close) => [
    head(t("back.hello"), t("back.title", { n: d.days })),
    h("div", { class: "op-body" },
      d.since.length ? h("section", { class: "op-card" }, h("h3", {}, t("back.since")), h("ul", {}, d.since.map((x) => h("li", {}, sinceText(x)))),
        patch ? h("button", { type: "button", class: "btn-small", onClick: () => (close(), showPatch(ctx, patch)) }, t("back.seePatch")) : null) : null,
      s ? h("section", { class: "op-card" }, h("h3", {}, s.after === null ? t("back.settleNot", { n: s.blocks.at(-1).to }) : s.after ? t("back.settle", { n: s.after }) : t("back.settle0")), curve(s), h("p", { class: "op-small" }, t("back.settleX", { n: s.breaks }))) : null,
      go ? h("section", { class: "op-card op-start" }, h("p", { class: "op-small" }, t("back.start")), h("h3", {}, `${t(`modes.${go.mode}`)}, ${t(`rules.${go.rule}`)}`),
        h("p", {}, go.stages.map((x) => x.name).join(" · ")), h("p", { class: "op-small" }, t(go.on === "maps" ? "back.onMaps" : "back.onRule", { w: go.wins, l: go.losses })),
        go.now ? h("p", { class: "op-done" }, t("back.now", { time: fmtTime(go.end, L()) })) : remind()) : null),
  ], { class: "op op-back", label: t("back.hello") });
}

/** "38 → 40", "−8 %", or which way when the page gives no number. */
function lineText(l) {
  const v = l.value, way = l.up === null ? null : t(l.up ? "patch.up" : "patch.down");
  if (l.what === "other") return null;
  const how = v?.pct != null ? new Intl.NumberFormat(L(), { style: "percent", maximumFractionDigits: 1, signDisplay: "always" }).format((l.up ? v.pct : -v.pct) / 100).replace("-", "−") : v ? `${num(v.from, Number.isInteger(v.from) ? 0 : 1)} → ${num(v.to, Number.isInteger(v.to) ? 0 : 1)}` : way;
  return t("patch.line", { what: t(`patch.what.${l.what}`), how });
}
/** Good, bad, or neither said: one chip for the weapon, from its lines. */
const verdict = (lines) => {
  const good = lines.some((l) => l.good === true), bad = lines.some((l) => l.good === false);
  return good === bad ? "unsure" : good ? "good" : "bad";
};

function touch(x, losses) {
  const v = verdict(x.lines), said = x.lines.map(lineText), other = x.lines.filter((l) => l.what === "other" && l.text), words = x.lines.filter((l) => l.text).map((l) => l.text);
  return h("li", { class: "op-touch" }, weaponIcon(x.img, x.name, 44),
    h("div", {}, h("strong", {}, x.name), x.of && x.kind !== "weapon" ? h("span", { class: "op-small" }, t("patch.with", { weapon: x.ofName })) : x.lost ? h("span", { class: "op-small" }, t("patch.lost", { n: x.lost, m: losses })) : null,
      said.filter(Boolean).map((s) => h("p", {}, s)), other.map((l) => h("p", { lang: "en" }, l.text)),
      words.length > other.length ? h("details", {}, h("summary", {}, t("patch.text")), words.map((w) => h("p", { lang: "en" }, w))) : null),
    h("span", { class: ["op-chip", v] }, t(`patch.${v}`)));
}

export function showPatch(ctx, p) {
  const n = [...p.mine, ...p.theirs].reduce((a, x) => a + x.lines.length, 0), r = p.record, few = r ? 30 - r.since.n : 0;
  seen(ctx, { patch: p.version });
  return modal([
    head(t("patch.out", { d: day(p.date) }), t("patch.title", { v: p.version }), t("patch.count", { n: p.total, m: n })),
    h("div", { class: "op-body" },
      h("section", {}, h("h3", {}, t("patch.mine")), p.mine.length ? h("ul", { class: "op-list" }, p.mine.map((x) => touch(x))) : h("p", { class: "op-card" }, t("patch.mineNone"))),
      p.theirs.length ? h("section", {}, h("h3", {}, t("patch.theirs")), h("ul", { class: "op-list" }, p.theirs.map((x) => touch(x, p.losses)))) : null,
      r && r.before.n ? h("p", { class: "op-card" }, few > 0 ? t("patch.recordFew", { n: few, weapon: r.name }) : t("patch.record", { weapon: r.name, a: pct(r.before.rate), b: pct(r.since.rate) })) : null,
      h("p", { class: "op-small" }, t("patch.source"))),
  ], { class: "op op-patch", label: t("patch.title", { v: p.version }) });
}

export function showOpener(ctx, o) {
  if (o.back) showBack(ctx, o.back, o.patch);
  else if (o.patch) showPatch(ctx, o.patch);
}
