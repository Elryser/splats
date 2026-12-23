// The break screen (1.4): after a losing streak (the stop-loss), the screen fills with orange ink that drains for
// 5 minutes, with what a break has brought you so far and how sure it is. It blocks nothing: one button, Escape or
// a new page closes it, and Settings turns it off.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { pct } from "./common.js";
import { relWordKey, sumWr } from "../reliability.js";
import { pauseAlert, pauseLeft, PAUSE_S } from "../pause_rules.js";
import { remembered } from "./filterbar.js";
import { tellAlerts } from "../captions.js";

const seen = (() => {
  const KEY = "splats.pauseSeen";
  return {
    get: () => {
      try {
        return localStorage.getItem(KEY);
      } catch {
        return null;
      }
    },
    set: (k) => {
      try {
        localStorage.setItem(KEY, k);
      } catch { /* private mode: it may come back on a reload */ }
    },
  };
})();

/** On or off on this device (Settings > Sessions and alerts). */
export const pauseScreen = remembered("pauseScreen", ["on", "off"], "on");

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** "After a break of 5 min or more: 73 % over 11 matches, not yet sure"; null before any such match. */
function statLine(fat) {
  const wr = (l) => fat?.afterLossPause?.find((b) => b.label === l)?.wr;
  const pause = wr("pause"), direct = wr("direct");
  if (!pause?.n) return null;
  return t("pause.stat", { rate: pct(pause.rate), n: pause.n, word: t(relWordKey(sumWr([pause]), direct?.rate ?? null)) });
}

/** The two waves of the surface, longer than the screen so they can slide. */
const wave = (cls) => {
  const W = 2400, n = 48, y = (x, k) => 14 + 11 * Math.sin((x / W) * Math.PI * 8 + k);
  const line = Array.from({ length: n + 1 }, (_, i) => `L${((i * W) / n).toFixed(0)} ${y((i * W) / n, cls === "back" ? 2.2 : 0).toFixed(1)}`).join(" ");
  return h("svg", { class: ["pz-wave", cls], viewBox: `0 0 ${W} 40`, preserveAspectRatio: "none", "aria-hidden": "true" }, h("path", { d: `M0 40 ${line} L${W} 40 Z` }));
};

let open = null;

/**
 * Opens the screen. `at`: when the break started (the alert), `title`: "3 défaites d'affilée"; `demo` from Settings:
 * it runs fast enough to be seen and is not remembered.
 */
export function showPause(ctx, { title, at = new Date().toISOString(), key = null, demo = false }) {
  if (open) return;
  const back = document.activeElement;
  const stat = h("p", { class: "pz-stat num" });
  const time = [h("span", { class: "pz-time num" }), h("span", { class: "pz-time num" })];
  const go = h("button", { type: "button", class: "pz-go" }, t("pause.go"));
  const text = h("p", { class: "pz-text" }, t("pause.text"));
  // The time is written twice, light over the dark and dark over the ink, and the ink's edge cuts between them.
  const ink = h("div", { class: "pz-ink", "aria-hidden": "true" }, h("div", { class: "pz-line" }, time[1]));
  const box = h("div", { class: "pz", role: "dialog", "aria-modal": "true", "aria-label": title },
    h("div", { class: "pz-top" }, h("h2", {}, title), text),
    h("div", { class: "pz-line", role: "timer" }, time[0]),
    wave("back"), wave("front"), ink,
    h("div", { class: "pz-side" }, stat, go,
      demo ? null : h("button", { type: "button", class: "pz-off", onClick: () => { pauseScreen.set("off"); close(); } }, t("pause.off"))));
  const started = Date.now();
  const tick = () => {
    const left = demo ? Math.max(0, PAUSE_S - Math.round((Date.now() - started) / 60)) : pauseLeft(at);
    for (const el of time) mount(el, clock(left));
    // From a full screen (its top holds the title) down to nothing.
    box.style.setProperty("--level", String(left / PAUSE_S));
    if (left > 0) return;
    box.classList.add("done");
    mount(text, t("pause.done"));
    clearInterval(timer);
    if (!demo) tellAlerts([{ key: "pause:over", title: t("pause.done"), body: "" }], ctx.status?.settings?.access); // 1.9.2: seen and felt too
  };
  const onKey = (e) => {
    if (e.key === "Escape") close();
  };
  const close = () => {
    clearInterval(timer);
    document.removeEventListener("keydown", onKey);
    globalThis.removeEventListener("hashchange", close);
    document.body.classList.remove("modal-open");
    box.remove();
    open = null;
    if (key) seen.set(key);
    back?.focus?.();
  };
  go.addEventListener("click", close);
  const timer = setInterval(tick, demo ? 60 : 500);
  open = close;
  document.addEventListener("keydown", onKey);
  document.body.append(box);
  document.body.classList.add("modal-open");
  tick();
  globalThis.addEventListener("hashchange", close);
  go.focus();
  ctx.api.get("/api/fatigue").then((fat) => mount(stat, statLine(fat) ?? "")).catch(() => {});
}

/** Called with the latest alerts (every 10 s): opens the screen for a losing streak whose 5 minutes still run. */
export function pauseFromAlerts(ctx, alerts) {
  if (open || pauseScreen.get() === "off") return false;
  const a = pauseAlert(alerts, seen.get());
  if (!a) return false;
  showPause(ctx, { title: a.title.replace(/^[^:：]*[:：]\s*/, ""), at: a.at, key: a.key });
  return true;
}
