// The small pieces shared by the tabs of the studio (1.7).
import { h } from "../dom.js";
import { t } from "../i18n.js";

/** In the order of their keys, 1 to 7. */
export const SCENES = ["start", "live", "between", "pause", "end", "teams", "hide"];
/** The ones that exist for a player streaming alone. */
export const scenesOf = (kind) => (kind === "solo" ? SCENES.filter((x) => x !== "between" && x !== "teams") : SCENES);
export const S = (k, v) => t(`studio.${k}`, v);
export const field = (label, control, help = null) => h("label", { class: "st-field" }, h("span", {}, label), control, help ? h("small", {}, help) : null);
/** The same around several controls: a label would press the first one. */
export const group = (label, control, help = null) => h("div", { class: "st-field" }, h("span", {}, label), control, help ? h("small", {}, help) : null);
export const tick = (label, checked, onChange) => {
  const el = h("input", { type: "checkbox", checked, onChange: () => onChange(el.checked) });
  return h("label", { class: "set-check switch st-tick" }, el, h("span", {}, label));
};
export const select = (label, options, value, onChange) => {
  const el = h("select", { class: "input", "aria-label": label }, options.map(([v, name]) => h("option", { value: v, selected: String(v) === String(value) ? true : null }, name)));
  if (onChange) el.addEventListener("change", () => onChange(el.value));
  return el;
};
export const input = (value, o = {}) => h("input", { class: "input", type: "text", autocomplete: "off", value, ...o });
/** A few choices side by side. */
export const segment = (label, options, value, onPick) => h("div", { class: "st-seg", role: "radiogroup", "aria-label": label }, options.map(([v, name]) => h("button", { type: "button", role: "radio", "aria-checked": String(String(v) === String(value)), onClick: () => onPick(v) }, name)));
/** The picture of a map, nothing when it is not on this PC. */
export const mapPhoto = (url) => {
  const el = url ? h("img", { class: "st-photo", src: url, alt: "" }) : null;
  el?.addEventListener("error", () => el.remove());
  return el;
};
