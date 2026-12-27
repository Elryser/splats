// The player's recordings (1.9.5): whether SPLATS looks at them, and in which folders. Files stay where they are; nothing is copied.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { L } from "./common.js";
import { liveSetup } from "./live_setup.js";

/** @param {any} set what GET /api/videos gives @param {((next: any) => void) | null} [onChange] */
export function videoSetup(ctx, set, onChange = null) {
  const box = h("div", { class: "vs" }), note = h("p", { class: "error", role: "alert", hidden: true });
  const send = async (over) => {
    note.hidden = true;
    const before = set.folders.length, next = await ctx.api.post("/api/videos", over).catch(() => null);
    if (!next || (over.folders && over.folders.length > next.folders.length && next.folders.length === before)) {
      note.textContent = t("videos.badFolder");
      note.hidden = false;
      return;
    }
    set = next;
    draw();
    onChange?.(next);
  };
  const paths = () => set.folders.map((f) => f.path);
  const add = (path) => send({ on: true, folders: [...paths(), path] });
  function draw() {
    const own = h("input", { class: "input", placeholder: t("videos.pathPh"), "aria-label": t("videos.path"), spellcheck: "false" });
    const usual = set.usual.filter((p) => !paths().some((f) => p === f || p.startsWith(`${f}\\`) || p.startsWith(`${f}/`)));
    mount(box,
      set.folders.length ? h("ul", { class: "vs-list" }, set.folders.map((f) => h("li", {}, h("strong", {}, f.path), h("span", { class: "muted" }, t("videos.files", { n: f.n })),
        h("button", { type: "button", class: "btn-small", onClick: () => send({ folders: paths().filter((p) => p !== f.path) }) }, t("videos.remove"))))) : null,
      set.folders.length && set.newest ? h("p", { class: "muted small-note" }, t("videos.newest", { at: fmtDateTime(set.newest, L()) }), set.flv ? ` ${t("videos.flv", { n: set.flv })}` : "") : null,
      usual.length ? h("div", { class: "vs-usual" }, usual.map((p) => h("button", { type: "button", class: ["btn-small", set.folders.length ? null : "primary"], onClick: () => add(p) }, t(p === set.obs ? "videos.addObs" : "videos.add", { path: p })))) : null,
      h("form", { class: "fm-add-row", onSubmit: (e) => {
        e.preventDefault();
        if (own.value.trim()) add(own.value.trim());
      } }, own, h("button", { type: "submit", class: "btn-small" }, t("videos.addThis"))), note);
  }
  draw();
  return box;
}

/** The card of the settings. */
export function videoCard(ctx, { row, check }) {
  const body = h("div", {}), live = h("div", {}), card = h("section", { class: "card" }, h("h2", {}, t("videos.title")), h("p", { class: "muted set-help" }, t("videos.help")), body, live);
  const draw = (set) => mount(body,
    row(t("videos.on"), check(set.on, async (on) => draw(await ctx.api.post("/api/videos", { on }).catch(() => set)), t("settings.on")), t("videos.onHelp")),
    set.on ? h("div", { class: "set-row vs-row" }, h("div", {}, h("strong", {}, t("videos.folders")), h("p", { class: "muted set-help" }, t("videos.foldersHelp"))), videoSetup(ctx, set)) : null,
    set.on ? row(t("watch.any"), h("a", { class: "btn-small", href: "#/watch" }, t("videos.open")), t("watch.anyHelp")) : null);
  ctx.api.get("/api/videos").then(draw).catch(() => {});
  // Following the picture of OBS, on the same card: the other way to look at a match.
  ctx.api.get("/api/live").then((s) => mount(live, h("h3", {}, t("live.title")), liveSetup(ctx, s), h("p", {}, h("a", { class: "btn-small", href: "#/live" }, t("live.open"))))).catch(() => {});
  return card;
}
