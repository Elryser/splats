// A player's nameplate (background, badges, name, title), like in game. Images come from the local cache;
// without them the plate falls back to a plain dark card with the same text.
import { h } from "../dom.js";
import { img } from "../img.js";

export function nameplate(p, opts = {}) {
  const np = p.nameplate ?? null;
  const color = np?.text ?? "#ffffff";
  const size = opts.size ?? "md";
  return h("div", { class: `plate plate-${size}`, style: { color } },
    np?.bg ? img(np.bg, "", "", "plate-bg") : null,
    h("div", { class: "plate-text" },
      p.byname ? h("span", { class: "plate-title" }, p.byname) : null,
      h("span", { class: "plate-name" }, p.name || "?"),
      p.nameId ? h("span", { class: "plate-tag num" }, `#${p.nameId}`) : null),
    h("div", { class: "plate-badges" }, (np?.badges ?? [null, null, null]).map((b) => (b ? img(b, "", "", "plate-badge") : h("span", { class: "plate-badge empty" })))));
}
