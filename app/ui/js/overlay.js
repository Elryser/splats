// OBS overlay: refreshes every 15 seconds; the address chooses what is shown.
import { h, mount } from "./dom.js";
import { BUILT, keepFresh } from "./fresh.js";
import { getLang, setLang, t } from "./i18n.js";

const params = new URLSearchParams(location.search);
const parts = (params.get("parts") ?? "session,xp,last").split(",");
const root = document.getElementById("ov");
if (params.get("theme") === "light") root.classList.add("light");
const scale = Number(params.get("scale"));
if (scale > 0 && scale <= 4) root.style.transform = `scale(${scale})`;
const fmt = (v, d = 1) => (v == null ? "—" : Number(v).toLocaleString(getLang(), { maximumFractionDigits: d }));
const signed = (v) => (v > 0 ? `+${fmt(v)}` : v < 0 ? `−${fmt(-v)}` : "±0");

function draw(o) {
  const boxes = [];
  if (parts.includes("session")) {
    const s = o.session;
    boxes.push(h("div", { class: "ov-box" },
      h("span", { class: "ov-label" }, t("overlay.session")),
      h("span", { class: "ov-big" }, h("span", { class: "win" }, `${s.wins} ${t("common.winShort")}`), " – ", h("span", { class: "loss" }, `${s.losses} ${t("common.lossShort")}`)),
      s.streak ? h("span", { class: "ov-sub" }, s.streak > 0 ? t("overlay.winStreak", { n: s.streak }) : t("overlay.lossStreak", { n: -s.streak })) : null));
  }
  if (parts.includes("xp") && o.xp) {
    boxes.push(h("div", { class: "ov-box" },
      h("span", { class: "ov-label" }, `XP · ${t(`rulesShort.${o.xp.rule}`)}`),
      h("span", { class: "ov-big" }, fmt(o.xp.value)),
      h("span", { class: `ov-sub ${o.xp.session > 0 ? "win" : o.xp.session < 0 ? "loss" : ""}` }, `${signed(o.xp.session)} ${t("overlay.thisSession")}`)));
  }
  if (parts.includes("last") && o.last) {
    const m = o.last;
    boxes.push(h("div", { class: "ov-box ov-last" },
      m.weaponImg ? h("img", { src: m.weaponImg, alt: "" }) : null,
      h("div", {},
        h("span", { class: "ov-label" }, t("overlay.last")),
        h("div", { class: "ov-big" }, h("span", { class: m.outcome === "win" ? "win" : m.outcome === "loss" ? "loss" : "" }, t(`outcome.${m.outcome}Long`))),
        h("span", { class: "ov-sub" }, `${m.stageName} · ${m.kills ?? 0}/${m.assists ?? 0}/${m.deaths ?? 0}`))));
  }
  mount(root, ...boxes);
  root.hidden = false;
}

async function tick() {
  try {
    const res = await fetch(`/api/overlay?v=${BUILT ?? ""}`);
    if (!res.ok) return;
    const o = await res.json();
    keepFresh(o.version);
    draw(o);
  } catch { /* engine restarting: keep the last picture */ }
}

// The app's language, unless the address asks for another (?lang=en).
let lang = params.get("lang");
if (!lang) lang = (await fetch("/api/settings").then((r) => r.json()).catch(() => null))?.lang ?? "fr-FR";
await setLang(lang);
await tick();
setInterval(tick, 15_000);
