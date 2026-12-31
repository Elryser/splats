// "Something off?" (1.9.4), inside the bubble: a message to copy and paste on Discord, with what helps to find the problem again (the
// page, the version, the size of the window). Never a name, a match or an account: a page about someone gives its kind only.
import { h, mount } from "./dom.js";
import { getLang, t } from "./i18n.js";
import { copyText } from "./views/common.js";

/** Pages whose address goes on with a tab of SPLATS, not with somebody or a match. */
const TABS = new Set(["analysis", "settings", "discord", "studio", "achievements", "sessions", "overview"]);
export function pageLabel(page) {
  const [view, tab] = page.split("/");
  return TABS.has(view) && /^[a-z]{2,20}$/.test(tab ?? "") ? `${view}/${tab}` : view;
}

export const reportText = ({ kind, text, page, version, size, lang, error }) =>
  [`**SPLATS ${version}**${kind ? ` · ${kind}` : ""}`, text.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n"), `${page} · ${size} · ${lang}`, error].filter(Boolean).join("\n");

let lastError = null;
/** The last thing that broke in this window, without what it was working on. */
export function keepErrors() {
  addEventListener("error", (e) => {
    if (e.message) lastError = `${e.message.slice(0, 120)}${e.filename ? ` (${e.filename.split("/js/").at(-1)}:${e.lineno})` : ""}`;
  });
}

export const theLastError = () => lastError;

const KINDS = ["missing", "unclear", "bug"];
/** The panel: `page`, the one the player is on; `done`, back to the conversation. */
export function oopsPanel({ page, version, draft, done }) {
  let kind = null;
  const text = h("textarea", { class: "input", rows: 4, maxlength: 1500, placeholder: t("oops.ph"), "aria-label": t("oops.ph") }, draft), said = h("p", { role: "status", class: "ok" }), chips = h("div", { class: "bub-next" });
  const go = h("button", { type: "button", class: "btn-small primary", onClick: async () => {
    if (!text.value.trim()) return text.focus();
    const ok = await copyText(reportText({ kind: kind && t(`oops.${kind}`), text: text.value, page: pageLabel(page), version, size: `${innerWidth} × ${innerHeight}`, lang: getLang(), error: kind === "bug" ? lastError : null }));
    said.textContent = t(ok === false ? "oops.failed" : "oops.copied");
  } }, t("oops.copy"));
  const draw = () => mount(chips, KINDS.map((k) => h("button", { type: "button", class: "btn-small", "aria-pressed": String(kind === k), onClick: () => (kind = kind === k ? null : k, draw()) }, t(`oops.${k}`))));
  draw();
  setTimeout(() => text.focus({ preventScroll: true }));
  return h("div", { class: "bub-oops" }, h("h2", {}, t("oops.title")), text, chips, h("p", { class: "muted" }, t("oops.with")), h("div", { class: "bub-next" }, go, h("button", { type: "button", class: "btn-small", onClick: done }, t("match.back")), h("a", { class: "btn-small", href: `#/report/${pageLabel(page).replace("/", ".")}` }, t("report.more"))), said);
}
