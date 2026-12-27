// What the pages of the films share (1.9.5): the strip of time, the moments, the figures, the list with a picture of each moment.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDuration } from "../format.js";
import { weaponIcon } from "../img.js";
import { aliveSteps, fights, left, myDeaths, myPlace, specials, turning, wipes } from "../vision/facts.js";
import { num } from "./common.js";
import { AFTER, BEFORE } from "../film_player.js";
import { glyph } from "../glyphs.js";

export const at = (sec) => fmtDuration(sec);
/** Points given within fifteen seconds of a death, from which it is worth saying. */
const COSTLY = 8;
const pc = (v, of) => `${(v / of) * 100}%`;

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

/**
 * The match as a strip of time. `onPick(sec)` when a moment is chosen; the element has `.cursor(sec)` to follow a video.
 */
export function timeline(film, me, { outcome, onPick, notes = [] } = {}) {
  const len = film.len, k = myPlace(film, me), steps = aliveSteps(film), turn = turning(film, outcome), W = len * 10;
  const mine = k === null ? [] : film.down[k], ready = k === null ? [] : film.ready[k], counts = film.counts;
  // Two scores close to each other: the one behind goes under its line, so that both can be read.
  const under = (s) => counts[1 - s] && (left(film, s, len) - left(film, 1 - s, len) || s - 0.5) > 0 && Math.abs(left(film, s, len) - left(film, 1 - s, len)) < 34;
  const line = h("i", { class: "fm-cursor", hidden: true }), tip = h("span", { class: "fm-tip num", hidden: true });
  const say = (s) => {
    const u = steps.findLast(([x]) => x <= s) ?? steps[0], a = left(film, 0, s), b = left(film, 1, s);
    return [h("b", {}, at(s)), h("span", {}, t("film.vs", { us: u[1], them: u[2] })), a === null && b === null ? null : h("span", { class: "muted" }, `${a ?? "–"} | ${b ?? "–"}`)];
  };
  const show = (s, soft) => {
    line.hidden = false;
    line.style.left = pc(s, len);
    tip.hidden = !!soft;
    if (soft) return;
    tip.style.left = pc(Math.min(Math.max(s, len * 0.09), len * 0.91), len);
    mount(tip, ...say(s));
  };
  const area = (side) => {
    const y = (n) => (side ? 40 + n * 10 : 40 - n * 10);
    return `${stairs(steps.map((x) => [x[0], x[1 + side]]), len, y)}V40H0Z`;
  };
  const row = (label, cls, ...body) => h("div", { class: ["fm-row", cls] }, h("span", { class: "fm-label" }, label), h("div", { class: "fm-lane" }, body));
  const svg = (hgt, ...body) => h("svg", { viewBox: `0 0 ${W} ${hgt}`, preserveAspectRatio: "none", "aria-hidden": "true" }, body);
  const marks = [];
  for (let s = 60; s < len - 12; s += 60) marks.push(s);
  const lanes = h("div", { class: "fm-lanes", role: "img", "aria-label": t("film.alt", { n: mine.length }) },
    h("div", { class: "fm-under" },
      turn ? h("i", { class: ["fm-turn", turn.side ? "them" : "us"], style: { left: pc(turn.t, len), width: pc(Math.max(turn.to - turn.t, len * 0.006), len) } }) : null,
      marks.map((s) => h("i", { class: "fm-grid", style: { left: pc(s, len) } }))),
    k === null ? null : row(t("film.you"), "me",
      svg(20, h("path", { class: "fm-gone", d: `M0 0H${W}V20H0Z` }), h("path", { class: "fm-up", d: boxes(outside(mine, len), 0, 20) }), h("path", { class: "fm-ready", d: boxes(ready, 0, 20) })),
      mine.map(([s]) => h("i", { class: "fm-x", style: { left: pc(s, len) } }, "×")), notes.map((n) => h("i", { class: "fm-flag", style: { left: pc(n.t, len) }, title: n.text || null }))),
    row(t("film.alive"), "alive", svg(80, h("path", { class: "fm-us", d: area(0) }), h("path", { class: "fm-them", d: area(1) }), h("path", { class: "fm-each", d: [10, 20, 30, 40, 50, 60, 70].map((y) => `M0 ${y}H${W}`).join("") }))),
    counts ? row(t("film.counter"), "count", svg(54, [1, 0].map((s) => counts[s] ? h("path", { class: s ? "fm-line them" : "fm-line us", d: stairs([[0, 100], ...counts[s]], len, (n) => 4 + n * 0.46) }) : null)),
      [0, 1].map((s) => (counts[s] ? h("b", { class: ["fm-end num", s ? "them" : "us", under(s) ? "under" : null], style: { top: `${7 + left(film, s, len) * 0.85}%` } }, left(film, s, len)) : null))) : null,
    h("div", { class: "fm-over" }, film.blind.map(([a, b]) => h("i", { class: "fm-blind", style: { left: pc(a, len), width: pc(b - a, len) } })), line, tip));
  const secAt = (e) => {
    const r = lanes.querySelector(".fm-lane").getBoundingClientRect();
    return Math.min(Math.max(((e.clientX - r.left) / r.width) * len, 0), len);
  };
  lanes.addEventListener("pointermove", (e) => show(secAt(e)));
  lanes.addEventListener("pointerleave", () => (tip.hidden = true));
  lanes.addEventListener("click", (e) => onPick?.(secAt(e)));
  const el = h("div", { class: ["fm-time", onPick ? "fm-pick" : null] }, lanes,
    h("div", { class: "fm-axis num", "aria-hidden": "true" }, [0, ...marks, len].map((s) => h("span", { class: s < len && len - s < len * 0.16 ? "late" : null, style: { left: pc(s, len) } }, at(s)))),
    h("div", { class: "fm-legend" }, [["up", "film.up"], ["ready", "film.ready"], ["gone", "film.down"], ...(film.blind.length ? [["blind", "film.blind"]] : [])].map(([c, key]) => h("span", {}, h("i", { class: c }), t(key)))));
  el.cursor = (s) => (s === null || s < 0 || s > len ? (line.hidden = true) : show(s, true));
  return el;
}

/** What happened, in order: your deaths, a whole side down, the turn of the match. */
export function moments(film, me, outcome) {
  const turn = turning(film, outcome), list = [];
  for (const d of myDeaths(film, me)) {
    list.push({ t: d.t, kind: "death", text: t("film.death", { us: d.us, them: d.them }), bad: d.us < d.them, tags: [
      d.first ? ["bad", t("film.first")] : null, d.special ? ["bad", t("film.lost")] : null, d.traded ? ["good", t("film.traded")] : null, d.after ? ["", t("film.after", { n: d.after })] : null,
      d.theirGain >= COSTLY ? ["bad", t("film.cost", { n: d.theirGain })] : null,
    ].filter(Boolean) });
  }
  for (const w of wipes(film)) list.push({ t: w.t, kind: w.side ? "wipe-them" : "wipe-us", text: t(w.side ? "film.wipeThem" : "film.wipeUs"), tags: [] });
  if (turn) {
    list.push({ t: turn.t, kind: turn.side ? "turn-them" : "turn-us", text: t(turn.points === null ? (turn.side ? "film.turnThemFight" : "film.turnUsFight") : turn.side ? "film.turnThem" : "film.turnUs", { n: turn.points ?? 0 }),
      tags: [["", t("film.vs", { us: turn.us, them: turn.them })]] });
  }
  return list.sort((a, b) => a.t - b.t);
}

const share = (parts) => {
  const all = parts.reduce((n, p) => n + p.v, 0) || 1;
  return h("div", { class: "fm-share", "aria-hidden": "true" }, parts.map((p) => (p.v ? h("i", { class: p.c, style: { width: pc(p.v, all) } }) : null)));
};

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

/** The eight players: who falls first, who keeps the special. */
export function eight(d) {
  const film = d.film, fs = fights(film), cell = (v) => h("td", { class: "num" }, v);
  const rows = (side) => [0, 1, 2, 3].map((i) => i + side * 4).filter((k) => film.who[k] !== null).map((k) => {
    const p = d.players.find((x) => x.ord === film.who[k]), sp = specials(film, k), group = fs.filter((f) => (side ? f.them : f.us) > 1 && f.list.some((x) => x.k === k));
    const first = group.filter((f) => f.list.find((x) => x.side === side).k === k).length;
    return h("tr", { class: p?.isSelf ? "self" : null },
      h("td", {}, h("span", { class: "with-thumb" }, weaponIcon(p?.weaponImg, p?.weaponName ?? "?", 26), h("span", {}, p?.isSelf ? t("duel.you") : p?.name || "?"))),
      cell(film.down[k].length), cell(group.length ? `${first}/${group.length}` : "–"), cell(sp.avg === null ? "–" : t("film.sec", { n: num(sp.avg, 0) })), cell(sp.n ? sp.lost : "–"));
  });
  return h("details", { class: "fm-eight" }, h("summary", {}, t("film.eight")),
    h("div", { class: "table-wrap" }, h("table", { class: "data" },
      h("thead", {}, h("tr", {}, [t("match.player"), t("film.deaths"), t("film.firstT"), t("film.kept"), t("film.lostT")].map((x) => h("th", {}, x)))),
      [0, 1].map((s) => h("tbody", { class: s ? "them" : "us" }, rows(s))))));
}

/** Eight seconds before a moment: enough to see what led to it. */
export const seen = (x) => ({ from: Math.max(-2, x.t - BEFORE), to: x.t + AFTER });

/** The moments as a list. With a recording: a picture of each, and one touch goes there. */
export function momentList(list, { player, line, onEdit, onDrop }) {
  return h("ol", { class: "fm-moments" }, list.map((x) => {
    const shot = player ? h("canvas", { width: 128, height: 72, "aria-hidden": "true" }) : null;
    if (shot) player.thumbs.later(`/api/videos/${x.clip.id}`, player.fileTime(x.clip, Math.max(0, x.t - (x.kind === "note" ? 0 : 0.8))) ?? 0, shot);
    const body = [shot, h("span", { class: "fm-what" }, h("span", { class: "fm-line1" }, h("b", { class: "num" }, at(x.t)), h("strong", {}, x.text)), x.where ? h("span", { class: "fm-where" }, x.where) : null,
      x.tags.length ? h("span", { class: "fm-tags" }, x.tags.map(([c, w]) => h("span", { class: c || null }, w))) : null)];
    const here = { onMouseenter: () => line?.cursor(x.t) };
    return h("li", { class: [x.kind, x.bad ? "bad" : null, shot ? "shot" : null], "data-t": x.t },
      player ? h("button", { type: "button", onClick: async (e) => {
        await player.load(x.clip);
        player.go(x.kind === "note" ? x.t : seen(x).from, x.kind !== "note");
        if (e.detail) player.focus({ preventScroll: true });
      }, ...here }, body) : h("div", here, body),
      x.note && onEdit ? h("span", { class: "fm-edit" },
        h("button", { type: "button", class: "vp-b", "aria-label": t("film.noteEdit"), title: t("film.noteEdit"), onClick: () => onEdit(x.note) }, glyph("pen", 17)),
        h("button", { type: "button", class: "vp-b", "aria-label": t("film.noteDrop"), title: t("film.noteDrop"), onClick: () => onDrop(x.note) }, "×")) : null);
  }));
}

