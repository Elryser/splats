// What the pages of the films share (1.9.5): the strip of time with its eight lines, the moments, the fights, the specials, the
// figures, and the list with a picture of each moment. Everything can be seen from the side of any of the eight.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDuration } from "../format.js";
import { weaponIcon } from "../img.js";
import { aliveSteps, battles, deathsOf, fights, gaugeAt, left, placeOf, specials, streaks, TOGETHER, turning, uses, wipes } from "../vision/facts.js";
import { against, findings, pick, runs, wording } from "../vision/coach.js";
import { PLAIN, situations } from "../vision/situations.js";
import { clipType, fileName, joined, recordClip, save } from "../film_clip.js";
import { num, pct } from "./common.js";
import { AWAY, HOME, placeFindings, whereabouts } from "../vision/whereabouts.js";
import { AFTER, BEFORE } from "../film_player.js";
import { glyph } from "../glyphs.js";
import { nameTag } from "../name_tag.js";

export const at = (sec) => fmtDuration(sec);
/** Points given within fifteen seconds of a death, from which it is worth saying. */
const COSTLY = 8;
const pc = (v, of) => `${(v / of) * 100}%`;

/** Who is who, for the words of the page. @param {any} d what /api/film/<match> gives */
export function cast(d) {
  const by = new Map(d.players.map((p) => [p.ord, p])), me = d.players.find((p) => p.isSelf)?.ord ?? null;
  return {
    me, player: (ord) => by.get(ord) ?? null, name: (ord) => (ord === me && d.own !== false ? t("film.you") : by.get(ord)?.name || by.get(ord)?.weaponName || "?"),
    /** The page speaks to them: only the player's own matches do. */
    mine: (ord) => ord === me && d.own !== false,
    at: (place) => (place === null || place === undefined ? null : d.film?.who[place] ?? null),
    /** The specials of these places (1.9.6), each with whose it is: their picture and their name in the lists. */
    specials: (ks) => (ks ?? []).flatMap((k) => {
      const p = by.get(d.film?.who[k] ?? -1);
      return p?.special?.name ? [{ img: p.special.img, name: p.special.name, side: k < 4 ? "us" : "them", of: p.name || p.weaponName }] : [];
    }),
    /** What the picture told of this player: their gauge and their splats, when a recording shows their eyes. */
    eyes: (ord) => {
      if (ord === me && d.film?.eyes) return { ...d.film.eyes, cover: [[0, d.duration]] };
      const v = d.views?.find((x) => x.who === ord);
      return v?.eyes ? { ...v.eyes, cover: v.segs.map(([a, b, m]) => [Math.max(0, m), Math.min(d.duration, m + b - a)]) } : null;
    },
  };
}

/** Stretches as one path of rectangles: x in tenths of a second, y and height given. */
const boxes = (list, y, hgt) => list.map(([a, b]) => `M${a * 10} ${y}H${b * 10}V${y + hgt}H${a * 10}Z`).join("");
const outside = (list, len) => {
  const out = [];
  let from = 0;
  for (const [a, b] of list) {
    if (a > from) out.push([from, a]);
    from = Math.max(from, b);
  }
  if (from < len) out.push([from, len]);
  return out;
};
const stairs = (steps, len, y) => {
  let d = "";
  steps.forEach(([s, v], i) => {
    d += `${i ? "H" : "M"}${s * 10}${i ? "V" : " "}${y(v)}`;
  });
  return `${d}H${len * 10}`;
};

/** The ground taken with the tower or the Rainmaker, on one side of the middle (`s`: 1 towards them, -1 towards us), in a band 40 high. */
function ground(line, len, s) {
  const y = (v) => Math.round((20 - Math.max(0, v * s) * s * 0.19) * 10) / 10;
  return `M0 20${line.map(([x, v], i) => `${i && x - line[i - 1][0] > 3 ? `H${x * 10}` : ""}L${x * 10} ${y(v)}`).join("")}H${len * 10}V20Z`;
}

/**
 * The match as a strip of time: a line for each of the eight, who has more players, the counters. `onPick(sec)` when a moment is
 * chosen, `onWho(ord)` when a player is; the element has `.cursor(sec)` to follow a video.
 * @param {any} d what /api/film/<match> gives @param {number} who whose line is in full
 */
export function timeline(d, who, { onPick, onWho, notes = [] } = {}) {
  const film = d.film, len = film.len, W = len * 10, steps = aliveSteps(film), turn = turning(film, d.outcome), counts = film.counts, c = cast(d), k0 = placeOf(film, who);
  // Two scores close to each other: the one behind goes under its line, so that both can be read.
  const under = (s) => counts[1 - s] && (left(film, s, len) - left(film, 1 - s, len) || s - 0.5) > 0 && Math.abs(left(film, s, len) - left(film, 1 - s, len)) < 34;
  const line = h("i", { class: "fm-cursor", hidden: true }), tip = h("span", { class: "fm-tip num", hidden: true });
  const readyAt = (side, s) => [0, 1, 2, 3].map((i) => side * 4 + i).filter((k) => film.ready[k].some(([a, b]) => s >= a && s < b));
  // Which specials are ready, as pictures: what the fight that comes will be made of.
  const icons = (side, s) => c.specials(readyAt(side, s)).filter((x) => x.img).map((x) => weaponIcon(x.img, x.name, 18));
  const say = (s) => {
    const u = steps.findLast(([x]) => x <= s) ?? steps[0], a = left(film, 0, s), b = left(film, 1, s);
    return [h("b", {}, at(s)), h("span", {}, t("film.vs", { us: u[1], them: u[2] })), a === null && b === null ? null : h("span", { class: "muted" }, `${a ?? "–"} | ${b ?? "–"}`),
      h("span", { class: "muted fm-tip-more" }, t("film.readyVs", { us: readyAt(0, s).length, them: readyAt(1, s).length })), h("span", { class: "fm-tip-sp" }, icons(0, s), h("i", {}), icons(1, s))];
  };
  const show = (s, soft) => {
    line.hidden = false;
    line.style.left = pc(s, len);
    tip.hidden = !!soft;
    if (soft) return;
    tip.style.left = pc(Math.min(Math.max(s, len * 0.13), len * 0.87), len);
    mount(tip, ...say(s));
  };
  const svg = (hgt, ...body) => h("svg", { viewBox: `0 0 ${W} ${hgt}`, preserveAspectRatio: "none", "aria-hidden": "true" }, body);
  const row = (label, cls, ...body) => h("div", { class: ["fm-row", ...[cls].flat()] }, h("span", { class: "fm-label" }, label), h("div", { class: "fm-lane" }, body));

  /** One of the eight. In full: the gauge when it was seen, the splats, the deaths, the notes. */
  const player = (k) => {
    const ord = film.who[k], p = c.player(ord), full = k === k0, eyes = full ? c.eyes(ord) : null, name = c.name(ord), gauge = eyes?.gauge?.length ? eyes.gauge : null;
    // The gauges a spectator sees, and whoever has the Rainmaker or the power clam.
    const charge = gauge ? null : film.charge?.[k], has = (film.carry ?? []).filter((x) => x[2] === k);
    const label = h("button", { type: "button", class: "fm-name", "aria-pressed": String(full), title: name, onClick: (e) => {
      e.stopPropagation();
      onWho?.(ord);
    } }, weaponIcon(p?.weaponImg, p?.weaponName ?? "?", 22), nameTag(p?.tag, name) ?? h("span", {}, name));
    return row(onWho ? label : [weaponIcon(p?.weaponImg, p?.weaponName ?? "?", 22), nameTag(p?.tag, name) ?? h("span", { class: "fm-short" }, name)], ["one", k < 4 ? "us" : "them", full ? "full" : null],
      svg(20, h("path", { class: "fm-gone", d: `M0 0H${W}V20H0Z` }), h("path", { class: "fm-up", d: boxes(outside(film.down[k], len), 0, 20) }),
        gauge ? h("path", { class: "fm-gauge", d: eyes.cover.map(([a, b]) => {
          // Only where it was seen.
          const l = gauge.filter(([x]) => x > a && x < b), start = gauge.findLast(([x]) => x <= a)?.[1] ?? l[0]?.[1] ?? 0;
          return `M${a * 10} 20V${20 - start * 0.2}${l.map(([x, v]) => `H${x * 10}V${20 - v * 0.2}`).join("")}H${b * 10}V20Z`;
        }).join("") }) : null,
        charge?.length ? h("path", { class: "fm-gauge", d: `M${charge[0][0] * 10} 20${charge.map(([x, v]) => `H${x * 10}V${20 - v * 0.2}`).join("")}H${W}V20Z` }) : null,
        h("path", { class: "fm-ready", d: boxes(film.ready[k], 0, 20) }), gauge || charge?.length ? h("path", { class: "fm-hole", d: boxes(film.down[k], 0, 20) }) : null,
        has.length ? h("path", { class: "fm-carry", d: boxes(has, 14, 6) }) : null),
      full && p?.special?.img ? uses(film).filter((u) => u.k === k).map((u) => h("span", { class: "fm-spent", style: { left: pc(u.t, len) } }, weaponIcon(p.special.img, p.special.name, 22))) : null,
      full ? film.down[k].map(([s]) => h("i", { class: "fm-x", style: { left: pc(s, len) } }, "×")) : null,
      full ? eyes?.kills?.map(([s]) => h("i", { class: "fm-kill", style: { left: pc(s, len) } })) : null,
      full ? notes.map((n) => h("i", { class: "fm-flag", style: { left: pc(n.t, len) }, title: n.text || null })) : null);
  };
  const seats = (side) => [0, 1, 2, 3].map((i) => side * 4 + i).filter((k) => film.who[k] !== null);
  const more = (sign) => boxes(steps.flatMap(([s, u, v], i) => (Math.sign(u - v) === sign ? [[s, steps[i + 1]?.[0] ?? len]] : [])), 0, 6);
  const marks = [];
  for (let s = 60; s < len - 12; s += 60) marks.push(s);
  const lanes = h("div", { class: "fm-lanes", role: "group", "aria-label": t("film.alt", { n: k0 === null ? 0 : film.down[k0].length }) },
    h("div", { class: "fm-under" },
      turn ? h("i", { class: ["fm-turn", turn.side ? "them" : "us"], style: { left: pc(turn.t, len), width: pc(Math.max(turn.to - turn.t, len * 0.006), len) } }) : null,
      marks.map((s) => h("i", { class: "fm-grid", style: { left: pc(s, len) } }))),
    h("div", { class: "fm-side4" }, seats(0).map(player)),
    row(t("film.more"), "more", svg(6, h("path", { class: "fm-us", d: more(1) }), h("path", { class: "fm-them", d: more(-1) }))),
    h("div", { class: "fm-side4" }, seats(1).map(player)),
    counts ? row(t("film.counter"), "count", svg(54, [1, 0].map((s) => counts[s] ? h("path", { class: s ? "fm-line them" : "fm-line us", d: stairs(counts[s][0][0] > 10 ? counts[s] : [[0, 100], ...counts[s]], len, (n) => 4 + n * 0.46) }) : null)),
      [0, 1].map((s) => (counts[s] ? h("b", { class: ["fm-end num", s ? "them" : "us", under(s) ? "under" : null], style: { top: `${7 + left(film, s, len) * 0.85}%` } }, left(film, s, len)) : null))) : null,
    film.line?.length > 1 && ["tower", "rainmaker"].includes(d.rule) ? row(t(`rulesShort.${d.rule}`), "goal", svg(40, h("path", { class: "fm-mid", d: `M0 20H${W}` }), [1, -1].map((s) => h("path", { class: s > 0 ? "fm-us" : "fm-them", d: ground(film.line, len, s) })))) : null,
    h("div", { class: "fm-over" }, film.blind.map(([a, b]) => h("i", { class: "fm-blind", style: { left: pc(a, len), width: pc(b - a, len) } })), line, tip));
  const secAt = (e) => {
    const r = lanes.querySelector(".fm-lane").getBoundingClientRect();
    return Math.min(Math.max(((e.clientX - r.left) / r.width) * len, 0), len);
  };
  lanes.addEventListener("pointermove", (e) => show(secAt(e)));
  lanes.addEventListener("pointerleave", () => (tip.hidden = true));
  lanes.addEventListener("click", (e) => onPick?.(secAt(e)));
  const eyes = c.eyes(who);
  const el = h("div", { class: ["fm-time", onPick ? "fm-pick" : null] }, lanes,
    h("div", { class: "fm-axis num", "aria-hidden": "true" }, [0, ...marks, len].map((s) => h("span", { class: s < len && len - s < len * 0.16 ? "late" : null, style: { left: pc(s, len) } }, at(s)))),
    h("div", { class: "fm-legend" }, [["up", "film.up"], ["ready", "film.ready"], ["gone", "film.down"], ...(eyes?.gauge?.length ? [["gauge", "film.gauge"]] : []), ...(eyes?.kills?.length ? [["kill", "film.kill"]] : []), ...(film.carry?.length ? [["carry", "film.carries"]] : []), ...(film.blind.length ? [["blind", "film.blind"]] : [])]
      .map(([cls, key]) => h("span", {}, h("i", { class: cls }), t(key)))));
  el.cursor = (s) => (s === null || s < 0 || s > len ? (line.hidden = true) : show(s, true));
  return el;
}

/** What happened, from the side of one of the eight: their deaths, their splats in a row, a whole side down, the turn of the match. */
export function moments(d, who) {
  const film = d.film, turn = turning(film, d.outcome), c = cast(d), mine = c.mine(who), list = deathItems(d, who), eyes = c.eyes(who);
  for (const s of streaks({ ...film, eyes })) {
    list.push({ t: s.from, end: s.to, kind: "kill", text: t(mine ? "film.streak" : "film.streakOf", { n: s.who.length, name: c.name(who) }), tags: [["good", s.who.map((k) => (k === null ? "?" : c.name(c.at(k)))).join(", ")]] });
  }
  for (const w of wipes(film)) list.push({ t: w.t, kind: w.side ? "wipe-them" : "wipe-us", text: t(w.side ? "film.wipeThem" : "film.wipeUs"), tags: [] });
  if (turn) {
    list.push({ t: turn.t, kind: turn.side ? "turn-them" : "turn-us", text: t(turn.points === null ? (turn.side ? "film.turnThemFight" : "film.turnUsFight") : turn.side ? "film.turnThem" : "film.turnUs", { n: turn.points ?? 0 }),
      tags: [["", t("film.vs", { us: turn.us, them: turn.them })]] });
  }
  return list.sort((a, b) => a.t - b.t);
}

/** Who put this place down at that time: the game said it on the picture, or the one who did was filmed too: a teammate's recording, or the
 * replay through their eyes. @returns {number | null} their number on SplatNet's list */
export function killer(d, place, s) {
  const said = told2(d, place, s);
  if (said?.[2] !== null && said?.[2] !== undefined) return d.film.who[said[2]];
  const c = cast(d), near = (l) => l?.some(([x, k]) => k === place && x > s - 1.2 && x < s + 2.2);
  return d.film.who.find((ord, k) => ord !== null && k > 3 !== place > 3 && near(c.eyes(ord)?.kills)) ?? null;
}

/** What the game's bubble said of this fall, when it was seen. */
const told2 = (d, place, s) => d.film.by?.find(([x, k]) => k === place && Math.abs(x - s) < 1.6) ?? null;

/** Each death of one of the eight. */
export function deathItems(d, who) {
  const c = cast(d), mine = c.mine(who), eyes = c.eyes(who), place = placeOf(d.film, who);
  return deathsOf(d.film, who).map((x) => {
    const g = eyes ? gaugeAt({ ...d.film, eyes }, x.t - 0.3) : null, by = killer(d, place, x.t), other = by === null && told2(d, place, x.t);
    return { t: x.t, kind: "death", text: t(mine ? "film.death" : "film.deathOf", { us: x.us, them: x.them, name: c.name(who) }), bad: x.us < x.them, by, tags: [
      by === null ? other ? ["", t("film.byOther")] : null : ["", c.mine(by) ? t("film.byMe") : t("film.by", { name: c.name(by), weapon: c.player(by)?.weaponName ?? "?" })],
      x.first ? ["bad", t("film.first")] : null, x.special ? ["bad", t("film.lost")] : g !== null && g >= 50 ? ["bad", t("film.gaugeAt", { n: g })] : null, x.traded ? ["good", t("film.traded")] : null, x.after ? ["", t("film.after", { n: x.after })] : null,
      x.theirGain >= COSTLY ? ["bad", t(who === c.me || placeOf(d.film, who) < 4 ? "film.cost" : "film.costThem", { n: x.theirGain })] : null,
    ].filter(Boolean) };
  });
}
/** Each splat of one of the eight, when a recording shows their eyes. */
export function killItems(d, who) {
  const c = cast(d), mine = c.mine(who);
  return (c.eyes(who)?.kills ?? []).map(([s, k]) => ({ t: s, kind: "kill", text: k === null ? t(mine ? "film.killOne" : "film.killOneOf", { name: c.name(who) }) : t(mine ? "film.killed" : "film.killedOf", { who: c.name(who), name: c.name(c.at(k)) }), tags: [] }));
}
/** The fights of the match, always from the side of the player's team: who opened, the specials ready, what came of it. */
export function fightItems(d) {
  const c = cast(d), spent = uses(d.film);
  return battles(d.film).filter((f) => f.us + f.them > 1).map((f) => ({
    // The specials thrown into it, just before or during.
    sp: c.specials(spent.filter((u) => u.t >= f.from - 5 && u.t <= f.to + 1).map((u) => u.k)),
    t: f.from, end: f.to, battle: true, kind: f.result === "won" ? "turn-us" : f.result === "lost" ? "turn-them" : "even", bad: f.result === "lost",
    text: f.result === "even" ? t("film.fightEven", { n: f.us }) : t(f.result === "won" ? "film.fightWon" : "film.fightLost", { us: f.them, them: f.us }),
    tags: [
      ["", t("film.openedBy", { name: c.name(d.film.who[f.opener]) })], f.ready[0] || f.ready[1] ? ["", t("film.readyVs", { us: f.ready[0], them: f.ready[1] })] : null,
      f.gain && f.result === "won" ? (f.gain[0] >= 1 ? ["good", t("film.gain", { n: f.gain[0] })] : f.them - f.us > 1 ? ["bad", t("film.gainNone")] : null) : null,
      f.gain && f.result === "lost" && f.gain[1] >= 1 ? ["bad", t("film.cost", { n: f.gain[1] })] : null,
      f.regroup?.side === 0 && f.regroup.sec !== null ? ["", t("film.backIn", { n: Math.round(f.regroup.sec) })] : null,
    ].filter(Boolean),
  }));
}
/** Where the counters moved, the way to look at a match again that starts from the points and not from the deaths. */
export function runItems(d) {
  if (!d.film.counts) return [];
  return [0, 1].flatMap((side) => runs(d.film, side).filter((r) => r.points >= 3).map((r) => ({
    t: r.from, kind: side ? "turn-them" : "turn-us", bad: !!side, text: t(side ? "film.runThem" : "film.runUs", { n: r.points }),
    tags: [["", t("film.vs", { us: r.us, them: r.them })], ["", t("film.sec", { n: Math.max(1, Math.round(r.to - r.from)) })]],
  }))).sort((a, b) => a.t - b.t);
}
/** What happens in the match for one team or the other, as whoever comments it would say. */
export function sitItems(d) {
  const c = cast(d), own = d.own !== false, set = d.set, team = own ? [t("film.yourTeam"), t("film.theirTeam")] : set ? (set.flip ? [set.b, set.a] : [set.a, set.b]) : [t("watch.left"), t("watch.right")];
  return situations(d.film, { rule: d.rule, roles: d.film.who.map((ord) => c.player(ord)?.role ?? null) }).filter((x) => x.weight >= PLAIN).map((x) => {
    const ours = x.side === null ? null : (x.side === 0) === x.good;
    return { t: x.t, end: x.to, kind: ours === null ? "even" : ours ? "turn-us" : "turn-them", bad: ours === false, text: t(`sit.${x.id}`, { ...x.v, name: x.k === null ? "" : c.name(d.film.who[x.k]) }), sp: c.specials(x.ks), tags: x.side === null ? [] : [[x.side ? "them" : "us", team[x.side]]] };
  }).sort((a, b) => a.t - b.t);
}
/** The specials of one of the eight: used alone or with others, for which fight, or lost. */
export function specialItems(d, who) {
  const c = cast(d), k = placeOf(d.film, who), mine = c.mine(who), special = c.player(who)?.special?.name, all = uses(d.film);
  if (k === null) return [];
  const used = all.filter((u) => u.k === k).map((u) => ({
    t: u.t, kind: "special", text: t(`film.used${special ? "Sp" : ""}${mine ? "" : "Of"}`, { us: u.us, them: u.them, name: c.name(who), special }),
    // Theirs first, then those thrown with it.
    sp: c.specials([k, ...all.filter((x) => x !== u && x.side === u.side && Math.abs(x.t - u.t) <= TOGETHER).map((x) => x.k)]),
    tags: [["", u.mates ? t("film.withN", { n: u.mates }) : t("film.alone")], ["", t("film.keptFor", { n: Math.round(u.held) })], u.fight === "won" ? ["good", t("film.thenWon")] : u.fight === "lost" ? ["bad", t("film.thenLost")] : null].filter(Boolean),
  }));
  const gone = deathsOf(d.film, who).filter((x) => x.special).map((x) => ({ t: x.t, kind: "special", bad: true, text: t(mine ? "film.lostIt" : "film.lostItOf", { name: c.name(who) }), sp: c.specials([k]), tags: [["", t("film.vs", { us: x.us, them: x.them })]] }));
  return [...used, ...gone].sort((a, b) => a.t - b.t);
}

/** A finding in words: what was counted, then what to do about it. The advice has several wordings, one of them for the player's role. */
export function told(x, key, name) {
  const v = Object.fromEntries(Object.entries(x.v).map(([k, n]) => [k, Number.isInteger(n) ? n : num(n, 1)])), id = x.v.n === 0 && ["wipe", "safe"].includes(x.id) ? `${x.id}0` : x.id;
  const fact = t(`film.w.${id}`, { ...v, name: x.v.ord === undefined ? "" : name(x.v.ord) });
  if (x.good) return { fact, advice: null };
  const own = `film.r.${x.role}.${x.id}`, role = x.role && t(own) !== own ? [t(own), t(own)] : [], all = [...role, ...t(`film.a.${x.id}`).split("|")];
  return { fact, advice: all[wording(key, x.id, all.length)] };
}
/** What was found for a player and the team. @param {any} d what /api/film/<match> gives */
export const found = (d, who) => {
  const list = findings({ ...d.film, eyes: cast(d).eyes(who) }, who, d.outcome, { players: d.players, norms: d.norms }), w = placesOf(d, who);
  return w ? [...list, ...placeFindings(w, cast(d).player(who)?.role ?? null)].sort((a, b) => b.weight - a.weight) : list;
};
/** Where this player was during the match (1.9.6), when their way was read and the plan of the map is there (`d.ground`, put by the page). */
export function placesOf(d, who) {
  const trail = d.trails?.[who], k = placeOf(d.film, who);
  return d.ground && trail?.length && k !== null ? whereabouts(trail, d.ground, d.film, k) : null;
}
/** The three parts of the map and the time spent in each, with where they fell. */
export function placeRow(d, who) {
  const w = placesOf(d, who);
  if (!w || w.sec < 40) return null;
  const parts = [["us", "home"], ["even", "mid"], ["them", "away"]], n = (from, to) => w.falls.filter((x) => x.p >= from && x.p < to).length;
  return h("div", { class: "fm-phases fm-places" }, h("div", { class: "fm-phase" }, h("div", {}, h("strong", {}, t("film.place.title")), h("span", { class: "muted" }, t("film.place.help"))),
    share(parts.map(([c, key]) => ({ v: w[key], c }))), h("span", { class: "num" }, "")), h("p", { class: "fm-legend" }, parts.map(([c, key]) => h("span", {}, h("i", { class: `pl-${c}` }), `${t(`film.place.${key}`)} ${pct(w[key] / w.sec)}`))),
    w.falls.length ? h("p", { class: "muted" }, t("film.place.falls", { a: n(-9, HOME), b: n(HOME, AWAY), c: n(AWAY, 9) })) : null);
}

/** What to work on, for the team and for the player chosen, each with a button that plays the moments that show it; then what went well.
 * `play(parts)`: how many of these moments were filmed, and what plays them; null when none was. */
export function workOn(d, who, play) {
  const c = cast(d), { work, well, rest } = pick(found(d, who));
  if (!work.length && !well.length) return null;
  const show = (parts) => {
    const p = parts.length ? play?.(parts) : null;
    return !parts.length ? null : p ? h("button", { type: "button", class: "btn-small", onClick: p.go }, glyph("play", 14), t("film.workShow", { n: p.n })) : times(parts);
  };
  const times = (parts) => h("span", { class: "muted num" }, parts.map((p) => at(p.from)).join(" · "));
  const item = (who1, fact, tip, parts, o = {}) => h("li", { class: o.good ? "good" : null }, h("div", {}, h("span", { class: "fm-who1" }, who1), h("strong", {}, fact), tip ? h("p", { class: "muted" }, tip) : null, o.often ? h("p", { class: "fm-past" }, o.often) : null), show(parts));
  const line = (x) => {
    const { fact, advice } = told(x, d.key, c.name), n = d.past?.found[x.id] ?? 0, often = !x.good && (x.who === "team" || who === c.me) && d.past.n >= 5 && n >= 3 && n / d.past.n >= 0.4;
    return item(x.who === "team" ? t("film.team") : c.name(who), fact, advice, x.parts, { good: x.good, often: often ? t("film.past", { n, of: d.past.n }) : null });
  };
  const more = [...rest.filter((x) => !x.good), ...rest.filter((x) => x.good)], theirs = against(d.film, d.outcome, { players: d.players, norms: d.norms });
  const them = [...(theirs.who ? [item(c.name(theirs.who.ord), told(theirs.who, d.key, c.name).fact, t(`film.aim.${theirs.who.id}`), theirs.who.parts)] : []), ...theirs.work.map((x) => {
    const id = x.id === "wipe" && x.v.n === 0 ? "wipe0" : x.id;
    return item(t("film.them"), t(`film.their.${id}`, { ...x.v, name: x.v.ord === undefined ? "" : c.name(x.v.ord) }), t(`film.use.${x.id}`), x.parts);
  })];
  return h("div", { class: "fm-coach" },
    h("div", {}, work.length ? h("section", { class: "fm-work" }, h("h3", {}, t("film.work")), h("ul", {}, work.map(line))) : null,
      well.length ? h("section", { class: "fm-work" }, h("h3", {}, t("film.well")), h("ul", {}, well.map(line))) : null),
    h("div", {}, them.length ? h("section", { class: "fm-work them" }, h("h3", {}, t("film.against")), h("ul", {}, them)) : null,
      more.length ? h("details", { class: "fm-rest" }, h("summary", {}, t("film.rest", { n: more.length })), h("div", { class: "fm-work" }, h("ul", {}, more.map(line)))) : null));
}

const share = (parts) => {
  const all = parts.reduce((n, p) => n + p.v, 0) || 1;
  return h("div", { class: "fm-share", "aria-hidden": "true" }, parts.map((p) => (p.v ? h("i", { class: p.c, style: { width: pc(p.v, all) } }) : null)));
};

/** The fights by who held the objective: what you do when they score, when nobody does, when you do. One match, or many summed. */
export function phaseRows(p, theirs = false) {
  if (!p) return null;
  const per = ([n, points]) => (n ? Math.round(points / n) : 0);
  return h("div", { class: "fm-phases" }, ["retake", "even", "hold"].map((k) => {
    const [w, l, e] = p[k];
    return h("div", { class: "fm-phase" }, h("div", {}, h("strong", {}, t(`film.phase.${k}`)), h("span", { class: "muted" }, t(theirs ? `pro.phase.${k}` : `film.phase.${k}Help`))), share([{ v: w, c: "us" }, { v: e, c: "even" }, { v: l, c: "them" }]), h("span", { class: "num" }, w + l + e ? t("film.wonOf", { n: w, of: w + l + e }) : "–"));
  }), p.takes[0][0] || p.takes[1][0] ? h("p", { class: "muted" }, t(theirs ? "pro.takes" : "film.takes", { us: per(p.takes[0]), them: per(p.takes[1]) })) : null);
}

/**
 * Makes a video of moments and hands it to the downloads. `el` says how far it is. null when this browser cannot.
 * @param {string} name of the match, for the file
 */
export function clipMaker(name) {
  if (!clipType()) return null;
  const word = h("span", { role: "status" }), bar = h("i", {}), cancel = h("button", { type: "button", class: "btn-small", onClick: () => job?.abort() }, t("common.cancel"));
  const el = h("div", { class: "fm-reading fm-clipping", hidden: true }, h("div", { class: "between" }, word, cancel), h("div", { class: "fm-bar" }, bar));
  let job = null;
  return { el, async make(parts, what) {
    if (job) return;
    const len = joined(parts).reduce((n, p) => n + p.to - p.from, 0);
    job = new AbortController();
    el.hidden = cancel.hidden = false;
    el.lastChild.hidden = false;
    bar.style.width = "0";
    const said = (p) => (word.textContent = `${t("film.clipping", { p: Math.round(p * 100) })} · ${t("film.clipHelp", { len: at(len) })}`);
    said(0);
    try {
      const r = await recordClip(parts, { signal: job.signal, onProgress: (p) => {
        said(p);
        bar.style.width = `${p * 100}%`;
      } });
      if (r) save(r.blob, `${fileName(`${name} ${what}`)}.${r.ext}`);
      word.textContent = r ? t("film.clipDone") : "";
      el.hidden = !r;
    } catch {
      word.textContent = t("film.clipFail");
    }
    job = null;
    cancel.hidden = el.lastChild.hidden = true;
  }, stop: () => job?.abort() };
}

/** One match or many in a few figures: the fights, the time spent more or fewer, who falls first, your specials. `d`: a digest or a sum of them. */
export function figures(d) {
  const [won, lost, even] = d.fights, [plus, same, less] = d.balance;
  const box = (label, value, ...more) => h("div", { class: "fm-fig" }, h("span", { class: "stat-label" }, label), h("strong", { class: "num" }, value), more);
  return h("div", { class: "fm-figs" },
    box(t("film.fights"), t("film.fightsV", { w: won, l: lost }), share([{ v: won, c: "us" }, { v: even, c: "even" }, { v: lost, c: "them" }]), h("span", { class: "muted" }, t("film.fightsHelp"))),
    box(t("film.numbers"), at(plus), share([{ v: plus, c: "us" }, { v: same, c: "even" }, { v: less, c: "them" }]), h("span", { class: "muted" }, t("film.numbersHelp", { even: at(same), fewer: at(less) }))),
    d.group ? box(t("film.firstT"), t("film.of", { n: d.first, of: d.group }), h("span", { class: "muted" }, t("film.firstHelp"))) : null,
    d.specials ? box(t("film.special"), d.held === null ? "–" : t("film.sec", { n: num(d.held, 0) }), h("span", { class: "muted" }, t(d.lost ? "film.specialLost" : "film.specialHelp", { n: d.specials, lost: d.lost }))) : null);
}

/** The three main abilities read on the opened map (1.9.6). @param {({ name: string, img: string | null } | null)[] | undefined} gear */
export const mains = (gear, size = 24) => (gear?.length ? h("span", { class: "fm-mains" }, gear.map((g) => (g ? weaponIcon(g.img, g.name, size) : h("i", {})))) : null);

/** The eight players: who falls first, who keeps the special, whom you splatted. A line gives the page their side. */
export function eight(d, who, onWho) {
  const film = d.film, c = cast(d), fs = fights(film), cell = (v) => h("td", { class: "num" }, v), mine = film.eyes?.kills ?? [];
  const rows = (side) => [0, 1, 2, 3].map((i) => i + side * 4).filter((k) => film.who[k] !== null).map((k) => {
    const ord = film.who[k], p = c.player(ord), sp = specials(film, k), group = fs.filter((f) => (side ? f.them : f.us) > 1 && f.list.some((x) => x.k === k)), traded = deathsOf(film, ord).filter((x) => x.traded).length;
    const first = group.filter((f) => f.list.find((x) => x.side === side).k === k).length;
    return h("tr", { class: [p?.isSelf ? "self" : null, "clickable"], tabindex: "0", "aria-current": ord === who ? "true" : null, onClick: () => onWho(ord), onKeydown: (e) => e.key === "Enter" && onWho(ord) },
      h("td", {}, h("span", { class: "with-thumb" }, weaponIcon(p?.weaponImg, p?.weaponName ?? "?", 26), p?.special?.img ? weaponIcon(p.special.img, p.special.name, 20) : null, nameTag(p?.tag, c.name(ord)) ?? h("span", {}, c.name(ord)), p?.role ? h("span", { class: "muted fm-style" }, t(`role.${p.role}`)) : null, mains(p?.gear))),
      cell(film.down[k].length), cell(group.length ? `${first}/${group.length}` : "–"), cell(film.down[k].length ? `${traded}/${film.down[k].length}` : "–"), cell(sp.avg === null ? "–" : t("film.sec", { n: num(sp.avg, 0) })), cell(sp.n ? sp.lost : "–"),
      mine.length ? cell(side ? mine.filter(([, v]) => v === k).length || "–" : "") : null);
  });
  return h("details", { class: "fm-eight" }, h("summary", {}, t("film.eight")),
    h("div", { class: "table-wrap" }, h("table", { class: "data" },
      h("thead", {}, h("tr", {}, [t("match.player"), t("film.deaths"), t("film.firstT"), t("film.tradedT"), t("film.kept"), t("film.lostT"), ...(mine.length ? [t("film.byYou")] : [])].map((x) => h("th", {}, x)))),
      [0, 1].map((s) => h("tbody", { class: s ? "them" : "us" }, rows(s))))));
}

/** Eight seconds before a moment: enough to see what led to it. */
export const seen = (x) => ({ from: Math.max(-2, x.t - (x.kind === "kill" ? BEFORE / 2 : BEFORE)), to: (x.end ?? x.t) + AFTER });

/** Specials as pictures with their names, each on the colour of its side; one thrown twice in a row is told once. */
export const spLine = (sp) => (sp?.length ? h("span", { class: "fm-sps" }, [...new Map(sp.map((x) => [`${x.side}|${x.of}|${x.name}`, x])).values()].map((x) => h("span", { class: x.side, title: x.of }, x.img ? weaponIcon(x.img, x.name, 20) : null, x.name))) : null);

/** The moments as a list. With a recording: a picture of each, and one touch goes there. */
export function momentList(list, { player, line, onEdit, onDrop, onClip, onTwin }) {
  return h("ol", { class: "fm-moments" }, list.map((x) => {
    const shot = player && x.clip ? h("canvas", { width: 128, height: 72, "aria-hidden": "true" }) : null;
    if (shot) player.thumbs.later(`/api/videos/${x.clip.id}`, player.fileTime(x.clip, Math.max(0, x.t - (x.kind === "note" ? 0 : 0.8))) ?? 0, shot);
    const body = [shot, h("span", { class: "fm-what" }, h("span", { class: "fm-line1" }, h("b", { class: "num" }, at(x.t)), h("strong", {}, x.text)), x.where ? h("span", { class: "fm-where" }, x.where) : null, spLine(x.sp),
      x.tags.length ? h("span", { class: "fm-tags" }, x.tags.map(([c, w]) => h("span", { class: c || null }, w))) : null)];
    const here = { onMouseenter: () => line?.cursor(x.t) };
    return h("li", { class: [x.kind, x.bad ? "bad" : null, shot ? "shot" : null], "data-t": x.t },
      player && x.clip ? h("button", { type: "button", onClick: async (e) => {
        await player.load(x.clip);
        player.go(x.kind === "note" ? x.t : seen(x).from, x.kind !== "note");
        if (e.detail) player.focus({ preventScroll: true });
      }, ...here }, body) : h("div", here, body),
      h("span", { class: "fm-edit" },
        x.battle && onTwin ? h("button", { type: "button", class: "vp-b", "aria-label": t("film.twins"), title: t("film.twins"), onClick: () => onTwin(x) }, glyph("twin", 17)) : null,
        onClip && x.clip ? h("button", { type: "button", class: "vp-b", "aria-label": t("film.clip"), title: t("film.clip"), onClick: () => onClip(x) }, glyph("clip", 17)) : null,
        x.note && onEdit ? [h("button", { type: "button", class: "vp-b", "aria-label": t("film.noteEdit"), title: t("film.noteEdit"), onClick: () => onEdit(x.note) }, glyph("pen", 17)),
          h("button", { type: "button", class: "vp-b", "aria-label": t("film.noteDrop"), title: t("film.noteDrop"), onClick: () => onDrop(x.note) }, "×")] : null));
  }));
}

