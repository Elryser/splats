// Writing to SPLATS (1.9.2), from the search: what is typed goes to the assistant, its answer shows here, and the next
// question follows from it. Nothing is written down: the exchanges are only in this window, while it is open.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";

const KEEP_MS = 3 * 60_000, MOST = 12, DICTATE_MS = 14_000;
let said = [], at = 0;

/** Whether SPLATS can be written to from here: on the PC, once the assistant is installed. */
export const canAsk = (status) => !!status?.assistant && !status.readOnly;
/** A question, or a name to look for? Writings without spaces go by their length. */
export const isQuestion = (q) => /[?？]\s*$/.test(q) || q.trim().split(/\s+/).length > 2 || (/[\u3040-\u30ff\u4e00-\u9fff]/.test(q) && q.trim().length > 6);

/**
 * The exchanges, for the search's box. `clear`: empties the field; `gone`: what to do with an answer that comes once the
 * search is closed (it was an order: the page has changed).
 */
export function talkBox(ctx, { clear, close, gone }) {
  const box = h("div", { class: "ask", role: "log", "aria-live": "polite" });
  const draw = () => {
    box.hidden = !said.length;
    mount(box, said.map((x) => [
      h("p", { class: "ask-me" }, x.q),
      x.parts ? h("div", { class: "ask-it" }, h("p", {}, x.parts.join(" ") || t("pal.done")),
        x === said[said.length - 1] && (x.next?.length || x.page) ? h("div", { class: "ask-next" },
          x.page && location.hash.slice(2) !== x.page ? h("button", { type: "button", class: "btn-small", onClick: () => (close(), ctx.navigate(`#/${x.page}`)) }, t("pal.askPage")) : null,
          (x.next ?? []).map((q) => h("button", { type: "button", class: "btn-small", onClick: () => ask(q) }, q))) : null) : h("p", { class: "ask-it ask-wait", role: "status" }, t("pal.askWait")),
    ]));
    box.scrollTop = box.scrollHeight;
  };
  async function ask(q) {
    const x = { q, parts: null };
    said = [...said, x].slice(-MOST);
    clear();
    draw();
    const r = await ctx.api.post("/api/micro/ask", { text: q }).catch(() => null);
    x.parts = r?.parts?.map((p) => p.text) ?? [t("pal.askNone")];
    x.next = r?.next;
    x.page = r?.page;
    at = Date.now();
    if (box.isConnected) draw();
    else if (x.parts.length && !r?.done) gone(x.parts.join(" "));
  }
  if (Date.now() - at > KEEP_MS) said = [];
  draw();
  return { box, ask, talking: () => said.length > 0 };
}

/** The microphone of the search: a click, then what is said is written in the field. Null while the microphone is not in use. */
export function micButton(ctx, input, { chat = false } = {}) {
  if (ctx.status?.assistant !== "talk" || ctx.status.readOnly) return null;
  let timer = 0;
  const before = input.placeholder;
  const b = h("button", { type: "button", class: "pal-mic", "aria-pressed": "false", "aria-label": t(chat ? "bubble.mic" : "pal.mic"), title: t(chat ? "bubble.mic" : "pal.mic"), onClick: () => set(b.getAttribute("aria-pressed") !== "true", true) },
    h("svg", { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "aria-hidden": "true" }, h("rect", { x: 9, y: 3, width: 6, height: 11, rx: 3 }), h("path", { d: "M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" })));
  const set = (on, tell) => {
    clearTimeout(timer);
    b.setAttribute("aria-pressed", String(on));
    input.placeholder = on ? t("pal.listening") : before;
    if (tell) ctx.api.post("/api/micro/dictate", { on, chat }).catch(() => {});
    if (on) timer = setTimeout(() => set(false, true), DICTATE_MS);
    input.focus();
  };
  // The engine has heard: the assistant's script writes it in the field.
  input.addEventListener("input", () => b.getAttribute("aria-pressed") === "true" && set(false, false));
  return b;
}
