// Weapon filter: type part of a weapon's name (accents and case ignored), pick it, clear it.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { weaponIcon } from "../img.js";

const fold = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function matchWeapons(weapons, q) {
  const f = fold(q.trim());
  return f ? weapons.filter((w) => fold(w.name).includes(f)) : weapons;
}

export async function weaponPicker(ctx, onChange) {
  ctx.weapons ??= await ctx.api.get("/api/weapons").catch(() => []);
  const weapons = ctx.weapons;
  const box = h("div", { class: "wpick" });
  const draw = () => {
    const current = weapons.find((w) => w.id === ctx.weaponId);
    if (current) {
      mount(box, h("span", { class: "wpick-chip" }, weaponIcon(current.img, current.name, 26), current.name,
        h("button", { type: "button", class: "wpick-clear", "aria-label": t("weapon.clear"), title: t("weapon.clear"), onClick: () => pick(null) }, "×")));
      return;
    }
    const input = h("input", { type: "search", class: "search wpick-input", placeholder: t("weapon.placeholder"), "aria-label": t("weapon.placeholder"), autocomplete: "off" });
    const list = h("div", { class: "search-results", role: "listbox", hidden: true });
    const show = () => {
      const found = matchWeapons(weapons, input.value).slice(0, 12);
      mount(list, found.length
        ? found.map((w) => h("button", { type: "button", class: "search-hit row-hit", role: "option", onMousedown: (e) => e.preventDefault(), onClick: () => pick(w.id) },
          weaponIcon(w.img, w.name, 28), h("strong", {}, w.name), h("span", { class: "hit-meta num" }, t("common.matches", { n: w.n }))))
        : h("p", { class: "muted search-empty" }, t("weapon.none")));
      list.hidden = false;
    };
    input.addEventListener("focus", show);
    input.addEventListener("input", show);
    input.addEventListener("blur", () => setTimeout(() => (list.hidden = true), 150));
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") list.hidden = true;
      if (e.key === "Enter") {
        const first = matchWeapons(weapons, input.value)[0];
        if (first) pick(first.id);
      }
    });
    mount(box, h("div", { class: "search-box" }, input, list));
  };
  const pick = (id) => {
    ctx.setWeapon(id);
    draw();
    onChange();
  };
  draw();
  return box;
}

/** Query-string part for the current weapon filter ("" when none). */
export function weaponQuery(ctx) {
  return ctx.weaponId ? `&weaponId=${encodeURIComponent(ctx.weaponId)}` : "";
}
