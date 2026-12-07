// Match X page (1.3): the tabs that used to live on the Profile, now for both divisions.
// Top 500: each division's cut, your gap and your place (theoretical in the division you don't play in), and the
// cut of past seasons. Meta: the week's weapons of each division and of both. Ranking: the 500 and the best
// player of each weapon.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { img, weaponIcon } from "../img.js";
import { L, num, pct, RANKED } from "./common.js";

const REGIONS = ["ATLANTIC", "PACIFIC"];
const xp = (v) => (v == null ? "—" : num(v, 1));
const rankTxt = (v) => (v == null ? "—" : num(v));
const placeTxt = (v) => t("mx.rank", { n: num(v) });

export function tabBar(tab, onPick) {
  const tabs = [["season", t("mx.tabSeason")], ["top500", t("mx.tabTop500")], ["meta", t("mx.tabMeta")], ["ranking", t("mx.tabRanking")]];
  return h("div", { class: "mx-tabs", role: "tablist", "aria-label": t("xp.title") },
    tabs.map(([id, label]) =>
      h("button", { type: "button", role: "tab", class: "mx-tab", "aria-selected": id === tab ? "true" : "false", onClick: () => onPick(id) }, label)));
}

/** X Power per rule: now, best, when, rank now and best rank (also on the Profile). */
export function rulesTable(p) {
  return h("div", { class: "table-wrap" },
    h("table", { class: "data num" },
      h("thead", {}, h("tr", {},
        h("th", {}, t("profile.rule")), h("th", {}, t("profile.xpNow")), h("th", {}, t("profile.xpMax")),
        h("th", {}, t("profile.xpMaxDate")), h("th", {}, t("profile.rankNow")), h("th", {}, t("profile.rankMaxCol")))),
      h("tbody", {}, p.rules.map((r) =>
        h("tr", {},
          h("td", {}, t(`rules.${r.rule}`)),
          h("td", { class: "xp" }, r.xpNow != null ? xp(r.xpNow)
            : [h("span", {}, "—"), r.xpLastSeason != null ? h("span", { class: "muted small-note" }, ` · ${t("mx.lastSeasonShort", { xp: xp(r.xpLastSeason) })}`) : null]),
          h("td", {}, xp(r.xpMax)),
          h("td", { class: "muted" }, r.xpMaxDate ? new Date(r.xpMaxDate).toLocaleDateString(L()) : "—"),
          h("td", {}, rankTxt(r.rankNow)),
          h("td", {}, r.rankMax == null ? "—" : [num(r.rankMax), r.xpMaxSeason ? h("span", { class: "muted small-note" }, ` · ${r.xpMaxSeason}`) : null]))))));
}

/** Your rank and X Power of past seasons, per rule. */
export function pastSeasonsTable(seasons) {
  if (!seasons?.length) return null;
  return h("details", { class: "x-seasons" },
    h("summary", {}, t("profile.pastSeasons", { n: seasons.length })),
    h("div", { class: "table-wrap" },
      h("table", { class: "data num" },
        h("thead", {}, h("tr", {}, h("th", {}, t("season.label")), RANKED.map((rule) => h("th", {}, t(`rulesShort.${rule}`))))),
        h("tbody", {}, seasons.map((s) =>
          h("tr", {}, h("td", {}, s.season), RANKED.map((rule) => {
            const v = s.rules[rule];
            return h("td", {}, v ? [rankTxt(v.rank), v.power != null ? h("span", { class: "muted small-note" }, ` · ${xp(v.power)}`) : null] : "—");
          })))))));
}

/** Two lines over the season's days: the 500th player's power and yours. */
function spark(history, mine) {
  const pts = [...history, ...mine];
  if (history.length < 2) return null;
  const W = 520, H = 110, P = 6;
  const days = [...new Set(pts.map((p) => p.date))].sort();
  const lo = Math.min(...pts.map((p) => p.power)), hi = Math.max(...pts.map((p) => p.power));
  const x = (d) => P + (days.indexOf(d) / Math.max(1, days.length - 1)) * (W - 2 * P);
  const y = (v) => H - P - ((v - lo) / Math.max(1, hi - lo)) * (H - 2 * P);
  const line = (list, cls) => list.length > 1
    ? h("polyline", { class: cls, fill: "none", points: list.map((p) => `${x(p.date)},${y(p.power)}`).join(" ") })
    : null;
  return h("svg", { class: "top500-spark", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": t("top500.chart") },
    line(history, "line-500"), line(mine, "line-me"));
}

const divisionName = (region) => t(`profile.division.${region}`);
const logoOf = (src, region) => img(src, "", h("span", { class: "division-fallback" }, region === "ATLANTIC" ? "T" : "K"), "division-logo");

function placeLine(g) {
  if (g.mine_division && g.rankNow != null) return [t("mx.placeSplatnet"), placeTxt(g.rankNow)];
  const label = g.mine_division ? t("mx.placeEst") : t("mx.placeTheo");
  if (!g.place) return [label, "—"];
  if (g.place.rank != null) return [label, `≈ ${placeTxt(g.place.rank)}`];
  return [label, t("mx.placeOut")];
}

function divisionCard(g, region, ctx, redraw) {
  if (!g) {
    return h("section", { class: "card mx-division" },
      h("div", { class: "mx-division-head" }, logoOf(null, region), h("strong", {}, divisionName(region))),
      h("p", { class: "muted" }, t("top500.unavailable")));
  }
  const [placeLabel, placeValue] = placeLine(g);
  const stat = (label, value, cls) => h("div", { class: "stat" }, h("span", { class: "stat-label" }, label), h("span", { class: ["stat-value", "num", cls] }, value));
  return h("section", { class: ["card", "mx-division", g.mine_division ? "mine" : null] },
    h("div", { class: "mx-division-head" },
      logoOf(g.logo, region),
      h("strong", {}, divisionName(region)),
      g.mine_division
        ? h("span", { class: "mx-tag" }, t("mx.myDivision"))
        : h("button", {
          type: "button", class: "btn-small",
          onClick: async () => {
            await ctx.api.post("/api/settings", { xRegion: region });
            redraw();
          },
        }, t("mx.setMine"))),
    h("div", { class: "stat-grid mx-stats" },
      stat(t("top500.cut"), xp(g.power500)),
      stat(t("top500.you"), xp(g.mine)),
      stat(t("top500.gap"), g.gap == null ? "—" : g.gap <= 0 ? t("top500.in") : xp(g.gap), g.gap != null && g.gap <= 0 ? "pos" : null),
      stat(placeLabel, placeValue)),
    spark(g.history, g.mineHistory),
    g.mine == null ? h("p", { class: "muted small-note" }, t("mx.notPlayed")) : null,
    g.mine_division ? null : h("p", { class: "muted small-note" }, t("mx.theoHelp")));
}

export async function drawTop500Tab(el, ctx, rule, redraw) {
  mount(el, h("p", { class: "muted" }, t("common.loading")));
  const [divs, past] = await Promise.all([
    Promise.all(REGIONS.map((r) => ctx.api.get(`/api/top500?rule=${rule}&region=${r}&place=1`).catch(() => null))),
    Promise.all(REGIONS.map((r) => ctx.api.get(`/api/top500/past?rule=${rule}&region=${r}`).catch(() => null))),
  ]);
  // Your division first.
  const order = divs[1]?.mine_division ? [1, 0] : [0, 1];
  const seasons = [];
  for (const p of past) for (const s of p?.seasons ?? []) if (!seasons.some((x) => x.name === s.name)) seasons.push(s);
  const cut = (pi, name) => past[pi]?.seasons.find((s) => s.name === name)?.power500 ?? null;
  const pending = past.reduce((a, p) => a + (p?.pending ?? 0), 0);
  mount(el,
    h("p", { class: "muted set-help" }, t("mx.top500Help")),
    h("div", { class: "mx-divisions" }, order.map((i) => divisionCard(divs[i], REGIONS[i], ctx, redraw))),
    h("p", { class: "muted small-note" }, h("span", { class: "legend-500" }, "■ "), t("top500.legend500"), "  ", h("span", { class: "legend-me" }, "■ "), t("top500.legendMe"),
      ` · ${t("top500.daily")}`),
    h("section", { class: "card" },
      h("h2", {}, t("mx.pastTitle")),
      seasons.length
        ? h("div", { class: "table-wrap" },
          h("table", { class: "data num" },
            h("thead", {}, h("tr", {}, h("th", {}, t("season.label")), order.map((i) => h("th", {}, divisionName(REGIONS[i]))))),
            h("tbody", {}, seasons.map((s) => h("tr", {}, h("td", {}, s.name), order.map((i) => h("td", {}, xp(cut(i, s.name)))))))))
        : h("p", { class: "muted" }, pending ? "" : t("mx.pastNone")),
      pending ? h("p", { class: "muted small-note" }, t("mx.pastPending", { n: pending })) : null));
  if (pending) setTimeout(() => el.isConnected && drawTop500Tab(el, ctx, rule, redraw), 8000);
}

export async function drawMetaTab(el, ctx, rule) {
  mount(el, h("p", { class: "muted" }, t("common.loading")));
  const [both, a, p] = await Promise.all(["both", ...REGIONS].map((r) => ctx.api.get(`/api/top500/meta?rule=${rule}&region=${r}`).catch(() => null)));
  if (!both) return mount(el, h("section", { class: "card" }, h("p", { class: "muted" }, t("top500.unavailable"))));
  const shareIn = (m, id) => m?.weapons.find((w) => w.weaponId === id)?.share ?? null;
  const delta = (w) => {
    if (w.prevShare == null) return h("span", { class: "dim" }, "—");
    const d = (w.share - w.prevShare) * 100;
    if (Math.abs(d) < 0.5) return h("span", { class: "dim num" }, "=");
    return h("span", { class: ["num", d > 0 ? "pos" : "neg"] }, `${d > 0 ? "+" : "−"}${num(Math.abs(d), 1)}`);
  };
  const cell = (v) => h("td", {}, v == null ? h("span", { class: "dim" }, "—") : pct(v));
  mount(el,
    h("section", { class: "card" },
      h("div", { class: "between" },
        h("h2", {}, t("mx.metaTitle")),
        h("span", { class: "muted small-note" }, both.previous
          ? (both.previous.sameSeason
            ? t("top500.vsDate", { d: new Date(both.previous.at).toLocaleDateString(L(), { day: "numeric", month: "long" }) })
            : t("top500.vsSeason", { s: both.previous.seasonName }))
          : t("top500.noCompare"))),
      h("p", { class: "muted small-note" }, t("mx.metaHelp")),
      h("div", { class: "table-wrap" },
        h("table", { class: "data num mx-meta" },
          h("thead", {}, h("tr", {},
            h("th", {}, t("common.weapon")),
            h("th", {}, t("mx.metaBoth")),
            h("th", {}, divisionName("ATLANTIC")),
            h("th", {}, divisionName("PACIFIC")),
            h("th", { title: t("top500.pts") }, t("mx.weekDelta")))),
          h("tbody", {}, both.weapons.slice(0, 25).map((w) =>
            h("tr", {},
              h("td", {}, h("span", { class: "weapon-chip" }, weaponIcon(w.weaponImg, w.weaponName, 26), w.weaponName)),
              h("td", {}, h("span", { class: "mx-share" },
                h("span", { class: "meta-bar" }, h("span", { style: { width: `${Math.min(100, w.share * 100 * 4)}%` } })),
                h("strong", {}, pct(w.share)))),
              cell(shareIn(a, w.weaponId)),
              cell(shareIn(p, w.weaponId)),
              h("td", {}, delta(w)))))))));
}

let rankRegion = null;
let rankPage = 1;
let topsFilter = "";

export async function drawRankingTab(el, ctx, rule) {
  mount(el, h("p", { class: "muted" }, t("common.loading")));
  const first = rankRegion == null;
  const d = await ctx.api.get(`/api/xranking?rule=${rule}&page=${rankPage}${rankRegion ? `&region=${rankRegion}` : ""}`).catch(() => null);
  if (first && d) rankRegion = d.mine;
  const region = rankRegion ?? d?.division ?? "ATLANTIC";
  const tops = await ctx.api.get(`/api/top500/weapons?rule=${rule}&region=${region}`).catch(() => null);
  const again = () => drawRankingTab(el, ctx, rule);
  const r = d?.ranking;
  const divBtn = (reg) =>
    h("button", { type: "button", class: "division", "aria-pressed": reg === region ? "true" : "false", onClick: () => { rankRegion = reg; rankPage = 1; again(); } },
      logoOf(d?.logos?.[reg], reg), h("span", {}, divisionName(reg)), reg === d?.mine ? h("span", { class: "mx-tag" }, t("mx.myDivision")) : null);
  const topsBody = h("tbody");
  const drawTops = () => {
    const q = topsFilter.trim().toLowerCase();
    const rows = (tops?.entries ?? []).filter((e) => !q || (e.weaponName ?? "").toLowerCase().includes(q));
    mount(topsBody, rows.map((e) =>
      h("tr", {},
        h("td", {}, h("span", { class: "weapon-chip" }, weaponIcon(e.weaponImg, e.weaponName, 24), e.weaponName ?? "—")),
        h("td", {}, h("span", { class: "xrank-name" }, e.name, e.nameId ? h("span", { class: "muted" }, ` #${e.nameId}`) : null)),
        h("td", {}, placeTxt(e.rank)),
        h("td", {}, xp(e.power)))));
  };
  const filter = h("input", { class: "input small mx-filter", type: "search", placeholder: t("mx.filterWeapon"), "aria-label": t("mx.filterWeapon"), value: topsFilter });
  filter.addEventListener("input", () => {
    topsFilter = filter.value;
    drawTops();
  });
  drawTops();
  mount(el,
    h("div", { class: "division-pick", role: "group", "aria-label": t("profile.divisionLabel") }, REGIONS.map(divBtn)),
    h("section", { class: "card" },
      r
        ? [
          h("div", { class: "between" },
            h("h2", {}, t("profile.topTitle", { from: (r.page - 1) * 100 + 1, to: r.page * 100, season: r.name })),
            h("span", { class: "muted small-note" }, r.updated ? t("profile.updated", { when: new Date(r.updated).toLocaleString(L(), { dateStyle: "short", timeStyle: "short" }) }) : "")),
          h("div", { class: "table-wrap xrank-wrap" },
            h("table", { class: "data num xrank" },
              h("thead", {}, h("tr", {}, h("th", {}, "#"), h("th", {}, t("profile.player")), h("th", {}, t("common.weapon")), h("th", {}, "X Power"))),
              h("tbody", {}, r.entries.map((e) =>
                h("tr", {},
                  h("td", {}, num(e.rank)),
                  h("td", {}, h("span", { class: "xrank-name" }, e.name, e.nameId ? h("span", { class: "muted" }, ` #${e.nameId}`) : null),
                    e.byname ? h("span", { class: "muted small-note xrank-title" }, e.byname) : null),
                  h("td", {}, e.weaponName ? h("span", { class: "weapon-chip" }, weaponIcon(e.weaponImg, e.weaponName, 24), e.weaponName) : "—"),
                  h("td", {}, xp(e.power))))))),
          h("div", { class: "between" },
            h("button", { type: "button", class: "btn-small", disabled: r.page <= 1, onClick: () => { rankPage--; again(); } }, t("profile.prev100")),
            h("button", { type: "button", class: "btn-small", disabled: r.page >= 5, onClick: () => { rankPage++; again(); } }, t("profile.next100"))),
        ]
        : h("div", { class: "notice" }, h("p", {}, t("profile.rankingUnavailable")), h("button", { type: "button", class: "btn-small", onClick: again }, t("common.retry")))),
    h("section", { class: "card" },
      h("div", { class: "between" }, h("h2", {}, t("mx.weaponTopsTitle")), filter),
      h("p", { class: "muted small-note" }, t("mx.weaponTopsHelp")),
      tops?.entries?.length
        ? h("div", { class: "table-wrap xrank-wrap" },
          h("table", { class: "data num xrank" },
            h("thead", {}, h("tr", {}, h("th", {}, t("common.weapon")), h("th", {}, t("profile.player")), h("th", {}, "#"), h("th", {}, "X Power"))),
            topsBody))
        : h("p", { class: "muted" }, t("top500.unavailable"))));
}
