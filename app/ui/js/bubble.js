// The chat bubble (1.9.3): at the bottom right of every page while the player's own language model is on. What is said is kept
// by the engine as long as SPLATS runs, so it is still there after a change of page; nothing of it is written on the PC. The
// page the player is on goes with the question, unless they say no, and never the pages that hold keys or names.
import { h, mount } from "./dom.js";
import { t } from "./i18n.js";
import { lines as mdLines } from "./discord_md.js";
import { levelClass, rateClass } from "./reliability.js";
import { micButton } from "./views/ask.js";
import { oopsPanel } from "./oops.js";

const SEE = "splats.bubble.see", PRIVATE = /^(settings|discord|studio|welcome)/, NEAR = 90;
const P = { fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" };
const svg = (d, size = 20) => h("svg", { width: size, height: size, viewBox: "0 0 24 24", ...P }, d.map((x) => h("path", { d: x })));
const ICON = {
  talk: ["M20.500 11.600a8 8 0 0 1-8.200 7.900 8.600 8.600 0 0 1-3.600-.8L4 20l1.300-4.200a7.600 7.600 0 0 1-1-3.800 8 8 0 0 1 8-7.900 8 8 0 0 1 8.200 7.500z"], close: ["M6 6l12 12M18 6L6 18"], down: ["M6 9l6 6 6-6"], pen: ["M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"],
  send: ["M5 12h14M13 6l6 6-6 6"], eye: ["M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z", "M12 14.800a2.800 2.800 0 1 0 0-5.600 2.800 2.800 0 0 0 0 5.600z"], blind: ["M4 4l16 16M9.500 5.900A9 9 0 0 1 12 5.500C18 5.500 21.500 12 21.500 12a16 16 0 0 1-3 3.700M6.300 7.300A15.500 15.500 0 0 0 2.500 12S6 18.500 12 18.500a9 9 0 0 0 4-1"],
};
/** "gemini-3.8-flash" as people write it: "Gemini 3.8 Flash". A model of one's own keeps its name. */
export function modelName(id, provider) {
  if (provider === "other") return id;
  const s = id.replace(/^models\//, "").replace(/-?\d{4}-?\d{2}-?\d{2}$|-latest$|-\d{3}$/g, "").replace(/(\d)-(?=\d(\b|$))/g, "$1.").replace(/[-_]+/g, " ");
  return s.replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/^Gpt\b ?/, "GPT ");
}
export const modelKind = (id) => (/(^|[-:])(flash|mini|nano|haiku|small|lite|luna)(-|$)/i.test(id) ? "quick" : /(^|-)(pro|opus|large|ultra|fable|max)(-|$)|^o\d/i.test(id) ? "deep" : null);
/** What the player may ask first, on this page. */
export function firstQuestions(page) {
  const view = page.split("/")[0], own = { maps: "maps", match: "match", session: "session", xp: "xp", team: "team", rotations: "now", home: "now" }[view] ?? (PRIVATE.test(page) ? null : "explain");
  return [...new Set([own, "start", "last", "now"].filter(Boolean))].slice(0, 3);
}
/** A rate takes the colour it has everywhere; its number of matches tells whether it is pale. */
export function cardClass(c) {
  const v = Number(/(\d+(?:[.,]\d+)?)\s*%/.exec(c.value)?.[1]?.replace(",", ".")), n = Number(/\d+/.exec(c.note)?.[0] ?? NaN);
  return !c.wr || Number.isNaN(v) ? "" : Number.isNaN(n) ? rateClass(v / 100) : levelClass({ rate: v / 100, n });
}

// ---------------------------------------------------------------- what is on screen

const pageNow = () => location.hash.slice(2) || "home";
const seeing = () => {
  try {
    return localStorage.getItem(SEE) !== "0";
  } catch {
    return true;
  }
};
const titleNow = () => document.querySelector("main h1")?.textContent.trim() || document.title;
function scopeNow() {
  const line = document.querySelector("main .fbar-line")?.textContent.replace(/\s+/g, " ").trim();
  return line || [...document.querySelectorAll('main .fbar [aria-pressed="true"]')].map((b) => b.textContent.trim()).filter(Boolean).slice(0, 2).join(", ");
}
/** The page as the assistant reads it; its name alone when it must not be read, or when the player would rather not. */
async function screenNow() {
  const page = pageNow(), title = titleNow();
  if (!seeing()) return null;
  if (PRIVATE.test(page)) return { page, title, scope: "", blocks: [] };
  const read = await import("/api/micro/read.js").catch(() => null), blocks = read ? read.blocks(document.querySelector("main")).map(({ title: name, lines }) => ({ title: name, lines })) : [];
  return { page, title, scope: scopeNow(), blocks };
}

// ---------------------------------------------------------------- the words of an answer

const TAGS = { b: "strong", i: "em", s: "s", u: "u", code: "code" };
const piece = (x) => (typeof x === "string" ? x : TAGS[x.k] ? h(TAGS[x.k], {}, x.in.map(piece)) : x.in ? x.in.map(piece) : x.name ?? "");
/** Paragraphs and lists; an address stays words: nothing leads out of SPLATS. */
export function wordsOf(text) {
  const out = [];
  for (const l of mdLines(text)) {
    if (l.as === "item") {
      if (out.at(-1)?.localName !== "ul") out.push(h("ul", {}));
      out.at(-1).append(h("li", {}, l.in.map(piece)));
    } else if (l.in.length) out.push(h("p", {}, l.in.map(piece)));
  }
  return out;
}

// ---------------------------------------------------------------- the bubble

let bubble = null;
/** Follows the settings: called with each status. `env`: what the assistant may ask of the window. */
export function followBubble(ctx, env) {
  const want = !!ctx.status?.bubble && !ctx.status.readOnly;
  if (want === !!bubble) return bubble?.refresh();
  if (want) bubble = build(ctx, env);
  else {
    bubble.end();
    bubble = null;
  }
}

function build(ctx, env) {
  const { api } = ctx;
  let open = false, said = [], ai = null, steps = [], waiting = null, models = null, menu = false, all = false, stop = null, news = false, drawnPage = "", oops = false;
  const log = h("div", { class: "bub-log", role: "log", "aria-live": "polite" }), sees = h("div", { class: "bub-sees" }), modelBox = h("div", { class: "bub-model" });
  const field = h("textarea", { class: "bub-field", rows: 1, maxlength: 2000, placeholder: t("bubble.write"), "aria-label": t("bubble.write") }), go = h("button", { type: "submit", class: "bub-go" });
  const form = h("form", { class: "bub-form", onSubmit: (e) => {
    e.preventDefault();
    if (waiting) return stop?.abort();
    const q = field.value.trim();
    if (q) ask(q);
  } }, field, micButton(ctx, field, { chat: true }), go);
  const button = h("button", { type: "button", class: "bub-open", "aria-expanded": "false", onClick: () => set(!open) });
  const box = h("section", { class: "bub-box", role: "dialog", "aria-label": "SPLATS", hidden: true }, h("header", {}, h("strong", {}, "SPLATS"), modelBox,
    h("button", { type: "button", class: "bub-ico", title: t("bubble.new"), "aria-label": t("bubble.new"), onClick: fresh }, svg(ICON.pen)), h("button", { type: "button", class: "bub-ico", title: t("bubble.close"), "aria-label": t("bubble.close"), onClick: () => set(false) }, svg(ICON.close))), log, sees, form);
  const root = h("div", { class: "bub" }, box, button);

  // ---------------------------------------------------------------- open, closed

  const drawButton = () => {
    mount(button, svg(open ? ICON.down : ICON.talk, 27), news && !open ? h("i", {}) : null);
    button.setAttribute("aria-label", t(open ? "bubble.close" : "bubble.open"));
    button.title = t(open ? "bubble.close" : "bubble.open");
    button.setAttribute("aria-expanded", String(open));
  };
  function set(v) {
    open = v, news = false, menu = false;
    box.hidden = !v;
    document.body.classList.toggle("bub-in", v);
    drawButton();
    if (!v) return button.focus({ preventScroll: true });
    draw(true);
    field.focus({ preventScroll: true });
    load();
  }
  async function load() {
    const r = await api.get("/api/micro/chat").catch(() => null);
    if (!r?.lines || waiting) return;
    const changed = JSON.stringify(r.lines) !== JSON.stringify(said);
    said = r.lines, ai = r.ai;
    draw(changed);
    if (!models) await list();
  }
  const list = async () => {
    models = await api.get("/api/micro/ai/models").catch(() => null);
    drawModel();
  };
  async function fresh() {
    stop?.abort();
    const r = await api.del("/api/micro/chat").catch(() => null);
    said = [], ai = r?.ai ?? ai, oops = false;
    mount(log);
    draw(true);
    field.focus();
  }

  // ---------------------------------------------------------------- a question

  async function ask(q) {
    if (waiting) return;
    if (oops) oops = false, mount(log);
    field.value = "";
    grow();
    steps = [], waiting = q, stop = new AbortController();
    draw(true);
    let line = null;
    try {
      const screen = await screenNow(), r = await fetch("/api/micro/chat", { method: "POST", headers: { "content-type": "application/json", "x-splats": "1" }, body: JSON.stringify({ text: q, screen }), signal: stop.signal });
      const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
      for (let rest = "";;) {
        const { value, done } = await reader.read();
        if (done) break;
        const l = (rest + value).split("\n");
        rest = l.pop();
        for (const x of l.filter(Boolean).map((y) => JSON.parse(y))) {
          if (x.line) line = x.line;
          else if (x.step) steps.push(x.step), draw();
        }
      }
    } catch { /* stopped, or the engine is gone: told below */ }
    const stopped = stop.signal.aborted;
    waiting = stop = null;
    line ??= { reply: null, error: stopped ? "stopped" : "failed" };
    said = [...said, { ...line, q }];
    if (!open) news = true, drawButton();
    draw();
    const r = await api.get("/api/micro/chat").catch(() => null);
    if (r?.ai) ai = r.ai, drawFoot(), drawModel();
  }
  const show = async (o) => {
    const m = await import("/api/micro/pilot.js").catch(() => null);
    if (m) await m.obey({ do: "open", page: o.page, tab: o.tab, filter: o.filter }, env).catch(() => {});
    else ctx.navigate(`#/${o.page}`);
  };

  // ---------------------------------------------------------------- drawing

  const small = (label, onClick) => h("button", { type: "button", class: "btn-small", onClick }, label);
  const cards = (r) => (r.cards.length ? h("div", { class: "bub-cards" }, r.cards.map((c) => h("div", {}, h("span", {}, c.title), h("b", { class: cardClass(c) }, c.value), c.note ? h("small", {}, c.note) : null))) : null);
  function answer(x, last) {
    const r = x.reply;
    if (!r) {
      const e = x.error ?? "failed", own = ["full", "failed", "down", "stopped", "busy"].includes(e), fix = ["key", "credit", "model", "full", "net", "url", "off"].includes(e);
      return h("div", { class: "bub-it" }, h("p", { class: e === "stopped" ? "muted" : "bub-bad" }, t(own ? `bubble.err.${e}` : ["key", "credit", "model", "refused", "net", "empty", "url"].includes(e) ? `micro.ai.err.${e}` : "bubble.err.failed")),
        last ? h("div", { class: "bub-next" }, small(t("bubble.retry"), () => (said = said.slice(0, -1), ask(x.q))), fix ? small(t("bubble.settings"), () => ctx.navigate("#/settings/voice")) : null) : null);
    }
    return h("div", { class: "bub-it" }, wordsOf(r.text), cards(r), wordsOf(r.after ?? ""),
      r.open.length || (last && r.ask.length) ? h("div", { class: "bub-next" }, r.open.map((o) => small(o.label || t("pal.askPage"), () => show(o))), last ? r.ask.map((q) => small(q, () => ask(q))) : null) : null,
      r.used.length ? h("details", { class: "bub-used", onToggle: (e) => e.target.open && e.target.scrollIntoView({ block: "nearest" }) }, h("summary", {}, t("bubble.looked", { n: r.used.length })), r.used.map((u) => h("div", {}, h("b", {}, u.what || t("bubble.step.count")), h("p", {}, u.got.length > 900 ? `${u.got.slice(0, 900)}…` : u.got)))) : null);
  }
  const wait = () => {
    const l = steps.filter((s) => s.kind !== "think"), now = steps.at(-1) ?? { kind: "think", text: "" };
    const row = (s, on) => h("li", { class: on ? "on" : null }, h("span", {}, t(`bubble.step.${s.kind}`)), s.text ? h("em", {}, s.text) : null);
    return h("ul", { class: "bub-wait", role: "status" }, l.filter((s) => s !== now).slice(-4).map((s) => row(s, false)), row(now, true));
  };
  const hello = () => h("div", { class: "bub-hello" }, h("h2", {}, t("bubble.hello")), h("p", {}, t("bubble.helloHelp")), h("div", { class: "bub-next" }, firstQuestions(pageNow()).map((k) => small(t(`bubble.q.${k}`), () => ask(t(`bubble.q.${k}`))))),
    ai ? h("p", { class: "muted" }, ai.local ? t("bubble.whereLocal") : t("bubble.where", { p: ai.provider === "other" ? "—" : t(`micro.ai.p.${ai.provider}`) })) : null);
  /** `down`: at its end whatever was being read; else only when the player was there already. */
  function draw(down = false) {
    if (!open) return;
    // 1.9.4: a word about SPLATS itself takes the place of the conversation, which is still there behind it.
    if (oops) return void (log.querySelector(".bub-oops") || mount(log, oopsPanel({ page: pageNow(), version: ctx.status?.version ?? "", draft: field.value.trim(), done: () => (oops = false, draw(true)) })));
    const near = down || log.scrollHeight - log.scrollTop - log.clientHeight < NEAR;
    mount(log, !said.length && !waiting ? hello() : null, said.map((x, i) => [h("p", { class: "bub-me" }, x.q), answer(x, i === said.length - 1 && !waiting)]), waiting ? [h("p", { class: "bub-me" }, waiting), wait()] : null);
    // A long answer is read from its beginning.
    const it = waiting ? null : log.querySelector(".bub-it:last-child");
    if (near) log.scrollTop = it && it.offsetHeight > log.clientHeight ? it.offsetTop - log.offsetTop - 60 : log.scrollHeight;
    drawFoot();
    drawModel();
  }
  function drawFoot() {
    const page = pageNow(), closed = PRIVATE.test(page), on = seeing();
    drawnPage = `${page} ${titleNow()}`;
    mount(sees, h("button", { type: "button", "aria-pressed": String(on), title: t("bubble.seeHelp"), onClick: () => {
      try {
        localStorage.setItem(SEE, on ? "0" : "1");
      } catch { /* storage unavailable */ }
      drawFoot();
    } }, svg(on && !closed ? ICON.eye : ICON.blind, 16), h("span", {}, !on ? t("bubble.seesNot") : closed ? t("bubble.private") : t("bubble.sees", { page: titleNow() }))),
      h("button", { type: "button", class: "bub-off", onClick: () => (oops = !oops, oops || mount(log), draw(true)) }, t("oops.title")),
      ai ? h("span", {}, ai.cap ? t("bubble.used", { n: ai.used, max: ai.cap }) : t("bubble.usedFree", { n: ai.used })) : null);
    go.classList.toggle("stop", !!waiting);
    go.setAttribute("aria-label", t(waiting ? "bubble.stop" : "bubble.send"));
    go.title = t(waiting ? "bubble.stop" : "bubble.send");
    mount(go, waiting ? h("i", {}) : svg(ICON.send));
  }

  // ---------------------------------------------------------------- its model

  async function change(part) {
    if ("provider" in part) models = null;
    all = false, menu = "provider" in part;
    drawModel();
    await api.post("/api/micro/ai", part).catch(() => {});
    const r = await api.get("/api/micro/chat").catch(() => null);
    ai = r?.ai ?? ai;
    if ("provider" in part) await list();
    else drawModel();
    if (!waiting && !said.length) draw();
  }
  function drawModel() {
    if (!ai) return mount(modelBox);
    const name = ai.model ? modelName(ai.model, ai.provider) : t("micro.ai.auto"), had = modelBox.contains(document.activeElement);
    const item = (label, sub, on, part) => h("button", { type: "button", role: "menuitemradio", "aria-checked": String(on), onClick: () => change(part) }, h("span", {}, h("b", {}, label), sub ? h("small", {}, sub) : null), on ? h("i", {}) : null);
    const ids = all ? models?.list ?? [] : [...new Set([...models?.short ?? [], ...(ai.model ? [ai.model] : [])])], others = [...ai.linked, ...(ai.provider !== "other" && !ai.linked.includes("other") ? ["other"] : [])];
    const pick = h("button", { type: "button", class: "bub-pick", "aria-haspopup": "menu", "aria-expanded": String(menu), title: t("bubble.m.pick"), onClick: () => (menu = !menu, drawModel()) }, h("span", {}, name), svg(ICON.down, 15));
    mount(modelBox, pick, menu ? h("div", { class: "bub-menu", role: "menu", "aria-label": t("bubble.m.pick") },
      item(t("micro.ai.auto"), models?.auto ? modelName(models.auto, ai.provider) : t("micro.ai.modelHelp"), !ai.model, { model: "" }),
      !models ? h("p", { class: "muted" }, t("bubble.m.wait")) : models.error ? h("p", { class: "bub-bad" }, t(["key", "credit", "net", "refused", "busy"].includes(models.error) ? `micro.ai.err.${models.error}` : "bubble.err.down")) : null,
      ids.map((id) => item(modelName(id, ai.provider), modelKind(id) ? t(`bubble.m.${modelKind(id)}`) : null, id === ai.model, { model: id })),
      !all && (models?.list.length ?? 0) > ids.length ? h("button", { type: "button", class: "bub-all", onClick: () => (all = true, drawModel()) }, t("bubble.m.all", { n: models.list.length })) : null,
      others.length ? h("div", { class: "bub-sep", role: "separator" }) : null, others.map((p) => item(t(`micro.ai.p.${p}`), p === "other" ? t("bubble.m.local") : null, false, { provider: p }))) : null);
    if (had) (menu ? modelBox.querySelector("[aria-checked=true]") ?? modelBox.querySelector(".bub-menu button") : modelBox.querySelector(".bub-pick"))?.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- the keyboard, the page around it

  function grow() {
    field.style.height = "auto";
    field.style.height = `${Math.min(132, field.scrollHeight)}px`;
  }
  field.addEventListener("input", grow);
  field.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    form.requestSubmit();
  });
  box.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    if (menu) menu = false, drawModel();
    else set(false);
  });
  const aside = (e) => menu && !modelBox.contains(e.target) && (menu = false, drawModel()), moved = () => setTimeout(() => open && `${pageNow()} ${titleNow()}` !== drawnPage && (said.length || waiting ? drawFoot() : draw()), 700);
  const heard = (e) => {
    field.value = `${field.value.trim()} ${e.detail}`.trim();
    field.dispatchEvent(new Event("input", { bubbles: true }));
    if (!open) set(true);
  };
  document.addEventListener("click", aside, true);
  addEventListener("hashchange", moved);
  addEventListener("splats:dictated", heard);
  drawButton();
  document.body.append(root);
  document.body.classList.add("has-bub");
  let lang = document.documentElement.lang;
  return {
    refresh() {
      moved();
      // Another language: its words are drawn again.
      if (lang === document.documentElement.lang) return;
      lang = document.documentElement.lang;
      const was = open;
      this.end();
      bubble = build(ctx, env);
      if (was) bubble.show();
    },
    show: () => set(true),
    end() {
      stop?.abort();
      document.removeEventListener("click", aside, true);
      removeEventListener("hashchange", moved);
      removeEventListener("splats:dictated", heard);
      document.body.classList.remove("has-bub", "bub-in");
      root.remove();
    },
  };
}
