// The studio's "OBS" tab (1.7): linking it once, then what it does with the show, one card each.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { copyText } from "./common.js";
import { field, group, S, SCENES, segment, select, tick } from "./studio_parts.js";

export function obsTab(now, act, ctx) {
  const el = h("div", { class: "st-obs" }), pw = h("input", { class: "input", type: "password", autocomplete: "off", "aria-label": S("password") });
  let sources = null, shown = null;
  const urlRow = (url) => h("div", { class: "patch-row" }, h("code", { class: "url-box" }, url), h("button", { type: "button", class: "btn-small", onClick: async (e) => {
    await copyText(url);
    e.target.textContent = t("overlay.copied");
  } }, t("overlay.copy")));
  const connect = () => act("/obs", { enabled: true, ...(pw.value ? { password: pw.value } : {}) }).then((ok) => ok && (pw.value = ""));
  const unlink = () => h("button", { type: "button", class: "btn-small", onClick: () => act("/obs", { enabled: false }) }, S("unlink"));
  const card = (title, ...body) => h("section", { class: "card" }, h("h2", {}, title), body);
  const help = (text) => h("p", { class: "muted set-help" }, text);

  function steps(o) {
    const why = h("p", { class: "st-why error", role: "status" }, o.enabled && o.state === "bad_password" ? S("badPassword") : null);
    pw.placeholder = o.hasPassword ? S("passwordKept") : S("password");
    return h("section", { class: "card st-link" }, h("div", { class: "between" }, h("h2", {}, S("linkTitle")), h("span", { class: "muted" }, S("linkOptional"))),
      h("ol", { class: "st-steps" },
        h("li", {}, h("strong", {}, S("step1")), h("p", {}, S("step1Help"))),
        h("li", {}, h("strong", {}, S("step2")), h("p", {}, S("step2Help")), h("form", { class: "st-inline", onSubmit: (e) => { e.preventDefault(); connect(); } }, pw, h("button", { type: "submit", class: "btn-small primary" }, S("link"))), why),
        h("li", {}, h("strong", {}, S("step3")), h("p", {}, S("step3Help")), h("button", { type: "button", class: "btn-small", disabled: true }, S("add")))));
  }
  const byHand = (d) => card(S("byHand"), help(S("byHandHelp")), urlRow(d.urls.here), d.urls.lan ? [help(S("secondPc")), urlRow(d.urls.lan)] : null);
  const dock = (d) => card(S("dockTitle"), help(S("dockHelp")), urlRow(d.urls.dock));
  const snipe = () => card(S("snipeTitle"), help(S("snipeHelp")));
  const phone = (o) => card(S("phoneTitle"), h("div", { class: "st-ticks" }, tick(S("remote"), o.remote, (v) => act("/obs", { remote: v }))), help(S("remoteHelp")));

  return {
    el,
    draw() {
      const d = now(), o = d.obs, sign = JSON.stringify([o.state, o.enabled, o.hasPassword, o.version, o.scenes, o.current, o.map, o.speed, o.remote, d.shots, d.urls, sources]);
      // Only what is told here: the show changing does not close a list being read.
      if (sign === shown || (el.contains(document.activeElement) && document.activeElement.matches("select, input:not([type=checkbox])") && shown !== null && !(document.activeElement === pw && o.state === "on"))) return;
      shown = sign;
      if (o.state !== "on") {
        const waiting = o.enabled && o.state !== "bad_password";
        return void mount(el, waiting ? h("section", { class: "card st-lost" }, h("p", {}, o.state === "connecting" ? S("obsWait") : S("unreachable")), unlink()) : steps(o), h("div", { class: "st-pair" }, byHand(d), dock(d), phone(o), snipe()));
      }
      if (sources === null) {
        sources = [];
        ctx.api.get("/api/studio/sources").then((r) => { sources = r.sources; this.draw(); }).catch(() => {});
      }
      const opts = [["", S("noChange")], ...o.scenes.map((x) => [x, x])], src = h("select", { class: "input", "aria-label": S("picSource") }, sources.map((x) => h("option", { value: x, selected: x === d.shots.source ? true : null }, x)));
      mount(el,
        h("section", { class: "card st-linked" }, h("span", { class: "st-ok", "aria-hidden": "true" }), h("div", {}, h("h2", {}, S("obsOn")), h("p", { class: "muted" }, `OBS ${o.version ?? ""}`)), unlink()),
        h("div", { class: "st-pair" },
          card(S("step3"), help(S("addHelp")), h("div", {}, h("button", { type: "button", class: "btn-small primary", onClick: () => act("/obs/add", {}, S("added", { scene: d.obs.current ?? "" })) }, S("addTo", { scene: o.current ?? "" })))),
          card(S("replay"), group(S("speed"), segment(S("speed"), [25, 50, 75, 100].map((n) => [n, `${n} %`]), o.speed, (v) => act("/obs", { speed: v })), S("speedHelp"))),
          card(S("mapScenes"), help(S("mapHelp")), h("div", { class: "st-look" }, SCENES.map((k) => field(S(`scene_${k}`), select(S(`scene_${k}`), opts, o.map[k] ?? "", (v) => act("/obs", { map: { ...o.map, [k]: v } })))))),
          card(S("pics"), help(S("picsHelp")), field(S("picSource"), src), h("div", { class: "st-inline" }, h("button", { type: "button", class: "btn-small", disabled: !d.shots.on && !sources.length, onClick: () => act("/pictures", { source: d.shots.on ? null : src.value }) }, S(d.shots.on ? "picsStop" : "picsStart")),
            d.shots.n && !d.shots.on ? h("a", { class: "btn-small", href: "/api/studio/pictures.zip", download: "SPLATS-images.zip" }, S("picsGet", { n: d.shots.n })) : d.shots.on ? h("span", { class: "num" }, S("picsN", { n: d.shots.n })) : null), d.shots.error ? h("p", { class: "error" }, d.shots.error) : null),
          dock(d), phone(o), snipe(), byHand(d)));
    },
  };
}
