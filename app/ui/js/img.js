// Images served by the engine (/img/...). Any image can be missing (not downloaded yet, offline):
// the fallback (initials, a glyph) then takes its place, so a broken image never shows.
import { h } from "./dom.js";

export function img(src, alt, fallback, cls) {
  const fb = () => (fallback instanceof Node ? fallback : h("span", { class: `img-fallback ${cls ?? ""}`, "aria-hidden": alt ? null : "true" }, fallback ?? ""));
  if (!src) return fb();
  const el = h("img", { src, alt: alt ?? "", class: cls, loading: "lazy", decoding: "async" });
  el.addEventListener("error", () => el.replaceWith(fb()), { once: true });
  return el;
}

/** Initials for a name: "Aerial Sprinkler" -> "AS". */
export function initials(name) {
  return String(name ?? "?").split(/[\s.-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
}

/** A weapon icon with the weapon's initials as fallback. */
export function weaponIcon(src, name, size = 32) {
  return h("span", { class: "wicon", style: { width: `${size}px`, height: `${size}px` }, title: name },
    img(src, name, initials(name), "wicon-img"));
}
