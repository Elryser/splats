// "Match image" (1.9.5), on the page of a match: the image, then copy it or keep it. Drawn on this device; nothing is sent.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { L, modal, num } from "./common.js";
import { imageBox } from "../recapimg.js";
import { drawMatch } from "../matchimg.js";

export const matchImage = (ctx, m) => h("button", { type: "button", class: "btn-small", onClick: async (e) => {
  e.target.disabled = true;
  const d = await ctx.api.get(`/api/film/${encodeURIComponent(m.key)}`).catch(() => null), film = d?.film ? d : null;
  const image = imageBox((hideName) => drawMatch(m, film, { name: ctx.status?.account?.name ?? "", hideName, lang: L(), num }), `SPLATS ${m.stageName} ${m.playedAt.slice(0, 10)}.png`.replace(/[^\p{L}\p{N} ._-]+/gu, " "), null);
  await image.ready.catch(() => {});
  e.target.disabled = false;
  modal(h("div", {}, h("h2", {}, t("match.image")), image.el), { class: "mi-box", label: t("match.image") });
} }, t("match.image"));
