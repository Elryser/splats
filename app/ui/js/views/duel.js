// The match page as a duel (1.4): who held the ground, why, and the two teams face to face on one figure at a time.
// The tables of before are one button away (views/match.js), and the choice is kept.
import { reviewLink } from "./review.js";
import { h, mount } from "../dom.js";
import { buildsLink } from "./builds.js";
import { t } from "../i18n.js";
import { fmtDateTime, fmtDuration } from "../format.js";
import { casterButton, crownChip, delta, forCaster, L, medalIcon, num, replayChip, replayNote, scoreText, xpDelta } from "./common.js";
import { img, weaponIcon } from "../img.js";
import { duelSides, METRICS, scoresOf, territory } from "../duel.js";
import { journalWidget } from "./journal.js";
import { mapNoteHere } from "./map_note.js";
import { matchImage } from "./match_share.js";

/** The figure compared, kept from one match to the next while SPLATS is open. */
let metric = "ka";

/** The edge between two inks: a wave down the band, the same drawing for every width. */
function edge(x, w = 1000, hgt = 150) {
  const c = x * w;
  return `M0 0 H${c - 14} C${c + 26} ${hgt * 0.09} ${c + 32} ${hgt * 0.23} ${c + 8} ${hgt * 0.33} C${c - 16} ${hgt * 0.44} ${c - 20} ${hgt * 0.55} ${c + 12} ${hgt * 0.64} C${c + 46} ${hgt * 0.74} ${c + 36} ${hgt * 0.89} ${c + 2} ${hgt} H0 Z`;
}

/** The band: each team's ink over its share of the score, the score written on it. `names`: of two teams that are not the player's (1.9.7); `slim`: beside
 * something else. @param {any} m @param {{ names?: string[] | null, slim?: boolean }} [o] */
export function band(m, { names = null, slim = false } = {}) {
  const three = m.players.some((p) => p.team === "other2");
  const [mine] = territory(m);
  const cut = three ? (m.outcome === "win" ? 0.5 : 0.34) : mine;
  const end = m.knockout ? t("duel.koAt", { at: fmtDuration(m.durationSec) }) : t("duel.after", { at: fmtDuration(m.durationSec) });
  const [a, b] = scoresOf(m), score = (s) => (s == null ? null : h("strong", { class: ["num", s.unit ? "du-pct" : null] }, num(s.v, s.unit ? 1 : 0), s.unit ? h("small", {}, s.unit) : null));
  const won = m.outcome === "win", lost = m.outcome === "loss", note = a?.unit ? null : end; // Turf War always goes to the end
  const side = (cls, label, value, mark) => h("div", { class: ["du-score", cls] }, h("span", { class: "du-team" }, label), h("div", { class: "du-num" }, value, mark ? h("span", { class: "du-how" }, mark) : null));
  const result = won ? t("outcome.winLong") : lost ? t("outcome.lossLong") : t("outcome.excludedLong");
  // With no score, what is known is who won: the word goes to the player's side, or a mark to the team that did.
  const word = (s) => (names ? h("strong", { class: "word" }, (s ? lost : won) ? t("watch.winner") : "") : s ? null : h("strong", { class: "word" }, result));
  return h("div", { class: ["du-band", m.outcome, slim ? "slim" : null], role: "img", "aria-label": `${names ? names.join(" · ") : result} · ${scoreText(m) ?? "—"} · ${end}` },
    h("svg", { viewBox: "0 0 1000 150", preserveAspectRatio: "none", "aria-hidden": "true" },
      h("rect", { class: three ? "du-ink-3" : "du-ink-b", width: 1000, height: 150 }),
      three ? h("path", { class: "du-ink-b", d: edge(cut + (1 - cut) / 2) }) : null,
      h("path", { class: "du-ink-a", d: edge(cut) })),
    // How it ended goes with the winner's score; with no score (Turf War on SplatNet's short list), on the other side.
    side("a", names?.[0] ?? t("match.myTeam"), score(a) ?? word(0), a && !lost ? note : null),
    side("b", names?.[1] ?? t("match.enemy"), score(b) ?? word(1), !a || lost ? note : null));
}

/** The match's mark, what happened, and what weighed, each figure against your usual. */
function verdict(m, story) {
  if (!story) return null;
  return h("section", { class: "card du-why" },
    story.grade,
    h("div", { class: "du-why-text" }, h("h2", {}, story.finish), h("p", { class: "muted small-note" }, story.base)),
    story.lines.length ? h("ul", { class: "du-lines" }, story.lines) : null);
}

/** Who and with what: a click opens the player's card (weapon, gear, their page). */
function who(q, openSheet) {
  const { p } = q;
  const line = p.kills == null ? t("match.disconnected")
    : [[p.kills, p.assists, p.deaths].map((v) => v ?? "–").join(" / "), h("span", { class: "du-more" }, ` · ${num(p.paint)} p · ×${p.specials ?? 0}`)];
  return h("button", { type: "button", class: ["du-who", p.isSelf ? "self" : null], "aria-haspopup": "dialog", onClick: () => openSheet(p), title: `${p.weaponName} · ${t("match.kam")} · ${t("match.paint")} · ${t("match.specials")}` },
    weaponIcon(p.weaponImg, p.weaponName, 40),
    h("span", { class: "du-id" },
      h("span", { class: "du-name" }, h("strong", {}, p.isSelf ? t("duel.you") : p.name || "?"), p.crown || p.crownInfo || p.crownPast ? crownChip(p.crownInfo, { compact: true, listed: !p.crown, past: p.crownPast }) : null),
      h("span", { class: "du-line num" }, line)));
}

const fmtVal = (v) => (v == null ? "—" : num(v));

function faceOff(m, openSheet) {
  const box = h("section", { class: "card du-face" });
  const draw = () => {
    const { sides } = duelSides(m.players, metric);
    const [a, b] = sides, three = sides.length > 2;
    const half = (s, q) => q
      ? h("div", { class: ["du-half", s.team === "mine" ? "a" : s.team === "other1" ? "b" : "c"] }, who(q, openSheet),
        h("div", { class: "du-meter" }, h("strong", { class: "num" }, fmtVal(q.value)), h("i", { style: { width: `${Math.round(q.width * 100)}%` } })))
      : h("div", { class: "du-half" });
    const rows = Math.max(...sides.map((s) => s.players.length));
    mount(box,
      h("div", { class: "between" },
        h("h2", {}, t("duel.title")),
        h("div", { class: "chip-group", role: "group", "aria-label": t("duel.metric") }, METRICS.map((k) =>
          h("button", { type: "button", class: "btn-small", "data-k": k, "aria-pressed": k === metric ? "true" : "false", onClick: () => { metric = k; draw(); box.querySelector(`[data-k="${k}"]`)?.focus(); } }, t(`duel.m.${k}`))))),
      h("div", { class: ["du-rows", three ? "three" : null] },
        h("div", { class: "du-row heads" }, sides.map((s) => h("div", { class: ["du-side-name", s.team === "mine" ? "a" : s.team === "other1" ? "b" : "c"] }, t({ mine: "match.myTeam", other1: "match.enemy", other2: "match.enemy2" }[s.team])))),
        Array.from({ length: rows }, (_, i) => h("div", { class: "du-row" }, sides.map((s) => half(s, s.players[i]))))),
      h("p", { class: "du-total num" },
        h("strong", { class: "a" }, num(a?.total ?? 0)), h("span", {}, t("duel.total", { what: t(`duel.m.${metric}`).toLowerCase() })),
        h("strong", { class: "b" }, num(b?.total ?? 0)), three ? h("strong", { class: "c" }, num(sides[2].total)) : null),
      h("p", { class: "dim small-note du-tip" }, t("duel.tip")));
  };
  draw();
  return box;
}

/** The eight players' weapons and gear, closed until asked for. */
function allGear(m, gearCell) {
  const list = h("div", { class: "du-gear" });
  const btn = h("button", { type: "button", class: "btn-small", "aria-expanded": "false", onClick: () => {
    const open = btn.getAttribute("aria-expanded") !== "true";
    btn.setAttribute("aria-expanded", String(open));
    btn.textContent = t(open ? "duel.close" : "duel.open");
    mount(list, open ? m.players.map((p) =>
      h("div", { class: ["du-gear-p", p.team === "mine" ? "a" : p.team === "other1" ? "b" : "c", p.isSelf ? "self" : null] },
        h("div", { class: "kit" }, weaponIcon(p.weaponImg, p.weaponName, 36), h("div", {}, h("strong", {}, p.isSelf ? t("duel.you") : p.name || "?"), h("div", { class: "muted small-note" }, p.weaponName))),
        gearCell(p))) : null);
  } }, t("duel.open"));
  return h("section", { class: "card du-builds" }, h("div", { class: "between" }, h("h2", {}, t("duel.builds")), btn), list);
}

/**
 * @param {{ story: object | null, gearCell: (p: object) => Node, openSheet: (p: object) => void, film: Node }} parts
 * from views/match.js, so both versions of the page tell the same story.
 */
export function duelView(m, ctx, { story, gearCell, openSheet, film }) {
  const d = xpDelta(m);
  const self = m.players.find((p) => p.isSelf);
  return [
    h("div", { class: "du-head" },
      m.stageImg ? img(m.stageImg, "", "", "du-pic") : null,
      h("div", { class: "du-title" },
        h("h1", { class: "page-title" }, m.stageName),
        h("div", { class: "muted" }, `${t(`modes.${m.mode}`)} · ${t(`rules.${m.rule}`)} · ${fmtDateTime(m.playedAt, L())} · ${fmtDuration(m.durationSec)}`)),
      m.xpBefore != null
        ? h("div", { class: "du-xp num" }, h("span", { class: "muted" }, `${num(m.xpBefore, 1)} → ${num(m.xpAfter, 1)}`), d == null ? null : h("strong", { class: d >= 0 ? "pos" : "neg" }, `${delta(d)} XP`))
        : m.anarchyRank ? h("div", { class: "du-xp num" }, h("strong", {}, m.anarchyRank)) : null),
    band(m),
    verdict(m, story),
    film,
    faceOff(m, openSheet),
    allGear(m, gearCell),
    h("div", { class: "du-foot" },
      h("section", { class: "card" }, h("h2", {}, t("medals.title")),
        h("div", { class: "medal-line" }, m.awards?.length
          ? m.awards.map((x) => h("span", { class: ["medal-chip", x.gold ? "gold" : "silver", x.kind] }, x.kind ? medalIcon(x.kind) : null, x.name))
          : h("span", { class: "dim" }, t("medals.none")))),
      h("section", { class: "card" }, h("h2", {}, t("match.replayCode")),
        h("div", { class: "du-replay" }, replayChip(m.replayCode, m.replay) ?? h("span", { class: "dim" }, t("match.noReplayCode")), replayNote(m.replay)),
        h("div", { class: "match-links" }, matchImage(ctx, m), reviewLink(m), forCaster(m) ? casterButton(ctx, [m.key]) : null),
        self ? h("div", {}, buildsLink(ctx, self.weaponId, t("builds.matchLink"))) : null),
      h("section", { class: "card" }, journalWidget(ctx, `match:${m.key}`, m.journal), mapNoteHere(ctx, m))),
  ];
}
