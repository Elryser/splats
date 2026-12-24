// SPLATS's assistant (1.9.1, 1.9.2), under The voice in the settings: written to or talked to, installed on demand, switched
// on and off, tried out, taken away. The microphone belongs to a small program of the PC; this page only shows what the
// engine knows about it.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtTime } from "../format.js";
import { L } from "./common.js";
import { aiBlock } from "./micro_ai.js";

const pick = (value, options, label, change) => {
  const el = h("select", { class: "input", "aria-label": label }, options.map(([id, text]) => h("option", { value: id, selected: String(id) === String(value) }, text)));
  el.addEventListener("change", () => change(el.value));
  return el;
};

/** `row` and `check`: the settings page's own; `save`: keeps a change. */
export function microCard(ctx, s, { row, check, save }) {
  if (ctx.status?.readOnly) return null; // from a phone: the assistant is the PC's
  const box = h("section", { class: "card mic" }), body = h("div", { class: "stack" });
  let st = null, drawn = "", sure = null, open = {};
  const v = () => s.micro;
  const keep = async (part) => {
    Object.assign(s.micro, part);
    await save({ micro: part });
    await ctx.refreshStatus().catch(() => {}); // this window follows it too (a page opened by voice)
    await look();
  };
  const ask = async (method, path, data) => {
    st = await ctx.api[method](path, data).catch(() => st);
    draw(true);
  };
  const install = (level) => {
    wanted = level;
    ask("post", "/api/micro/install", { level });
  };
  let wanted = null;

  // ---------------------------------------------------------------- the two ways of using it
  const way = (id, there, on, change, size) => h("div", { class: "mic-way" }, h("h3", {}, t(`micro.${id}`)), h("p", { class: "muted" }, t(`micro.${id}Help`)),
    there ? h("div", { class: "mic-on" }, check(on, change, t("settings.on")), h("span", {}, t(on ? "micro.isOn" : "micro.isOff"))) : h("div", {}, h("button", { type: "button", class: "btn-small primary", disabled: st.pack.progress != null, onClick: () => install(id === "talk" ? "voice" : "text") }, t("micro.install", { n: size }))));
  const ways = () => h("div", { class: "mic-ways" },
    way("write", st.pack.brain, v().text || v().on, (x) => keep(x ? { text: true } : { text: false, on: false }), st.sizes.text),
    way("talk", talks(), v().on, (x) => keep(x ? { on: true, text: true } : { on: false, text: true }), st.sizes.download));
  const loading = () => {
    if (st.pack.progress == null) return st.pack.error ? h("p", { class: "neg", role: "status" }, t(`micro.err.${st.pack.error}`)) : null;
    const p = Math.round(st.pack.progress * 100);
    return h("div", { class: "mic-load", role: "status" }, h("strong", {}, t("micro.installing", { p })), h("div", { class: "mic-bar" }, h("i", { style: { width: `${p}%` } })));
  };

  // ---------------------------------------------------------------- the microphone
  const level = h("i", {}), word = h("strong", {}), dot = h("span", { class: "mic-dot", "aria-hidden": "true" }), flip = h("button", { type: "button", class: "btn-small", onClick: () => ask("post", "/api/micro/pause", { on: false }) }, t("micro.reopen"));
  const state = h("div", { class: "mic-state" }, dot, h("div", { class: "mic-word", role: "status" }, word), h("div", { class: "mic-meter", "aria-hidden": "true" }, level), flip);
  const heard = h("div", { class: "mic-heard" });
  const drawState = () => {
    const what = !st.linked || st.mic === "nofile" ? "starting" : st.paused ? "paused" : st.call && v().call ? "call" : st.live && v().live ? "live" : st.mic === "on" ? "on" : st.mic === "off" ? "starting" : st.mic;
    word.textContent = t(`micro.st.${what}`, { code: st.code ?? "?" });
    state.dataset.st = what;
    level.style.width = `${what === "on" ? Math.min(100, Math.round(Math.sqrt(st.level / 100) * 100)) : 0}%`;
    flip.hidden = what !== "paused"; // closed by the shortcut, by voice or from the icon near the clock
    const x = st.heard;
    mount(heard, h("div", {}, h("span", { class: "muted small-note" }, t("micro.heard")), h("p", {}, x?.text || t("micro.notHeard"))), x ? h("div", {}, h("span", { class: "muted small-note" }, t("micro.answered")), h("p", {}, x.answer)) : null,
      st.pauseUntil ? h("p", { class: "muted small-note" }, t("micro.pause", { time: fmtTime(st.pauseUntil, L()) })) : null);
  };
  const named = () => st.called?.[v().name] ?? "SPLATS", first = () => {
    const q = st.asks?.sessions?.[0] ?? ""; // "Splats, fais le point"
    return q.charAt(0).toLocaleLowerCase(L()) + q.slice(1);
  };
  const mic = () => {
    const known = st.devices.some((d) => d.id === v().device);
    return [
      state,
      h("div", { class: "vo-say mic-try" }, first() ? h("div", {}, h("span", { class: "muted small-note" }, t("micro.try")), h("p", {}, t("micro.trySay", { name: named(), q: first() }))) : null, heard),
      row(t("micro.device"), pick(v().device, [["", t("micro.deviceAuto")], ...st.devices.map((d) => [d.id, d.name]), ...(v().device && !known ? [[v().device, "…"]] : [])], t("micro.device"), (x) => keep({ device: x }))),
      row(t("micro.name"), pick(v().name, Object.entries(st.called ?? {}), t("micro.name"), (x) => keep({ name: x })), t("micro.nameHelp")),
      row(t("micro.call"), check(v().call, (x) => keep({ call: x }), t("settings.on")), t("micro.callHelp")),
      row(t("micro.live"), check(v().live, (x) => keep({ live: x }), t("settings.on")), t("micro.liveHelp")),
      row(t("micro.key"), pick(v().key, [["0", t("micro.keyNone")], ...Array.from({ length: 12 }, (_, i) => [String(i + 1), `Ctrl + ${L().startsWith("fr") ? "Maj" : "Shift"} + F${i + 1}`])], t("micro.key"), (x) => keep({ key: Number(x) })), st.keyTaken && v().key ? t("micro.keyTaken") : t("micro.keyHelp")),
    ];
  };

  // ---------------------------------------------------------------- what it does, for both
  const fold = (id, title, inside) => {
    const el = h("details", { class: "mic-fold", open: !!open[id] }, h("summary", {}, title), h("div", { class: "stack" }, inside));
    el.addEventListener("toggle", () => (open[id] = el.open));
    return el;
  };
  const examples = () => h("div", { class: "mic-groups" }, Object.entries(st.asks ?? {}).filter(([k, l]) => l.length && (k !== "talk" || v().on)).map(([k, l]) => h("div", {}, h("h4", {}, t(`micro.g.${k}`)), h("ul", {}, l.map((x) => h("li", {}, x.replace(/ (?=[?!:»])/g, "\u00a0")))))));
  const missed = () => {
    const l = st.missed ?? [];
    if (!l.length) return null;
    return fold("missed", t("micro.missed", { n: l.length }), [
      h("p", { class: "muted set-help" }, t("micro.missedHelp")), h("ul", { class: "mic-missed" }, l.map((x) => h("li", {}, x.text))),
      h("div", {}, h("button", { type: "button", class: "btn-small", onClick: async (e) => {
        const b = e.currentTarget;
        if (await navigator.clipboard.writeText(l.map((x) => x.text).join("\n")).then(() => true, () => false)) b.textContent = t("micro.copied");
      } }, t("micro.copy"))),
    ]);
  };
  const remove = (id, only) => h("button", { type: "button", class: "btn-small danger", onClick: () => {
    if (sure !== id) return (sure = id, draw(true));
    sure = null;
    s.micro.on = false;
    if (!only) s.micro.text = false;
    ask("del", `/api/micro${only ? "?only=voice" : ""}`).then(() => ctx.refreshStatus().catch(() => {}));
  } }, t(sure === id ? "micro.removeSure" : id === "voice" ? "micro.removeVoice" : "micro.removeAll"));
  const talks = () => st.pack.ready || (st.pack.old && !!st.pack.model && !st.pack.error);

  const full = () => [
    ways(), loading(),
    v().on && talks() ? mic() : null,
    v().text || v().on ? [
      row(t("micro.coach"), pick(v().coach, [2, 1, 0].map((n) => [n, t(`micro.coach${n}`)]), t("micro.coach"), (x) => keep({ coach: Number(x) })), t("micro.coachHelp")),
      fold("ai", t("micro.ai.title"), aiBlock(ctx, { row, pick, check, bubble: { on: v().bubble !== false, keep: (x) => keep({ bubble: x }) } })),
      fold("what", t("micro.what"), [examples(), h("p", { class: "muted set-help" }, t("micro.whatHelp"))]),
      missed(),
    ] : null,
    row(t("micro.remove"), h("div", { class: "set-inline" }, st.pack.model ? remove("voice", true) : null, remove("all", false)), t("micro.removeHelp", { n: st.pack.model ? st.sizes.disk : st.sizes.text })),
    st.pack.model ? h("p", { class: "muted small-note" }, t("micro.credit")) : null,
  ];
  const empty = () => (st.available ? [ways(), loading(), h("p", { class: "muted small-note" }, t("micro.installHelp"))] : h("p", { class: "muted" }, t("micro.na")));

  /** Drawn again when something other than its state has changed: a list open under the mouse stays open. */
  function draw(force = false) {
    if (!st) return;
    const there = st.pack.brain || talks(), key = JSON.stringify([there, st.available, st.pack, s.micro, st.devices, st.keyTaken, st.lang, st.called, Object.keys(st.asks ?? {}).length, st.missed]);
    if (v().on && talks()) drawState();
    if (key === drawn && !force) return;
    drawn = key;
    mount(body, there ? full() : empty());
  }
  let was = null;
  async function look() {
    st = await ctx.api.get(`/api/micro${v().on && st?.pack.ready ? "?level=1" : ""}`).catch(() => st);
    // Just installed: that is what the player asked for, so it starts.
    if (was != null && st?.pack.progress == null && !st?.pack.error && wanted) {
      const part = wanted === "voice" ? { on: true, text: true } : { text: true };
      was = wanted = null;
      return keep(part);
    }
    was = st?.pack.progress ?? null;
    draw();
  }
  mount(box, h("h2", {}, t("micro.title")), h("p", { class: "muted set-help" }, t("micro.help")), body);
  (async () => {
    await look();
    for (;;) {
      await new Promise((r) => setTimeout(r, v().on && st?.pack.ready ? 400 : 1000));
      if (!box.isConnected) return;
      if (!document.hidden && (v().on || st?.pack.progress != null || (st?.pack.brain && !Object.keys(st.asks ?? {}).length))) await look();
    }
  })();
  return box;
}
