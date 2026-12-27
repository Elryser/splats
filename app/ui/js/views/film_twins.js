// Twin moments (1.9.5): a fight, and those of the player's other matches that began in the same situation, with how they ended. Watched in
// the same player when they were recorded.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { L } from "./common.js";
import { glyph } from "../glyphs.js";
import { at } from "./film_parts.js";

const day = (when) => new Date(when).toLocaleDateString(L(), { day: "numeric", month: "short" });

/** @param {any} x the fight, from the list @param {{ onPlay: (part: any) => void, onClose: () => void }} o */
export function twinPanel(ctx, path, x, { onPlay, onClose }) {
  const body = h("div", { class: "fm-add-body" }, h("p", { class: "muted" }, t("film.searching")));
  const el = h("section", { class: "fm-add" }, h("div", { class: "between" }, h("h3", {}, t("film.twins"), " ", h("span", { class: "muted num" }, at(x.t))), h("button", { type: "button", class: "vp-b", "aria-label": t("common.close"), onClick: onClose }, "×")),
    h("p", { class: "muted" }, t("film.twinsHelp")), body);
  ctx.api.get(`${path}/twins?t=${x.t}`).then((r) => {
    const s = r.state, [w, l] = r.seen, holds = s.holds === null ? null : t("film.holds").split("|")[s.holds === 1 ? 0 : 2];
    const row = (y) => {
      const date = day(y.playedAt), what = t(y.result === "won" ? "film.twinWon" : y.result === "lost" ? "film.twinLost" : "film.twinEven", { date });
      return h("li", {}, h("div", { class: y.result }, h("strong", {}, what), h("span", { class: "muted" }, ` ${y.stage} · ${t(`rulesShort.${y.rule}`)} · ${at(y.from)}`)),
        y.video ? h("button", { type: "button", class: "btn-small", onClick: () => onPlay({ from: Math.max(0, y.from - 8), to: y.to + 5, clip: { id: y.video.id, start: y.video.at, len: y.len, name: what, marks: [] } }) }, glyph("play", 14), t("film.k.play")) : null,
        h("a", { class: "btn-small", href: `#/match/${encodeURIComponent(y.key)}` }, t("film.twinOpen")));
    };
    mount(body, h("p", {}, h("strong", {}, [t("film.twinsState", { us: s.us, them: s.them, a: s.ready[0], b: s.ready[1] }), holds].filter(Boolean).join(", "))),
      r.list.length ? [h("p", { class: "muted" }, t("film.twinsSeen", { w, l })), h("ul", { class: "fm-found fm-twins" }, r.list.map(row))] : h("p", { class: "muted" }, t("film.twinsNone")));
  }).catch(() => mount(body, h("p", { class: "error", role: "alert" }, t("common.error", { msg: "" }))));
  return { el };
}
