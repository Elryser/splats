// The player's own language model (1.9.2), as an option of the assistant: their provider, their key, what it is used for. The
// key goes to the engine and never comes back here, but for its last four letters.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { L } from "./common.js";

const CAPS = [100, 300, 1000, 0];

/** `bubble`: the chat bubble's own switch, kept with the assistant's settings. */
export function aiBlock(ctx, { row, pick, check, bubble }) {
  const box = h("div", { class: "stack" });
  let ai = null, models = null, said = null, busy = false;
  const save = async (part) => {
    ai = await ctx.api.post("/api/micro/ai", part).catch(() => ai);
    // The bubble comes and goes with it.
    ctx.refreshStatus?.().catch(() => {});
    if ("provider" in part || "key" in part || "url" in part) models = null, said = null;
    draw();
    if (models === null) await list();
  };
  /** The models of the account, once there is a key. */
  const list = async () => {
    if (!ai || (!ai.key && ai.provider !== "other")) return;
    models = await ctx.api.get("/api/micro/ai/models").catch(() => null);
    ai = await ctx.api.get("/api/micro/ai").catch(() => ai);
    draw();
  };
  const field = (value, label, type, done) => {
    const el = h("input", { class: "input", type, value, "aria-label": label, autocomplete: "off", spellcheck: "false" });
    const ok = h("button", { type: "button", class: "btn-small", onClick: () => el.value.trim() && done(el.value.trim()) }, t("micro.ai.save"));
    el.addEventListener("keydown", (e) => e.key === "Enter" && ok.click());
    return h("div", { class: "set-inline ai-field" }, el, ok);
  };
  const test = async () => {
    busy = true;
    draw();
    const r = await ctx.api.post("/api/micro/ai/test", {}).catch(() => null);
    ai = await ctx.api.get("/api/micro/ai").catch(() => ai);
    said = r?.text ? t("micro.ai.works", { text: r.text }) : null;
    busy = false;
    draw();
  };
  function draw() {
    if (!ai?.provider) return;
    const there = !!ai.key || ai.provider === "other", n0 = (v) => v.toLocaleString(L());
    mount(box,
      h("p", { class: "muted set-help" }, t("micro.ai.help")),
      row(t("micro.ai.provider"), pick(ai.provider, ai.providers.map((p) => [p, t(`micro.ai.p.${p}`)]), t("micro.ai.provider"), (provider) => save({ provider }))),
      ai.provider === "other" ? row(t("micro.ai.url"), field(ai.url, t("micro.ai.url"), "url", (url) => save({ url })), t("micro.ai.urlHelp")) : null,
      row(t("micro.ai.key"), ai.key ? h("div", { class: "set-inline" }, h("code", {}, ai.key), h("button", { type: "button", class: "btn-small", onClick: () => save({ key: "" }) }, t("micro.ai.keyRemove"))) : field("", t("micro.ai.key"), "password", (key) => save({ key })), t(ai.provider === "other" ? "micro.ai.keyLocal" : "micro.ai.keyHelp")),
      ai.error ? h("p", { class: "neg", role: "status" }, t(`micro.ai.err.${ai.error}`)) : null,
      there ? [
        row(t("micro.ai.model"), pick(ai.model, [["", models?.auto ? t("micro.ai.autoIs", { m: models.auto }) : t("micro.ai.auto")], ...(models?.list ?? (ai.model ? [ai.model] : [])).map((m) => [m, m])], t("micro.ai.model"), (model) => save({ model })), t("micro.ai.modelHelp")),
        row(t("micro.ai.when"), pick(ai.when, ["off", "lost", "always"].map((w) => [w, t(`micro.ai.w.${w}`)]), t("micro.ai.when"), (when) => save({ when })), t("micro.ai.whenHelp")),
        row(t("micro.ai.cap"), pick(ai.cap, CAPS.map((c) => [c, c ? t("micro.ai.capN", { n: n0(c) }) : t("micro.ai.capNone")]), t("micro.ai.cap"), (c) => save({ cap: Number(c) })), t(ai.full ? "micro.ai.full" : "micro.ai.used", { n: n0(ai.used.n), k: n0(ai.used.input + ai.used.output) })),
        row(t("micro.ai.bubble"), check(bubble.on, bubble.keep, t("settings.on")), t("micro.ai.bubbleHelp")),
        h("div", { class: "set-inline" }, h("button", { type: "button", class: "btn-small", disabled: busy, onClick: test }, t(busy ? "micro.ai.testing" : "micro.ai.test")), said ? h("span", { role: "status" }, said) : null),
      ] : null,
      h("p", { class: "muted small-note" }, t("micro.ai.privacy")));
  }
  (async () => {
    ai = await ctx.api.get("/api/micro/ai").catch(() => null);
    draw();
    await list();
  })();
  return box;
}
