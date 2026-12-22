// "What's new" (1.5), once after an update and again from Settings > Updates: one change at a time, a real capture
// close up on a flat colour, before and now, and the way to the page. What it shows: news_list.js.
import { h, mount } from "../dom.js";
import { getLang, t } from "../i18n.js";
import { NEWS, newsPicture, newsSince } from "../news_list.js";

let open = null;

/** False when there is nothing to show. */
export function showNews(list) {
  if (open || !list.length) return false;
  const back = document.activeElement;
  let i = 0, before = false;
  const box = h("div", { class: "nw", role: "dialog", "aria-modal": "true", "aria-label": t("news.label") });
  const close = () => {
    shade.remove();
    document.removeEventListener("keydown", onKey);
    globalThis.removeEventListener("hashchange", close);
    document.body.classList.remove("modal-open");
    open = null;
    back?.focus?.();
  };
  const go = (n) => {
    i = n;
    before = false;
    draw();
    box.querySelector(".nw-next").focus({ preventScroll: true });
  };
  const onKey = (e) => {
    if (e.key === "Escape") close();
    if (e.key === "ArrowRight" && i < list.length - 1) go(i + 1);
    if (e.key === "ArrowLeft" && i) go(i - 1);
    if (e.key === "Tab") {
      // The keyboard stays in the dialog.
      const all = [...box.querySelectorAll("button, a[href]")], first = all[0], last = all[all.length - 1];
      if (e.shiftKey ? document.activeElement === first : document.activeElement === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    }
  };
  const draw = () => {
    const n = list[i], last = i === list.length - 1;
    const side = (label, v) => h("button", { type: "button", "aria-pressed": before === v ? "true" : "false", onClick: () => { before = v; draw(); box.querySelector(".nw-sides [aria-pressed='true']").focus(); } }, label);
    mount(box,
      h("div", { class: "nw-pic", style: { background: n.ground } },
        n.before ? h("div", { class: "nw-sides", role: "group", "aria-label": t("news.compare") }, side(t("news.before"), true), side(t("news.now"), false)) : null,
        h("img", { src: newsPicture(n.id, getLang(), before), alt: before ? t("news.altBefore", { what: t(`news.${n.id}.t`) }) : t(`news.${n.id}.t`), width: 1192, height: 904 })),
      h("div", { class: "nw-text" },
        h("div", { class: "nw-top" }, h("span", { class: "muted" }, t("news.in", { v: n.v })), h("button", { type: "button", class: "nw-x", "aria-label": t("common.close"), onClick: close }, "×")),
        h("div", { class: "nw-words", "aria-live": "polite" }, h("h2", {}, t(`news.${n.id}.t`)), h("p", {}, t(`news.${n.id}.x`)),
          n.link ? h("a", { href: n.link, onClick: close }, `${t("news.open")} →`) : null),
        h("div", { class: "nw-foot" },
          h("div", { class: "nw-dots" }, list.map((x, k) => h("button", { type: "button", "aria-label": t(`news.${x.id}.t`), "aria-current": k === i ? "true" : null, onClick: () => go(k) }, h("i", {})))),
          h("button", { type: "button", class: "nw-next", onClick: () => (last ? close() : go(i + 1)) }, t(last ? "news.end" : "news.next")))));
    // The next pictures, so that turning the page never shows a hole.
    for (const x of [n, list[i + 1]].filter(Boolean)) for (const b of x.before ? [false, true] : [false]) new Image().src = newsPicture(x.id, getLang(), b);
  };
  const shade = h("div", { class: "modal-back nw-back", onClick: (e) => { if (e.target === shade) close(); } }, box);
  draw();
  open = close;
  document.addEventListener("keydown", onKey);
  globalThis.addEventListener("hashchange", close);
  document.body.append(shade);
  document.body.classList.add("modal-open");
  box.querySelector(".nw-next").focus({ preventScroll: true });
  return true;
}

export const newsAfter = (from, to) => showNews(newsSince(from, to));
/** From the settings: the last ones, whatever was seen. */
export const newsAgain = (version) => showNews(newsSince("0", version, NEWS));
