// Playing without the sound (1.9.2), in the general settings: subtitles, coloured alerts, vibrations. Two choices set
// everything for a deaf or a hard-of-hearing player; each thing can then be changed on its own.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { canFloat, caption, flash, floatCaptions } from "../captions.js";

const KINDS = {
  off: { captions: false, sound: true, flash: false, vibrate: false },
  hard: { captions: true, sound: true, flash: true, vibrate: true },
  deaf: { captions: true, sound: false, flash: true, vibrate: true },
};
const kindOf = (a) => Object.keys(KINDS).find((k) => Object.entries(KINDS[k]).every(([x, v]) => a[x] === v)) ?? null;

/** `row`, `check` and `save`: the settings page's own. */
export function accessCard(ctx, s, { row, check, save }) {
  const body = h("div", { class: "stack" }), box = h("section", { class: "card" }, h("h2", {}, t("access.title")), h("p", { class: "muted set-help" }, t("access.help")), body), a = s.access;
  const keep = async (part) => {
    Object.assign(a, part);
    draw();
    await save({ access: part });
    await ctx.refreshStatus().catch(() => {}); // this window follows it at once
  };
  const show = () => {
    if (a.captions) caption(t("access.sample"), a.size);
    if (a.flash) flash("win", null, null); // the sentence is good news
    if (a.vibrate) navigator.vibrate?.([200, 100, 200]);
  };
  const size = () => {
    const el = h("select", { class: "input", "aria-label": t("access.size") }, [1, 2, 3].map((n) => h("option", { value: n, selected: a.size === n }, t(`access.size${n}`))));
    el.addEventListener("change", async () => {
      await keep({ size: Number(el.value) });
      show();
    });
    return el;
  };
  function draw() {
    const kind = kindOf(a);
    mount(body,
      h("div", { class: "acc-kinds", role: "radiogroup", "aria-label": t("access.title") }, Object.keys(KINDS).map((k) => h("button", { type: "button", class: "acc-kind", role: "radio", "aria-checked": String(kind === k), onClick: () => keep(KINDS[k]) }, h("strong", {}, t(`access.${k}`)), h("span", {}, t(`access.${k}Help`))))),
      kind === "off" ? null : [
        row(t("access.captions"), check(a.captions, (v) => keep({ captions: v }), t("settings.on")), t("access.captionsHelp")),
        a.captions ? row(t("access.size"), h("div", { class: "set-inline" }, size(), h("button", { type: "button", class: "btn-small", onClick: show }, t("access.try"))), t("access.sizeHelp")) : null,
        a.captions && canFloat() ? row(t("access.float"), h("button", { type: "button", class: "btn-small", onClick: () => floatCaptions(a.size).catch(() => {}) }, t("access.floatOpen")), t("access.floatHelp")) : null,
        row(t("access.flash"), check(a.flash, (v) => keep({ flash: v }), t("settings.on")), t("access.flashHelp")),
        row(t("access.vibrate"), check(a.vibrate, (v) => keep({ vibrate: v }), t("settings.on")), t("access.vibrateHelp")),
        row(t("access.sound"), check(a.sound, (v) => keep({ sound: v }), t("settings.on")), t("access.soundHelp")),
        h("p", { class: "muted small-note" }, t("access.askToo")),
      ]);
  }
  draw();
  return box;
}
