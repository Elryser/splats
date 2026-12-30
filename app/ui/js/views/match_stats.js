// The numbers of a match beside its video (1.9.7): who won and by how much, on the band of the match's page, then the eight players, both teams face to face.
// SplatNet's for the player's own matches; for the others, what was read on the picture: who fell, who threw a special, and the splats of whoever films.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime, fmtDuration } from "../format.js";
import { crownChip, delta, L, num, resultPill, xpDelta } from "./common.js";
import { weaponIcon } from "../img.js";
import { nameTag } from "../name_tag.js";
import { left, thrown } from "../vision/facts.js";
import { band } from "./duel.js";

const sum = (l, of) => l.reduce((n, p) => n + (of(p) ?? 0), 0);

/** A match watched, told as the match's page tells one's own: the team on the left first. @param {any} d what /api/film/<match> gives */
export function watchedMatch(d) {
  const f = d.film, over = [0, 1].map((s) => (f && d.rule !== "turf" ? left(f, s, f.len) : null)), known = over[0] !== null && over[1] !== null, kills = f?.eyes?.kills?.length ?? 0;
  const place = (ord) => (f ? f.who.indexOf(ord) : -1);
  return {
    rule: d.rule, durationSec: d.duration, outcome: d.outcome === "draw" ? "excluded" : d.outcome, knockout: known && over.includes(0), myScore: known ? 100 - over[0] : null, theirScore: known ? 100 - over[1] : null,
    players: d.players.map((p) => {
      const k = place(p.ord);
      return {
        ...p, team: p.team === "us" ? "mine" : "other1", deaths: k < 0 ? p.deaths : f.down[k].length, specials: k < 0 ? p.specials : thrown(f, k),
        // Only whoever films has their splats written on the picture.
        kills: p.isSelf && kills ? kills : null,
      };
    }),
  };
}

/** One team: its name at the top, its players, and what they make together. */
function team(m, list, name, own) {
  const kad = (p) => (p.kills === null ? null : `${p.kills} / ${p.assists} / ${p.deaths}`), hits = !own && m.players.some((p) => p.kills !== null);
  const cols = own
    ? [[t("match.kam"), kad, () => `${sum(list, (p) => p.kills)} / ${sum(list, (p) => p.assists)} / ${sum(list, (p) => p.deaths)}`], [t("match.specials"), (p) => p.specials, () => sum(list, (p) => p.specials)], [t("match.paint"), (p) => (p.paint === null ? null : num(p.paint)), () => num(sum(list, (p) => p.paint))]]
    : [...(hits ? [[t("analysis.kills"), (p) => p.kills, () => ""]] : []), [t("film.deaths"), (p) => p.deaths, () => sum(list, (p) => p.deaths)], [t("match.specials"), (p) => p.specials, () => sum(list, (p) => p.specials), t("bench.specials")]];
  return h("table", { class: ["data", "ms-team", list[0]?.team === "mine" ? "us" : "them"] },
    h("thead", {}, h("tr", {}, h("th", {}, name), cols.map(([title, , , whole]) => h("th", { class: "num", title: whole ?? null }, title)))),
    h("tbody", {}, list.map((p) => h("tr", { class: p.isSelf ? "self" : null }, h("td", {}, h("span", { class: "with-thumb" }, weaponIcon(p.weaponImg, p.weaponName || "?", 30),
      h("span", { class: "mn-name" }, h("span", { class: "ms-line" }, h("strong", {}, p.isSelf && own ? t("duel.you") : p.name || nameTag(p.tag) || p.weaponName || "?"), p.crown || p.crownInfo || p.crownPast ? crownChip(p.crownInfo, { compact: true, listed: !p.crown, past: p.crownPast }) : null),
        h("small", { class: "muted" }, [p.name || p.tag || (p.isSelf && own) ? p.weaponName : null, p.role ? t(`role.${p.role}`) : null].filter(Boolean).join(" · "))))),
    cols.map(([, of], i) => h("td", { class: ["num", i ? null : "ms-first"] }, of(p) ?? (own && !i ? h("span", { class: "dim" }, t("match.disconnected")) : "–")))))),
    h("tfoot", {}, h("tr", {}, h("td", {}, t("film.team")), cols.map(([, , total]) => h("td", { class: "num" }, total())))));
}

/**
 * The card. `set(d)` with what /api/film/<match> gives, each time it changes; the player's own matches are asked for once.
 * @param {any} ctx @param {{ key: string, own: boolean, page?: Node | null, names?: [string, string] | null }} o `page`: the link to the match's own page; `names`: of the two teams, when somebody wrote them
 */
export function matchStats(ctx, { key, own, page = null, names = null }) {
  const el = h("section", { class: "card ms", hidden: true });
  const draw = (m) => {
    const call = own ? null : names ?? [t("now.left"), t("now.right")], [us, them, more] = ["mine", "other1", "other2"].map((x) => m.players.filter((p) => p.team === x)), d = own ? xpDelta(m) : null;
    const won = m.outcome === "win" ? 0 : m.outcome === "loss" ? 1 : null;
    el.hidden = !us.length;
    mount(el, h("div", { class: "between ms-head" }, h("h2", {}, t("watch.stats")),
        own ? resultPill(m) : won === null ? null : h("span", { class: ["tag-pill", won ? "loss" : "win"] }, `${t("watch.winner")} · ${/** @type {string[]} */ (call)[won]}`),
        h("span", { class: "muted ms-what" }, own ? [t(`modes.${m.mode}`), t(`rulesShort.${m.rule}`), m.stageName, fmtDateTime(m.playedAt, L())].join(" · ") : [t(`rulesShort.${m.rule}`), fmtDuration(m.durationSec)].join(" · ")),
        d === null ? null : h("strong", { class: ["num", d >= 0 ? "pos" : "neg"] }, `${delta(d)} XP`), page),
      band(m, { names: call, slim: true }),
      h("div", { class: "ms-teams" }, team(m, us, own ? t("match.myTeam") : call[0], own), them.length ? team(m, them, own ? t("match.enemy") : call[1], own) : null, more.length ? team(m, more, t("match.enemy2"), own) : null));
  };
  if (own) ctx.api.get(`/api/matches/${encodeURIComponent(key)}`).then(draw, () => {});
  return { el, set: (d) => own || !d.film || draw(watchedMatch(d)) };
}
