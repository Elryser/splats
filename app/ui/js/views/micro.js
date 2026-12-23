// Talking to SPLATS (1.9.1), under The voice in the settings: installed on demand, switched on and off, tried out, taken
// away. The microphone belongs to a small program of the PC; this page only shows what the engine knows about it.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtTime } from "../format.js";
import { L } from "./common.js";

/** What can be asked, by what it is good for. */
const GROUPS = {
  play: ["now", "next", "left", "weapon", "play", "continue", "pause"],
  you: ["session", "set", "xp", "goal", "streak", "forecast", "today", "rank"],
  grow: ["last", "why", "tip", "best", "worst", "foe", "better", "with"],
  more: ["note", "friends", "defis", "ach", "ghost", "open", "repeat", "hush", "sleep"],
};

/** `row` and `check`: the settings page's own; `save`: keeps a change. */
export function microCard(ctx, s, { row, check, save }) {
  if (ctx.status?.readOnly) return null; // from a phone: the microphone is the PC's
  const box = h("section", { class: "card mic" }), body = h("div", { class: "stack" }), help = h("p", { class: "muted set-help" });
  let st = null, drawn = "", sure = false;
  const v = () => s.micro;
  const keep = async (part) => {
    Object.assign(s.micro, part);
    await save({ micro: part });
    await ctx.refreshStatus().catch(() => {}); // this window follows it too (a page opened by voice)
    await look();
  };
  const ask = async (method, path, data) => {
    st = await ctx.api[method](path, data).catch(() => st);
    draw();
  };

  // ---------------------------------------------------------------- before it is there
  const install = () => ask("post", "/api/micro/install");
  const empty = () => {
    if (!st.available) return h("p", { class: "muted" }, t("micro.na"));
    if (st.pack.progress != null) {
      const p = Math.round(st.pack.progress * 100);
      return h("div", { class: "mic-load", role: "status" }, h("strong", {}, t("micro.installing", { p })), h("div", { class: "mic-bar" }, h("i", { style: { width: `${p}%` } })));
    }
    return [
      h("p", { class: "muted set-help" }, t("micro.installHelp")),
      st.pack.error ? h("p", { class: "neg", role: "status" }, t(`micro.err.${st.pack.error}`)) : null,
      h("div", {}, h("button", { type: "button", class: "btn-small primary", onClick: install }, t("micro.install", { n: st.sizes.download }))),
    ];
  };

  // ---------------------------------------------------------------- once it is there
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
  const say = (key) => t("micro.trySay", { name: st.called[v().name], q: st.asks[key] });
  const pick = (value, options, label, change) => {
    const el = h("select", { class: "input", "aria-label": label }, options.map(([id, text]) => h("option", { value: id, selected: id === value }, text)));
    el.addEventListener("change", () => change(el.value));
    return el;
  };
  const full = () => {
    const known = st.devices.some((d) => d.id === v().device);
    return [
      row(t("micro.on"), check(v().on, (x) => keep({ on: x }), t("settings.on")), t("micro.onHelp")),
      v().on ? [
        state,
        h("div", { class: "vo-say mic-try" }, h("div", {}, h("span", { class: "muted small-note" }, t("micro.try")), h("p", {}, say("session"))), heard),
        row(t("micro.device"), pick(v().device, [["", t("micro.deviceAuto")], ...st.devices.map((d) => [d.id, d.name]), ...(v().device && !known ? [[v().device, "…"]] : [])], t("micro.device"), (x) => keep({ device: x }))),
        row(t("micro.name"), pick(v().name, Object.entries(st.called), t("micro.name"), (x) => keep({ name: x })), t("micro.nameHelp")),
        row(t("micro.call"), check(v().call, (x) => keep({ call: x }), t("settings.on")), t("micro.callHelp")),
        row(t("micro.live"), check(v().live, (x) => keep({ live: x }), t("settings.on")), t("micro.liveHelp")),
        row(t("micro.key"), pick(String(v().key), [["0", t("micro.keyNone")], ...Array.from({ length: 12 }, (_, i) => [String(i + 1), `Ctrl + Maj + F${i + 1}`.replace("Maj", L().startsWith("fr") ? "Maj" : "Shift")])], t("micro.key"), (x) => keep({ key: Number(x) })), st.keyTaken && v().key ? t("micro.keyTaken") : t("micro.keyHelp")),
        h("div", { class: "mic-what" }, h("h3", {}, t("micro.what")), h("div", { class: "mic-groups" }, Object.entries(GROUPS).map(([g, l]) => h("div", {}, h("h4", {}, t(`micro.g.${g}`)), h("ul", {}, l.map((k) => h("li", {}, st.asks[k])))))),
          h("p", { class: "muted set-help" }, t("micro.whatHelp", { a: st.asks.after, b: st.asks.more, c: st.asks.thanks }))),
      ] : null,
      row(t("micro.remove"), h("button", { type: "button", class: "btn-small danger", onClick: () => {
        if (sure) return (sure = false, s.micro.on = false, ask("del", "/api/micro"));
        sure = true;
        draw(true);
      } }, t(sure ? "micro.removeSure" : "micro.remove")), t("micro.removeHelp", { n: st.sizes.disk })),
      h("p", { class: "muted small-note" }, t("micro.credit")),
    ];
  };

  /** Installed; an update of the program alone is brought by itself. */
  const there = () => st.pack.ready || (st.pack.old && !st.pack.error);
  /** Drawn again when something other than its state has changed: a list open under the mouse stays open. */
  function draw(force = false) {
    if (!st) return;
    const ready = there(), key = JSON.stringify([ready, st.available, st.pack, s.micro, st.devices, st.keyTaken, st.lang]);
    if (ready) drawState();
    if (key === drawn && !force) return;
    drawn = key;
    help.textContent = t("micro.help", { name: st.called[v().name] });
    mount(body, ready ? full() : empty());
  }
  let was = null;
  async function look() {
    st = await ctx.api.get(`/api/micro${v().on && st?.pack.ready ? "?level=1" : ""}`).catch(() => st);
    // Just installed: that is what the player asked for, so it starts.
    if (was != null && st?.pack.progress == null && st?.pack.ready && !v().on) {
      was = null;
      return keep({ on: true });
    }
    was = st?.pack.progress ?? null;
    draw();
  }
  mount(box, h("h2", {}, t("micro.title")), help, body);
  (async () => {
    await look();
    for (;;) {
      await new Promise((r) => setTimeout(r, v().on && st?.pack.ready ? 400 : 1000));
      if (!box.isConnected) return;
      if (!document.hidden && (v().on || st?.pack.progress != null)) await look();
    }
  })();
  return box;
}
