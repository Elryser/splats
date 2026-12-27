// 1.2 additions players asked for: Best Nine (Profile), solo vs duo in X (X page),
// "punishment matchmaking" checked (session detail). Friends online: friends_menu.js (top bar).
import { vial } from "./vial.js";
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { chips, L, num, pct } from "./common.js";
import { weaponIcon } from "../img.js";

function nineSpark(history) {
  if (history.length < 2) return null;
  const W = 520, H = 90, P = 6;
  const lo = Math.min(...history.map((p) => p.total)), hi = Math.max(...history.map((p) => p.total));
  const x = (i) => P + (i / (history.length - 1)) * (W - 2 * P);
  const y = (v) => H - P - ((v - lo) / Math.max(1, hi - lo)) * (H - 2 * P);
  return h("svg", { class: "top500-spark nine-spark", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": t("nine.chart") },
    h("polyline", { class: "line-me", fill: "none", points: history.map((p, i) => `${x(i)},${y(p.total)}`).join(" ") }));
}

/** The nine as vials, 3 by 3 (the Profile, 1.4): the ink is the weapon's power between the ninth's and the first's. */
function nineGrid(nine) {
  const max = nine[0].power, min = Math.min(...nine.map((w) => w.power));
  return h("ol", { class: "nine-grid" }, nine.map((w, i) =>
    h("li", { class: ["wave-on", i ? null : "first"] },
      vial({ w: 160, h: 104, rate: 0.52 + 0.2 * (max > min ? (w.power - min) / (max - min) : 1), cls: ["nine-ink"], rc: 18 }),
      weaponIcon(w.img, w.name, 32), h("span", { class: "nine-n num" }, i + 1),
      h("span", { class: "nine-name", title: w.name }, w.name), h("strong", { class: "num" }, num(w.power, 1), w.from === "matches" ? "*" : ""))));
}

export async function drawBestNine(card, ctx, { grid = false } = {}) {
  const b = await ctx.api.get("/api/best-nine").catch(() => null);
  if (!b) return mount(card, h("h2", {}, t("nine.title")), h("p", { class: "muted" }, t("nine.empty")));
  const seen = b.nine.some((w) => w.from === "matches");
  mount(card,
    h("div", { class: "between" },
      h("h2", {}, t("nine.title")),
      h("span", { class: "nine-total num" }, b.total == null ? "—" : num(b.total, 1))),
    b.nine.length && grid ? nineGrid(b.nine) : b.nine.length
      ? h("ol", { class: "nine-list" }, b.nine.map((w) =>
        h("li", {}, weaponIcon(w.img, w.name, 30), h("span", { class: "grow-text" }, w.name),
          h("span", { class: "num" }, num(w.power, 1), w.from === "matches" ? "*" : ""))))
      : h("p", { class: "muted" }, t("nine.empty")),
    b.nine.length && b.nine.length < 9 ? h("p", { class: "muted small-note" }, t("nine.open", { n: 9 - b.nine.length })) : null,
    b.next && b.gap != null
      ? h("p", { class: "nine-next" }, weaponIcon(b.next.img, b.next.name, 24), t("nine.next", { name: b.next.name, gap: num(b.gap, 1) }))
      : null,
    nineSpark(b.history),
    h("p", { class: "muted small-note" }, t("nine.help"), seen ? ` * ${t("profile.powerSeen")}` : ""));
}

export async function drawDuo(card, ctx) {
  const d = await ctx.api.get("/api/duo").catch(() => null);
  if (!d) return mount(card);
  const col = (label, s) =>
    h("div", { class: "duo-col" },
      h("h3", {}, label),
      h("div", { class: "stat-grid" },
        h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("duo.matches")), h("span", { class: "stat-value num" }, num(s.matches))),
        h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("duo.winRate")), h("span", { class: "stat-value num" }, s.rate == null ? "—" : pct(s.rate))),
        h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("duo.xpPerMatch")),
          h("span", { class: ["stat-value", "num", s.xpPerMatch > 0 ? "pos" : s.xpPerMatch < 0 ? "neg" : null] },
            s.xpPerMatch == null ? "—" : `${s.xpPerMatch > 0 ? "+" : ""}${num(s.xpPerMatch, 1)}`))));
  const total = d.solo.matches + d.duo.matches;
  mount(card,
    h("h2", {}, t("duo.title")),
    total
      ? h("div", { class: "duo-cols" }, col(t("duo.solo"), d.solo), col(t("duo.duo"), d.duo))
      : h("p", { class: "muted" }, t("duo.empty")),
    d.partners.length
      ? h("div", {},
        h("p", { class: "muted", style: { margin: "10px 0 6px" } }, t("duo.partners")),
        h("ul", { class: "weapon-list" }, d.partners.slice(0, 6).map((p) =>
          h("li", {}, h("span", { class: "grow-text" }, p.name),
            h("span", { class: "num muted" }, t("common.matches", { n: p.matches })),
            h("span", { class: "num" }, p.rate == null ? "—" : pct(p.rate))))))
      : null,
    duelPart(d, (b) => ctx.api.post("/api/duo/duel", b).catch(() => null).then(() => drawDuo(card, ctx)), () => drawDuo(card, ctx)),
    h("p", { class: "muted small-note" }, t("duo.help")));
}

const DUELS = ["deaths", "ka", "specials"];
let rival = null;
/** A duel for two (1.9.4): each against their own average. The one that runs, its result, or the three one can start. */
function duelPart(d, act, redraw) {
  if (!d.rivals?.length) return null;
  const s = d.duel, box = (...x) => h("div", { class: "dd" }, h("h3", {}, t("duel2.title")), x);
  const start = () => {
    const ready = d.rivals.filter((r) => !r.need);
    if (!ready.length) return h("p", { class: "muted" }, t("duel2.need", { name: d.rivals[0].name, n: d.rivals[0].need }));
    const who = ready.find((r) => r.id === rival) ?? ready[0];
    return [h("p", { class: "muted" }, t("duel2.help", { name: who.name })),
      ready.length > 1 ? chips(ready.map((r) => ({ id: r.id, label: r.name })), who.id, (id) => { rival = id; redraw(); }, t("duo.partners")) : null,
      h("div", { class: "dd-acts" }, DUELS.map((what) => h("button", { type: "button", class: "btn-small primary", onClick: () => act({ partner: who.id, what }) }, t(`duel2.${what}`))))];
  };
  if (!s) return box(start());
  const row = (k, name) => {
    const x = s[k], change = x.change == null ? "—" : new Intl.NumberFormat(L(), { style: "percent", signDisplay: "exceptZero" }).format(x.change).replace("-", "−");
    return h("div", { class: ["dd-row", k, s.ahead === k ? "up" : null] }, h("span", { class: "dd-who", "aria-hidden": "true" }, name.slice(0, 1).toUpperCase()), h("strong", {}, name),
      h("span", { class: "muted num" }, x.now == null ? t("duel2.usual", { a: num(x.before, 1) }) : t("duel2.line", { a: num(x.before, 1), b: num(x.now, 1) })), h("span", { class: "dd-c num" }, change));
  };
  const end = !s.over ? null : s.ahead === null ? t("duel2.tie") : s.ahead === "me" ? t("duel2.won") : t("duel2.lost", { name: s.name });
  return box(h("p", { class: "muted" }, `${t(`duel2.${s.what}`)} · ${s.over ? t("duel2.over", { n: s.n }) : t("duel2.left", { n: s.left })}`), end ? h("p", { class: "dd-end" }, end) : null,
    row("me", t("duel2.you")), row("them", s.name), h("p", { class: "muted small-note" }, t(`duel2.unit.${s.what}`)),
    s.over ? start() : h("div", { class: "dd-acts" }, h("button", { type: "button", class: "btn-small", onClick: () => act({ stop: true }) }, t("duel2.stop"))));
}

