import { img } from "../img.js";
import { scoresOf } from "../duel.js";
import { h } from "../dom.js";
import { t, getLang } from "../i18n.js";
import { fmtDateTime, fmtDelta, fmtNum, fmtPct, fmtReplay, fmtTime } from "../format.js";

export const RANKED = ["zones", "tower", "rainmaker", "clams"];
export const GROUPS = [
  { id: "x", color: "var(--mode-x)", icon: "M5 5l14 14M19 5L5 19" },
  { id: "anarchy", color: "var(--mode-anarchy)", icon: "M12 3l3 6 6 1-4.5 4 1 6-5.5-3-5.5 3 1-6L3 10l6-1z" },
  { id: "turf", color: "var(--mode-turf)", icon: "M4 20l8-16 8 16M7 14h10" },
  { id: "private", color: "var(--mode-private)", icon: "M5 11h14v9H5zM8 11V7a4 4 0 0 1 8 0v4" },
];

export const L = () => getLang();
const MENU = new Set(["home", "rotations", "sessions", "xp", "maps", "analysis", "team", "history"]);
/** "← Sessions": back to the page this one was opened from (1.9.4), or to its usual parent when it was opened directly. */
export function backLink(ctx, usual) {
  const to = ctx.origin()?.hash ?? usual, view = to.match(/^#\/(\w+)/)?.[1];
  return h("a", { class: "back-link", href: to }, MENU.has(view) ? `← ${t(`nav.${view}`)}` : t("match.back"));
}
export const pct = (r) => fmtPct(r, L());
export const num = (v, d = 0) => fmtNum(v, d, L());
export const delta = (v, d = 1) => fmtDelta(v, d, L());

export function resultPill(m) {
  const label = m.outcome === "win" ? t("outcome.win") : m.outcome === "loss" ? t("outcome.loss") : t("outcome.excluded");
  const ko = m.knockout ? ` · ${t("outcome.ko")}` : "";
  return h("span", { class: `pill ${m.outcome}` }, label + ko);
}

/** "72 – 18", or in Turf War "53,1 % – 41,3 %" (1.9.4); null when SplatNet gives no score. */
export function scoreText(m) {
  const [a, b] = scoresOf(m), one = (s) => (s == null ? "?" : s.unit ? `${num(s.v, 1)} %` : num(s.v));
  return a ? `${one(a)} – ${one(b)}` : null;
}

export function resBox(m) {
  const label = m.outcome === "win" ? t("outcome.win") : m.outcome === "loss" ? t("outcome.loss") : t("outcome.excluded");
  return h("span", { class: `res ${m.outcome}`, "aria-label": t(`outcome.${m.outcome}Long`) }, label);
}

export function xpDelta(m) {
  if (m.xpBefore == null || m.xpAfter == null) return null;
  return Math.round((m.xpAfter - m.xpBefore) * 10) / 10;
}

export function chips(options, current, onPick, label) {
  return h("div", { class: "chip-group", role: "group", "aria-label": label },
    options.map((o) => h("button", { type: "button", class: "btn-small", "aria-pressed": o.id === current ? "true" : "false", onClick: () => onPick(o.id) }, o.label)));
}

const MODE_FILE = { x: "x", anarchy: "bankara", turf: "regular", private: "private", challenge: "event", fest: "regular" };
const GROUP_OF = { x: "x", anarchy_open: "anarchy", anarchy_series: "anarchy", turf: "turf", private: "private", challenge: "challenge", fest: "fest" };

function glyph(g, size) {
  return h("svg", { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: g.color, "stroke-width": "2.2", "aria-hidden": "true" }, h("path", { d: g.icon }));
}

/** The in-game mode icon (downloaded once by the engine), or SPLATS' own glyph while it is missing. */
export function modeIcon(g, size = 30) {
  const file = MODE_FILE[g.id];
  const fallback = glyph(g, size);
  if (!file) return fallback;
  return h("span", { class: "mode-ico", style: { width: `${size}px`, height: `${size}px` }, "aria-hidden": "true" },
    img(`/img/mode_icon/${file}.svg`, "", fallback));
}

/** 1.3.12: the page background takes the colour of the mode it shows (home: the chosen mode; the Match X and
 * Series pages; a match: its mode), lighter at the top. Pages that mix the modes keep SPLATS' purple: the router
 * clears it on every page change. Takes a mode group ("x") or a match mode ("anarchy_series"). */
export function tintPage(mode) {
  const main = document.getElementById("main");
  if (!main) return;
  const g = GROUPS.find((x) => x.id === (GROUP_OF[mode] ?? mode));
  if (g) {
    main.style.setProperty("--page-c", g.color);
    main.dataset.tint = g.id;
  } else {
    main.style.removeProperty("--page-c");
    delete main.dataset.tint;
  }
}

/** "Match X · Zones"; one word when the mode and its rule share a name ("Territoire", not "Territoire · Territoire"). */
export function modeRule(m) {
  const mode = t(`modes.${m.mode}`), rule = t(`rulesShort.${m.rule}`);
  return mode === rule ? mode : `${mode} · ${rule}`;
}

/** Mode icon for one match ("anarchy_series", "challenge"…), with the mode name as tooltip. */
export function modeBadge(mode, size = 22) {
  const id = GROUP_OF[mode] ?? "other";
  const g = GROUPS.find((x) => x.id === id) ?? { id, color: "var(--muted)", icon: "M4 12h16" };
  return h("span", { class: "mode-badge", title: t(`modes.${mode}`) }, modeIcon(g, size));
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** 1.8: only a private battle that was played to the end has something for a caster. */
export const forCaster = (m) => m.mode === "private" && (m.outcome === "win" || m.outcome === "loss");
/** Private battles as text, for a caster who only watched the room. The button says so for 2 s. */
export function casterButton(ctx, keys) {
  const label = t("match.copyResult"), btn = h("button", { type: "button", class: "btn-small", title: t("match.copyResultHelp"), onClick: async () => {
    const got = await ctx.api.get(`/api/results?keys=${keys.map(encodeURIComponent).join(",")}`).catch(() => null);
    btn.textContent = got && await copyText(got.text) ? t("studio.copied") : t("studio.notCopied");
    setTimeout(() => (btn.textContent = label), 2000);
  } }, label);
  return btn;
}

export function when(iso) {
  const d = new Date(iso), now = new Date();
  return d.toDateString() === now.toDateString() ? fmtTime(iso, L()) : fmtDateTime(iso, L());
}

/** A dialog over the page; closes on Escape, on the backdrop and on its button. `content` may be a function
 * given `close` (1.3.10), for a dialog with its own close button; `opts.class` adds a class to the box and
 * `opts.cross: false` leaves out the corner cross. */
export function modal(content, opts = {}) {
  const close = () => {
    back.remove();
    document.body.classList.remove("modal-open");
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (e) => {
    if (e.key === "Escape") close();
  };
  const box = h("div", { class: ["modal", opts.class ?? null], role: "dialog", "aria-modal": "true", "aria-label": opts.label ?? null },
    opts.cross === false ? null : h("button", { type: "button", class: "modal-close btn-small", onClick: close, "aria-label": t("common.close") }, "×"),
    typeof content === "function" ? content(close) : content);
  const back = h("div", { class: "modal-back", onClick: (e) => { if (e.target === back) close(); } }, box);
  document.addEventListener("keydown", onKey);
  document.body.append(back);
  document.body.classList.add("modal-open");
  box.querySelector("button")?.focus();
  return close;
}

/** Rows per page a list can show; the choice is remembered on this device, per list. */
export const PAGE_SIZES = [10, 20, 50];

export function pageSize(list) {
  try {
    const v = Number(localStorage.getItem(`splats.pageSize.${list}`));
    return PAGE_SIZES.includes(v) ? v : PAGE_SIZES[0];
  } catch {
    return PAGE_SIZES[0];
  }
}

export function setPageSize(list, size) {
  try {
    localStorage.setItem(`splats.pageSize.${list}`, String(size));
  } catch { /* private mode: the choice lasts until the page closes */ }
}

/**
 * Previous / "Page p / n" / next, and the rows-per-page choice. page counts from 0. onPage(p) and onSize(size)
 * redraw; onSize also remembers the size for the list.
 */
export function pager({ list, page, size, total, onPage, onSize }) {
  const pages = Math.max(1, Math.ceil(total / size));
  return h("div", { class: "pager" },
    h("div", { class: "pager-nav" },
      h("button", { type: "button", class: "btn-small", disabled: page === 0, onClick: () => onPage(page - 1) }, t("common.prev")),
      h("span", { class: "muted num" }, t("common.page", { p: page + 1, n: pages })),
      h("button", { type: "button", class: "btn-small", disabled: page + 1 >= pages, onClick: () => onPage(page + 1) }, t("common.next"))),
    h("div", { class: "pager-size", role: "group", "aria-label": t("common.perPage") },
      h("span", { class: "muted" }, t("common.perPage")),
      PAGE_SIZES.map((n) => h("button", {
        type: "button", class: "btn-small", "aria-pressed": n === size ? "true" : "false",
        onClick: () => { setPageSize(list, n); onSize(n); },
      }, String(n)))));
}

/** SPLATS's own medal marks (1.3.7): a bolt for the first splat of the match, a flag for an objective medal. */
export function medalIcon(kind) {
  const d = kind === "firstKo" ? "M9.4 1.5 3.6 9.2h4.1l-1.1 5.3 5.8-7.7H8.3z" : "M3.5 1.5v13h1.6V9.4h7.4l-1.9-3.2 1.9-3.2H5.1V1.5z";
  return h("svg", { class: ["medal-icon", kind], width: 14, height: 14, viewBox: "0 0 16 16", "aria-hidden": "true" }, h("path", { d }));
}

/** 1.3.15: SPLATS' own crown (not the game's drawing) for the players SplatNet marks with the top 500 crown. */
export function crownIcon(size = 16, former = false) {
  return h("svg", { class: ["crown-icon", former ? "former" : null], width: size, height: Math.round(size * 0.78), viewBox: "0 0 24 19", "aria-hidden": "true" },
    h("path", { class: "crown-body", d: "M2.2 14.2 3.6 4.6l5.1 4.9L12 2.4l3.3 7.1 5.1-4.9 1.4 9.6z" }),
    h("rect", { class: "crown-band", x: 2.2, y: 14.8, width: 19.6, height: 3.4, rx: 1.4 }),
    h("circle", { class: "crown-gem", cx: 12, cy: 16.5, r: 1.2 }));
}

/** 1.3.16: the Top 500 badge of each division, drawn for SPLATS (app/ui/brand). */
const BADGES = { ATLANTIC: "brand/top500-tentatek.svg", PACIFIC: "brand/top500-takoroka.svg" };
const crownBadge = (region, compact) =>
  h("img", { class: ["crown-badge", compact ? "compact" : null], src: BADGES[region], alt: "", width: 549, height: 352 });

/**
 * A crowned player's mark: their division's Top 500 badge and best rank when SPLATS found them in a top 500 (`info`
 * from the API), else the crown and "Top 500" (division unknown). `compact`: the badge only (phone rows).
 */
export function crownChip(info, { compact = false, listed = false, past = null } = {}) {
  if (!info && past) return formerChip(past, compact);
  const rank = (r) => t("crowns.rank", { rank: r.rank });
  // listed (1.3.16): in the season's top 500 SPLATS read, without the game's crown in that match.
  const tip = info
    ? [...(listed ? [t("crowns.listedTip")] : []), t(`profile.division.${info.region}`),
      ...info.ranks.map((r) => `${t(`rulesShort.${r.rule}`)} ${rank(r)}${r.power != null ? ` (${num(r.power, 1)})` : ""}`),
      crownSeason(info)].join(" · ")
    : t("crowns.unknownTip");
  const best = info?.ranks[0], ten = best && best.rank <= 10;
  return h("span", { class: ["crown-chip", info ? `div-${info.region}` : "unknown", compact ? "compact" : null, ten ? "ten" : null], title: tip, "aria-label": `${t("crowns.label")} · ${tip}`, role: "img" },
    info ? crownBadge(info.region, compact) : crownIcon(compact ? 14 : 15),
    compact ? (best ? h("span", { class: "crown-text num" }, best.rank) : null) : h("span", { class: "crown-text" },
      info ? `${ten ? `${t("crowns.top10")} · ` : ""}${t(`crowns.div.${info.region}`)} · ${rank(best)} ${t(`rulesShort.${best.rule}`)}` : t("crowns.top500")));
}

/** The season in the user's words ("Saison du frimas 2026"), from its first day; as Nintendo wrote it when there is none. */
function crownSeason(x) {
  const d = x.start ? new Date(x.start) : null, key = d ? { 11: "chill", 2: "fresh", 5: "sizzle", 8: "drizzle" }[d.getUTCMonth()] : null;
  return key ? `${t(`season.${key}`)} ${d.getUTCFullYear()}` : x.seasonName;
}

/** 1.9.9: a former top 500 or top 10: a grey, hollow crown and no rank, which is no longer theirs. */
function formerChip(past, compact) {
  const what = t(past.tens ? "crowns.ex10" : "crowns.ex500"), tip = [what, ...formerWords(past), t("crowns.exTip")].join(" · ");
  return h("span", { class: ["crown-chip former", past.tens ? "ten" : null, compact ? "compact" : null], title: tip, "aria-label": tip, role: "img" },
    crownIcon(compact ? 14 : 15, true), compact ? (past.tens ? h("span", { class: "crown-text num" }, "T10") : null) : h("span", { class: "crown-text" }, what));
}
const formerWords = (past) => [t("crowns.exLast", { season: crownSeason(past) }), ...(past.seasons > 1 ? [t("crowns.exCount", { n: past.seasons })] : [])];

/** Everything known of a player's top 500s, with room for words (their card, their page): the rank now, then before. */
export function crownLines(info, past, { crown = false } = {}) {
  return [info || (crown && !past) ? crownChip(info, { listed: !crown }) : null,
    past ? crownChip(null, { past }) : null,
    past ? h("span", { class: "muted crown-past" }, formerWords(past).join(" · ")) : null].filter(Boolean);
}

/** The medals of a match that matter, as marks with their names on hover; nothing when it has none. */
export function medalMarks(medals) {
  if (!medals || (!medals.firstKo && !medals.objective)) return null;
  return h("span", { class: "medal-marks" },
    medals.firstKo ? h("span", { title: t("medals.firstKo") }, medalIcon("firstKo")) : null,
    medals.objective ? h("span", { title: t("medals.objective") }, medalIcon("objective")) : null);
}

/** What a replay code's status says (1.3.7): until when it works, or why it no longer does. */
function replayText(status) {
  if (!status) return "";
  const date = new Date(status.until).toLocaleDateString(L(), { day: "numeric", month: "long" });
  if (status.state === "update") return t("replay.update", { v: status.update });
  if (status.state === "expired") return t("replay.expired");
  return status.update ? t("replay.untilUpdate", { date, v: status.update }) : t("replay.until", { date });
}

/** The status in words, beside the code where there is room; the two rules on hover. */
export function replayNote(status) {
  if (!status) return null;
  return h("span", { class: ["replay-note", status.state === "ok" ? "muted" : "neg"], title: t("replay.help") }, replayText(status));
}

/**
 * A replay code as the game shows it (RRQA-2HTU-4QWC-73J0), copied on click; struck through once it no longer
 * works. Inside a clickable row, neither the click nor Enter opens the match. Null when there is no code.
 */
export function replayChip(code, status = null) {
  const shown = fmtReplay(code);
  if (!shown) return null;
  const tip = [replayText(status), t("xp.copy")].filter(Boolean).join(" · ");
  const btn = h("button", {
    type: "button", class: ["replay-chip", status && status.state !== "ok" ? "dead" : null], title: tip,
    onKeydown: (e) => e.stopPropagation(),
    onClick: async (e) => {
      e.stopPropagation();
      await copyText(shown);
      btn.dataset.copied = "1";
      btn.title = t("xp.copied");
      setTimeout(() => { delete btn.dataset.copied; btn.title = tip; }, 1500);
    },
  }, h("code", {}, shown));
  return btn;
}

/** The code of a match recognised in a video, in a stream or in OBS, and until when it works (1.9.5); null when it has none. */
export const replayLine = (m) => (m.replayCode ? h("span", { class: "replay-line" }, replayChip(m.replayCode, m.replay), replayNote(m.replay)) : null);

/** 1.3.11: "≈ 3 Series won or 25 Open wins for S+5", from the projection the server gives, or null. */
export function projectionText(pr) {
  if (!pr) return null;
  const parts = [
    pr.series == null ? null : pr.series === 1 ? t("series.projSeriesOne") : t("series.projSeriesMany", { n: pr.series }),
    pr.open == null ? null : pr.open === 1 ? t("series.projOpenOne") : t("series.projOpenMany", { n: pr.open }),
  ].filter(Boolean);
  return t("series.projLine", { what: parts.join(t("series.projOr")), target: pr.target ?? t("series.projPromo") });
}

/** What one Series won and one Open win earn on average, for the projection. */
export function projectionBasis(pr) {
  if (!pr) return null;
  return [
    pr.seriesNet == null ? null : t("series.projSeriesNet", { a: num(pr.seriesNet) }),
    pr.openWin == null ? null : t("series.projOpenWin", { b: num(pr.openWin) }),
  ].filter(Boolean).join(" · ");
}

/** 1.3.11: a session's net Anarchy points as a chip ("Anarchie +129 pts"), marked partial when a match lacked them. */
export function anarchyPointsChip(ap) {
  if (!ap) return null;
  const v = `${ap.net >= 0 ? "+" : "−"}${num(Math.abs(ap.net))}`;
  return h("span", { class: ["xp-chip", ap.net >= 0 ? "pos" : "neg"], title: ap.complete ? null : t("sessions.pointsPartialHelp") },
    t(ap.complete ? "sessions.points" : "sessions.pointsPartial", { v }));
}
