import { h, mount } from "../dom.js";
import { t } from "../i18n.js";

export async function render(root) {
  mount(root, h("h1", { class: "page-title" }, t("nav.rotations")));
}
