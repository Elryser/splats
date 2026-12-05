// Season picker: the current season by default, any season with matches, or all of them.
import { h } from "../dom.js";
import { t } from "../i18n.js";

export async function seasonPicker(ctx, onChange) {
  ctx.seasons ??= await ctx.api.get("/api/seasons").catch(() => []);
  if (!ctx.season) ctx.season = ctx.seasons.find((s) => s.current)?.id ?? "all";
  const sel = h("select", { class: "input small season-select", "aria-label": t("season.pick") },
    ctx.seasons.map((s) => h("option", { value: s.id, selected: s.id === ctx.season ? true : null },
      `${t(`season.${s.name.toLowerCase()}`)} ${s.year}${s.current ? ` · ${t("season.current")}` : ""}`)),
    h("option", { value: "all", selected: ctx.season === "all" ? true : null }, t("season.all")));
  sel.addEventListener("change", () => {
    ctx.season = sel.value;
    onChange();
  });
  return sel;
}

/** Query-string part for the chosen season ("" for all seasons). */
export function seasonQuery(ctx) {
  return ctx.season && ctx.season !== "all" ? `&season=${encodeURIComponent(ctx.season)}` : "";
}

/** Balance patch picker (Settings > Balance patches), shared by every page that filters matches. */
export async function patchPicker(ctx, onChange) {
  const s = await ctx.api.get("/api/settings").catch(() => ({ patches: [] }));
  const patches = s.patches ?? [];
  if (ctx.patch && !patches.some((p) => p.version === ctx.patch)) ctx.patch = "";
  const sel = h("select", { class: "input small season-select", "aria-label": t("analysis.patch") },
    h("option", { value: "" }, t("analysis.allPatches")),
    patches.map((p) => h("option", { value: p.version, selected: p.version === ctx.patch ? true : null }, `${t("analysis.patch")} ${p.version}`)));
  sel.addEventListener("change", () => {
    ctx.patch = sel.value;
    onChange();
  });
  return sel;
}

export function patchQuery(ctx) {
  return ctx.patch ? `&patch=${encodeURIComponent(ctx.patch)}` : "";
}
