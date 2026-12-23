// The voice's settings (1.9.1): the voice itself, how fast and how loud, what it may talk about, and when it keeps quiet.
// The voices are the PC's: the launcher lists them when this page asks.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { L } from "./common.js";

const TOPICS = ["set", "result", "play", "break", "goals", "forecast", "next", "end"];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** `row` and `check`: the settings page's own; `save`: keeps a change. */
export function voiceCard(ctx, s, { row, check, save }) {
  const box = h("section", { class: "card" }), said = h("p", { class: "muted small-note", role: "status" }), preview = h("div", { class: "vo-say" }), who = h("select", { class: "input", "aria-label": t("voice.who") });
  const v = s.voice, rest = h("div", { class: "stack" });
  let info = null;
  const keep = async (part) => {
    Object.assign(v, part);
    rest.classList.toggle("vo-off", !v.on);
    await save({ voice: part });
    Object.assign(v, s.voice);
    refresh();
  };
  const drawWho = () => {
    const lang = L().slice(0, 2), all = info?.voices ?? [], name = (x) => x.name.replace(/^Microsoft /, "");
    // The low ten bits of Windows' number say the language.
    const mine = { fr: 0x0c, en: 0x09, es: 0x0a, de: 0x07, it: 0x10, nl: 0x13, ru: 0x19, ja: 0x11, ko: 0x12, zh: 0x04 }[lang], fits = (x) => x.langs.some((l) => (Number.parseInt(l, 16) & 0x3ff) === mine);
    const list = [...all.filter(fits), ...all.filter((x) => !fits(x))];
    mount(who, h("option", { value: "", selected: !v.id }, t("voice.auto")), list.map((x) => h("option", { value: x.id, selected: x.id === v.id }, name(x))), v.id && !all.some((x) => x.id === v.id) ? h("option", { value: v.id, selected: true }, v.id.split("\\").pop()) : null);
  };
  const drawPreview = () => mount(preview, h("span", { class: "muted small-note" }, t("voice.preview")), h("p", {}, info?.preview || t("voice.previewNone")));
  const refresh = async () => {
    info = await ctx.api.get("/api/voice").catch(() => info);
    drawPreview();
  };
  who.addEventListener("change", () => keep({ id: who.value || null }));
  const range = (key, min, max, label, show) => {
    const out = h("span", { class: "num dim" }, show(v[key])), el = h("input", { type: "range", min, max, step: key === "volume" ? 10 : 1, value: v[key], "aria-label": label });
    el.addEventListener("input", () => out.textContent = show(Number(el.value)));
    el.addEventListener("change", () => keep({ [key]: Number(el.value) }));
    return h("div", { class: "vo-range" }, el, out);
  };
  const test = async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    await ctx.api.post("/api/voice/test").catch(() => null);
    said.textContent = t("voice.tested");
    // The launcher looks every 5 seconds, then says how it went.
    for (let i = 0; i < 8; i++) {
      await wait(1500);
      const r = await ctx.api.get("/api/voice").catch(() => null);
      if (!r?.said) continue;
      said.textContent = t({ ok: "voice.saidOk", none: "voice.saidNone", error: "voice.saidError" }[r.said]) + (r.code ? ` (${r.code})` : "");
      break;
    }
    b.disabled = false;
  };
  const amount = h("select", { class: "input", "aria-label": t("voice.amount") }, [1, 2, 3].map((n) => h("option", { value: n, selected: v.amount === n }, t(`voice.amount${n}`))));
  amount.addEventListener("change", () => keep({ amount: Number(amount.value) }));
  const topics = h("div", { class: "vo-topics", role: "group", "aria-label": t("voice.topics") }, TOPICS.map((x) => h("button", { type: "button", "aria-pressed": String(v.topics.includes(x)), onClick: (e) => {
    const next = v.topics.includes(x) ? v.topics.filter((y) => y !== x) : [...v.topics, x];
    e.currentTarget.setAttribute("aria-pressed", String(next.includes(x)));
    keep({ topics: next });
  } }, t(`voice.t.${x}`))));
  const hour = (key, label) => {
    const el = h("select", { class: "input", "aria-label": `${t("voice.quiet")} : ${label}` }, Array.from({ length: 24 }, (_, i) => h("option", { value: i, selected: v[key] === i }, new Date(2026, 0, 1, i).toLocaleTimeString(L(), { hour: "numeric", minute: "2-digit" }))));
    el.addEventListener("change", () => keep({ [key]: Number(el.value) }));
    return h("label", { class: "set-inline" }, h("span", { class: "muted" }, label), el);
  };
  mount(rest,
    row(t("voice.who"), h("div", { class: "set-inline" }, who, h("button", { type: "button", class: "btn-small", onClick: test }, t("voice.test"))), t("voice.whoHelp")), said,
    row(t("voice.rate"), range("rate", -5, 5, t("voice.rate"), (x) => (x > 0 ? `+${x}` : String(x)))), row(t("voice.volume"), range("volume", 10, 100, t("voice.volume"), (x) => `${x} %`)),
    row(t("voice.amount"), amount, t("voice.amountHelp")), row(t("voice.topics"), topics), preview,
    row(t("voice.quiet"), h("div", { class: "set-inline" }, check(v.quiet, (x) => keep({ quiet: x }), t("settings.on")), hour("from", t("voice.quietFrom")), hour("to", t("voice.quietTo")))));
  mount(box, h("h2", {}, t("voice.title")), row(t("voice.on"), check(v.on, (x) => keep({ on: x }), t("settings.on")), t("voice.onHelp")), rest);
  rest.classList.toggle("vo-off", !v.on);
  drawWho();
  drawPreview();
  (async () => {
    info = await ctx.api.post("/api/voice/scan").catch(() => null) ?? await ctx.api.get("/api/voice").catch(() => null);
    drawWho();
    drawPreview();
    // The list comes back at the launcher's next look.
    for (let i = 0; i < 5 && box.isConnected; i++) {
      await wait(2000);
      const r = await ctx.api.get("/api/voice").catch(() => null);
      if (!r?.voices || JSON.stringify(r.voices) === JSON.stringify(info?.voices)) continue;
      info = r;
      if (document.activeElement !== who) drawWho();
      break;
    }
  })();
  return box;
}
