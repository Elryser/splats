// The match on the picture (1.9.7), the same way whether it comes from a stream or from OBS: both teams in their own inks with their names, what has just
// happened as it happens, the eight players with their numbers, and what is going on. Each part is drawn once, then only what changes in it.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDuration } from "../format.js";
import { weaponIcon } from "../img.js";
import { left, thrown } from "../vision/facts.js";
import { Orders } from "../vision/orders.js";
import { nameTag } from "../name_tag.js";
import { sayings } from "./stream_board.js";
import { spLine } from "./film_parts.js";

/** How many of the latest moments are shown, and for how long one is new, in milliseconds. */
const SHOWN = 7, FRESH = 2500;
/** The place shown at a position: the two teams may have changed sides on the page. @param {{ flip?: boolean }} c @param {number} i */
export const placeAt = (c, i) => (c.flip ? (i + 4) % 8 : i);

/** What a reader of streams sees right now, as the engine tells it for OBS. @param {any} w the watcher @param {boolean} fine the picture is large enough for the gauges @param {number} L */
export function nowOf(w, fine, L) {
  const n = w.now, m = w.cur, on = w.instant, at = w.flow.t - (w.flow.zero ?? 0);
  if (!n || !m) return null;
  return {
    places: on.down.map((down, k) => ({ down, ready: on.ready[k], charge: fine && m.gauges?.[k]?.ok && Math.abs(n.t - m.gauges[k].t) < 3 ? m.gauges[k].n : null })),
    counts: n.counts.map((v) => (v >= 0 ? v : null)), hold: (n.hold ?? [null, null]).map((v) => v === true), at: n.at ?? null, bear: n.bear ?? null, moments: on.upTo(at, SHOWN).map((x) => ({ ...x, t: x.t + L })),
  };
}

/** The eight of both teams: who is down, who has a special ready and how far the others are; the counters, and where the objective is. */
export function board() {
  const ones = Array.from({ length: 8 }, () => h("span", { class: "sm-one" })), who = Array.from({ length: 8 }, () => h("small", { class: "sm-who8" }));
  const n = [0, 1].map((x) => h("b", { class: ["num", x ? "them" : "us"] })), up = [0, 1].map((x) => h("span", { class: x ? "them" : "us" })), mark = h("i", {}), line = h("div", { class: "sm-line", hidden: true }, mark);
  const side = (x) => h("div", { class: ["sm-four", x ? "them" : "us"] }, [0, 1, 2, 3].map((i) => h("div", { class: "sm-seat" }, ones[x * 4 + i], who[x * 4 + i])));
  const el = h("div", { class: "sm-board" }, side(0), h("div", { class: "sm-mid" }, h("div", { class: "sm-up num" }, up[0], h("em", {}, t("stream.vs")), up[1]), h("div", { class: "sm-left" }, n)), side(1), line);
  let was = "", called = "";
  return {
    el,
    /** Who the eight are. @param {any} c the match so far @param {Map<string, any>} guns */
    guns(c, guns) {
      const key = `${c.weapons.join()}|${!!c.flip}|${guns.size}`, names = JSON.stringify([c.names, c.tags?.map((x) => x?.px.length ?? 0), !!c.flip]);
      if (key !== was) {
        was = key;
        ones.forEach((e, i) => {
          const w = guns.get(c.weapons[placeAt(c, i)]);
          mount(e, weaponIcon(w?.weaponImg ?? null, w?.weaponName ?? "?", 46));
        });
      }
      if (names === called) return;
      called = names;
      const some = c.names?.some(Boolean) || c.tags?.some(Boolean);
      el.classList.toggle("named", !!some);
      who.forEach((e, i) => {
        const k = placeAt(c, i), name = c.names?.[k];
        e.title = name || "";
        mount(e, name || nameTag(c.tags?.[k]) || (some ? "–" : null));
      });
    },
    /** @param {any} c the match so far @param {any} w what the picture shows now @param {number} sec */
    set(c, w, sec) {
      const film = c.film, alive = [0, 0];
      ones.forEach((e, i) => {
        const k = placeAt(c, i), p = w?.places[k] ?? { down: film.down[k].some(([a, b]) => sec >= a && sec < b), ready: false, charge: null };
        if (!p.down) alive[i < 4 ? 0 : 1]++;
        e.className = `sm-one${p.down ? " down" : p.ready ? " ready" : ""}${w?.bear === k ? " bear" : ""}${c.me === k ? " me" : ""}`;
        e.style.setProperty("--g", `${p.ready ? 100 : p.down ? 0 : p.charge ?? 0}%`);
      });
      up.forEach((e, i) => (e.textContent = String(alive[i])));
      n.forEach((e, i) => {
        const s = c.flip ? 1 - i : i, v = w?.counts[s] ?? left(film, s, sec);
        e.textContent = v === null ? "" : String(v);
        e.classList.toggle("hold", w?.hold[s] === true);
      });
      const pos = w && w.at !== null ? w.at * (c.flip ? -1 : 1) : null;
      line.hidden = pos === null && !film.line;
      if (pos !== null) {
        mark.style.left = `${50 + pos / 2}%`;
        mark.className = pos > 3 ? "us" : pos < -3 ? "them" : "";
      }
    },
  };
}

const SIGN = { down: "✕", ready: "★", used: "★", wipe: "✕", hold: "▲", free: "▽", lead: "▲" };
/** A moment in words. @param {any} m @param {{ name: (k: number) => string, special: (k: number) => string | null, team: (side: number) => string, rule: string | null }} o */
export function momentText(m, { name, special, team, rule }) {
  const who = m.k === null ? "" : name(m.k), sp = m.k === null ? null : special(m.k);
  if (m.id === "down") return t(m.lost ? "now.downLost" : "now.down", { name: who });
  if (m.id === "used") return sp ? t("now.used", { name: who, special: sp }) : t("now.usedAny", { name: who });
  if (m.id === "hold") return t(`now.hold_${["zones", "tower", "rainmaker", "clams"].includes(rule ?? "") ? rule : "zones"}`, { team: team(m.side) });
  if (m.id === "free" && rule === "clams") return t("now.free_clams", { team: team(m.side) });
  return t(`now.${m.id}`, { name: who, team: team(m.side) });
}
/** What has just happened, the latest first: said as soon as the picture shows it. */
export function chips() {
  const el = h("ol", { class: "mn-chips", "aria-label": t("now.title") });
  let was = null, born = new Map();
  return { el, /** @param {any} c @param {any[]} moments the latest last @param {any} o see momentText, with `icon`, and `n`: how many weapons are known */ set(c, moments, o) {
    // The name of a player or their weapon may be read a moment after what they did: it is written then (1.9.8).
    const ids = moments.map((m) => `${m.id}${m.k}${m.side}${Math.round(m.t * 5)}`), said = moments.map((m) => momentText(m, o)), key = JSON.stringify([ids, said, moments.map((m) => c.weapons?.[m.k] ?? null), o.n ?? 0, !!c.flip]);
    if (key === was) return;
    const first = was === null;
    was = key;
    for (const k of born.keys()) if (!ids.includes(k)) born.delete(k);
    mount(el, moments.map((m, i) => {
      if (!born.has(ids[i])) born.set(ids[i], first ? -1e9 : performance.now());
      const side = c.flip ? 1 - m.side : m.side;
      return h("li", { class: [side ? "them" : "us", m.id, m.lost ? "lost" : null, performance.now() - born.get(ids[i]) < FRESH ? "new" : null] }, m.k === null ? null : o.icon(m.k), h("i", { "aria-hidden": "true" }, SIGN[m.id]), h("span", {}, said[i]), h("b", { class: "num" }, fmtDuration(Math.max(0, m.t))));
    }).reverse());
  } };
}

/** The eight players: their weapon, their special, their part, and their numbers. Of a match of the history, those of SplatNet, with how many of them were seen so far. */
export function eightNow() {
  const el = h("div", { class: "table-wrap" });
  let was = "";
  return { el, set(c, guns, sec) {
    const full = c.stats?.some(Boolean), so = (l) => l.filter(([a]) => a <= sec).length, of = (n, all) => (all === null || all === undefined ? String(n) : `${Math.min(n, all)} / ${all}`);
    const rows = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
      const k = placeAt(c, i), s = c.stats?.[k];
      return { i, k, s, d: of(so(c.film.down[k]), s?.deaths), sp: of(thrown(c.film, k, sec + 0.5), s?.specials) };
    }), key = JSON.stringify([rows.map((r) => [r.k, r.d, r.sp]), c.weapons, c.names, guns.size, c.me]);
    if (key === was) return;
    was = key;
    const v = (x) => h("td", { class: "num" }, x ?? "–");
    mount(el, h("table", { class: "data mn-eight" }, h("thead", {}, h("tr", {}, [t("match.player"), ...(full ? [t("analysis.kills"), t("analysis.assists")] : []), t("film.deaths"), t("bench.specials")].map((x, i) => h("th", { class: i ? "num" : null }, x)))),
      [0, 1].map((side) => h("tbody", { class: side ? "them" : "us" }, rows.slice(side * 4, side * 4 + 4).map((r) => {
        const w = guns.get(c.weapons[r.k]), name = c.names?.[r.k];
        return h("tr", { class: c.me === r.k ? "self" : null }, h("td", {}, h("span", { class: "with-thumb" }, weaponIcon(w?.weaponImg ?? null, w?.weaponName ?? "?", 28), w?.special?.img ? weaponIcon(w.special.img, w.special.name, 20) : null,
          h("span", { class: "mn-name" }, h("strong", {}, name || nameTag(c.tags?.[r.k]) || (w?.weaponName ?? t("stream.someone"))), h("small", { class: "muted" }, [name ? w?.weaponName : null, w?.role ? t(`role.${w.role}`) : null].filter(Boolean).join(" · "))))),
        full ? [v(r.s?.kills), v(r.s?.assists)] : null, v(r.d), v(r.sp));
      })))));
  } };
}

/** What your own matches say of somebody you have met: on which side, with what, how it ended. */
/** What each team should do now (1.9.8), under the board: one line for each, or for the one that is followed. */
export function ordersNow() {
  const el = h("div", { class: "od", role: "status" }), rows = [0, 1].map((x) => ({ el: h("section", { class: x ? "them" : "us" }), was: "", now: new Orders() }));
  mount(el, rows.map((r) => r.el));
  return { el, /** @param {any} c the match so far @param {any} film the same, the team on the left of the page first @param {number} sec @param {{ team: (side: number) => string, name: (k: number) => string, only?: 0 | 1 | null }} o */ set(c, film, sec, { team, name, only = null }) {
    rows.forEach((r, i) => {
      const x = /** @type {0 | 1} */ (i), hide = only !== null && only !== x;
      r.el.hidden = hide;
      if (hide) return;
      const o = r.now.next(film, x, sec, { rule: c.rule, total: c.rule === "turf" ? 180 : 300 }), of = (k) => name(placeAt(c, k)), v = { ...o.v, who: Array.isArray(o.v.who) ? o.v.who.map(of).join(", ") : o.v.who === undefined ? "" : of(o.v.who) }, key = JSON.stringify([o.say, o.act, v, team(x)]);
      if (key === r.was) return;
      r.was = key;
      r.el.dataset.press = String(o.press);
      mount(r.el, h("small", {}, team(x)), h("strong", {}, t(`order.${o.act}`)), h("span", {}, t(`order.${o.say}`, v)));
    });
  } };
}

const metLine = (m) => [m.n > m.mates ? t("next.foe", { n: m.n - m.mates }) : null, m.mates ? t("next.mate", { n: m.mates }) : null, t("player.record", { w: m.won, l: m.lost })].filter(Boolean).join(" · ");
/** Who plays the match that comes, as its banners have just said (1.9.8): both teams from top to bottom, like on the picture, and whoever of them you have met. */
export function nextNow() {
  const el = h("div", { class: "nx", role: "status" });
  let was = "";
  return { el, /** @param {{ tags: any[], names: (string | null)[] | null, met: any[] | null, stage: string | null, rule?: string | null }} x @param {(side: number) => string} team */ set(x, team) {
    const key = JSON.stringify([x.tags.map((p) => p?.px.length ?? 0), x.names, x.met?.map((m) => m?.n ?? 0), x.stage, x.rule, team(0), team(1)]);
    if (key === was) return;
    was = key;
    const where = [x.rule ? t(`rules.${x.rule}`) : null, x.stage].filter(Boolean).join(" · "), known = x.met?.filter(Boolean).length ?? 0;
    const one = (k) => {
      const m = x.met?.[k], who = h("strong", {}, x.names?.[k] || nameTag(x.tags[k]) || "–");
      return h("li", { class: m ? "met" : null }, m?.weapon ? weaponIcon(m.weapon.img, m.weapon.name, 34) : null, h("div", {}, m?.uid ? h("a", { href: `#/player/${encodeURIComponent(m.uid)}` }, who) : who, m ? h("small", { class: "muted" }, metLine(m)) : null));
    };
    mount(el, h("div", { class: "between" }, h("div", {}, h("h2", {}, t("next.title")), h("p", { class: "muted" }, known ? t("next.known", { n: known }) : t("next.soon"))), where ? h("span", { class: "tag-pill" }, where) : null),
      h("div", { class: "nx-teams" }, [0, 1].map((s) => h("section", { class: s ? "them" : "us" }, h("b", { class: "nx-team" }, team(s)), h("ol", {}, [0, 1, 2, 3].map((i) => one(s * 4 + i)))))));
  } };
}

/** What is going on and what it is worth, the latest first. */
export function feedNow(lines) {
  const el = h("ol", { class: "sm-feed" }), first = new Map();
  let was = "";
  return { el, /** @param {any} c @param {{ all: boolean, team: (side: number) => string, name: (k: number) => string, guns: Map<string, any> }} o */ set(c, { all, team, name, guns }) {
    const list = sayings(c, all, lines), key = JSON.stringify([list.map(({ y }) => [y.id, y.t, y.v]), team(0), team(1), !!c.flip, c.names]);
    if (key === was) return;
    was = key;
    mount(el, list.length ? list.map(({ y, side }) => {
      const id = `${y.id}${y.side}${y.t}`;
      if (!first.has(id)) first.set(id, performance.now());
      return h("li", { class: [side === null ? "both" : side ? "them" : "us", y.good ? "good" : "bad", y.weight >= 0.7 ? "big" : null, performance.now() - first.get(id) < FRESH ? "new" : null] },
        h("b", { class: "num" }, fmtDuration(Math.min(y.known, c.film.len))), h("span", { class: "sm-who" }, side === null ? "" : team(side)), h("strong", {}, t(`sit.${y.id}`, { ...y.v, name: y.k === null ? "" : name(y.k) })), spLine((y.ks ?? []).flatMap((k) => {
          const w = guns.get(c.weapons[k]), them = c.flip ? k < 4 : k > 3;
          return w?.special?.name ? [{ ...w.special, side: them ? "them" : "us", of: name(k) }] : [];
        })));
    }) : h("li", { class: "none" }, h("span", { class: "muted" }, t("stream.nothing"))));
  } };
}
