// The three moments a page has nothing to show yet (1.4): it loads (a skeleton in the page's shape, not a word), it
// has too few matches (what is missing, as a level that fills), it failed (what happened, what is safe, a retry).
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { vial } from "./vial.js";

const bone = (w, hgt, cls) => h("span", { class: ["bone", cls], style: { width: w, height: `${hgt}px` } });
const boneCard = (...kids) => h("div", { class: "card bone-card" }, ...kids);

/** "page": a title, a bar and cards; "card": the inside of one card. Screen readers hear "Loading…". */
export function loading(kind = "page") {
  const cards = [0, 1, 2].map(() => boneCard(bone("55%", 20), bone("80%", 12), bone("100%", 96, "block"), bone("65%", 12)));
  return h("div", { class: ["bones", kind === "card" ? "inner" : null], role: "status", "aria-label": t("common.loading") },
    kind === "card"
      ? [bone("40%", 20), bone("100%", 120, "block"), bone("70%", 12), bone("55%", 12)]
      : [bone("260px", 34), bone("100%", 46, "pill"), h("div", { class: "bone-row" }, cards), boneCard(bone("30%", 20), bone("100%", 180, "block"))]);
}

/** How many matches are there and how many it takes: a level that fills, and the count to go. */
export function needGauge(have, need) {
  const rate = need ? have / need : 0;
  // The count stands in the empty half of the jar, or in the ink once it is past the middle: never across its edge.
  return h("div", { class: "need" },
    h("div", { class: ["need-glass", rate >= 0.5 ? "in-ink" : null] }, vial({ w: 330, h: 74, rate, cls: ["ink-tone", "up", "solid"], rc: 18 }),
      h("strong", { class: "num" }, t("state.of", { have, need }))));
}

/** A block with nothing to show: what is missing and what to do. `need` draws the gauge. */
export function emptyState({ title, text = null, have = null, need = null, action = null, card = false }) {
  const body = [h("h2", { class: "state-title" }, title), need ? needGauge(have ?? 0, need) : null, text ? h("p", { class: "muted state-text" }, text) : null, action];
  return h(card ? "section" : "div", { class: [card ? "card" : null, "state"] }, body);
}

/** How many matches there are at all (app.js says so at each status). */
let stored = null;
export const setStored = (n) => void (stored = n);

/** No match for the filters of a page: open them all again. Without a single match, there is nothing to open. */
export function noMatch(onWiden) {
  if (stored === 0) return emptyState({ title: t("state.noneTitle"), text: t("state.noneText") });
  return emptyState({
    title: t("state.emptyFilters"), text: t("state.emptyFiltersText"),
    action: onWiden ? h("button", { type: "button", class: "btn-small primary", onClick: onWiden }, t("state.widen")) : null,
  });
}

/** True when the page could not reach SPLATS itself (the program is closed or restarting), not an error in it. */
export const isOffline = (e) => e instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(String(e?.message ?? ""));

const RETRY_S = 10;

/**
 * A page that failed. When SPLATS does not answer (closed, restarting after an update), it tries again by itself
 * every 10 s; the count is on screen, and it stops as soon as the card leaves the page.
 */
export function errorCard(e, retry) {
  const off = isOffline(e);
  const auto = h("span", { class: "muted small-note", role: "status" });
  const card = h("section", { class: "card state state-error", role: "alert" },
    h("h2", { class: "state-title" }, t(off ? "state.offlineTitle" : "state.errorTitle")),
    h("p", { class: "muted state-text" }, t(off ? "state.offlineText" : "state.errorSafe")),
    off ? null : h("p", { class: "dim small-note" }, t("common.error", { msg: e?.message ?? String(e) })),
    h("div", { class: "state-actions" }, h("button", { type: "button", class: "btn-small primary", onClick: () => { clearInterval(timer); retry(); } }, t("common.retry")), auto));
  let left = RETRY_S, timer = null;
  if (off) {
    const tick = () => mount(auto, t("state.auto", { n: left }));
    tick();
    timer = setInterval(() => {
      if (!card.isConnected) return clearInterval(timer);
      if (--left > 0) return tick();
      clearInterval(timer);
      retry();
    }, 1000);
  }
  return card;
}
