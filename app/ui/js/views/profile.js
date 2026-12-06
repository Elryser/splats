import { h, mount } from "../dom.js";
import { drawTop500 } from "./top500.js";
import { drawBestNine } from "./research.js";
import { t } from "../i18n.js";
import { chips, L, modal, num, pct, RANKED } from "./common.js";
import { nameplate } from "./nameplate.js";
import { img, initials, weaponIcon } from "../img.js";

const dateOf = (iso, opts = { day: "numeric", month: "short", year: "numeric" }) => (iso ? new Date(iso).toLocaleDateString(L(), opts) : null);
const xp = (v) => (v == null ? "—" : num(v, 1));
const rankTxt = (v) => (v == null ? "—" : num(v));

/** Freshness: ★ to ★★★★★, then ★6…★10 like the game. */
export function stars(level) {
  if (!level) return h("span", { class: "stars muted" }, "—");
  return h("span", { class: "stars", title: t("profile.starsTitle", { n: level }) }, level > 5 ? `★${level}` : "★".repeat(level));
}

/** A plain trophy cup (not the game's art), tinted gold, silver or bronze. */
function cup(kind) {
  return h("svg", { class: `cup cup-${kind}`, viewBox: "0 0 24 24", width: 34, height: 34, "aria-hidden": "true" },
    h("path", { d: "M7 3h10v2h3v3a4 4 0 0 1-4 4h-.3A5 5 0 0 1 13 14.9V18h3v3H8v-3h3v-3.1A5 5 0 0 1 8.3 12H8a4 4 0 0 1-4-4V5h3zm0 4H6v1a2 2 0 0 0 1 1.7zm10 0v2.7A2 2 0 0 0 18 8V7z" }));
}

function trophyBlock(title, tr) {
  return h("div", { class: "trophy-block" },
    h("h3", {}, title),
    tr
      ? [
        h("div", { class: "trophy-row" }, ["gold", "silver", "bronze"].map((k) =>
          h("div", { class: "trophy", "aria-label": `${t(`profile.${k}`)} : ${tr[k]}` }, cup(k), h("strong", { class: "num" }, `×${num(tr[k])}`)))),
        h("p", { class: "muted num" }, t("profile.attend", { n: num(tr.attend) })),
      ]
      : h("p", { class: "muted" }, "—"));
}

export async function render(root, ctx) {
  const p = await ctx.api.get("/api/profile");
  const stat = (label, value, cls) => h("div", { class: `stat ${cls ?? ""}` }, h("span", { class: "stat-label" }, label), h("span", { class: "stat-value num" }, value ?? "—"));
  const xCard = h("section", { class: "card" });
  top500El = h("section", { class: "card" });
  const recordsEl = h("section", { class: "card" });
  const weaponsCard = h("section", { class: "card" });
  const nineCard = h("section", { class: "card" });
  mount(root,
    h("h1", { class: "page-title" }, t("profile.title")),
    h("section", { class: "card profile-head" },
      h("div", { class: "profile-id" },
        h("span", { class: "avatar avatar-lg", "aria-hidden": "true" }, img(p.icon, "", initials(p.name))),
        nameplate(p, { size: "lg" })),
      h("div", { class: "stat-grid" },
        stat(t("profile.level"), p.level, "level-stat"),
        stat(t("profile.rank"), p.udemae),
        stat(t("profile.rankMax"), p.udemaeMax),
        stat(t("profile.wins"), p.wins == null ? null : num(p.wins)),
        stat(t("profile.badges"), p.badges.count ? num(p.badges.count) : null),
        stat(t("profile.tracked"), num(p.tracked.matches)),
        stat(t("profile.trackedWr"), p.tracked.wr.n ? pct(p.tracked.wr.rate) : null),
        stat(t("profile.paint"), p.paint == null ? null : num(p.paint)),
        stat(t("profile.since"), dateOf(p.since, { year: "numeric", month: "long" })))),
    h("div", { class: "row" },
      h("section", { class: "card grow" },
        h("h2", {}, t("profile.xpTitle")),
        h("div", { class: "table-wrap" },
          h("table", { class: "data num" },
            h("thead", {}, h("tr", {},
              h("th", {}, t("profile.rule")), h("th", {}, t("profile.xpNow")), h("th", {}, t("profile.xpMax")),
              h("th", {}, t("profile.xpMaxDate")), h("th", {}, t("profile.rankNow")), h("th", {}, t("profile.rankMaxCol")))),
            h("tbody", {}, p.rules.map((r) =>
              h("tr", {},
                h("td", {}, t(`rules.${r.rule}`)),
                h("td", { class: "xp" }, xp(r.xpNow)),
                h("td", {}, xp(r.xpMax)),
                h("td", { class: "muted" }, dateOf(r.xpMaxDate) ?? "—"),
                h("td", {}, rankTxt(r.rankNow)),
                h("td", {}, r.rankMax == null ? "—" : [num(r.rankMax), r.xpMaxSeason ? h("span", { class: "muted small-note" }, ` · ${r.xpMaxSeason}`) : null])))))),
        p.wins == null ? h("p", { class: "muted" }, t("profile.waitingSync")) : null),
      h("section", { class: "card side" },
        h("h2", {}, t("profile.weaponsTitle")),
        p.weapons.length
          ? h("ul", { class: "weapon-list" }, p.weapons.map((w) =>
            h("li", {}, weaponIcon(w.img, w.name, 36), h("span", { class: "grow-text" }, w.name),
              h("span", { class: "num muted" }, t("common.matches", { n: w.matches })),
              h("span", { class: "num" }, w.wr.n ? pct(w.wr.rate) : "—"))))
          : h("p", { class: "muted" }, t("profile.noWeapons")),
        p.frequentWeapons.length
          ? h("div", {}, h("p", { class: "muted", style: { margin: "4px 0 8px" } }, t("profile.frequent")),
            h("div", { class: "chip-group" }, p.frequentWeapons.map((w) => h("span", { class: "weapon-chip" }, weaponIcon(w.img, w.name, 24), w.name))))
          : null)),
    h("div", { class: "row" },
      h("section", { class: "card grow" },
        h("h2", {}, t("profile.trophiesTitle")),
        h("div", { class: "trophy-grid" },
          trophyBlock(t("profile.trophiesOpen"), p.trophies?.open),
          trophyBlock(t("profile.trophiesChallenge"), p.trophies?.challenge)),
        h("p", { class: "muted small-note" }, t("profile.trophiesHelp"))),
      h("section", { class: "card side" },
        h("h2", {}, t("profile.weaponPowerTitle")),
        h("div", { class: "stat-grid" },
          stat(t("profile.weaponPowerMeasured"), p.weaponPower?.measured == null ? null : num(p.weaponPower.measured)),
          stat(t("profile.weaponPowerMax"), p.weaponPower?.max == null ? null : num(p.weaponPower.max, 1))),
        h("p", { class: "muted small-note" }, t("profile.weaponPowerHelp")))),
    nineCard,
    xCard,
    top500El,
    recordsEl,
    weaponsCard,
    badgesCard(p));
  drawXCard(xCard, ctx, p);
  drawRecords(recordsEl, ctx);
  drawWeapons(weaponsCard, ctx);
  drawBestNine(nineCard, ctx);
}

// ---------- Records ----------

async function drawRecords(card, ctx) {
  const list = await ctx.api.get("/api/records").catch(() => []);
  const label = (r) => r.id.startsWith("xp:") ? t("records.xp", { rule: t(`rules.${r.id.slice(3)}`) }) : t(`records.${r.id}`);
  const value = (r) => r.id.startsWith("xp:") || r.id === "seriesPower" ? num(r.value, 1) : num(r.value);
  mount(card,
    h("h2", {}, t("records.title")),
    h("p", { class: "muted set-help" }, t("records.help")),
    list.length
      ? h("ul", { class: "rank-list records" }, list.map((r) => h("li", {},
        h("span", { class: "grow-text" }, label(r),
          h("span", { class: "dim", style: { display: "block", fontSize: "12px" } },
            [new Date(r.at).toLocaleDateString(L(), { day: "numeric", month: "short", year: "numeric" }), r.weaponName].filter(Boolean).join(" · "))),
        r.key
          ? h("a", { class: "num record-val", href: `#/match/${encodeURIComponent(r.key)}` }, value(r))
          : h("strong", { class: "num record-val" }, value(r)))))
      : h("p", { class: "muted" }, t("records.none")));
}

// ---------- X Ranking ----------

let xRule = "zones";
let xPage = 1;
let top500El = null;

async function drawXCard(card, ctx, p) {
  if (top500El) drawTop500(top500El, ctx, xRule);
  const loading = h("p", { class: "muted" }, t("common.loading"));
  mount(card, h("h2", {}, t("profile.xRankTitle")), loading);
  let d;
  try {
    d = await ctx.api.get(`/api/xranking?rule=${xRule}&page=${xPage}`);
  } catch {
    d = null;
  }
  const pick = async (region) => {
    await ctx.api.post("/api/settings", { xRegion: region });
    xPage = 1;
    drawXCard(card, ctx, p);
  };
  const division = d?.division ?? "ATLANTIC";
  const divBtn = (region) =>
    h("button", { type: "button", class: "division", "aria-pressed": region === division ? "true" : "false", onClick: () => pick(region) },
      img(d?.logos?.[region], "", h("span", { class: "division-fallback" }, "T"), "division-logo"),
      h("span", {}, t(`profile.division.${region}`)));
  const me = d?.me;
  const r = d?.ranking;
  const seasons = p.xSeasons ?? [];
  mount(card,
    h("div", { class: "between" },
      h("h2", {}, t("profile.xRankTitle")),
      h("div", { class: "division-pick", role: "group", "aria-label": t("profile.divisionLabel") }, divBtn("ATLANTIC"), divBtn("PACIFIC"))),
    chips(RANKED.map((rule) => ({ id: rule, label: t(`rules.${rule}`) })), xRule, (rule) => {
      xRule = rule;
      xPage = 1;
      drawXCard(card, ctx, p);
    }, t("profile.rule")),
    me
      ? h("div", { class: "x-me" },
        h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("profile.rankNow")), h("span", { class: "stat-value num" }, rankTxt(me.rankNow))),
        h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("profile.rankMaxCol")),
          h("span", { class: "stat-value num" }, rankTxt(me.rankMax)), me.rankMaxSeason ? h("span", { class: "muted small-note" }, me.rankMaxSeason) : null),
        h("div", { class: "stat" }, h("span", { class: "stat-label" }, t("profile.xpNow")), h("span", { class: "stat-value num" }, xp(me.powerNow ?? p.rules.find((x) => x.rule === xRule)?.xpNow))))
      : null,
    h("p", { class: "muted small-note" }, t("profile.rankHelp")),
    r
      ? [
        h("div", { class: "between" },
          h("strong", {}, t("profile.topTitle", { from: (r.page - 1) * 100 + 1, to: r.page * 100, season: r.name })),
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
          h("button", { type: "button", class: "btn-small", disabled: r.page <= 1, onClick: () => { xPage--; drawXCard(card, ctx, p); } }, t("profile.prev100")),
          h("button", { type: "button", class: "btn-small", disabled: r.page >= 5, onClick: () => { xPage++; drawXCard(card, ctx, p); } }, t("profile.next100"))),
      ]
      : h("div", { class: "notice" }, h("p", {}, t("profile.rankingUnavailable")),
        h("button", { type: "button", class: "btn-small", onClick: () => drawXCard(card, ctx, p) }, t("common.retry"))),
    seasons.length
      ? h("details", { class: "x-seasons" },
        h("summary", {}, t("profile.pastSeasons", { n: seasons.length })),
        h("div", { class: "table-wrap" },
          h("table", { class: "data num" },
            h("thead", {}, h("tr", {}, h("th", {}, t("season.label")), RANKED.map((rule) => h("th", {}, t(`rulesShort.${rule}`))))),
            h("tbody", {}, seasons.map((s) =>
              h("tr", {}, h("td", {}, s.season), RANKED.map((rule) => {
                const v = s.rules[rule];
                return h("td", {}, v ? [rankTxt(v.rank), v.power != null ? h("span", { class: "muted small-note" }, ` · ${xp(v.power)}`) : null] : "—");
              })))))))
      : null);
}

// ---------- Weapons ----------

let wCat = "all";
let wSort = "paint";
const SORTS = {
  paint: (a, b) => b.paint - a.paint,
  win: (a, b) => b.win - a.win,
  level: (a, b) => b.level - a.level || b.paint - a.paint,
  powerMax: (a, b) => (b.powerMax ?? -1) - (a.powerMax ?? -1),
  powerNow: (a, b) => (b.powerNow ?? -1) - (a.powerNow ?? -1),
  tracked: (a, b) => b.tracked.matches - a.tracked.matches,
  trackedWr: (a, b) => (b.tracked.wr.n ? b.tracked.wr.rate : -1) - (a.tracked.wr.n ? a.tracked.wr.rate : -1),
  lastUsed: (a, b) => String(b.lastUsed ?? "").localeCompare(String(a.lastUsed ?? "")),
};

async function drawWeapons(card, ctx) {
  const d = await ctx.api.get("/api/weapon-records");
  const draw = () => {
    const rows = d.records.filter((w) => wCat === "all" || String(w.categoryId) === wCat).sort(SORTS[wSort]);
    const th = (key, label) =>
      h("th", { "aria-sort": wSort === key ? "descending" : null },
        h("button", { type: "button", class: "th-sort", onClick: () => { wSort = key; draw(); } }, label, wSort === key ? " ▾" : ""));
    mount(card,
      h("div", { class: "between" },
        h("h2", {}, t("profile.allWeaponsTitle")),
        d.at ? h("span", { class: "muted small-note" }, t("profile.updated", { when: new Date(d.at).toLocaleString(L(), { dateStyle: "short", timeStyle: "short" }) })) : null),
      d.categories.length
        ? chips([{ id: "all", label: t("common.all") }, ...d.categories.map((c) => ({ id: String(c.id), label: c.name }))], wCat, (c) => { wCat = c; draw(); }, t("profile.category"))
        : null,
      d.records.length
        ? h("div", { class: "table-wrap" },
          h("table", { class: "data num weapons-table" },
            h("thead", {}, h("tr", {},
              h("th", {}, t("common.weapon")),
              th("level", t("profile.stars")),
              th("powerNow", t("profile.powerNow")),
              th("powerMax", t("profile.powerMax")),
              th("win", t("profile.winsCol")),
              th("paint", t("profile.paintCol")),
              th("tracked", t("profile.trackedCol")),
              th("trackedWr", t("profile.trackedWrCol")),
              th("lastUsed", t("profile.lastUsed")))),
            h("tbody", {}, rows.map((w) =>
              h("tr", { class: "clickable", tabindex: "0", onClick: () => weaponModal(ctx, w.id), onKeydown: (e) => { if (e.key === "Enter") weaponModal(ctx, w.id); } },
                h("td", {}, h("span", { class: "weapon-chip" }, weaponIcon(w.img, w.name, 30), w.name)),
                h("td", {}, stars(w.level)),
                h("td", w.powerFrom === "matches" ? { title: t("profile.powerSeen") } : {}, xp(w.powerNow), w.powerFrom === "matches" ? "*" : ""),
                h("td", w.powerFrom === "matches" ? { title: t("profile.powerSeen") } : {}, xp(w.powerMax), w.powerFrom === "matches" ? "*" : ""),
                h("td", {}, w.fromSplatnet ? num(w.win) : "—"),
                h("td", {}, w.fromSplatnet ? num(w.paint) : "—"),
                h("td", {}, num(w.tracked.matches)),
                h("td", {}, w.tracked.wr.n ? pct(w.tracked.wr.rate) : "—"),
                h("td", { class: "muted" }, dateOf(w.lastUsed) ?? "—"))))))
        : h("p", { class: "muted" }, t("profile.noWeaponRecords")),
      h("p", { class: "muted small-note" }, t("profile.weaponsHelp")),
      d.records.some((w) => w.powerFrom === "matches") ? h("p", { class: "muted small-note" }, "* ", t("profile.powerSeen")) : null);
  };
  draw();
}

async function weaponModal(ctx, id) {
  const d = await ctx.api.get(`/api/weapon-records/${encodeURIComponent(id)}`);
  const r = d.record;
  const line = (label, value) => h("div", { class: "kv" }, h("span", { class: "muted" }, label), h("strong", { class: "num" }, value ?? "—"));
  const wrTxt = (wr) => (wr.n ? `${pct(wr.rate)} · ${t("common.wins", { w: wr.wins, l: wr.losses })}` : "—");
  const tr = d.tracked;
  const stageList = (title, xs) =>
    xs.length
      ? h("div", {}, h("h4", {}, title), h("ul", { class: "weapon-list" }, xs.map((s) =>
        h("li", {}, img(s.img, "", "", "stage-thumb"), h("span", { class: "grow-text" }, s.name), h("span", { class: "num" }, wrTxt(s.wr))))))
      : null;
  modal(
    h("div", { class: "weapon-detail" },
      h("div", { class: "weapon-detail-head" },
        weaponIcon(d.img, d.name, 88),
        h("div", {},
          h("h2", {}, d.name),
          r ? stars(r.level) : null,
          r
            ? h("div", { class: "chip-group" },
              r.subName ? h("span", { class: "weapon-chip" }, img(r.subImg, "", "", "kit-icon"), r.subName) : null,
              r.specialName ? h("span", { class: "weapon-chip" }, img(r.specialImg, "", "", "kit-icon"), r.specialName) : null)
            : null)),
      h("div", { class: "grid-2" },
        h("section", {},
          h("h3", {}, t("profile.fromSplatnet")),
          r
            ? [
              line(t("profile.winsCol"), num(r.win)),
              line(t("profile.vibes"), r.vibes == null ? null : num(r.vibes, 1)),
              line(t("profile.paintCol"), `${num(r.paint)} p.`),
              line(t("profile.powerNow"), xp(r.powerNow)),
              line(t("profile.powerMax"), xp(r.powerMax)),
              line(t("profile.expToLevelUp"), r.level >= 10 || r.expToLevelUp == null ? "—" : num(r.expToLevelUp)),
              line(t("profile.lastUsed"), dateOf(r.lastUsed)),
            ]
            : h("p", { class: "muted" }, t("profile.noWeaponRecords"))),
        h("section", {},
          h("h3", {}, t("profile.fromSplats")),
          line(t("profile.trackedCol"), num(tr.matches)),
          d.seen ? [line(`${t("profile.powerNow")} *`, xp(d.seen.now)), line(`${t("profile.powerMax")} *`, xp(d.seen.max))] : null,
          line(t("profile.trackedWrCol"), wrTxt(tr.wr)),
          tr.perf.perMin
            ? [
              line(t("profile.perMin.kills"), num(tr.perf.perMin.kills, 2)),
              line(t("profile.perMin.assists"), num(tr.perf.perMin.assists, 2)),
              line(t("profile.perMin.deaths"), num(tr.perf.perMin.deaths, 2)),
              line(t("profile.perMin.specials"), num(tr.perf.perMin.specials, 2)),
              line(t("profile.perMin.paint"), num(tr.perf.perMin.paint, 0)),
            ]
            : null,
          tr.byRule.length
            ? h("div", {}, h("h4", {}, t("profile.byRule")), tr.byRule.map((x) => line(t(`rules.${x.rule}`), wrTxt(x.wr))))
            : null,
          tr.byMode.length
            ? h("div", {}, h("h4", {}, t("profile.byMode")), tr.byMode.map((x) => line(t(`modes.${x.mode}`), wrTxt(x.wr))))
            : null)),
      h("div", { class: "grid-2" },
        stageList(t("profile.bestStages"), tr.best),
        stageList(t("profile.worstStages"), tr.worst)),
      tr.best.length ? h("p", { class: "muted small-note" }, t("profile.stagesHelp", { n: tr.minStageMatches })) : null,
      benchTable(d)),
  );
}

/** You against the other players of your lobbies with the same weapon (or its class), per minute. */
function benchTable(d) {
  const b = d.benchmark;
  if (!b || !b.others.n) return null;
  const stats = [["ka", 2, true], ["deaths", 2, false], ["specials", 2, true], ["paint", 0, true]];
  const gap = (me, them, higherIsBetter) => {
    if (me == null || them == null || !them) return h("td", {}, "—");
    const r = me / them - 1;
    const good = higherIsBetter ? r >= 0 : r <= 0;
    const p = Math.round(Math.abs(r) * 100);
    return h("td", { class: Math.abs(r) < 0.03 ? "" : good ? "pos" : "neg" }, p === 0 ? "0 %" : `${r > 0 ? "+" : "−"}${p} %`);
  };
  return h("section", { class: "bench" },
    h("h3", {}, b.basis === "weapon" ? t("bench.title", { weapon: d.name }) : t("bench.titleClass", { weapon: d.name })),
    h("table", { class: "data num" },
      h("thead", {}, h("tr", {}, h("th", {}, t("bench.perMin")), h("th", {}, t("bench.me")), h("th", {}, t("bench.them")), h("th", {}, t("bench.gap")))),
      h("tbody", {}, stats.map(([k, digits, up]) =>
        h("tr", {}, h("td", {}, t(`bench.${k}`)), h("td", {}, b.me[k] == null ? "—" : num(b.me[k], digits)),
          h("td", {}, b.others[k] == null ? "—" : num(b.others[k], digits)), gap(b.me[k], b.others[k], up))))),
    h("p", { class: "muted small-note" }, t("bench.note", { me: b.me.n, them: b.others.n })));
}

// ---------- Badges ----------

function badgesCard(p) {
  const card = h("section", { class: "card" });
  let all = false;
  const draw = () => {
    const items = all ? p.badges.items : p.badges.items.slice(0, 36);
    mount(card,
      h("div", { class: "between" },
        h("h2", {}, t("profile.badgesTitle", { n: num(p.badges.count) })),
        p.badges.count > 36
          ? h("button", { type: "button", class: "btn-small", onClick: () => { all = !all; draw(); } }, all ? t("profile.showLess") : t("profile.showAll", { n: num(p.badges.count) }))
          : null),
      p.badges.count
        ? h("div", { class: "badge-grid" }, items.map((b) => h("span", { class: "badge-cell", title: b.desc ?? "" }, img(b.img, b.desc ?? "", "", "badge-img"))))
        : h("p", { class: "muted" }, t("profile.noBadges")));
  };
  draw();
  return card;
}
