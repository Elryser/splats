// Following what OBS shows (1.9.5): on or off, which source has the game, which moments OBS keeps for a day, and the voice while watching.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";

/** @param {any} s what GET /api/live gives @param {((next: any) => void) | null} [onChange] */
export function liveSetup(ctx, s, onChange = null) {
  const box = h("div", { class: "ls" });
  const send = async (over) => {
    const next = await ctx.api.post("/api/live", over).catch(() => null);
    if (!next) return;
    s = next;
    draw();
    onChange?.(next);
  };
  const row = (name, help, control) => h("div", { class: "set-row" }, h("div", {}, h("strong", {}, name), help ? h("p", { class: "muted set-help" }, help) : null), control);
  const check = (name, on, fn) => h("label", { class: "set-check switch" }, h("input", { type: "checkbox", checked: on, onChange: (e) => fn(e.target.checked) }), h("span", { class: "sr-only" }, name));
  const choose = (name, now, list, fn) => h("select", { class: "input", "aria-label": name, onChange: (e) => fn(e.target.value) }, list.map(([v, text]) => h("option", { value: v, selected: v === now }, text)));
  function draw() {
    const p = s.prefs, source = choose(t("live.source"), p.source ?? "", [["", t("live.sourceAuto")], ...(p.source ? [[p.source, p.source]] : [])], (v) => send({ source: v || null }));
    if (p.on && s.obs === "on") ctx.api.get("/api/live/sources").then((r) => mount(source, [["", t("live.sourceAuto")], ...r.sources.map((x) => [x.name, x.name])].map(([v, text]) => h("option", { value: v, selected: v === (p.source ?? "") }, text)))).catch(() => {});
    mount(box, row(t("live.on"), t("live.onHelp"), check(t("live.on"), p.on, (on) => send({ on }))),
      p.on ? [row(t("live.source"), t("live.sourceHelp"), source),
        row(t("live.clips"), t("live.clipsHelp"), choose(t("live.clips"), p.clips, ["none", "kills", "deaths", "both"].map((k) => [k, t(`live.clip.${k}`)]), (clips) => send({ clips }))),
        row(t("live.voice"), t("live.voiceHelp"), check(t("live.voice"), p.voice, (voice) => send({ voice })))] : null);
  }
  draw();
  return box;
}
