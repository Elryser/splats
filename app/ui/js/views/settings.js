// Settings: language, sync, sessions and stop-loss, notifications, rotation alerts.
import { h, mount } from "../dom.js";
import { restoreButton } from "./backupui.js";
import { getLang, t } from "../i18n.js";

const RULES = ["zones", "tower", "rainmaker", "clams"];
const MODES = ["x", "anarchy_series"];

export async function render(root, ctx) {
  const s = await ctx.api.get("/api/settings");
  const msg = h("span", { class: "dim", "aria-live": "polite" });
  const save = async (patch) => {
    try {
      Object.assign(s, await ctx.api.post("/api/settings", patch));
      msg.textContent = t("settings.saved");
    } catch {
      msg.textContent = t("common.error");
    }
  };
  const num = (value, min, max, onChange, label) => {
    const el = h("input", { class: "input small num", type: "number", min, max, value, "aria-label": label, style: { width: "84px" } });
    el.addEventListener("change", () => onChange(Number(el.value)));
    return el;
  };
  const check = (checked, onChange, label) => {
    const el = h("input", { type: "checkbox", checked });
    el.addEventListener("change", () => onChange(el.checked));
    return h("label", { class: "set-check" }, el, label);
  };
  const row = (label, control, help) =>
    h("div", { class: "set-row" }, h("div", {}, h("strong", {}, label), help ? h("p", { class: "muted set-help" }, help) : null), control);
  const sl = () => ({ ...s.stopLoss });
  mount(root,
    h("div", { class: "between" }, h("h1", { class: "page-title" }, t("settings.title")), msg),
    h("section", { class: "card" },
      h("h2", {}, t("settings.general")),
      row(t("settings.lang"), h("div", { class: "chip-group" }, ["fr", "en"].map((l) =>
        h("button", { type: "button", class: "btn-small", "aria-pressed": getLang() === l ? "true" : "false", onClick: async () => {
          await ctx.api.post("/api/settings", { lang: l }).catch(() => {});
          ctx.setLang(l);
        } }, l === "fr" ? "Français" : "English")))),
      row(t("settings.syncInterval"), num(s.syncIntervalMin, 3, 15, (v) => save({ syncIntervalMin: v }), t("settings.syncInterval")), t("settings.syncIntervalHelp")),
      row(t("settings.autostart"), check(s.autostart, (v) => save({ autostart: v }), t("settings.on")))),
    h("section", { class: "card" },
      h("h2", {}, t("settings.sessions")),
      row(t("settings.gap"), num(s.sessionGapMin, 10, 60, (v) => save({ sessionGapMin: v }), t("settings.gap")), t("settings.gapHelp")),
      row(t("settings.lossStreak"), h("div", { class: "set-inline" },
        check(s.stopLoss.lossStreakOn, (v) => save({ stopLoss: { ...sl(), lossStreakOn: v } }), t("settings.on")),
        num(s.stopLoss.lossStreak, 2, 10, (v) => save({ stopLoss: { ...sl(), lossStreak: v } }), t("settings.lossStreak"))), t("settings.lossStreakHelp")),
      row(t("settings.xpDrop"), h("div", { class: "set-inline" },
        check(s.stopLoss.xpDropOn, (v) => save({ stopLoss: { ...sl(), xpDropOn: v } }), t("settings.on")),
        num(s.stopLoss.xpDrop, 10, 300, (v) => save({ stopLoss: { ...sl(), xpDrop: v } }), t("settings.xpDrop"))), t("settings.xpDropHelp")),
      row(t("settings.notify"), check(s.notify, (v) => save({ notify: v }), t("settings.on")), t("settings.notifyHelp"))),
    h("section", { class: "card" },
      h("h2", {}, t("settings.rotationAlerts")),
      h("p", { class: "muted set-help" }, t("settings.rotationAlertsHelp")),
      h("div", { class: "set-grid" }, MODES.map((m) =>
        h("div", {}, h("strong", {}, t(`modes.${m}`)),
          RULES.map((r) => check(s.rotationAlerts.includes(`${m}:${r}`), (v) => {
            const key = `${m}:${r}`;
            const next = v ? [...new Set([...s.rotationAlerts, key])] : s.rotationAlerts.filter((x) => x !== key);
            save({ rotationAlerts: next });
          }, t(`rules.${r}`))))))),
    patchesCard(s, save, msg),
    backupCard(ctx));
}

function backupCard(ctx) {
  return h("section", { class: "card" },
    h("h2", {}, t("backup.title")),
    h("p", { class: "muted set-help" }, t("backup.help")),
    h("div", { class: "patch-row" },
      h("a", { class: "btn-small primary", href: "/api/backup", download: "" }, t("backup.download")),
      h("a", { class: "btn-small", href: "/api/export.csv", download: "" }, t("backup.csv"))),
    restoreButton(ctx, () => ctx.refreshStatus?.()));
}

function patchesCard(s, save, msg) {
  const list = h("div", {});
  const drawList = () => {
    list.replaceChildren(...s.patches.map((p) =>
      h("div", { class: "patch-row" },
        h("code", {}, p.version), h("span", { class: "dim" }, p.date),
        h("button", { type: "button", class: "btn-small", onClick: async () => {
          await save({ patches: s.patches.filter((x) => x.version !== p.version) });
          drawList();
        } }, t("settings.patchRemove")))));
  };
  drawList();
  const version = h("input", { class: "input small", placeholder: "12.1.0", "aria-label": t("settings.patchVersion"), style: { width: "96px" } });
  const date = h("input", { class: "input small", type: "date", "aria-label": t("settings.patchDate"), style: { width: "150px" } });
  const add = h("button", { type: "button", class: "btn-small", onClick: async () => {
    const v = version.value.trim(), d = date.value;
    if (!/^\d{1,2}\.\d{1,2}\.\d{1,2}$/.test(v) || !/^\d{4}-\d{2}-\d{2}$/.test(d)) {
      msg.textContent = t("settings.patchBad");
      return;
    }
    await save({ patches: [...s.patches.filter((x) => x.version !== v), { version: v, date: d }] });
    version.value = "";
    date.value = "";
    drawList();
  } }, t("settings.patchAdd"));
  return h("section", { class: "card" },
    h("h2", {}, t("settings.patches")),
    h("p", { class: "muted set-help" }, t("settings.patchesHelp")),
    list,
    h("div", { class: "patch-row" }, version, date, add));
}
