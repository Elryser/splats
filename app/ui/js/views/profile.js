import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { L, num, pct } from "./common.js";
import { nameplate } from "./nameplate.js";
import { img, initials, weaponIcon } from "../img.js";

export async function render(root, ctx) {
  const p = await ctx.api.get("/api/profile");
  const stat = (label, value, cls) => h("div", { class: `stat ${cls ?? ""}` }, h("span", { class: "stat-label" }, label), h("span", { class: "stat-value num" }, value ?? "—"));
  const xp = (v) => (v == null ? "—" : num(v, 1));
  mount(root,
    h("h1", { class: "page-title" }, t("profile.title")),
    h("section", { class: "card profile-head" },
      h("div", { class: "profile-id" },
        h("span", { class: "avatar avatar-lg", "aria-hidden": "true" }, img(p.icon, "", initials(p.name))),
        nameplate(p, { size: "lg" })),
      h("div", { class: "stat-grid" },
        stat(t("profile.level"), p.level, "level-stat"),
        stat(t("profile.rank"), p.udemae),
        stat(t("profile.rankMax"), p.udemaeMax),
        stat(t("profile.trophies"), p.trophies == null ? null : num(p.trophies)),
        stat(t("profile.tracked"), num(p.tracked.matches)),
        stat(t("profile.trackedWr"), p.tracked.wr.n ? pct(p.tracked.wr.rate) : null),
        stat(t("profile.paint"), p.paint == null ? null : num(p.paint)),
        stat(t("profile.since"), p.since ? new Date(p.since).toLocaleDateString(L() === "fr" ? "fr-FR" : "en-US", { year: "numeric", month: "long" }) : null))),
    h("div", { class: "row" },
      h("section", { class: "card grow" },
        h("h2", {}, t("profile.xpTitle")),
        h("table", { class: "data num" },
          h("thead", {}, h("tr", {}, h("th", {}, t("profile.rule")), h("th", {}, t("profile.xpNow")), h("th", {}, t("profile.xpMax")), h("th", {}, t("profile.xpMaxSeason")))),
          h("tbody", {}, p.rules.map((r) =>
            h("tr", {}, h("td", {}, t(`rules.${r.rule}`)), h("td", { class: "xp" }, xp(r.xpNow)), h("td", {}, xp(r.xpMax)), h("td", { class: "muted" }, r.xpMaxSeason ?? "—"))))),
        p.trophies == null ? h("p", { class: "muted" }, t("profile.waitingSync")) : null),
      h("section", { class: "card side" },
        h("h2", {}, t("profile.weaponsTitle")),
        p.weapons.length
          ? h("ul", { class: "weapon-list" }, p.weapons.map((w) =>
            h("li", {}, weaponIcon(w.img, w.name, 36), h("span", { class: "grow-text" }, w.name),
              h("span", { class: "num muted" }, t("common.matches", { n: w.matches })),
              h("span", { class: "num" }, w.wr.n ? pct(w.wr.rate) : "—"))))
          : h("p", { class: "muted" }, t("profile.noWeapons")),
        p.frequentWeapons.length
          ? h("div", {}, h("p", { class: "muted", style: { margin: "4px 0 8px" } }, t("profile.frequent")),
            h("div", { class: "chip-group" }, p.frequentWeapons.map((w) => h("span", { class: "weapon-chip" }, weaponIcon(w.img, w.name, 24), w.name))))
          : null)));
}
