import { reviewLink } from "./review.js";
import { h, mount } from "../dom.js";
import { buildsLink } from "./builds.js";
import { t } from "../i18n.js";
import { fmtDateTime, fmtDuration } from "../format.js";
import { backLink, casterButton, crownChip, crownLines, forCaster, crownIcon, L, medalIcon, modal, num, replayChip, replayNote, resultPill, scoreText, tintPage } from "./common.js";
import { img, initials, weaponIcon } from "../img.js";
import { nameplate } from "./nameplate.js";
import { journalWidget } from "./journal.js";
import { mapNoteHere } from "./map_note.js";
import { matchImage } from "./match_share.js";
import { duelView } from "./duel.js";
import { remembered, viewSwitch } from "./filterbar.js";
import { followMoves, matchNav, neighbours } from "./matchnav.js";
import { filmBlock } from "./film.js";

/** The duel, or the tables of before 1.4: Damien's choice is kept on the device. */
const view = remembered("matchView", ["duel", "classic"], "duel");

function power(pw, main) {
  if (!pw?.name) return null;
  return h("span", { class: main ? "ability main" : "ability", title: pw.name }, img(pw.img, pw.name, initials(pw.name)));
}

function gearCell(p) {
  return h("div", { class: "gear" }, [p.gear.head, p.gear.clothes, p.gear.shoes].map((g) =>
    h("div", { class: "gear-row", title: [g.name, g.brand].filter(Boolean).join(" · ") },
      power(g.main, true), g.subs.map((s) => power(s, false)))));
}


const kad = (p) => (p.kills === null ? null : `${p.kills} / ${p.assists} / ${p.deaths}`);

/** 1.3.10 phone: a player's weapon and gear in a card over a blurred page (opened by tapping the player). */
function playerSheet(p, ctx) {
  const open = p.isSelf || !p.uid ? null : `#/player/${encodeURIComponent(p.uid)}`;
  const piece = (g) =>
    h("li", { class: "sheet-gear" },
      img(g.img, g.name, initials(g.name), "sheet-gear-img"),
      h("div", { class: "sheet-gear-text" },
        h("strong", {}, g.name),
        g.brand ? h("span", { class: "muted" }, g.brand) : null,
        h("div", { class: "gear-row" }, power(g.main, true), g.subs.map((x) => power(x, false)))));
  const stat = (label, value) => h("div", { class: "stat" }, h("span", { class: "stat-label" }, label), h("span", { class: "stat-value num" }, value ?? "—"));
  modal((close) => [
    nameplate(p, { size: "lg" }),
    p.crown || p.crownInfo || p.crownPast ? h("div", { class: "sheet-crown" }, crownLines(p.crownInfo, p.crownPast, { crown: p.crown })) : null,
    p.isSelf ? h("p", { class: "ok sheet-you" }, t("match.you")) : null,
    h("div", { class: "stat-grid sheet-stats" },
      stat(t("match.kam"), kad(p) ?? t("match.disconnected")),
      stat(t("match.specials"), p.specials ?? "–"),
      stat(t("match.paint"), num(p.paint))),
    h("h3", { class: "sheet-title" }, t("match.weapon")),
    h("div", { class: "kit sheet-kit" },
      weaponIcon(p.weaponImg, p.weaponName, 64),
      h("div", {}, h("strong", {}, p.weaponName),
        h("div", { class: "kit-sub" },
          h("span", { class: "with-thumb" }, img(p.subImg, "", "", "kit-icon"), p.subName),
          p.specialName ? h("span", { class: "with-thumb" }, img(p.specialImg, "", "", "kit-icon"), p.specialName) : null))),
    h("h3", { class: "sheet-title" }, t("match.equipment")),
    h("ul", { class: "sheet-gears" }, [p.gear.head, p.gear.clothes, p.gear.shoes].map(piece)),
    p.isSelf ? buildsLink(ctx, p.weaponId, t("builds.matchLink")) : null,
    h("div", { class: "sheet-actions" },
      open ? h("a", { class: "btn-small sheet-btn", href: open, onClick: () => close() }, t("match.seePlayer")) : null,
      h("button", { type: "button", class: "btn-small sheet-btn sheet-close", onClick: close }, t("common.close"))),
  ], { class: "modal-sheet", cross: false, label: p.name });
}

/** 1.3.10 phone: one compact row per player (no nameplate); a tap opens the player's card. */
function playerRows(players, ctx) {
  return h("ul", { class: "pl-cards" }, players.map((p) =>
    h("li", {}, h("button", { type: "button", class: ["pl-card", p.isSelf ? "self" : null], "aria-haspopup": "dialog", onClick: () => playerSheet(p, ctx) },
      weaponIcon(p.weaponImg, p.weaponName, 36),
      h("span", { class: "pl-main" },
        h("span", { class: "pl-line" }, h("strong", { class: "pl-name" }, p.name || "?"),
          p.crown || p.crownInfo || p.crownPast ? crownChip(p.crownInfo, { compact: true, listed: !p.crown, past: p.crownPast }) : null,
          p.isSelf ? h("span", { class: "ok pl-you" }, t("match.you")) : null),
        h("span", { class: "pl-sub muted" }, p.weaponName)),
      h("span", { class: "pl-stats num" },
        kad(p) ? h("strong", {}, kad(p)) : h("span", { class: "dim" }, t("match.disconnected")),
        h("span", { class: "muted" }, `${num(p.paint)}p`,
          p.specials != null ? h("span", { class: "with-thumb pl-sp" }, img(p.specialImg, "", "", "kit-icon"), `×${p.specials}`) : null)),
      h("span", { class: "pl-chev", "aria-hidden": "true" }, "›")))));
}

function teamTable(title, players, ctx) {
  return h("section", { class: "card" },
    h("h2", {}, title),
    playerRows(players, ctx),
    h("div", { class: "table-wrap pl-table" },
      h("table", { class: "data num match-table" },
        h("thead", {}, h("tr", {}, [t("match.player"), t("match.weapon"), t("match.kam"), t("match.specials"), t("match.paint"), t("match.gear")].map((c) => h("th", {}, c)))),
        h("tbody", {}, players.map((p) => {
          const open = p.isSelf || !p.uid ? null : () => ctx.navigate(`#/player/${encodeURIComponent(p.uid)}`);
          return h("tr", { class: [p.isSelf ? "self" : null, open ? "clickable" : null], onClick: open, tabindex: open ? "0" : null, onKeydown: open ? (e) => e.key === "Enter" && open() : null },
            h("td", {}, nameplate(p, { size: "sm" }),
              p.crown || p.crownInfo || p.crownPast ? h("div", { class: "pl-crown" }, crownChip(p.crownInfo, { listed: !p.crown, past: p.crownPast })) : null,
              p.isSelf ? h("div", { class: "ok", style: { fontSize: "11px", marginTop: "4px" } }, t("match.you")) : null),
            h("td", {}, h("div", { class: "kit" },
              weaponIcon(p.weaponImg, p.weaponName, 40),
              h("div", {}, h("strong", {}, p.weaponName),
                h("div", { class: "kit-sub" },
                  h("span", { class: "with-thumb" }, img(p.subImg, "", "", "kit-icon"), p.subName),
                  p.specialName ? h("span", { class: "with-thumb" }, img(p.specialImg, "", "", "kit-icon"), p.specialName) : null)))),
            h("td", {}, kad(p) ?? h("span", { class: "dim" }, t("match.disconnected"))),
            h("td", {}, p.specials ?? "–"),
            h("td", {}, num(p.paint)),
            h("td", {}, gearCell(p), p.isSelf ? buildsLink(ctx, p.weaponId, t("builds.matchLink")) : null));
        })))));
}

/**
 * 1.3.15: "Why this match": its mark out of 10 (5 = your usual) and what explains it, each against your usual with
 * the same weapon on the same rule, at equal duration. As parts since 1.4, for both versions of the page.
 */
function storyParts(m) {
  const s = m.story;
  if (!s || m.outcome === "excluded") return null;
  const f = s.finish;
  const at = fmtDuration(f.atSec);
  const finish = f.ko === "win" ? t("story.koWin", { at }) : f.ko === "loss" ? t("story.koLoss", { at })
    : f.my != null && f.their != null ? t(f.outcome === "win" ? "story.timeWin" : "story.timeLoss", { my: f.my, their: f.their })
    : t(f.outcome === "win" ? "story.win" : "story.loss");
  const n1 = (v) => num(v, Number.isInteger(v) ? 0 : 1);
  const line = (l) => {
    if (l.kind === "you") {
      return h("li", { class: l.good ? "good" : "bad" }, h("span", { class: "story-mark", "aria-hidden": "true" }, l.good ? "▲" : "▼"),
        t(`story.you.${l.stat}`, { v: n1(l.value), usual: n1(l.usual) }));
    }
    if (l.kind === "team") {
      return h("li", { class: l.good ? "good" : "bad" }, h("span", { class: "story-mark", "aria-hidden": "true" }, l.good ? "▲" : "▼"),
        t(`story.team.${l.stat}`, { mine: l.mine, theirs: l.theirs }));
    }
    if (l.kind === "crowns") {
      return h("li", {}, h("span", { class: "story-mark" }, crownIcon(14)),
        l.against && l.with ? t("story.crownsBoth", { a: l.against, w: l.with }) : l.against ? t("story.crownsAgainst", { n: l.against }) : t("story.crownsWith", { n: l.with }));
    }
    return h("li", {}, h("span", { class: "story-mark", "aria-hidden": "true" }, "•"), t("story.disconnected", { n: l.n }));
  };
  const band = s.grade == null ? null : s.grade < 4 ? "low" : s.grade >= 6 ? "high" : "mid";
  return {
    grade: s.grade != null
      ? h("div", { class: ["story-grade", band], title: t("story.gradeHelp") }, h("strong", { class: "num" }, num(s.grade, 1)), h("span", {}, "/10"))
      : null,
    finish: [finish, s.verdict ? h("span", { class: ["story-verdict", s.verdict] }, ` · ${t(`story.${s.verdict}`)}`) : null],
    lines: s.lines.map(line),
    base: [
      s.base
        ? t(s.base.sameRule ? "story.baseRule" : "story.baseWeapon", { n: s.base.n, weapon: m.self?.weaponName ?? "", rule: t(`rules.${m.rule}`) })
        : t("story.noBase", { n: 10 }),
      " ", t("story.objective"),
    ],
  };
}

function storyCard(m) {
  const s = storyParts(m);
  if (!s) return null;
  return h("section", { class: "card story" },
    h("div", { class: "story-head" }, s.grade, h("div", {}, h("h2", {}, t("story.title")), h("p", { class: "story-finish" }, s.finish))),
    s.lines.length ? h("ul", { class: "story-lines" }, s.lines) : null,
    h("p", { class: "muted small-note" }, s.base));
}

export async function render(root, ctx, key) {
  const [m, near] = await Promise.all([ctx.api.get(`/api/matches/${encodeURIComponent(key ?? "")}`), neighbours(ctx, key ?? "")]);
  tintPage(m.mode);
  // One line until somebody wants it: the page is about the match first.
  const film = filmBlock(ctx, m, { folded: true });
  const draw = () => {
    const duel = view.get() === "duel";
    mount(root,
      h("div", { class: "between du-top" },
        backLink(ctx, "#/history"),
        matchNav(ctx, near),
        viewSwitch([{ id: "duel", label: t("duel.viewDuel") }, { id: "classic", label: t("duel.viewClassic") }], view.get(), (v) => { view.set(v); draw(); }, t("maps.view"))),
      ...(duel ? duelView(m, ctx, { story: storyParts(m), gearCell, openSheet: (p) => playerSheet(p, ctx), film: film.el }) : classicView(m, ctx, film.el)));
  };
  draw();
  const leave = followMoves(ctx, near, root);
  return () => {
    film.stop();
    leave?.();
  };
}

/** The page as it was before 1.4: the match's card, why, and one table per team. */
function classicView(m, ctx, film) {
  const teams = [["mine", t("match.myTeam")], ["other1", t("match.enemy")], ["other2", t("match.enemy2")]];
  return [
    h("section", { class: "card" },
      m.stageImg ? img(m.stageImg, "", null, "match-banner") : null,
      h("div", { class: "between" },
        h("div", {},
          h("h1", { class: "page-title" }, m.stageName),
          h("div", { class: "muted" }, `${t(`modes.${m.mode}`)} · ${t(`rules.${m.rule}`)} · ${fmtDateTime(m.playedAt, L())}`)),
        h("div", { style: { fontSize: "20px" } }, resultPill(m))),
      h("div", { class: "stats-line num" },
        h("span", {}, `${t("match.score")} `, h("strong", {}, scoreText(m) ?? "—")),
        h("span", {}, `${t("match.duration")} `, h("strong", {}, fmtDuration(m.durationSec))),
        m.xpBefore != null ? h("span", {}, "XP ", h("strong", {}, `${num(m.xpBefore, 1)} → ${num(m.xpAfter, 1)}`)) : null,
        m.anarchyRank ? h("span", {}, h("strong", {}, m.anarchyRank)) : null),
      h("div", { class: "medal-line" },
        h("span", { class: "muted" }, `${t("medals.title")} : `),
        m.awards?.length
          ? m.awards.map((x) => h("span", { class: ["medal-chip", x.gold ? "gold" : "silver", x.kind] }, x.kind ? medalIcon(x.kind) : null, x.name))
          : h("span", { class: "dim" }, t("medals.none"))),
      h("div", { class: "between" },
        h("span", {}, `${t("match.replayCode")} : `, replayChip(m.replayCode, m.replay) ?? h("span", { class: "dim" }, t("match.noReplayCode")), " ", replayNote(m.replay)), h("span", { class: "match-links" }, matchImage(ctx, m), forCaster(m) ? casterButton(ctx, [m.key]) : null, reviewLink(m))),
      journalWidget(ctx, `match:${m.key}`, m.journal), mapNoteHere(ctx, m)),
    storyCard(m),
    film,
    teams.map(([id, title]) => {
      const ps = m.players.filter((p) => p.team === id);
      return ps.length ? teamTable(title, ps, ctx) : null;
    }),
  ];
}
