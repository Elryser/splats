// The matches under one entry of the menu (1.9.5): all of them on one side, the X Battles with their sets and their curve on the other.
// Each page stays as it was; only the way to them is shared, and the menu opens the one looked at last.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { remembered } from "./filterbar.js";

const PAGES = ["history", "xp"], last = remembered("matches", PAGES, "history");
/** Where the menu's entry goes. */
export const matchesDoor = () => `#/${last.get()}`;

/** @param {"history" | "xp"} here @param {...any} right what goes on the right of the title */
export function matchesHead(here, ...right) {
  last.set(here);
  return h("div", { class: "page-head" },
    h("div", { class: "head-two" }, h("h1", { class: "page-title" }, t("nav.matches")),
      h("nav", { class: "mx-tabs", "aria-label": t("nav.matches") }, PAGES.map((v) => h("a", { class: "mx-tab", href: `#/${v}`, "aria-current": v === here ? "page" : null }, t(`nav.${v}`))))), ...right);
}
