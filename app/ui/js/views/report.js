// "Report a problem" (1.9.9): what happened in the player's words, a first answer when there is one, then the message and the
// diagnostic to send. SPLATS sends nothing by itself. Reached from the foot of every page and from the bubble.
import { h, mount } from "../dom.js";
import { getLang, t } from "../i18n.js";
import { copyText } from "./common.js";
import { reportText, theLastError } from "../oops.js";

const KINDS = ["login", "missing", "bug", "video", "update", "other"];
/** Where the answer may already be. */
const HELP = { login: "#/health", update: "#/settings/updates" };

/** @param {string} [arg] the page the player comes from ("analysis.perf") */
export function render(root, ctx, arg) {
  const page = /^[a-z]{2,20}(\.[a-z]{2,20})?$/.test(arg ?? "") ? arg.replace(".", "/") : "—", phone = ctx.status?.readOnly === true, u = ctx.status?.update;
  let kind = null;
  const text = h("textarea", { class: "input", rows: 5, maxlength: 1500, placeholder: t("report.ph"), "aria-label": t("report.ph") });
  const chips = h("div", { class: "rp-kinds", role: "group", "aria-label": t("report.about") }), tip = h("div", { "aria-live": "polite" }), said = h("p", { role: "status", class: "ok" });
  const message = () => reportText({ kind: kind && t(`report.k.${kind}`), text: text.value.trim() || "—", page, version: ctx.status?.version ?? "", size: `${innerWidth} × ${innerHeight}`, lang: getLang(), error: theLastError() });
  const zip = h("a", { class: "btn-small primary", href: "/api/diagnostics", download: "SPLATS-diagnostic.zip", onClick: () => {
    const q = new URLSearchParams({ page });
    if (kind) q.set("kind", kind);
    if (text.value.trim()) q.set("note", text.value.trim());
    if (theLastError()) q.set("error", theLastError());
    zip.href = `/api/diagnostics?${q}`;
  } }, t("app.diagnostics"));
  const copy = h("button", { type: "button", class: "btn-small primary", onClick: async () => {
    said.textContent = t(await copyText(message()) === false ? "oops.failed" : "report.copied");
  } }, t("report.copy"));
  const draw = () => {
    mount(chips, KINDS.map((k) => h("button", { type: "button", class: "btn-small", "aria-pressed": String(kind === k), onClick: () => (kind = kind === k ? null : k, draw()) }, t(`report.k.${k}`))));
    mount(tip, ["login", "missing", "video", "update"].includes(kind)
      ? h("p", { class: "rp-tip" }, t(`report.tip.${kind}`), HELP[kind] && !phone ? [" ", h("a", { href: HELP[kind] }, t("bot.see"))] : null)
      : null);
  };
  draw();
  mount(root, h("h1", { class: "page-title" }, t("report.title")),
    u?.installable && u.version && !phone ? h("p", { class: "rp-tip" }, t("report.newer", { v: u.version }), " ", h("a", { href: "#/settings/updates" }, t("bot.see"))) : null,
    h("section", { class: "card rp" }, h("h2", {}, t("report.about")), chips, tip, text),
    h("section", { class: "card rp" }, h("h2", {}, t("report.send")), h("p", { class: "muted" }, t("report.sendHelp")),
      h("div", { class: "state-actions" }, copy, phone ? null : zip), said,
      phone ? h("p", { class: "muted" }, t("report.onPc")) : null,
      h("p", { class: "muted set-help" }, t("report.safe"))));
}
