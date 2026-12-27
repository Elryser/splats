import { img, weaponIcon } from "../img.js";
import { h, mount } from "../dom.js";
import { heldLine, luckLine } from "./session.js";
import { trialLine } from "./builds.js";
import { goalLine } from "./goal.js";
import { drawBestNine } from "./research.js";
import { t, fmtMinutes } from "../i18n.js";
import { fmtTime } from "../format.js";
import { anarchyPointsChip, delta, GROUPS, L, modeBadge, num, pct, projectionText, RANKED, resBox, tintPage, when, xpDelta } from "./common.js";
import { nextRotations } from "../nextrot.js";
import { why } from "./why.js";
import { PUBLIC, whyQuery } from "../why_rules.js";
import { xpChart } from "./xpchart.js";

let homeRule = "zones";

function remaining(endIso) {
  return fmtMinutes((Date.parse(endIso) - Date.now()) / 60000);
}

/** Map picture behind a tile: slightly blurred under a dark veil, so the text stays readable. */
export function stageBg(src) {
  const layer = h("div", { class: "tile-bg", "aria-hidden": "true" });
  const pic = img(src, "", null);
  // No picture (not downloaded yet, offline): drop the layer and keep the tile's own colour.
  if (pic.tagName !== "IMG") return null;
  pic.addEventListener("error", () => {
    layer.parentElement?.classList.remove("has-img");
    layer.remove();
  }, { once: true });
  layer.append(pic);
  return layer;
}

const tile = (cls, kicker, name, st, sub, src, rule) =>
  h("div", { class: `tile ${cls}${src ? " has-img" : ""}` },
    src ? stageBg(src) : null,
    h("span", { class: "kicker" }, kicker),
    h("span", { class: "name" }, name),
    h("span", { class: "pct num", ...(st?.n ? mapWhy(st, rule) : {}) }, st && st.n ? pct(st.rate) : "—"),
    h("span", { class: "sub num" }, sub));

/** A map of a rotation: your matches there in this rule, in every mode but private battles. */
export const mapWhy = (st, rule) => why(whyQuery("", { modes: PUBLIC, rule, stage: st.id }), `${t(`rules.${rule}`)} · ${st.name}`, st.n);
const stageSub = (st) => (st && st.n ? `${t("common.matches", { n: st.n })}${st.n < 10 ? ` · ${t("common.lowSample")}` : ""}` : t("home.notPlayed"));

function progressFoot(slot) {
  const span = Date.parse(slot.end) - Date.parse(slot.start);
  const done = Math.min(100, Math.max(0, ((Date.now() - Date.parse(slot.start)) / span) * 100));
  return h("div", { class: "rotation-foot" },
    h("div", { class: "progress", role: "progressbar", "aria-valuenow": Math.round(done), "aria-valuemin": 0, "aria-valuemax": 100 }, h("div", { style: { width: `${done}%` } })),
    h("div", { class: "between muted", style: { fontSize: "12px", fontWeight: 600 } }, h("span", {}, t("home.inProgress")), h("span", { class: "num" }, t("home.remaining", { t: remaining(slot.end) }))));
}

/** Your best weapons for a rotation (its rule and maps), estimated from your matches. */
function rotWeapons(sl, label) {
  if (!sl?.weapons?.length) return null;
  return h("div", { class: "rw-row", title: t("rot.help") },
    h("span", { class: "rw-label" }, label ? `${label} · ${t("rot.weapons")}` : t("rot.weapons")),
    sl.weapons.map((w) => h("span", { class: "rw-weapon" }, weaponIcon(w.weaponImg, w.weaponName, 26), h("span", { class: "rw-name" }, w.weaponName),
      h("span", { class: "num muted" }, `${pct(w.score)}${w.n ? ` · ${w.n}` : ""}`))));
}

const noRotation = () => h("section", { class: "card grow" }, h("h2", {}, t("home.inProgress")), h("p", { class: "muted" }, t("home.noRotation")));

/** The current rotation of the selected mode: X or Turf (its 2 maps), Anarchy (Series and Open side by side). */
function rotationCard(sch, group) {
  const cur = (mode) => sch.current.find((r) => r.mode === mode);
  if (group === "anarchy") {
    const series = cur("anarchy_series"), open = cur("anarchy_open");
    const slot = series ?? open;
    if (!slot) return noRotation();
    const tiles = [];
    for (const [sl, label, cls] of [[series, t("modes.anarchy_series"), ["t1", "t2"]], [open, t("modes.anarchy_open"), ["t3", "t4"]]]) {
      if (!sl) continue;
      sl.stages.slice(0, 2).forEach((st, i) => tiles.push(tile(cls[i], `${label} · ${t(`rulesShort.${sl.rule}`)}`, st.name, st, stageSub(st), st.img, sl.rule)));
    }
    return h("section", { class: "card rotation grow" },
      h("div", { class: "rotation-head" },
        h("div", { class: "led num" }, t("home.anarchyNow", { start: fmtTime(slot.start, L()), end: fmtTime(slot.end, L()) })),
        h("h2", {}, t("home.anarchyTitle"))),
      h("div", { class: "tiles tiles-4" }, tiles),
      rotWeapons(series, series && open ? t("modes.anarchy_series") : null),
      rotWeapons(open, series && open ? t("modes.anarchy_open") : null),
      progressFoot(slot));
  }
  const mode = group === "turf" ? "turf" : "x";
  const slot = cur(mode);
  if (!slot) return noRotation();
  // The current rotation only (1.3.9): what comes next is on the Rotations page.
  const now = `${t("home.now")} · ${t(`rulesShort.${slot.rule}`)}`;
  const tiles = slot.stages.slice(0, 2).map((st, i) => tile(i ? "t2" : "t1", now, st.name, st, stageSub(st), st.img, slot.rule));
  return h("section", { class: "card rotation grow" },
    h("div", { class: "rotation-head" },
      h("div", { class: "led num" }, t(mode === "x" ? "home.rotationNow" : "home.turfNow", { start: fmtTime(slot.start, L()), end: fmtTime(slot.end, L()) })),
      h("h2", {}, mode === "x" ? t("home.rotationTitle", { rule: t(`rules.${slot.rule}`) }) : t("home.turfTitle"))),
    h("div", { class: "tiles tiles-2" }, tiles),
    rotWeapons(slot, null),
    progressFoot(slot));
}

const seasonTitle = (overview) => `${t(`season.${overview.season.name.toLowerCase()}`)} ${overview.season.year}`;

/** A won match: a yellow-green disc with a check; a slot still to win: a grey disc. SPLATS's own marks. */
const winMark = (won) =>
  h("svg", { class: ["smark", "smark-win", won ? "on" : null], width: 20, height: 20, viewBox: "0 0 24 24", "aria-hidden": "true" },
    h("circle", { cx: 12, cy: 12, r: 10.5 }),
    won ? h("path", { d: "M7.2 12.4l3.2 3.2 6.4-6.8", fill: "none", stroke: "#120E18", "stroke-width": "2.8", "stroke-linecap": "round", "stroke-linejoin": "round" }) : null);

/** A life: an orange heart, emptied when lost. */
const lifeMark = (left) =>
  h("svg", { class: ["smark", "smark-life", left ? "on" : "lost"], width: 20, height: 20, viewBox: "0 0 24 24", "aria-hidden": "true" },
    h("path", { d: "M12 20.6s-8-4.9-8-10.6A4.5 4.5 0 0 1 12 7.3a4.5 4.5 0 0 1 8 2.7c0 5.7-8 10.6-8 10.6z", "stroke-width": "2", "stroke-linejoin": "round" }));

/** A set in progress: wins out of the target, lives left, and the decisive-match tag. */
export function setDots(set) {
  const lives = set.maxLosses - set.losses;
  const decisive = set.wins === set.maxWins - 1 || lives === 1;
  return h("div", { class: "set-progress" },
    h("div", { class: "series-dots" },
      Array.from({ length: set.maxWins }, (_, i) => winMark(i < set.wins)),
      h("span", { class: "sep" }),
      Array.from({ length: set.maxLosses }, (_, i) => lifeMark(i < lives))),
    h("span", { class: "muted num" }, `${set.wins} ${t("common.winShort")} – ${set.losses} ${t("common.lossShort")} · ${t("home.lives", { n: lives })}`),
    decisive ? h("span", { class: "decisive-tag" }, t("home.decisive")) : null);
}

/** X: current-season X Power per rule (SplatNet's own value), with the measurement in progress. */
function rulesCard(overview) {
  return h("section", { class: "card side" },
    h("div", { class: "between" }, h("h2", {}, seasonTitle(overview)),
      h("span", { class: "muted", style: { fontSize: "12px", fontWeight: 700 } }, t("modes.x"))),
    // 1.3.10: the rows sit together (no card gap between them), so this card is no taller than the rotation beside it.
    h("div", { class: "rule-rows" }, RANKED.map((rule) => {
      const r = overview.rules.find((x) => x.rule === rule);
      const sub = r.measuring
        ? t("home.measuring", { w: r.measuring.wins, l: r.measuring.losses, max: r.measuring.max })
        : r.wr.n ? `${pct(r.wr.rate)} · ${t("common.n", { n: r.wr.n })}` : t("home.noXMatchSeason");
      return h("div", {}, h("div", { class: "between" },
        h("span", { style: { display: "flex", flexDirection: "column" } },
          h("strong", {}, t(`rules.${rule}`)),
          h("span", { class: "muted num", style: { fontSize: "12px" } }, sub)),
        h("span", { style: { textAlign: "right", display: "flex", flexDirection: "column" } },
          h("strong", { class: "num", style: { fontSize: "20px", fontWeight: 900 } }, r.xp == null ? "—" : num(r.xp, 1)),
          h("span", { class: "num", style: { fontSize: "12px" } },
            r.xp == null
              ? h("span", { class: "muted" }, r.lastSeasonXp != null ? t("home.lastSeason", { xp: num(r.lastSeasonXp, 1) }) : t("home.notMeasured"))
              : h("span", { class: r.delta7d > 0 ? "pos" : r.delta7d < 0 ? "neg" : "muted" }, delta(r.delta7d))))),
        r.set ? h("div", { title: t("home.xSet") }, setDots(r.set)) : null);
    })));
}

/** Anarchy, Turf, Private: this season's record per rule in that mode. */
function seasonCard(overview, summary, ctx) {
  const base = `modes=${{ anarchy: "anarchy_open,anarchy_series" }[summary.group] ?? summary.group}&season=${encodeURIComponent(ctx.currentSeason ?? "")}`;
  return h("section", { class: "card side" },
    h("div", { class: "between" }, h("h2", {}, seasonTitle(overview)),
      h("span", { class: "muted num", style: { fontSize: "12px" } },
        summary.season.n ? `${t("common.wins", { w: summary.season.wins, l: summary.season.losses })} · ${pct(summary.season.rate)}` : "")),
    summary.byRule.length
      ? summary.byRule.map((r) => h("div", { class: "between", style: { padding: "10px 0", borderTop: "1px solid var(--border)" } },
        h("strong", {}, t(`rules.${r.rule}`)),
        h("span", { class: "num", style: { textAlign: "right" } }, h("strong", { style: { fontSize: "18px" }, ...why(whyQuery(base, { rule: r.rule }), `${t(`modes.${summary.group}`)} · ${t(`rules.${r.rule}`)}`, r.wr.n) }, pct(r.wr.rate)),
          h("span", { class: "muted", style: { fontSize: "12px", display: "block" } }, `${r.wr.wins} – ${r.wr.losses}`))))
      : h("p", { class: "muted" }, t("home.noMatchSeason")));
}

/**
 * Anarchy: current and best rank, power, Series vs Open this season, your points (calculated) and how far the top
 * of the rank is, the Series in progress and the link to their history. Its own height, not the matches' beside.
 */
function rankCard(s, p, pr = null) {
  const wrStat = (label, wr) =>
    h("div", { class: "stat" }, h("span", { class: "stat-label" }, label), h("span", { class: "stat-value num" }, wr.n ? pct(wr.rate) : "—"),
      h("span", { class: "muted num" }, `${wr.wins} – ${wr.losses}`));
  const share = p ? Math.max(0, Math.min(1, (p.points - p.lo) / Math.max(1, p.hi - p.lo))) : 0;
  const points = p
    ? h("div", { class: "rank-points" },
      h("div", { class: "between" },
        h("span", { class: "stat-label" }, t("series.points"), " ", h("span", { class: "badge" }, t("series.calculated")),
          p.estimated && !p.stopped ? [" ", h("span", { class: "badge" }, t("series.estimated"))] : null),
        h("strong", { class: "num" }, `${p.rank} · ${t("series.pts", { n: num(p.points) })}`)),
      h("div", { class: "progress", role: "img", "aria-label": `${num(p.points)} / ${num(p.hi)}` },
        h("div", { style: { width: `${share * 100}%`, background: "var(--led)" } })),
      // A count that waits (missing points, or a rank on SplatNet it cannot explain) says so instead of the distance.
      p.stopped
        ? h("a", { class: "neg", href: "#/series", style: { fontSize: "12px" } },
          t("home.pointsStopped", { date: new Date(p.stopped.at).toLocaleDateString(L(), { day: "numeric", month: "long" }) }))
        : h("span", { class: "muted num", style: { fontSize: "12px" } },
          p.promoReady ? t("series.promoReady") : t("series.toNext", { n: num(Math.max(0, p.hi - p.points)), lo: num(p.lo), hi: num(p.hi) })),
      // 1.3.11: how many Series won or Open wins the rest of the rank takes, from what yours earn.
      !p.stopped && pr ? h("span", { class: "num", style: { fontSize: "12px", fontWeight: 700 } }, projectionText(pr)) : null,
      // The total is calculated: when its rank is not the one SplatNet gives, the value you entered is off. Not
      // right after a season change (no match played since): SplatNet may still show last season's rank, and the
      // season's first match sets the rank anyway.
      !p.stopped && s.rank && p.rank !== s.rank && !(p.from === "reset" && p.asOf === p.since) ? h("a", { class: "neg", href: "#/series", style: { fontSize: "12px" } }, t("home.pointsMismatch", { rank: s.rank })) : null)
    : h("a", { class: "muted", href: "#/series", style: { fontSize: "13px" } }, t("home.pointsSetup"));
  return h("section", { class: "card grow fit" },
    h("h2", {}, t("home.rankTitle")),
    h("div", { class: "stat-grid" },
      h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("home.rankNow")), h("span", { class: "stat-value rank-big" }, s.rank ?? "—")),
      h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("home.rankMax")), h("span", { class: "stat-value" }, s.rankMax ?? "—")),
      h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("home.power")), h("span", { class: "stat-value num" }, s.power == null ? "—" : num(s.power, 1))),
      wrStat(t("modes.anarchy_series"), s.seriesWr),
      wrStat(t("modes.anarchy_open"), s.openWr),
      s.seriesPower
        ? h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("home.seriesPower")),
          h("span", { class: "stat-value num" }, num(s.seriesPower.power, 1)),
          h("span", { class: "muted num" }, t("home.seriesPowerBest", { w: s.seriesPower.weaponName, v: num(s.seriesPower.best, 1) })))
        : null),
    points,
    h("div", { class: "between", style: { alignItems: "center", marginTop: "12px" } },
      s.series
        ? h("div", { class: "series", style: { margin: 0 } },
          h("strong", {}, s.series.promo ? t("home.seriesPromo") : t("home.seriesNow")),
          setDots(s.series))
        : h("span", { class: "muted" }, t("home.noSeries")),
      h("a", { href: "#/series", style: { fontWeight: 800 } }, t("series.link"))));
}

/** Turf: the share of the ground this season (1.9.4), turf inked in total, paint per match, this season's record. */
function turfCard(s) {
  const g = s.share, p1 = (r) => `${num(r * 100, 1)} %`, open = (key) => `#/match/${encodeURIComponent(key)}`;
  // The two averages on one line, on a scale that shows their gap: 30 to 70 % of the ground.
  const at = (r) => `${Math.min(100, Math.max(0, ((r - 0.3) / 0.4) * 100))}%`;
  return h("section", { class: "card grow" },
    h("h2", {}, t("home.turfStats")),
    g
      ? h("div", { class: "turf-share" },
        h("div", {}, h("span", { class: "stat-label" }, t("home.share")), h("strong", { class: "turf-big num" }, p1(g.avg))),
        h("div", { class: "turf-line" },
          h("div", { class: "turf-track", role: "img", "aria-label": [g.losses == null ? null : `${t("outcome.lossLong")} ${p1(g.losses)}`, g.wins == null ? null : `${t("outcome.winLong")} ${p1(g.wins)}`].filter(Boolean).join(", ") },
            g.losses == null ? null : h("i", { class: "loss", style: { left: at(g.losses) } }, h("span", { class: "num" }, p1(g.losses))),
            g.wins == null ? null : h("i", { class: "win", style: { left: at(g.wins) } }, h("span", { class: "num" }, p1(g.wins)))),
          h("p", { class: "muted small-note" }, t("home.shareHelp"))),
        h("div", { class: "turf-links" },
          h("a", { href: open(g.best.key) }, h("span", { class: "stat-label" }, t("home.shareBest")), h("strong", { class: "num" }, p1(g.best.share))),
          g.closest ? h("a", { href: open(g.closest.key) }, h("span", { class: "stat-label" }, t("home.shareClosest")), h("strong", { class: "num" }, `+${num(g.closest.gap * 100, 1)}`)) : null))
      : null,
    h("div", { class: "stat-grid" },
      h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("home.paintTotal")), h("span", { class: "stat-value num" }, s.paintTotal == null ? "—" : num(s.paintTotal))),
      h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("home.avgPaint")), h("span", { class: "stat-value num" }, s.avgPaint == null ? "—" : num(s.avgPaint))),
      h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("home.seasonWr")), h("span", { class: "stat-value num" }, s.season.n ? pct(s.season.rate) : "—"),
        h("span", { class: "muted num" }, `${s.season.wins} – ${s.season.losses}`)),
      h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("home.tracked")), h("span", { class: "stat-value num" }, num(s.matches)))));
}

/** 1.3.18: the modes of the home page: no Private (the Team page covers it). */
const HOME_GROUPS = GROUPS.filter((g) => g.id !== "private");
/** How long the ink takes to fill a card (app.css: .mode-btn[aria-pressed="true"] .mc-ink): the page waits for it. */
const INK_MS = 650;

/**
 * 1.3.18: one card per mode, the captain's icon above its name. Ink of the mode's colour rises a third under the
 * pointer and fills the chosen card; the icon and the text darken where it passes (a second, inked copy of the
 * face, uncovered by a wave-shaped mask). Then the next rotation of the chosen mode.
 */
function modeButtons(overview, sch, ctx, rerender, focus) {
  const face = (g, wr) => [
    h("span", { class: `mc-icon mc-${g.id}`, "aria-hidden": "true" }),
    h("span", { class: "mc-name" }, t(`modes.${g.id}`)),
    focus ? null : h("span", { class: "mc-stat num" }, wr?.n ? `${pct(wr.rate)} · ${t("common.n", { n: wr.n })}` : t("common.noData")),
  ];
  return h("section", { class: "modes", "aria-label": t("common.mode") },
    HOME_GROUPS.map((g) => {
      const wr = overview.modes.find((m) => m.mode === g.id)?.wr;
      // The click fills this card and drains the other one first; the page is redrawn once the ink is up.
      const choose = (ev) => {
        if (homeGroup(ctx) === g.id) return;
        for (const b of ev.currentTarget.parentElement.querySelectorAll(".mode-btn")) b.setAttribute("aria-pressed", b === ev.currentTarget ? "true" : "false");
        ctx.setGroup(g.id);
        rerender({ settle: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : INK_MS });
      };
      return h("button", { type: "button", class: "mode-btn", style: { "--c": g.color }, "aria-pressed": homeGroup(ctx) === g.id ? "true" : "false", onClick: choose },
        h("span", { class: "mc-layer" }, face(g, wr)),
        h("span", { class: "mc-layer mc-ink", "aria-hidden": "true" }, face(g, wr)));
    }),
    nextCard(sch, homeGroup(ctx), focus));
}

/** 1.3.18: what comes after the current rotation of the chosen mode: the rule and its maps, with your win % there. */
function nextCard(sch, group, focus) {
  const list = nextRotations(sch.slots ?? [], group);
  if (!list.length) return null;
  const head = t("home.next", { start: fmtTime(list[0].start, L()), end: fmtTime(list[0].end, L()) });
  // The same picture as the current rotation's tiles: slightly blurred under a dark veil.
  const map = (st) => h("div", { class: `next-map${st.img ? " has-img" : ""}` },
    st.img ? stageBg(st.img) : null,
    h("span", { class: "mn" }, st.name),
    focus ? null : h("span", { class: "mw num" }, st.n ? `${pct(st.rate)} · ${t("common.n", { n: st.n })}` : t("home.notPlayed")));
  if (group === "anarchy") {
    return h("section", { class: "next-card" },
      h("div", { class: "nk" }, head),
      h("div", { class: "next-rows" }, list.map((s) =>
        h("div", { class: "next-row" }, h("span", { class: "rl" }, t(`modes.${s.mode}`), h("b", {}, t(`rules.${s.rule}`))), s.stages.slice(0, 2).map(map)))));
  }
  const s = list[0];
  return h("section", { class: "next-card" },
    h("div", { class: "nk" }, head),
    h("div", { class: "nt" }, t(`rules.${s.rule}`)),
    h("div", { class: "next-maps" }, s.stages.slice(0, 2).map(map)));
}

function lastMatches(items) {
  return h("section", { class: "card side" },
    h("div", { class: "between" }, h("h2", {}, t("home.lastMatches")), h("a", { href: "#/history", style: { fontWeight: 800, fontSize: "13px" } }, t("common.seeAll"))),
    items.length
      ? h("div", { class: "match-list" }, items.map((m) => {
        const d = xpDelta(m);
        return h("a", { class: "match-item num", href: `#/match/${encodeURIComponent(m.key)}` },
          resBox(m),
          modeBadge(m.mode, 24),
          h("span", { class: "grow-text" }, h("strong", {}, m.stageName),
            h("span", { class: "muted", style: { fontSize: "12px" } }, `${when(m.playedAt)} · ${t(`rulesShort.${m.rule}`)} · ${m.kills ?? "–"}/${m.assists ?? "–"}/${m.deaths ?? "–"}`)),
          d != null ? h("span", { class: d >= 0 ? "pos" : "neg" }, delta(d)) : null);
      }))
      : h("p", { class: "muted" }, t("common.noData")));
}

async function xpCard(ctx) {
  const box = h("section", { class: "card grow" });
  const draw = async () => {
    const [series, overview] = await Promise.all([
      ctx.api.get(`/api/xp?rule=${homeRule}&season=${encodeURIComponent(ctx.currentSeason ?? "")}`),
      ctx.api.get("/api/overview"),
    ]);
    const r = overview.rules.find((x) => x.rule === homeRule);
    mount(box,
      h("div", { class: "between" }, h("h2", {}, t("home.xpTitle")),
        h("div", { class: "chip-group", role: "group", "aria-label": t("common.rule") },
          RANKED.map((rule) => h("button", { type: "button", class: "btn-small", "aria-pressed": rule === homeRule ? "true" : "false", onClick: () => { homeRule = rule; draw(); } }, t(`rulesShort.${rule}`))))),
      h("div", { class: "stats-line num" },
        h("span", { class: "big" }, r.xp == null ? "—" : num(r.xp, 1)),
        h("span", {}, `${t("home.sevenDays")} `, h("strong", { class: r.delta7d > 0 ? "pos" : r.delta7d < 0 ? "neg" : "" }, delta(r.delta7d))),
        h("span", {}, `${t("home.peak")} `, h("strong", {}, num(r.peakSeason, 1)))),
      series.points.length ? xpChart(series) : h("p", { class: "muted" }, t("home.noXp")),
      h("div", { class: "between dim", style: { fontSize: "12px", fontWeight: 600 } },
        h("span", {}, t("home.oldest")),
        h("span", { style: { color: "var(--win)" } }, `— ${t("home.legendXp")}`),
        h("span", {}, t("home.newest"))));
  };
  await draw();
  return box;
}

/** The session in progress, with the stop-loss state. Hidden when no session is running. */
function sessionCard(s, settings, toggleFocus, trial = null) {
  if (!s) return null;
  const focusBtn = h("button", { type: "button", class: "btn-small", "aria-pressed": settings?.focus ? "true" : "false", onClick: toggleFocus },
    settings?.focus ? t("focus.off") : t("focus.on"));
  if (settings?.focus) {
    // Only what calls for a decision: the alerts, never the score.
    const sl = settings.stopLoss;
    const tripped = (sl.lossStreakOn && s.streak <= -sl.lossStreak) || (sl.xpDropOn && Object.values(s.xp ?? {}).some((v) => v <= -sl.xpDrop));
    return h("section", { class: ["card", "session-now", tripped ? "tripped" : null] },
      h("div", { class: "between" },
        h("div", { class: "led num" }, t("session.now", { t: fmtMinutes(s.minutes) })),
        h("div", { class: "set-inline" }, focusBtn, h("a", { class: "btn-small", href: `#/session/${s.id}` }, t("session.open")))),
      goalLine(s.goals),
      s.formLow >= (sl?.formStreak ?? 4) && sl?.formOn !== false ? [h("p", { class: "stoploss-msg", role: "status" }, t("form.low", { n: s.formLow })), heldLine(s.held)] : null,
      tripped ? h("p", { class: "stoploss-msg", role: "status" }, t("session.stopLoss")) : null);
  }
  const sl = settings?.stopLoss;
  const xpRules = Object.entries(s.xp ?? {});
  const tripped = sl && ((sl.lossStreakOn && s.streak <= -sl.lossStreak) || (sl.xpDropOn && xpRules.some(([, v]) => v <= -sl.xpDrop)));
  const streak = s.streak >= 2 ? t("session.winStreak", { n: s.streak }) : s.streak <= -2 ? t("session.lossStreak", { n: -s.streak }) : "";
  const lowShown = s.formLow >= (sl?.formStreak ?? 4) && sl?.formOn !== false;
  return h("section", { class: ["card", "session-now", tripped ? "tripped" : null] },
    h("div", { class: "between" },
      h("div", {},
        h("div", { class: "led num" }, t("session.now", { t: fmtMinutes(s.minutes) })),
        h("h2", {}, h("span", { class: "pos" }, `${s.wins} ${t("common.winShort")}`), " – ", h("span", { class: "neg" }, `${s.losses} ${t("common.lossShort")}`),
          streak ? h("span", { class: "muted session-streak" }, ` · ${streak}`) : null)),
      h("div", { class: "set-inline" }, focusBtn, h("a", { class: "btn-small", href: `#/session/${s.id}` }, t("session.open")))),
    xpRules.length || s.anarchyPoints
      ? h("div", { class: "chip-group" }, xpRules.map(([rule, v]) =>
        h("span", { class: ["xp-chip", v >= 0 ? "pos" : "neg"] }, `${t(`rulesShort.${rule}`)} ${delta(v)}`)), anarchyPointsChip(s.anarchyPoints))
      : null,
    goalLine(s.goals),
    lowShown ? [h("p", { class: "stoploss-msg", role: "status" }, t("form.low", { n: s.formLow })), heldLine(s.held)] : null,
    luckLine(s.luck, lowShown ? null : s.held), // the stat that holds, once
    trial, // 1.3.20: a build being tried, with its link to Builds
    tripped ? h("p", { class: "stoploss-msg", role: "status" }, t("session.stopLoss")) : null);
}

/** Splatfest in progress or within a week: teams in their colours, time left, your record, the tricolor map. */
function festCard(f) {
  if (!f) return null;
  const left = (iso) => {
    const min = Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 60000));
    const d = Math.floor(min / 1440), hh = Math.floor((min % 1440) / 60);
    return d ? t("fest.days", { d, h: hh }) : hh ? t("fest.hours", { h: hh, m: min % 60 }) : t("fest.minutes", { m: min });
  };
  const tri = f.tricolor;
  return h("section", { class: "card fest-card" },
    h("div", { class: "between" },
      h("div", {},
        h("div", { class: "led num" }, f.status === "active" ? t("fest.endsIn", { t: left(f.end) }) : t("fest.startsIn", { t: left(f.start) })),
        h("h2", { style: { margin: "6px 0 0" } }, f.title)),
      f.status === "active" && (f.record.wins + f.record.losses)
        ? h("div", { class: "stats-line num" }, h("span", {}, `${t("fest.record")} `, h("strong", {}, `${f.record.wins} ${t("common.winShort")} – ${f.record.losses} ${t("common.lossShort")}`)))
        : null),
    h("div", { class: "fest-teams" }, f.teams.map((tm) =>
      h("span", { class: "fest-team", style: { borderColor: tm.color, background: `${tm.color}38` } },
        tm.img ? img(tm.img, "", "", "fest-team-img") : h("span", { class: "fest-dot", style: { background: tm.color } }), tm.name))),
    tri
      ? h("p", { class: "muted", style: { margin: 0 } },
        Date.parse(tri.start) <= Date.now() ? t("fest.tricolorNow", { stage: tri.stages.map((s) => s.name).join(" · ") })
          : t("fest.tricolorAt", { time: fmtTime(tri.start, L()), stage: tri.stages.map((s) => s.name).join(" · ") }))
      : null);
}

/** Anarchy (1.3): copies of the Profile's Best Nine and Arsenal Power (Series). 1.3.10: returned apart, one per column. */
function seriesCards(ctx) {
  const nine = h("section", { class: "card" });
  const arsenal = h("section", { class: "card" }, h("h2", {}, t("profile.weaponPowerTitle")), h("p", { class: "muted" }, t("common.loading")));
  drawBestNine(nine, ctx);
  ctx.api.get("/api/profile").then((p) => {
    const stat = (label, value) => h("div", { class: "stat" }, h("span", { class: "stat-label" }, label), h("span", { class: "stat-value num" }, value ?? "—"));
    mount(arsenal,
      h("h2", {}, t("profile.weaponPowerTitle")),
      h("div", { class: "stat-grid" },
        stat(t("profile.weaponPowerMeasured"), p.weaponPower?.measured == null ? null : num(p.weaponPower.measured)),
        stat(t("profile.weaponPowerMax"), p.weaponPower?.max == null ? null : num(p.weaponPower.max, 1))));
  }).catch(() => mount(arsenal, h("h2", {}, t("profile.weaponPowerTitle")), h("p", { class: "muted" }, "—")));
  return { nine, arsenal };
}

/** Under the mode buttons. Anarchy (1.3.10): two independent columns, Rank then Best Nine | Last matches then
 * Arsenal Power, so a short card never leaves a hole beside a tall one. Other modes: one row of two cards. */
function bottomRow(below, last, series) {
  if (!series) return h("div", { class: "row" }, below, last);
  last.classList.remove("side");
  below?.classList.remove("grow");
  return h("div", { class: "row" },
    h("div", { class: "stack grow" }, below, series.nine),
    h("div", { class: "stack side" }, last, series.arsenal));
}

/** The mode the home page shows. Private left it in 1.3.18: someone who only plays scrims sees Match X here, and keeps Private on the other pages. */
const homeGroup = (ctx) => HOME_GROUPS.some((x) => x.id === ctx.group) ? ctx.group : "x";

export async function render(root, ctx) {
  // settle (1.3.18): the least time before the page is replaced (a mode card's ink rising).
  const draw = async ({ settle = 0 } = {}) => {
    const settled = settle ? new Promise((r) => setTimeout(r, settle)) : null;
    const g = homeGroup(ctx), q = `group=${g}`;
    tintPage(g);
    const [current, settings, trial] = await Promise.all([
      ctx.api.get("/api/session/current").catch(() => null),
      ctx.api.get("/api/settings").catch(() => null),
      ctx.api.get("/api/builds/trial").then((x) => x.trial).catch(() => null),
    ]);
    const [overview, sch, summary, list] = await Promise.all([
      ctx.api.get("/api/overview"),
      ctx.api.get("/api/schedules").catch(() => ({ current: [], nextX: [], slots: [] })),
      ctx.api.get(`/api/mode-summary?${q}`),
      ctx.api.get(`/api/matches?${q}&limit=6`),
    ]);
    ctx.currentSeason = `${overview.season.year}-${overview.season.name.toLowerCase()}`;
    // A mode never played: the last matches of the others rather than nothing.
    if (!list.items.length) list.items = (await ctx.api.get("/api/matches?limit=6").catch(() => list)).items;
    // Focus mode: while a session runs, no win % or power on screen (rotations and alerts stay).
    const focus = !!(settings?.focus && current);
    const focusNote = focus
      ? h("section", { class: "card side focus-note" }, h("h2", {}, t("focus.title")), h("p", { class: "muted" }, t("focus.hidden")))
      : null;
    const top = h("div", { class: "row" }, rotationCard(sch, g), focus ? focusNote : g === "x" ? rulesCard(overview) : seasonCard(overview, summary, ctx));
    const anarchy = !focus && g === "anarchy" ? await ctx.api.get("/api/anarchy?limit=1").catch(() => null) : null;
    const below = focus ? null : g === "x" ? await xpCard(ctx) : g === "anarchy" ? rankCard(summary, anarchy?.progress ?? null, anarchy?.projection ?? null) : g === "turf" ? turfCard(summary) : null;
    const toggleFocus = async () => {
      await ctx.api.post("/api/settings", { focus: !settings?.focus });
      await draw();
    };
    const today = new Date();
    const monday = today.getDay() === 1;
    const weekKey = today.toISOString().slice(0, 10);
    let weekHidden = false;
    try {
      weekHidden = localStorage.getItem("splats.weekDismissed") === weekKey;
    } catch { /* storage unavailable: keep it shown */ }
    const weekBanner = () => {
      const wrap = h("div", { class: "week-ready-wrap" },
        h("a", { class: "card week-ready", href: "#/week/1" }, h("strong", {}, t("week.ready")), h("span", { class: "muted" }, t("week.readyBody"))),
        h("button", {
          type: "button", class: "week-close", "aria-label": t("week.dismiss"), title: t("week.dismiss"),
          onClick: () => {
            try {
              localStorage.setItem("splats.weekDismissed", weekKey);
            } catch { /* storage unavailable: hide for this view only */ }
            wrap.remove();
          },
        }, h("svg", { width: 16, height: 16, viewBox: "0 0 16 16", "aria-hidden": "true" },
          h("path", { d: "M3.5 3.5l9 9M12.5 3.5l-9 9", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" }))));
      return wrap;
    };
    if (settled) await settled;
    mount(root,
      sessionCard(current, settings, toggleFocus, current ? trialLine(ctx, trial) : null),
      monday && !focus && !weekHidden ? weekBanner() : null,
      festCard(sch.fest),
      top,
      modeButtons(overview, sch, ctx, draw, focus),
      focus ? null : bottomRow(below, lastMatches(list.items), g === "anarchy" ? seriesCards(ctx) : null));
  };
  await draw();
  ctx.onNewData = () => draw();
  return () => (ctx.onNewData = null);
}
