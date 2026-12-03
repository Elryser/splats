import { h } from "../dom.js";
import { t, getLang } from "../i18n.js";
import { fmtDateTime, fmtDelta, fmtNum, fmtPct, fmtTime } from "../format.js";

export const RANKED = ["zones", "tower", "rainmaker", "clams"];
export const GROUPS = [
  { id: "x", color: "var(--mode-x)", icon: "M5 5l14 14M19 5L5 19" },
  { id: "anarchy", color: "var(--mode-anarchy)", icon: "M12 3l3 6 6 1-4.5 4 1 6-5.5-3-5.5 3 1-6L3 10l6-1z" },
  { id: "turf", color: "var(--mode-turf)", icon: "M4 20l8-16 8 16M7 14h10" },
  { id: "private", color: "var(--mode-private)", icon: "M5 11h14v9H5zM8 11V7a4 4 0 0 1 8 0v4" },
];
export const INKSIGHT_URL = "https://inksight.live/";

export const L = () => getLang();
export const pct = (r) => fmtPct(r, L());
export const num = (v, d = 0) => fmtNum(v, d, L());
export const delta = (v, d = 1) => fmtDelta(v, d, L());

export function resultPill(m) {
  const label = m.outcome === "win" ? t("outcome.win") : m.outcome === "loss" ? t("outcome.loss") : t("outcome.excluded");
  const ko = m.knockout ? ` · ${t("outcome.ko")}` : "";
  return h("span", { class: `pill ${m.outcome}` }, label + ko);
}

export function resBox(m) {
  const label = m.outcome === "win" ? t("outcome.win") : m.outcome === "loss" ? t("outcome.loss") : t("outcome.excluded");
  return h("span", { class: `res ${m.outcome}`, "aria-label": t(`outcome.${m.outcome}Long`) }, label);
}

export function xpDelta(m) {
  if (m.xpBefore == null || m.xpAfter == null) return null;
  return Math.round((m.xpAfter - m.xpBefore) * 10) / 10;
}

export function chips(options, current, onPick, label) {
  return h("div", { class: "chip-group", role: "group", "aria-label": label },
    options.map((o) => h("button", { type: "button", class: "btn-small", "aria-pressed": o.id === current ? "true" : "false", onClick: () => onPick(o.id) }, o.label)));
}

export function modeIcon(g, size = 30) {
  return h("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: g.color, "stroke-width": "2.2", "aria-hidden": "true" }, h("path", { d: g.icon }));
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Small MMR form used on the XP page and on the match sheet. */
export function mmrForm(api, key, current, onSaved) {
  const input = h("input", { class: "input small num", type: "number", min: "1000", max: "4000", step: "1", value: current ?? "", "aria-label": t("xp.mmrHelp"), title: t("xp.mmrHelp") });
  const msg = h("span", { class: "dim", style: { fontSize: "12px" } });
  const form = h("form", { style: { display: "inline-flex", gap: "6px", alignItems: "center" }, onSubmit: async (e) => {
    e.preventDefault();
    try {
      await api.post(`/api/matches/${encodeURIComponent(key)}/mmr`, { value: Number(input.value) });
      msg.textContent = t("xp.saved");
      msg.className = "ok";
      onSaved?.(Number(input.value));
    } catch {
      msg.textContent = t("xp.invalid");
      msg.className = "error";
    }
  } }, input, h("button", { type: "submit", class: "btn-small" }, t("xp.save")), msg);
  return form;
}

/** Time only for today's matches, day + time otherwise. */
export function when(iso) {
  const d = new Date(iso), now = new Date();
  return d.toDateString() === now.toDateString() ? fmtTime(iso, L()) : fmtDateTime(iso, L());
}
