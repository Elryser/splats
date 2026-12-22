// The screen given to OBS (1.6): one browser source of 1920 × 1080, transparent, that follows the studio. It draws a
// set (score, casters, a stat, the players between two maps, the start and the end) or a player streaming alone.
// ?part=score (casters, card, full, bar, pop) keeps one element; ?preview=1 is the studio's own small view.
import { h, mount } from "./dom.js";
import { getLang, setLang, t } from "./i18n.js";
import { corners, countdown, headline, layers } from "./onair_view.js";

const params = new URLSearchParams(location.search), part = params.get("part"), preview = params.has("preview");
const root = document.getElementById("air");
const num = (v, d = 0) => (v == null ? "—" : Number(v).toLocaleString(getLang(), { maximumFractionDigits: d, minimumFractionDigits: 0 }));
const signed = (v) => (v > 0 ? `+${num(v, 1)}` : v < 0 ? `−${num(-v, 1)}` : "±0");
const T = (k, v) => t(`studio.air.${k}`, v);

// ---------------------------------------------------------------- small pieces
const logo = (s, size) => (s.logo ? h("img", { class: "oa-logo", src: s.logo, alt: "", style: { width: `${size}px`, height: `${size}px` } }) : null);
const pips = (n, of) => h("span", { class: "oa-pips" }, Array.from({ length: of }, (_, i) => h("i", { class: i < n ? "on" : null })));
/** A weapon as SplatNet draws it, or its initials. */
const weapon = (p, size) => (p.weaponImg
  ? h("img", { class: "oa-wpn", src: p.weaponImg, alt: "", width: size, height: size })
  : h("span", { class: "oa-wpn txt", style: { width: `${size}px`, height: `${size}px` } }, String(p.weaponName ?? "").split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+/u, "")[0] ?? "").join("").slice(0, 2).toUpperCase()));
const mapName = (g) => [g.rule ? t(`rulesShort.${g.rule}`) : null, g.stageName].filter(Boolean).join(" · ");
const photo = (url) => (url ? h("img", { class: "oa-photo", src: url, alt: "" }) : null);

// ---------------------------------------------------------------- a set
function scoreBox(d) {
  const g = d.current === null ? null : d.games[d.current];
  const line = (s) => h("div", { class: "oa-team", style: { "--c": s.color } }, h("i", { class: "oa-side" }), logo(s, 42), h("b", {}, s.name), pips(s.score, d.needed));
  return [line(d.a), line(d.b), h("div", { class: "oa-foot" }, g ? [h("strong", {}, T("map", { n: d.current + 1 })), mapName(g) ? h("span", {}, mapName(g)) : null] : h("strong", {}, headline(d).key === "wins" ? T("wins", headline(d).vars) : ""))];
}
const castersBox = (d) => d.casters.map((c) => h("div", { class: "oa-caster" }, h("b", {}, c.name), c.role ? h("span", {}, c.role) : null));
const cardBox = (d) => [d.card.value ? h("b", { class: "oa-big num" }, d.card.value) : null, d.card.text ? h("p", {}, d.card.text) : null];

function mapStrip(d) {
  if (!d.games.some((g) => g.stageName || g.rule || g.winner)) return null; // nothing chosen yet
  return h("div", { class: "oa-maps", style: { "--n": d.games.length } }, d.games.map((g, i) => {
    const won = g.winner ? d[g.winner] : null;
    return h("div", { class: ["oa-map", g.state], style: won ? { "--c": won.color } : null }, photo(g.stageImg),
      h("div", { class: "oa-map-in" }, h("small", {}, [i + 1, g.rule ? t(`rulesShort.${g.rule}`) : null].filter(Boolean).join(" · ")), h("strong", {}, g.stageName ?? "—"),
        won ? h("span", { class: "oa-won" }, h("i"), h("span", { class: "oa-name" }, won.name), g.a !== null && g.b !== null ? h("b", { class: "num" }, g.ko ? t("outcome.ko") : `${Math.max(g.a, g.b)} – ${Math.min(g.a, g.b)}`) : null)
          : g.state === "now" ? h("span", { class: "oa-next" }, T("next")) : g.state === "maybe" ? h("span", { class: "oa-dim" }, T("ifNeeded")) : null));
  }));
}
function playersTable(s, list, points) {
  const cols = ["kills", "assists", "deaths", "specials"];
  return h("section", { class: "oa-tab", style: { "--c": s.color } },
    h("header", {}, h("i", { class: "oa-side" }), logo(s, 48), h("h2", {}, s.name), points === null ? null : h("em", { class: "num" }, points)),
    h("div", { class: "oa-row oa-cols" }, h("span"), h("span"), cols.map((c) => h("span", {}, T(c)))),
    list.map((p) => h("div", { class: "oa-row" }, weapon(p, 58), h("div", { class: "oa-who" }, h("b", {}, p.name, p.crown ? h("span", { class: "oa-crown", title: "Top 500" }, "♛") : null), h("small", {}, p.weaponName)),
      cols.map((c) => h("span", { class: ["num", p[c].best ? "best" : null] }, num(p[c].v))))));
}
/** How a map ended, in one line. */
const mapLine = (d, i) => {
  const g = d.games[i];
  return [T("map", { n: i + 1 }), mapName(g), g.a !== null && g.b !== null ? (g.ko ? t("outcome.ko") : `${Math.max(g.a, g.b)} – ${Math.min(g.a, g.b)}`) : null, g.sec ? `${Math.floor(g.sec / 60)}:${String(g.sec % 60).padStart(2, "0")}` : null].filter(Boolean).join(" · ");
};
const vs = (d) => h("div", { class: "oa-vs" }, ["a", "b"].map((k) => h("div", { style: { "--c": d[k].color } }, logo(d[k], 200), h("h2", {}, d[k].name))));
const clock = () => h("div", { class: "oa-clock num", "data-clock": "" });

function fullSet(d) {
  const lastDone = d.games.findLastIndex((g) => g.winner), head = headline(d);
  const top = h("div", { class: "oa-top" }, d.title ? h("b", {}, d.title) : null, d.round ? h("span", {}, d.round) : null, h("span", {}, `BO${d.bo}`));
  if (d.scene === "between") {
    const g = d.games[lastDone];
    return [top, h("h1", {}, T(head.key, head.vars)), g ? h("p", { class: "oa-sub" }, mapLine(d, lastDone)) : null,
      d.table && d.table.n === lastDone + 1 ? h("div", { class: "oa-two" }, playersTable(d.a, d.table.a, g ? num(g.a) : null), playersTable(d.b, d.table.b, g ? num(g.b) : null)) : vs(d), mapStrip(d), clock()];
  }
  if (d.scene === "end") {
    const w = d.winner ? d[d.winner] : null;
    return [top, h("div", { class: "oa-win", style: { "--c": w?.color ?? "var(--win)" } }, w ? logo(w, 180) : null, h("h1", {}, T(head.key, head.vars))),
      d.leaders.length ? h("div", { class: "oa-leaders" }, d.leaders.map((l) => h("div", { style: { "--c": d[l.side].color } }, h("small", {}, T(`lead_${l.stat}`)), h("b", {}, l.name), h("em", { class: "num" }, num(l.v))))) : null, mapStrip(d)];
  }
  return [top, d.scene === "pause" ? h("h1", {}, d.note || T("pause")) : vs(d), d.scene === "pause" ? h("p", { class: "oa-sub" }, T(head.key, head.vars)) : d.note ? h("p", { class: "oa-sub" }, d.note) : null, clock(), mapStrip(d)];
}

// ---------------------------------------------------------------- alone
const outcomeOf = (m) => (m.outcome === "win" ? "win" : m.outcome === "loss" ? "loss" : "");
const kad = (m) => `${m.kills ?? 0} / ${m.assists ?? 0} / ${m.deaths ?? 0}`;
function barBox(d) {
  const s = d.solo, L = d.look, x = s.xp;
  return [
    L.session ? h("div", { class: "oa-box" }, h("small", {}, t("overlay.session")), h("b", { class: "num" }, h("span", { class: "win" }, s.session.wins), " – ", h("span", { class: "loss" }, s.session.losses)),
      h("span", { class: "oa-form" }, s.form.map((o) => h("i", { class: o === "win" ? "win" : o === "loss" ? "loss" : null })))) : null,
    L.xp && x.value !== null ? h("div", { class: "oa-box" }, h("small", {}, `XP · ${t(`rulesShort.${x.rule}`)}`), h("b", { class: "num" }, num(x.value, 1)), h("span", { class: ["num", x.delta > 0 ? "win" : x.delta < 0 ? "loss" : null] }, `${signed(x.delta)} ${t("overlay.thisSession")}`)) : null,
    L.goal && x.goal && x.value !== null ? h("div", { class: "oa-box" }, h("small", {}, T("goal", { n: num(x.goal) })), h("b", { class: "num" }, x.value >= x.goal ? T("goalDone") : T("goalLeft", { n: num(x.goal - x.value, 1) }))) : null,
    L.last && s.last ? h("div", { class: "oa-box oa-last" }, weapon(s.last, 58), h("div", {}, h("small", {}, `${t("overlay.last")} · ${mapName(s.last)}`), h("b", { class: outcomeOf(s.last) }, t(`outcome.${s.last.outcome}Long`)), h("span", { class: "num" }, kad(s.last)))) : null,
  ];
}
function popBox(d) {
  const m = d.solo.pop;
  return [photo(m.stageImg), h("div", { class: "oa-pop-in" },
    h("small", {}, `${mapName(m)}`), h("b", { class: ["oa-res", outcomeOf(m)] }, m.ko && m.outcome === "win" ? T("koWin") : t(`outcome.${m.outcome}Long`)),
    h("div", { class: "oa-line" }, weapon(m, 72), h("div", {}, h("strong", { class: "num" }, kad(m)), h("small", {}, t("overlay.kad"))), m.xp !== null ? h("div", {}, h("strong", { class: ["num", m.xp > 0 ? "win" : "loss"] }, signed(m.xp)), h("small", {}, "XP")) : null),
    m.medals.length ? h("ul", {}, m.medals.slice(0, 3).map((x) => h("li", { class: x.gold ? "gold" : null }, x.name))) : null)];
}
function fullSolo(d) {
  const s = d.solo, n = s.session.wins + s.session.losses;
  const top = h("div", { class: "oa-top" }, d.round ? h("span", {}, d.round) : null);
  if (d.scene === "start") return [top, h("h1", {}, d.title || s.name), d.note || !d.until ? h("p", { class: "oa-sub" }, d.note || T("soon")) : null, clock()];
  const sum = n ? h("div", { class: "oa-leaders" },
    h("div", { style: { "--c": "var(--win)" } }, h("small", {}, t("overlay.session")), h("b", { class: "num" }, `${s.session.wins} – ${s.session.losses}`), h("em", { class: "num" }, (s.session.wins / n).toLocaleString(getLang(), { style: "percent", maximumFractionDigits: 0 }))),
    Object.entries(s.session.xp).map(([r, v]) => h("div", { style: { "--c": v >= 0 ? "var(--win)" : "var(--loss)" } }, h("small", {}, `XP · ${t(`rulesShort.${r}`)}`), h("b", { class: "num" }, signed(v)))))
    : null;
  return [top, h("h1", {}, d.scene === "end" ? d.note || T("bye") : d.note || T("pause")), clock(), sum];
}

// ---------------------------------------------------------------- the screen
const make = { score: scoreBox, casters: castersBox, card: cardBox, full: (d) => (d.kind === "solo" ? fullSolo(d) : fullSet(d)), bar: barBox, pop: popBox, replay: () => [h("i"), T("replay")] };
const els = Object.fromEntries(Object.keys(make).map((k) => [k, h("div", { class: `oa oa-${k}`, "data-layer": k })]));
const intro = h("div", { class: "oa oa-intro" }), wipe = h("div", { class: "oa-wipe", "aria-hidden": "true" }, h("i"), h("i"), h("i"));
const stage = h("div", { class: ["oa-stage", preview ? "preview" : null] }, els.full, els.score, els.bar, els.casters, els.card, els.pop, intro, els.replay, wipe);
mount(root, stage);
const fit = () => (stage.style.transform = `scale(${innerWidth / 1920})`);
addEventListener("resize", fit);
fit();

let last = null, introTimer = 0;
const drawn = {};
function draw(d) {
  const on = layers(d, { part, preview }), at = corners(d.look.place), was = last;
  Object.assign(document.documentElement.dataset, { theme: d.theme, colors: d.colors });
  stage.style.setProperty("--size", d.look.size / 100);
  if (d.kind === "set") {
    stage.style.setProperty("--a", d.a.color);
    stage.style.setProperty("--b", d.b.color);
  } else {
    stage.style.setProperty("--a", "var(--win)");
    stage.style.setProperty("--b", "#5B3BE8");
  }
  for (const [k, el] of Object.entries(els)) {
    if (on[k]) {
      // Redrawn only when its own content changes, so that nothing blinks.
      const html = make[k](d), box = h("div", {}, html), sign = box.innerHTML;
      if (drawn[k] !== sign) {
        mount(el, html);
        if (k === "card" || k === "pop") el.classList.remove("on");
      }
      drawn[k] = sign;
    }
    if (at[k]) el.dataset.at = at[k];
    if (k === "bar") el.dataset.at = d.look.place;
    if (on[k]) void el.offsetWidth; // the entrance plays from its start
    el.classList.toggle("on", on[k]);
  }
  els.full.dataset.scene = d.scene;
  // Which map begins: a few seconds, when it goes on air.
  const g = d.kind === "set" && d.current !== null ? d.games[d.current] : null;
  const begins = on.score && !on.card && g && was && (was.scene !== "live" || was.current !== d.current) && !d.replay && !was.replay;
  if (begins || (on.score && g && !was && preview && params.has("intro"))) {
    mount(intro, photo(g.stageImg), h("div", {}, h("small", {}, T("map", { n: d.current + 1 })), h("b", {}, g.rule ? t(`rules.${g.rule}`) : ""), h("span", {}, g.stageName ?? "")));
    intro.classList.add("on");
    clearTimeout(introTimer);
    introTimer = setTimeout(() => intro.classList.remove("on"), 7000);
  } else if (!on.score || on.card) intro.classList.remove("on");
  if (was && was.scene !== d.scene && (on.full || layers(was, { part, preview }).full) && !part) {
    wipe.classList.remove("go");
    void wipe.offsetWidth;
    wipe.classList.add("go");
  }
  last = d;
  tick();
  root.hidden = false;
}
function tick() {
  const el = root.querySelector("[data-clock]");
  if (!el || !last) return;
  const left = countdown(last.until, Date.now());
  mount(el, left ? [h("small", {}, last.scene === "start" ? T("startsIn") : T("backIn")), left] : last.until ? h("small", {}, T("soon")) : null);
}
setInterval(tick, 500);

let lang = null, busy = false, again = false;
async function read() {
  if (busy) return void (again = true);
  busy = true;
  try {
    const res = await fetch("/api/studio/air");
    if (res.ok) {
      const d = await res.json();
      if (d.lang !== lang) await setLang(lang = d.lang);
      draw(d);
    }
  } catch { /* SPLATS restarting: the last picture stays */ }
  busy = false;
  if (again) {
    again = false;
    read();
  }
}
new EventSource("/api/studio/live").addEventListener("message", read);
setInterval(read, 20_000); // should the link be lost for good
await read();
