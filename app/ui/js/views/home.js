import { img } from "../img.js";
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtTime } from "../format.js";
import { delta, GROUPS, L, modeBadge, modeIcon, num, pct, RANKED, resBox, when, xpDelta } from "./common.js";
import { xpChart } from "./xpchart.js";

let homeRule = "zones";

function remaining(endIso) {
  const min = Math.max(0, Math.round((Date.parse(endIso) - Date.now()) / 60000));
  return min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}` : `${min} min`;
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

function rotationCard(sch, heat, overview) {
  const x = sch.current.find((r) => r.mode === "x");
  if (!x) return h("section", { class: "card grow" }, h("h2", {}, t("home.inProgress")), h("p", { class: "muted" }, t("home.noRotation")));
  const ruleIdx = heat.rules.indexOf(x.rule);
  const cellFor = (stageId) => {
    const row = heat.rows.find((r) => r.stageId === stageId);
    return row && ruleIdx >= 0 ? row.cells[ruleIdx] : null;
  };
  const tile = (cls, kicker, name, wr, sub, src) =>
    h("div", { class: `tile ${cls}${src ? " has-img" : ""}` },
      src ? stageBg(src) : null,
      h("span", { class: "kicker" }, kicker),
      h("span", { class: "name" }, name),
      h("span", { class: "pct num" }, wr && wr.n ? pct(wr.rate) : "—"),
      h("span", { class: "sub num" }, sub));
  const tiles = x.stages.slice(0, 2).map((s, i) => {
    const c = cellFor(s.id);
    return tile(i ? "t2" : "t1", t("home.map", { n: i + 1 }), s.name, c?.wr,
      c && c.wr.n ? `${t("common.matches", { n: c.wr.n })}${c.low ? ` · ${t("common.lowSample")}` : ""}` : t("home.notPlayed"), s.img);
  });
  const next = sch.nextX?.[0];
  if (next) {
    const wr = overview.rules.find((r) => r.rule === next.rule)?.wr;
    tiles.push(tile("t3", t("home.nextAt", { time: fmtTime(next.start, L()) }), t(`rules.${next.rule}`), wr, next.stages.map((s) => s.name).join(" · ")));
  }
  const span = Date.parse(x.end) - Date.parse(x.start);
  const done = Math.min(100, Math.max(0, ((Date.now() - Date.parse(x.start)) / span) * 100));
  return h("section", { class: "card rotation grow" },
    h("div", { class: "rotation-head" },
      h("div", { class: "led num" }, t("home.rotationNow", { start: fmtTime(x.start, L()), end: fmtTime(x.end, L()) })),
      h("h2", {}, t("home.rotationTitle", { rule: t(`rules.${x.rule}`) }))),
    h("div", { class: "tiles" }, tiles),
    h("div", { class: "rotation-foot" },
      h("div", { class: "progress", role: "progressbar", "aria-valuenow": Math.round(done), "aria-valuemin": 0, "aria-valuemax": 100 }, h("div", { style: { width: `${done}%` } })),
      h("div", { class: "between muted", style: { fontSize: "12px", fontWeight: 600 } }, h("span", {}, t("home.inProgress")), h("span", { class: "num" }, t("home.remaining", { t: remaining(x.end) })))));
}

function rulesCard(overview) {
  return h("section", { class: "card side" },
    h("div", { class: "between" }, h("h2", {}, `${t("common.season")} ${overview.season.name} ${overview.season.year}`),
      h("span", { class: "muted num", style: { fontSize: "12px" } }, t("common.wins", { w: overview.total.wins, l: overview.total.losses }))),
    RANKED.map((rule) => {
      const r = overview.rules.find((x) => x.rule === rule);
      return h("div", { class: "between", style: { padding: "10px 0", borderTop: "1px solid var(--border)" } },
        h("span", { style: { display: "flex", flexDirection: "column" } },
          h("strong", {}, t(`rules.${rule}`)),
          h("span", { class: "muted num", style: { fontSize: "12px" } }, r.wr.n ? `${pct(r.wr.rate)} · ${t("common.n", { n: r.wr.n })}` : t("common.noData"))),
        h("span", { style: { textAlign: "right", display: "flex", flexDirection: "column" } },
          h("strong", { class: "num", style: { fontSize: "20px", fontWeight: 900 } }, num(r.xp, 1)),
          h("span", { class: "num", style: { fontSize: "12px" } },
            h("span", { class: r.delta7d > 0 ? "pos" : r.delta7d < 0 ? "neg" : "muted" }, delta(r.delta7d)),
            r.mmr ? h("span", { style: { color: "var(--mmr)", fontWeight: 700 } }, ` · MMR ${num(r.mmr)}`) : null)));
    }));
}

function modeButtons(overview, ctx, rerender) {
  return h("section", { class: "modes", "aria-label": t("common.mode") },
    GROUPS.map((g) => {
      const wr = overview.modes.find((m) => m.mode === g.id)?.wr;
      return h("button", { type: "button", class: "mode-btn", style: { "--c": g.color }, "aria-pressed": ctx.group === g.id ? "true" : "false", onClick: () => { ctx.setGroup(g.id); rerender(); } },
        modeIcon(g),
        h("span", {}, h("span", { class: "label", style: { color: g.color } }, t(`modes.${g.id}`)),
          h("span", { class: "stat num" }, wr?.n ? `${pct(wr.rate)} · ${t("common.matches", { n: wr.n })}` : t("common.noData"))));
    }));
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
    const [series, overview] = await Promise.all([ctx.api.get(`/api/xp?rule=${homeRule}`), ctx.api.get("/api/overview")]);
    const r = overview.rules.find((x) => x.rule === homeRule);
    mount(box,
      h("div", { class: "between" }, h("h2", {}, t("home.xpTitle")),
        h("div", { class: "chip-group", role: "group", "aria-label": t("common.rule") },
          RANKED.map((rule) => h("button", { type: "button", class: "btn-small", "aria-pressed": rule === homeRule ? "true" : "false", onClick: () => { homeRule = rule; draw(); } }, t(`rulesShort.${rule}`))))),
      h("div", { class: "stats-line num" },
        h("span", { class: "big" }, num(r.xp, 1)),
        h("span", {}, `${t("home.sevenDays")} `, h("strong", { class: r.delta7d > 0 ? "pos" : r.delta7d < 0 ? "neg" : "" }, delta(r.delta7d))),
        h("span", {}, `${t("home.mmr")} `, h("strong", { style: { color: "var(--mmr)" } }, num(r.mmr))),
        h("span", {}, `${t("home.peak")} `, h("strong", {}, num(r.peakSeason, 1)))),
      xpChart(series),
      h("div", { class: "between dim", style: { fontSize: "12px", fontWeight: 600 } },
        h("span", {}, t("home.oldest")),
        h("span", { style: { display: "flex", gap: "16px" } }, h("span", { style: { color: "var(--win)" } }, `— ${t("home.legendXp")}`), h("span", { style: { color: "var(--mmr)" } }, `● ${t("home.legendMmr")}`)),
        h("span", {}, t("home.newest"))));
  };
  await draw();
  return box;
}

/** The session in progress, with the stop-loss state. Hidden when no session is running. */
function sessionCard(s, settings) {
  if (!s) return null;
  const sl = settings?.stopLoss;
  const xpRules = Object.entries(s.xp ?? {});
  const tripped = sl && ((sl.lossStreakOn && s.streak <= -sl.lossStreak) || (sl.xpDropOn && xpRules.some(([, v]) => v <= -sl.xpDrop)));
  const streak = s.streak >= 2 ? t("session.winStreak", { n: s.streak }) : s.streak <= -2 ? t("session.lossStreak", { n: -s.streak }) : "";
  return h("section", { class: ["card", "session-now", tripped ? "tripped" : null] },
    h("div", { class: "between" },
      h("div", {},
        h("div", { class: "led num" }, t("session.now", { min: s.minutes })),
        h("h2", {}, h("span", { class: "pos" }, `${s.wins} ${t("common.winShort")}`), " – ", h("span", { class: "neg" }, `${s.losses} ${t("common.lossShort")}`),
          streak ? h("span", { class: "muted session-streak" }, ` · ${streak}`) : null)),
      h("a", { class: "btn-small", href: `#/session/${s.id}` }, t("session.open"))),
    xpRules.length
      ? h("div", { class: "chip-group" }, xpRules.map(([rule, v]) =>
        h("span", { class: ["xp-chip", v >= 0 ? "pos" : "neg"] }, `${t(`rulesShort.${rule}`)} ${delta(v)}`)))
      : null,
    tripped ? h("p", { class: "stoploss-msg", role: "status" }, t("session.stopLoss")) : null);
}

export async function render(root, ctx) {
  const draw = async () => {
    const q = `group=${ctx.group}`;
    const [current, settings] = await Promise.all([
      ctx.api.get("/api/session/current").catch(() => null),
      ctx.api.get("/api/settings").catch(() => null),
    ]);
    const [overview, sch, heat, list] = await Promise.all([
      ctx.api.get("/api/overview"),
      ctx.api.get("/api/schedules").catch(() => ({ current: [], nextX: [] })),
      ctx.api.get("/api/heatmap?group=x"),
      ctx.api.get(`/api/matches?${q}&limit=8`),
    ]);
    mount(root,
      sessionCard(current, settings),
      h("div", { class: "row" }, rotationCard(sch, heat, overview), rulesCard(overview)),
      modeButtons(overview, ctx, draw),
      h("div", { class: "row" }, await xpCard(ctx), lastMatches(list.items)));
  };
  await draw();
  ctx.onNewData = draw;
  return () => (ctx.onNewData = null);
}
