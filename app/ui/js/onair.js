// The screen given to OBS (1.6): one browser source of 1920 × 1080, transparent, that follows the studio. It draws a
// set (score, casters, a stat, the players between two maps, the start and the end) or a player streaming alone.
// ?part=score (casters, card, build, full, bar, pop) keeps one element; ?preview=1 is the studio's own small view, and with
// &example=1 the one of its look tab: any screen, asked by the page, filled with an example (1.7).
import { h, mount } from "./dom.js";
import { getLang, setLang, t } from "./i18n.js";
import { BUILT, keepFresh } from "./fresh.js";
import { achPill } from "./ach_badge.js";
import { corners, countdown, glow, headline, known, layers, paint, sayWidth, tagOf, topOf, viewed } from "./onair_view.js";
import { dressed, fitTexts } from "./onair_skin.js";
import { screenOf } from "./skin.js";

const params = new URLSearchParams(location.search), part = params.get("part"), preview = params.has("preview"), example = preview && params.has("example");
const root = document.getElementById("air");
const num = (v, d = 0) => (v == null ? "—" : Number(v).toLocaleString(getLang(), { maximumFractionDigits: d, minimumFractionDigits: 0 }));
const signed = (v) => (v > 0 ? `+${num(v, 1)}` : v < 0 ? `−${num(-v, 1)}` : "±0");
const T = (k, v) => t(`studio.air.${k}`, v);

// ---------------------------------------------------------------- small pieces
/** A team's logo, or its letters on its colour. */
const crest = (s, size) => h("span", { class: ["oa-crest", s.logo ? "pic" : null], style: { ...paint(s), width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.36)}px` } }, s.logo ? h("img", { src: s.logo, alt: "" }) : tagOf(s.name));
/** The maps won, one segment each; the last one comes in. */
const segs = (n, of) => h("span", { class: "oa-segs" }, Array.from({ length: of }, (_, i) => h("i", { class: i < n ? ["on", i === n - 1 ? "new" : null] : null })));
/** A weapon as SplatNet draws it, or its initials. */
const weapon = (p, size) => (p.weaponImg
  ? h("img", { class: "oa-wpn", src: p.weaponImg, alt: "", width: size, height: size })
  : h("span", { class: "oa-wpn txt", style: { width: `${size}px`, height: `${size}px` } }, String(p.weaponName ?? "").split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+/u, "")[0] ?? "").join("").slice(0, 2).toUpperCase()));
const mapName = (g) => [g.rule ? t(`rulesShort.${g.rule}`) : null, g.stageName].filter(Boolean).join(" · ");
const photo = (url) => (url ? h("img", { class: "oa-photo", src: url, alt: "" }) : null);
/** The map behind a full screen, blurred: the sharp pictures stay in front. */
const backdrop = (d, url) => (d.look.photo && url ? h("div", { class: "oa-bg" }, photo(url)) : null);
const points = (g) => (g.a === null || g.b === null ? null : g.ko ? t("outcome.ko") : `${Math.max(g.a, g.b)} – ${Math.min(g.a, g.b)}`);

// ---------------------------------------------------------------- a set
function scoreBox(d) {
  const g = d.current === null ? null : d.games[d.current], style = d.look.style;
  // The spectator changed side: the game turned its display, the score turns with it.
  const [x, y] = d.look.flip ? [d.b, d.a] : [d.a, d.b];
  const what = g ? [h("strong", {}, T("map", { n: d.current + 1 })), mapName(g) ? h("span", {}, mapName(g)) : null] : h("strong", {}, headline(d).key === "wins" ? T("wins", headline(d).vars) : "");
  if (style === "mini") return h("div", { class: "oa-mini" }, crest(x, 60), h("b", { class: "num" }, x.score), h("i"), h("b", { class: "num" }, y.score), crest(y, 60));
  const line = (s) => h("div", { class: "oa-team", style: paint(s) }, crest(s, 68), h("b", {}, s.name), segs(s.score, d.needed), h("em", { class: "num" }, s.score));
  if (style === "sides") {
    const event = [d.title, d.round].filter(Boolean).join(" · ");
    return [h("div", { class: "oa-plate" }, line(x), h("div", { class: "oa-tag" }, what)), h("div", { class: "oa-plate oa-flip" }, line(y), event ? h("div", { class: "oa-tag" }, h("span", {}, event)) : null)];
  }
  return h("div", { class: "oa-block" }, line(x), line(y), h("div", { class: "oa-foot" }, photo(g?.stageImg), what));
}
const castersBox = (d) => d.casters.map((c) => h("div", { class: ["oa-caster", c.role && c.at ? "two" : null] }, h("b", {}, c.name), c.role || c.at ? h("span", {}, c.role ? h("i", {}, c.role) : null, c.at ? h("i", {}, c.at) : null) : null));
const cardBox = (d) => [d.card.value ? h("b", { class: "oa-big num" }, d.card.value) : null, d.card.text ? h("p", { style: sayWidth(d.card.text) ? { width: `${sayWidth(d.card.text) * 0.56}em` } : null }, d.card.text) : null];

/** The weapon and the gear, when someone asks. The main ability of each piece stands out. */
function buildBox(d) {
  const b = d.build, power = (p, size) => (p.img ? h("img", { src: p.img, alt: "", width: size, height: size }) : h("span", { style: { width: `${size}px`, height: `${size}px` } }, tagOf(p.name)));
  return [h("div", { class: "oa-gun" }, weapon(b, 104), h("div", {}, h("b", {}, b.weaponName), h("small", {}, b.kit.join(" · ")))),
    h("div", { class: "oa-gear" }, b.pieces.map((g) => h("div", {}, h("span", { class: "oa-power" }, power(g.main, 62)), h("strong", {}, g.main.name), h("span", { class: "oa-subs" }, g.subs.map((x) => power(x, 40))))))];
}

function mapStrip(d) {
  if (!d.games.some((g) => g.stageName || g.rule || g.winner)) return null; // nothing chosen yet
  return h("div", { class: "oa-maps", style: { "--n": d.games.length } }, d.games.map((g, i) => {
    const won = g.winner ? d[g.winner] : null;
    return h("div", { class: ["oa-map", g.state === "now" && d.scene === "end" ? "off" : g.state], style: won ? paint(won) : null }, photo(g.stageImg),
      h("small", {}, h("i", { class: "num" }, i + 1), g.rule ? t(`rulesShort.${g.rule}`) : null), h("strong", {}, g.stageName ?? "—"),
      won ? h("span", { class: "oa-won" }, h("span", { class: "oa-name" }, won.name), points(g) ? h("b", { class: "num" }, points(g)) : null)
        : g.state === "now" && d.scene !== "end" ? h("span", { class: "oa-next" }, T("next")) : g.state === "maybe" ? h("span", { class: "oa-dim" }, T("ifNeeded")) : null);
  }));
}
function playersTable(s, list, total, cols) {
  return h("section", { class: "oa-tab", style: { ...paint(s), "--cols": cols.length || 1 } },
    h("header", {}, s.logo ? crest(s, 52) : null, h("h2", {}, s.name), total === null ? null : h("em", { class: "num" }, total)),
    cols.length ? h("div", { class: "oa-row oa-cols" }, h("span"), h("span"), cols.map((c) => h("span", {}, T(c)))) : null,
    list.map((p) => h("div", { class: "oa-row" }, weapon(p, 58), h("div", { class: "oa-who" }, h("b", {}, p.name || p.weaponName, p.crown ? h("span", { class: "oa-crown", title: "Top 500" }, "♛") : null), p.name ? h("small", {}, p.weaponName) : null),
      cols.map((c) => h("span", { class: ["num", p[c].best ? "best" : null] }, num(p[c].v))))));
}
/** How a map ended, in one line. */
const mapLine = (d, i) => {
  const g = d.games[i];
  return [T("map", { n: i + 1 }), mapName(g), points(g), g.sec ? `${Math.floor(g.sec / 60)}:${String(g.sec % 60).padStart(2, "0")}` : null].filter(Boolean).join(" · ");
};
/** The players of a side: their weapons, and what they do on a map when it is known; the substitutes under them, smaller (1.9.7). */
const roster = (s, list, more) => h("section", { class: ["oa-tab oa-roster", more ? "more" : null], style: paint(s) }, h("header", {}, s.logo ? crest(s, 52) : null, h("h2", {}, s.name), h("em", { class: "num" }, s.score)),
  list.filter((p) => !p.sub).map((p) => h("div", { class: "oa-player" }, h("div", { class: "oa-who" }, h("b", {}, p.name), p.kills === null ? null : h("small", {}, T("perMap", { k: num(p.kills, 1), d: num(p.deaths, 1) }))), h("span", { class: "oa-guns" }, p.weapons.map((w, i) => weapon({ weaponImg: w.img, weaponName: w.name }, i ? (more ? 54 : 64) : more ? 74 : 88))))),
  more ? h("div", { class: "oa-bench" }, list.some((p) => p.sub) ? [h("small", {}, T("subs")), list.filter((p) => p.sub).map((p) => h("span", {}, p.weapons[0] ? weapon({ weaponImg: p.weapons[0].img, weaponName: p.weapons[0].name }, 40) : null, h("b", {}, p.name)))] : null) : null);
/** What comes next, in large: on the cover, and before the set. */
const ahead = (d) => {
  const g = d.current === null ? null : d.games[d.current];
  return g && (g.stageName || g.rule) ? h("div", { class: "oa-ahead" }, photo(g.stageImg), h("div", {}, h("small", {}, T("map", { n: d.current + 1 })), h("b", {}, g.rule ? t(`rules.${g.rule}`) : ""), h("span", {}, g.stageName ?? ""))) : null;
};
const vs = (d) => h("div", { class: "oa-vs" }, ["a", "b"].map((k) => h("div", { style: paint(d[k]) }, d[k].logo ? h("img", { src: d[k].logo, alt: "" }) : null, h("h2", {}, d[k].name))), h("span", { class: "oa-x" }, "VS"));
const clock = () => h("div", { class: "oa-clock num", "data-clock": "" });
const leaders = (d) => h("div", { class: "oa-leaders" }, d.leaders.map((l) => h("div", { style: paint(d[l.side]) }, h("small", {}, T(`lead_${l.stat}`)), h("b", {}, l.name), h("em", { class: "num" }, num(l.v)))));

function fullSet(d) {
  const lastDone = d.games.findLastIndex((g) => g.winner), head = headline(d), next = d.current === null ? null : d.games[d.current];
  const top = h("div", { class: "oa-top" }, d.title ? h("b", {}, d.title) : null, d.round ? h("span", {}, d.round) : null, h("span", {}, `BO${d.bo}`));
  const back = backdrop(d, (d.scene === "end" ? d.games[lastDone] : next)?.stageImg ?? d.games[lastDone]?.stageImg);
  if (d.scene === "between") {
    const g = d.games[lastDone];
    return [back, h("div", { class: "oa-head" }, h("div", {}, top, h("h1", {}, T(head.key, head.vars)), g ? h("p", { class: "oa-sub" }, mapLine(d, lastDone)) : null), clock()),
      d.table && d.table.n === lastDone + 1 ? h("div", { class: "oa-two" }, playersTable(d.a, d.table.a, g ? num(g.a) : null, known(d.table)), playersTable(d.b, d.table.b, g ? num(g.b) : null, known(d.table))) : vs(d), mapStrip(d)];
  }
  if (d.scene === "teams") {
    const r = d.rosters;
    return [back, top, r && (r.a.length || r.b.length) ? h("div", { class: "oa-two oa-line-up" }, roster(d.a, r.a, [...r.a, ...r.b].some((p) => p.sub)), roster(d.b, r.b, [...r.a, ...r.b].some((p) => p.sub))) : vs(d), mapStrip(d)];
  }
  if (d.scene === "hide") return [back, top, h("h1", {}, T(head.key, head.vars)), ahead(d) ?? h("p", { class: "oa-sub" }, T("soon"))];
  if (d.scene === "end") {
    const w = d.winner ? d[d.winner] : null;
    return [back, top, h("div", { class: ["oa-win", w ? "won" : null], style: w ? paint(w) : null }, w?.logo ? h("img", { src: w.logo, alt: "" }) : null, h("h1", {}, T(head.key, head.vars))),
      d.leaders.length ? leaders(d) : null, mapStrip(d)];
  }
  if (d.scene === "pause") return [back, top, h("h1", {}, d.note || T("pause")), h("p", { class: "oa-sub" }, T(head.key, head.vars)), clock(), mapStrip(d)];
  return [back, top, vs(d), d.note ? h("p", { class: "oa-sub" }, d.note) : null, clock(), mapStrip(d)];
}

// ---------------------------------------------------------------- alone
const outcomeOf = (m) => (m.outcome === "win" ? "win" : m.outcome === "loss" ? "loss" : "");
const kad = (m) => `${m.kills ?? 0} / ${m.assists ?? 0} / ${m.deaths ?? 0}`;
function barBox(d) {
  const s = d.solo, L = d.look, x = s.xp;
  return [
    L.session ? h("div", { class: "oa-box" }, h("small", {}, t("overlay.session")), h("b", { class: "num" }, h("span", { class: "win" }, s.session.wins), " – ", h("span", { class: "loss" }, s.session.losses)),
      s.form.length ? h("span", { class: "oa-form" }, s.form.map((o) => h("i", { class: o === "win" ? "win" : o === "loss" ? "loss" : null }))) : null) : null,
    L.xp && x.value !== null ? h("div", { class: "oa-box" }, h("small", {}, `XP · ${t(`rulesShort.${x.rule}`)}`), h("b", { class: "num" }, num(x.value, 1)), h("span", { class: ["num", x.delta > 0 ? "win" : x.delta < 0 ? "loss" : null] }, `${signed(x.delta)} ${t("overlay.thisSession")}`)) : null,
    L.goal && x.goal && x.value !== null ? h("div", { class: "oa-box" }, h("small", {}, T("goal", { n: num(x.goal) })), h("b", { class: "num" }, x.value >= x.goal ? T("goalDone") : T("goalLeft", { n: num(x.goal - x.value, 1) })), h("span", { class: "oa-gauge" }, h("i", { style: { width: `${Math.max(4, Math.min(100, 100 - (x.goal - x.value) / 2))}%` } }))) : null,
    L.set && s.set ? h("div", { class: "oa-box" }, h("small", {}, T("set")), h("b", { class: "num" }, `${s.set.wins} – ${s.set.losses}`), h("span", { class: "oa-run" }, [["win", s.set.wins, s.set.maxWins], ["loss", s.set.losses, s.set.maxLosses]].map(([c, n, of]) => h("span", {}, Array.from({ length: of }, (_, i) => h("i", { class: i < n ? c : null })))))) : null,
    L.last && s.last ? h("div", { class: "oa-box oa-last" }, photo(s.last.stageImg), weapon(s.last, 62), h("div", {}, h("small", {}, `${t("overlay.last")} · ${mapName(s.last)}`), h("b", { class: outcomeOf(s.last) }, t(`outcome.${s.last.outcome}Long`)), h("span", { class: "num" }, kad(s.last)))) : null,
  ];
}
function popBox(d) {
  const m = d.solo.pop;
  return [h("div", { class: "oa-pop-top" }, photo(m.stageImg), h("small", {}, mapName(m)), h("b", { class: ["oa-res", outcomeOf(m)] }, m.ko && m.outcome === "win" ? T("koWin") : t(`outcome.${m.outcome}Long`))),
    h("div", { class: "oa-pop-in" },
      h("div", { class: "oa-line" }, weapon(m, 76), h("div", {}, h("strong", { class: "num" }, kad(m)), h("small", {}, t("overlay.kad"))), m.xp !== null ? h("div", {}, h("strong", { class: ["num", m.xp > 0 ? "win" : "loss"] }, signed(m.xp)), h("small", {}, "XP")) : null),
      m.medals.length ? h("ul", {}, m.medals.slice(0, 3).map((x) => h("li", { class: x.gold ? "gold" : null }, x.name))) : null)];
}
/** The maps of the moment and the next ones: something to look at while waiting. */
function rotation(d) {
  const { now, next } = d.solo.rotation, at = (x) => new Date(x).toLocaleTimeString(getLang(), { hour: "numeric", minute: "2-digit" });
  const slot = (sl, label) => (sl ? h("section", {}, h("p", {}, h("b", {}, label), h("span", {}, `${t(`modes.${sl.mode}`)} · ${t(`rules.${sl.rule}`)}`)), h("div", { class: "oa-maps", style: { "--n": 2 } }, sl.stages.slice(0, 2).map((x) => h("div", { class: "oa-map" }, photo(x.img), h("small"), h("strong", {}, x.name))))) : null);
  return now || next ? h("div", { class: "oa-rota" }, slot(now, T("now")), slot(next, next ? T("then", { time: at(next.start) }) : "")) : null;
}
function fullSolo(d) {
  const s = d.solo, n = s.session.wins + s.session.losses, back = backdrop(d, s.last?.stageImg);
  const top = h("div", { class: "oa-top" }, d.round ? h("span", {}, d.round) : null);
  if (d.scene === "start") return [back, top, h("h1", {}, d.title || s.name), d.note || !d.until ? h("p", { class: "oa-sub" }, d.note || T("soon")) : null, clock(), rotation(d)];
  const sum = n ? h("div", { class: "oa-leaders" },
    h("div", { style: { "--c": "var(--win)" } }, h("small", {}, t("overlay.session")), h("b", { class: "num" }, `${s.session.wins} – ${s.session.losses}`), h("em", { class: "num" }, (s.session.wins / n).toLocaleString(getLang(), { style: "percent", maximumFractionDigits: 0 }))),
    Object.entries(s.session.xp).map(([r, v]) => h("div", { style: { "--c": v >= 0 ? "var(--win)" : "var(--loss)" } }, h("small", {}, `XP · ${t(`rulesShort.${r}`)}`), h("b", { class: "num" }, signed(v)))))
    : null;
  return [back, top, h("h1", {}, d.scene === "end" ? T("bye") : d.scene === "hide" ? T("search") : d.note || T("pause")), clock(), sum, d.scene === "end" ? null : rotation(d)];
}

// ---------------------------------------------------------------- the player's own pictures (1.9.7)
/** What each named place of a drawing says now. */
function texts(d, name) {
  if (d.kind === "solo") {
    const s = d.solo, x = s.xp, scene = d.scene;
    return {
      event: d.round, round: "", name: d.title || s.name, session: `${s.session.wins} – ${s.session.losses}`, xp: x.value === null ? "" : num(x.value, 1), delta: x.value === null ? "" : signed(x.delta),
      goal: !x.goal || x.value === null ? "" : x.value >= x.goal ? T("goalDone") : T("goalLeft", { n: num(x.goal - x.value, 1) }), last: s.last ? t(`outcome.${s.last.outcome}Long`) : "", value: d.card?.value, text: d.card?.text,
      message: scene === "start" ? d.title || s.name : scene === "end" ? T("bye") : scene === "hide" ? T("search") : d.note || T("pause"), detail: scene === "start" ? d.note : "",
    };
  }
  const g = d.current === null ? null : d.games[d.current], head = headline(d), last = d.games.findLastIndex((x) => x.winner), [x, y] = sides(d, name), won = head.key === "wins" ? T("wins", head.vars) : "";
  return {
    "name-a": x.name, "name-b": y.name, "score-a": x.score, "score-b": y.score, map: g ? T("map", { n: d.current + 1 }) : won, mode: g?.rule ? t(`rules.${g.rule}`) : "", stage: g?.stageName, where: g ? mapName(g) : "",
    event: d.title, round: d.round, bo: `BO${d.bo}`, value: d.card?.value, text: d.card?.text,
    message: d.scene === "start" ? d.note : d.scene === "pause" ? d.note || T("pause") : T(head.key, head.vars), detail: d.scene === "between" ? (last < 0 ? "" : mapLine(d, last)) : d.scene === "pause" ? T(head.key, head.vars) : "",
    ...Object.fromEntries([0, 1, 2, 3].flatMap((i) => [[`caster-${i + 1}`, d.casters[i]?.name], [`role-${i + 1}`, [d.casters[i]?.role, d.casters[i]?.at].filter(Boolean).join(" · ")]])),
  };
}
/** In play the spectator may have changed side: the two teams follow. */
const sides = (d, name) => (d.look.flip && (name === "live" || name === "score") ? [d.b, d.a] : [d.a, d.b]);
/** SPLATS's own pieces, for the places that hold one. */
function piece(d, id) {
  if (id === "maps") return d.kind === "solo" ? { el: rotation(d), w: 1776 } : { el: mapStrip(d), w: 1776 };
  if (d.kind === "solo") return null;
  if (id === "next") return { el: ahead(d), w: 1180 };
  if (id === "leaders") return d.leaders.length ? { el: leaders(d), w: 1400 } : null;
  const k = /** @type {"a" | "b"} */ (id.slice(-1)), last = d.games.findLastIndex((g) => g.winner), g = d.games[last];
  if (d.scene === "teams") return d.rosters?.[k].length ? { el: roster(d[k], d.rosters[k], [...d.rosters.a, ...d.rosters.b].some((p) => p.sub)), w: 874 } : null;
  return d.table?.n === last + 1 ? { el: playersTable(d[k], d.table[k], g ? num(g[k]) : null, known(d.table)), w: 874 } : null;
}
function dress(d, name, p) {
  const said = texts(d, name), [x, y] = d.kind === "solo" ? [null, null] : sides(d, name), won = d.kind === "set" && d.winner ? d[d.winner] : null, g = d.kind === "solo" || d.current === null ? null : d.games[d.current];
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--win").trim() || "#D6F53D";
  return dressed(name, p, {
    say: (id) => said[id], team: (id) => (id === "logo-winner" ? won : id === "logo-a" ? x : y), wins: (id) => (id === "wins-a" ? x : y)?.score ?? 0, needed: d.needed ?? 0, piece: (id) => piece(d, id), photo: photo(g?.stageImg), tag: tagOf,
    inks: { a: x?.color ?? accent, b: y?.color ?? "#5B3BE8", winner: won?.color ?? null, accent },
  });
}
const own = (d, name) => d.skin?.parts[name] ?? null;
/** A full screen: the player's drawing, SPLATS's own places over their picture, or SPLATS's screen. */
function full(d) {
  const name = screenOf(d.skin?.parts, d.scene, d.kind), rest = () => (d.kind === "solo" ? fullSolo(d) : fullSet(d));
  if (!name) return rest();
  const p = own(d, name), it = dress(d, name, p);
  return Object.keys(p.zones).length ? it : [h("div", { class: "oa-bg own" }, it), rest().slice(1)];
}

// ---------------------------------------------------------------- the screen
const worn = (name, draw) => (d) => (own(d, name) ? dress(d, name, own(d, name)) : draw(d));
const make = { frame: (d) => dress(d, d.kind === "solo" ? "solo" : "live", own(d, d.kind === "solo" ? "solo" : "live")), score: worn("score", scoreBox), casters: worn("casters", castersBox), card: worn("card", cardBox), build: buildBox, full, bar: barBox, pop: popBox, ach: (d) => achPill(d.solo.ach, 150), replay: () => [h("i"), T("replay")] };
const els = Object.fromEntries(Object.keys(make).map((k) => [k, h("div", { class: `oa oa-${k}`, "data-layer": k })]));
const intro = h("div", { class: "oa oa-intro" }), wipe = h("div", { class: "oa-wipe", "aria-hidden": "true" }, h("i"), h("i"), h("i"));
const stage = h("div", { class: ["oa-stage", preview ? "preview" : null] }, els.full, els.frame, els.score, els.bar, els.casters, els.card, els.build, els.pop, els.ach, intro, els.replay, wipe);
// A picture that cannot be read leaves its place to the colours, never a broken frame on air.
stage.addEventListener("error", (e) => e.target.matches?.("img") && (e.target.hidden = true), true);
mount(root, stage);
const fit = () => (stage.style.transform = `scale(${innerWidth / 1920})`);
addEventListener("resize", fit);
fit();

let last = null, introTimer = 0;
const drawn = {};
function draw(d) {
  const on = layers(d, { part, preview }), at = corners(d.look.place, d.kind === "set" && !own(d, "score") ? d.look.style : "block"), was = last;
  Object.assign(document.documentElement.dataset, { theme: d.theme, colors: d.colors });
  stage.style.setProperty("--size", d.look.size / 100);
  stage.style.setProperty("--bar", d.look.size / 100);
  els.build.style.setProperty("--size", Math.min(1.3, d.look.size / 100)); // larger, it would meet the bar
  // Alone: the colour of a win, and SPLATS's purple.
  const [a, b] = d.kind === "set" ? [d.a.color, d.b.color] : [getComputedStyle(document.documentElement).getPropertyValue("--win").trim(), "#5B3BE8"];
  for (const [k, v] of Object.entries({ "--a": a, "--b": b, "--a-glow": glow(a, 0.36), "--b-glow": glow(b, 0.3) })) stage.style.setProperty(k, v);
  stage.style.setProperty("--round", `${d.look.round / 100}`);
  stage.style.setProperty("--pane", `rgba(12, 12, 15, ${d.look.solid / 100})`);
  els.score.dataset.style = own(d, "score") ? "own" : d.look.style;
  for (const k of ["score", "casters", "card"]) els[k].classList.toggle("own", !!own(d, k));
  els.full.classList.toggle("own", !!screenOf(d.skin?.parts, d.scene, d.kind));
  for (const [k, el] of Object.entries(els)) {
    if (on[k]) {
      // Redrawn only when its own content changes, so that nothing blinks.
      const html = make[k](d), box = h("div", {}, html), sign = box.innerHTML;
      if (drawn[k] !== sign) {
        mount(el, html);
        if (["card", "pop", "build", "ach"].includes(k)) el.classList.remove("on");
      }
      drawn[k] = sign;
    }
    if (at[k]) el.dataset.at = at[k];
    if (k === "bar") el.dataset.at = d.look.place;
    const top = topOf(el.dataset.at, k, d.scene === "live" || d.replay);
    if (top === null) el.style.removeProperty("--top");
    else el.style.setProperty("--top", `${top}px`);
    if (on[k]) void el.offsetWidth; // the entrance plays from its start
    el.classList.toggle("on", on[k]);
  }
  els.full.dataset.scene = d.scene;
  els.full.classList.toggle("rota", !!els.full.querySelector(".oa-rota"));
  // The bar and a card at the bottom would meet: the card goes above.
  stage.classList.toggle("low-bar", on.bar && d.look.place[0] === "b");
  // Which map begins: a few seconds, when it goes on air.
  const g = d.kind === "set" && d.current !== null ? d.games[d.current] : null;
  const begins = !example && on.score && !on.card && g && was && (was.scene !== "live" || was.current !== d.current) && !d.replay && !was.replay;
  if (begins || (d.intro && g)) {
    intro.classList.toggle("own", !!own(d, "intro"));
    if (own(d, "intro")) mount(intro, dress(d, "intro", own(d, "intro")));
    else mount(intro, photo(g.stageImg), h("div", {}, h("small", {}, T("map", { n: d.current + 1 })), h("b", {}, g.rule ? t(`rules.${g.rule}`) : ""), h("span", {}, g.stageName ?? "")),
      h("em", { class: "num" }, h("i", { style: { background: d.a.color } }), d.a.score, " – ", d.b.score, h("i", { style: { background: d.b.color } })));
    intro.classList.add("on");
    clearTimeout(introTimer);
    if (!d.intro) introTimer = setTimeout(() => intro.classList.remove("on"), 7000);
  } else if (!on.score || on.card || example) intro.classList.remove("on");
  if (was && was.scene !== d.scene && (on.full || layers(was, { part, preview }).full) && !part) {
    wipe.classList.remove("go");
    void wipe.offsetWidth;
    wipe.classList.add("go");
  }
  last = d;
  tick();
  root.hidden = false;
  fitTexts(stage);
}
document.fonts?.ready.then(() => fitTexts(stage));
function tick() {
  if (!last) return;
  const left = countdown(last.until, Date.now());
  for (const el of root.querySelectorAll("[data-clock]")) {
    // At a place of the player's drawing, the time alone.
    if (el.dataset.clock === "bare") el.textContent = left ?? (last.until ? T("soon") : "");
    else mount(el, left ? [h("small", {}, last.scene === "start" ? T("startsIn") : T("backIn")), left] : last.until ? h("small", {}, T("soon")) : null);
  }
}
setInterval(tick, 500);

let lang = null, busy = false, again = false, got = null, view = "live";
const show = () => got && draw(example ? viewed(got, view, Date.now()) : got);
async function read() {
  if (busy) return void (again = true);
  busy = true;
  try {
    const res = await fetch(`/api/studio/air?v=${BUILT ?? ""}${example ? "&example=1" : ""}`);
    if (res.ok) {
      got = await res.json();
      keepFresh(got.version); // SPLATS updated itself: OBS keeps this page open, it loads itself again
      if (got.lang !== lang) await setLang(lang = got.lang);
      show();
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
// The look tab asks for the screen it wants to see.
if (example) {
  addEventListener("message", (e) => {
    if (e.origin !== location.origin || typeof e.data?.view !== "string") return;
    view = e.data.view;
    show();
  });
  parent.postMessage({ ready: "onair" }, location.origin);
}
await read();
