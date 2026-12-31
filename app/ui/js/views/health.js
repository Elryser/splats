// Why the matches no longer come (1.9.3): one sentence on whose fault it is, one on what to do, who answers, what is safe.
// Reached from the banner, the settings and the welcome screen; it has no place in the menu.
import { h, mount } from "../dom.js";
import { getLang, t } from "../i18n.js";
import { fmtDateTime, fmtNum, fmtTime } from "../format.js";
import { copyText } from "./common.js";

/** What the sync alone can say, before the servers are asked (app/diag/health.ts says the same). */
/** What signing in again can solve. */
export const SIGN_IN = ["signed_out", "refused", "not_linked", "membership"];
export const verdictOf = (sync) => (!sync?.cause ? "ok" : sync.cause === "unknown" ? "changed" : sync.cause);

const L = () => getLang();
const when = (iso) => (iso ? fmtDateTime(iso, L()) : "—");

export async function render(root, ctx) {
  let d = null, asking = true, gone = false;
  const readOnly = ctx.status?.readOnly === true;
  const sync = async (e) => {
    e.currentTarget.disabled = true;
    await ctx.api.post("/api/sync").catch(() => null);
    // The sync answers at once and goes on: its end is what matters.
    for (let i = 0; i < 40 && !gone; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const s = await ctx.refreshStatus().catch(() => null);
      if (s?.sync && s.sync.state !== "syncing") break;
    }
    if (!gone) await load();
  };
  const actions = () => {
    if (readOnly || d.verdict === "ok") return null;
    const again = h("button", { type: "button", class: ["btn-small", d.verdict === "passing" ? "primary" : null], onClick: sync }, t("common.retry"));
    return h("div", { class: "state-actions" },
      d.update ? h("a", { class: "btn-small primary", href: "#/settings/updates" }, t("update.install", { v: d.update })) : null,
      SIGN_IN.includes(d.verdict) || d.verdict === "unplayed" ? h("a", { class: ["btn-small", d.update ? null : "primary"], href: "#/welcome/again" }, t("status.reconnect")) : null, d.verdict === "wait" ? null : again);
  };
  const dot = (on) => h("span", { class: ["hl-dot", on === null ? "wait" : on ? "on" : "off"], "aria-hidden": "true" });
  const who = () => h("section", { class: "card" }, h("h2", {}, t("health.checks")),
    h("ul", { class: "hl-who" }, [["net", "health.net"], ["splatnet", "health.splatnet"], ["nxapi", "health.nxapiName"]].map(([k, name]) => {
      const on = d.up ? d.up[k] : null;
      return h("li", {}, dot(on), h("span", {}, t(name)), h("strong", {}, on === null ? asking ? t("health.asking") : "—" : t(on ? "health.yes" : "health.no")));
    })));
  const mine = () => h("section", { class: "card" }, h("h2", {}, t("health.yours")),
    h("p", {}, t("health.safe", { n: fmtNum(d.stored, 0, L()) })), h("p", { class: "muted" }, t("health.fifty")),
    d.daysLeft === null ? null : h("p", { class: d.daysLeft < 3 ? "hl-soon" : null }, d.daysLeft === 0 ? t("health.dayNone") : d.daysLeft === 1 ? t("health.dayOne") : t("health.days", { n: d.daysLeft })));
  const help = () => {
    const text = t(d.lastOk ? "health.msg" : "health.msgNever", { v: ctx.status?.version ?? "", since: when(d.since), title: t(`health.${d.verdict}.t`), error: d.error ?? "—" });
    const copy = h("button", { type: "button", class: "btn-small", onClick: async () => (copy.textContent = await copyText(text) ? t("studio.copied") : t("studio.notCopied")) }, t("health.copy"));
    return h("section", { class: "card" }, h("h2", {}, t("health.help")), h("p", { class: "muted" }, t("health.helpText")), h("p", { class: "hl-msg" }, text),
      h("div", { class: "state-actions" }, copy, h("a", { class: "btn-small", href: "/api/diagnostics?kind=login", download: "SPLATS-diagnostic.zip" }, t("app.diagnostics"))));
  };
  const draw = () => {
    if (gone) return;
    const v = d.verdict, ok = v === "ok", fine = ok || v === "passing";
    mount(root, h("h1", { class: "page-title" }, t("health.title")),
      h("div", { class: ["hl", ok ? "fine" : null] },
        h("section", { class: ["card", "hl-main", fine ? "ok" : SIGN_IN.includes(v) ? "bad" : "wait"], role: "status" },
          h("div", { class: "hl-head" }, dot(fine ? true : false), h("h2", {}, t(`health.${v}.t`))),
          h("p", { class: "hl-what" }, t(`health.${v}.w`)), ok ? null : h("p", { class: "hl-do" }, t(`health.${v}.d`)),
          d.update ? h("p", { class: "hl-do" }, t("health.update", { v: d.update })) : null, actions(),
          h("p", { class: "muted hl-when" }, [ok || !d.since ? null : t("health.since", { t: when(d.since) }), d.lastOk ? t("health.lastOk", { t: when(d.lastOk) }) : null, d.nextTry && !ok ? t("health.next", { t: fmtTime(d.nextTry, L()) }) : null].filter(Boolean).join(" · "))),
        ok ? null : who(), mine(), ok || readOnly ? null : help()));
  };
  async function load() {
    d = await ctx.api.get("/api/health");
    asking = d.verdict !== "ok" && !readOnly;
    draw();
    if (!asking) return;
    // The servers take a few seconds to answer, or not to.
    const full = await ctx.api.get("/api/health?ask=1").catch(() => null);
    asking = false;
    if (full) d = full;
    draw();
  }
  await load();
  return () => (gone = true);
}
