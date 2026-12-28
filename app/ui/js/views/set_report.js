// "Report" on the page of a set (1.9.5): the image for the coach, then copy it or keep it. Drawn on this device; nothing is sent.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { L, modal, num } from "./common.js";
import { imageBox } from "../recapimg.js";
import { drawSet } from "../setimg.js";

export const reportButton = (ctx, s) => h("button", { type: "button", class: "btn-small", onClick: async (e) => {
  e.target.disabled = true;
  // The other team by the name you gave it, never by one of its players.
  const side = s.team?.name ?? t("team.yourTeam"), opp = s.opponent.name ?? t("report.opponent");
  const image = imageBox((hideNames) => drawSet(s, { lang: L(), num, hideNames, side, opp }), `SPLATS ${side} ${opp} ${s.start.slice(0, 10)}.png`.replace(/[^\p{L}\p{N} ._-]+/gu, " "), null, t("report.hideNames"));
  await image.ready.catch(() => {});
  e.target.disabled = false;
  modal(h("div", {}, h("h2", {}, t("report.title")), h("p", { class: "muted" }, t("report.help")), image.el), { class: "mi-box", label: t("report.title") });
} }, t("report.open"));
