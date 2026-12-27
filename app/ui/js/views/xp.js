import { h, mount } from "../dom.js";
import { drawDuo } from "./research.js";
import { recapButton } from "../recapimg.js";
import { t } from "../i18n.js";
import { fmtDateTime } from "../format.js";
import { delta, L, num, pct, RANKED, replayChip, resultPill, tintPage, xpDelta } from "./common.js";
import { seasonPicker, seasonQuery } from "./seasonpicker.js";
import { xpChart } from "./xpchart.js";
import { pageHead } from "./filterbar.js";
import { emptyState } from "./states.js";
import { ghostCard } from "./ghost.js";
import { ruleGauges, setChart, setsCard, worthCard } from "./xsets.js";
import { drawMetaTab, drawRankingTab, drawTop500Tab, pastSeasonsTable, rulesTable, tabBar } from "./matchx.js";

let rule = "zones";
/** season · top500 · meta · ranking (1.3: the page gathers everything X). */
let tab = "season";

/** Target X Power for the rule and the projection at the current pace (spec screen 11). */
function goalBlock(ctx, goals, redraw) {
  const g = goals.rules[rule];
  const input = h("input", { class: "input small num", type: "number", min: 500, max: 5000, step: 10, value: g.goal ?? "", placeholder: "2600", "aria-label": `${t("xp.goal")} · ${t(`rules.${rule}`)}`, style: { width: "96px" } });
  const msg = h("span", { class: "dim", "aria-live": "polite", style: { fontSize: "12px" } });
  const save = async (value) => {
    const v = value == null ? null : Number(value);
    if (v != null && !(v >= 500 && v <= 5000)) {
      msg.textContent = t("xp.goalBad");
      return;
    }
    const next = { ...goals.goals };
    if (v == null) delete next[rule];
    else next[rule] = v;
    await ctx.api.post("/api/goals", next);
    redraw();
  };
  input.addEventListener("change", () => save(input.value === "" ? null : input.value));
  const p = g.projection;
  let line = null;
  if (g.goal != null && p) {
    line = p.reached ? h("span", { class: "ok" }, t("xp.goalReached"))
      : p.matches != null ? h("span", {}, t("xp.goalEta", { n: p.matches, p: `+${num(p.perMatch, 1)}` }))
      : p.perMatch == null ? h("span", { class: "muted" }, t("xp.goalNoData"))
      : h("span", { class: "muted" }, t("xp.goalFalling"));
  }
  // 1.3.11: the same goal in sets: sets won it takes, sets at your current set win rate and the pace per day.
  const sp = g.goal != null ? g.sets : null;
  const setsLine = sp
    ? h("span", { class: "num goal-sets" },
      t(sp.setsWon === 1 ? "xp.goalSetsOne" : "xp.goalSetsMany", { n: sp.setsWon, g: num(sp.gain, 1) }),
      sp.winRate == null || sp.loss == null ? "" : sp.atPace != null
        ? ` · ${t("xp.goalPace", { n: sp.atPace, r: pct(sp.winRate), d: num(sp.perDay, 1), days: sp.days })}`
        : ` · ${t("xp.goalPaceNone", { r: pct(sp.winRate) })}`)
    : null;
  const ratio = g.goal && g.current ? Math.max(0, Math.min(1, g.current / g.goal)) : 0;
  return h("div", { class: "goal-row" },
    h("strong", {}, t("xp.goal")), input,
    g.goal != null ? h("button", { type: "button", class: "btn-small", onClick: () => save(null) }, t("xp.goalClear")) : h("span", { class: "dim", style: { fontSize: "12px" } }, t("xp.goalHelp")),
    g.goal != null ? h("div", { class: "goal-track", role: "img", "aria-label": `${num(g.current, 1)} / ${g.goal}` }, h("div", { class: "goal-fill", style: { width: `${ratio * 100}%` } })) : null,
    g.goal != null ? h("span", { class: "num", style: { fontWeight: 800 } }, `${num(g.current, 1)} / ${num(g.goal)}`) : null,
    // The sets line replaces the per-match one when there is enough to compute it: two paces side by side (the
    // XP curve's recent slope and your set win rate) disagreed and read as a contradiction.
    sp && !p?.reached ? setsLine : line, msg);
}

export async function render(root, ctx) {
  tintPage("x");
  let focus = null;
  const pick = (x) => {
    rule = x;
    focus = x;
    draw();
  };
  const draw = async () => {
    const tabs = tabBar(tab, (id) => {
      tab = id;
      draw();
    });
    if (tab !== "season") {
      const body = h("div", { class: "mx-body" });
      mount(root,
        pageHead(t("xp.title"), tabs),
        h("div", { class: "fbar", role: "group", "aria-label": t("common.rule"), style: { "--fc": "var(--mode-x)" } },
          h("div", { class: "fbar-modes" }, RANKED.map((x) => h("button", { type: "button", class: "fbar-chip", "aria-pressed": x === rule ? "true" : "false", onClick: () => { rule = x; draw(); } }, t(`rules.${x}`))))),
        body);
      if (tab === "top500") await drawTop500Tab(body, ctx, rule, draw);
      else if (tab === "meta") await drawMetaTab(body, ctx, rule);
      else await drawRankingTab(body, ctx, rule);
      return;
    }
    const picker = await seasonPicker(ctx, draw);
    const sq = seasonQuery(ctx);
    ctx.matchList({ query: `modes=x&rules=${rule}${sq}` });
    const [series, list, overview, goals, profile, sets, stakes, ghost] = await Promise.all([
      ctx.api.get(`/api/xp?rule=${rule}${sq}`),
      ctx.api.get(`/api/matches?modes=x&rules=${rule}&limit=100${sq}`),
      ctx.api.get("/api/overview"),
      ctx.api.get("/api/goals"),
      ctx.api.get("/api/profile").catch(() => null),
      ctx.api.get(`/api/x/sets?${sq.slice(1)}`),
      ctx.api.get("/api/x/stakes").catch(() => null),
      ctx.api.get("/api/ghost").catch(() => null),
    ]);
    const current = ctx.seasons?.find((x) => x.current)?.id === ctx.season;
    const r = overview.rules.find((x) => x.rule === rule);
    // Season recap image: X Power per rule now and the season's X record.
    const share = recapButton(async () => {
      const [sum, weapons] = await Promise.all([ctx.api.get("/api/mode-summary?group=x"), ctx.api.get("/api/weapons").catch(() => [])]);
      const ss = sum.season;
      return {
        kicker: t("share.seasonKicker"),
        title: `${t(`season.${overview.season.name.toLowerCase()}`)} ${overview.season.year}`,
        name: ctx.status?.account?.name ?? "",
        big: { left: ss.wins, right: ss.losses, caption: `${t("modes.x")} · ${ss.n ? pct(ss.rate) : "—"}` },
        lines: overview.rules.map((x) => ({ label: t(`rules.${x.rule}`), value: x.xp == null ? "—" : num(x.xp, 1), tone: null })),
        weapons: weapons.slice(0, 4).map((w) => ({ img: w.img, name: w.name })),
      };
    }, `SPLATS-saison-${overview.season.year}-${overview.season.name.toLowerCase()}.png`);
    const duoCard = h("section", { class: "card" });
    if (current) drawDuo(duoCard, ctx);
    const mine = sets.rules[rule].sets, goal = current ? goals.rules[rule]?.goal ?? null : null;
    const chart = setChart(mine, goal);
    const matchTable = () => h("div", { class: "table-wrap" },
      h("table", { class: "data num" },
        h("thead", {}, h("tr", {}, [t("xp.when"), t("xp.map"), t("xp.result"), t("xp.xp"), t("xp.delta"), t("xp.replay")].map((c) => h("th", {}, c)))),
        h("tbody", {}, list.items.map((m) => {
          const d = xpDelta(m);
          return h("tr", {},
            h("td", {}, h("a", { href: `#/match/${encodeURIComponent(m.key)}`, style: { color: "var(--text)" } }, fmtDateTime(m.playedAt, L()))),
            h("td", {}, m.stageName),
            h("td", {}, resultPill(m)),
            h("td", {}, num(m.xpAfter ?? m.xpBefore, 1)),
            h("td", {}, d == null ? "—" : h("span", { class: d >= 0 ? "pos" : "neg" }, delta(d))),
            h("td", {}, replayChip(m.replayCode, m.replay) ?? h("span", { class: "dim" }, "—")));
        }))));
    mount(root,
      pageHead(t("xp.title"), h("div", { class: "head-side" }, share.button, picker, tabs)),
      share.box,
      ruleGauges({ rule, overview, goals, sets, current, onPick: pick }),
      h("div", { class: "xs-row" },
        h("section", { class: "card" },
          h("div", { class: "between" }, h("h2", {}, chart ? t("xs.title") : t("xp.matchByMatch")), h("span", { class: "dim small-note num" }, chart ? chart.count : "")),
          chart ? chart.node
            : series.points.length ? xpChart(series, { w: 1000, hgt: 280 })
            : emptyState({ title: t("xp.noSeasonData"), text: current ? t("mx.notPlayed") : null }),
          current ? goalBlock(ctx, goals, draw) : null),
        current && stakes ? worthCard(stakes) : null),
      current ? ghostCard(ghost, rule) : null,
      mine.length || list.total ? setsCard(mine, { total: list.total, matchTable }) : null,
      current ? duoCard : null,
      profile?.rules?.length
        ? h("section", { class: "card" }, h("h2", {}, t("profile.xpTitle")), rulesTable(profile), pastSeasonsTable(profile.xSeasons))
        : null);
    if (focus) root.querySelector(`.xg-card[data-k="${focus}"]`)?.focus({ preventScroll: true });
    focus = null;
  };
  await draw();
}
