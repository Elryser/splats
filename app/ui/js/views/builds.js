// Builds tab of the Analysis (1.3.20, ex-Lab; reworked in 1.3.24): what your gear changes in your game, measured on
// your matches. The tab keeps its own state and redraws itself: a click never reloads the whole page.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { chips, L, num, pct } from "./common.js";
import { img, initials, weaponIcon } from "../img.js";
import { noMatch } from "./states.js";
import { matchWeapons } from "./weaponpicker.js";
import { BAND_COLORS, BAND_GREY, bandColors, bandPeriod, bandSegments, runXp } from "../buildband.js";

const el = (tag, attrs, ...kids) => {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs ?? {})) if (v != null) e.setAttribute(k, String(v));
  for (const k of kids.flat(Infinity)) if (k != null) e.append(k);
  return e;
};

/**
 * The tab's state. a / b: undefined until you pick (the server pre-fills them), null once you cleared one, else an id.
 * period, focus and open are drawn in the page only; the rest asks the server.
 */
const st = { view: "builds", a: undefined, b: undefined, period: "season", rule: null, focus: null, open: new Set() };
const STAT_KEYS = ["specials", "deaths", "paint"];
const MIN_WR = 10, SURE_N = 30;
const HELP_KEY = "splats.buildsHelp";

const day = (iso) => new Date(iso).toLocaleDateString(L(), { day: "numeric", month: "short" });
const statVal = (s, v) => v == null ? "—" : s === "paint" ? num(v) : num(v, 2);
const signedPct = (d) => `${d > 0 ? "+" : d < 0 ? "−" : "±"}${num(Math.abs(d) * 100)} %`;
const tone = (v) => v === "better" ? "pos" : v === "worse" ? "neg" : null;
const sure = (v) => v === "better" || v === "worse";

/** The "How to read" panel stays as you left it (open the first time). */
function helpOpen() {
  try {
    return localStorage.getItem(HELP_KEY) !== "closed";
  } catch {
    return true;
  }
}
function setHelp(open) {
  try {
    localStorage.setItem(HELP_KEY, open ? "open" : "closed");
  } catch { /* private mode: the panel just reopens */ }
}

function resetPicks() {
  st.a = st.b = undefined;
  st.focus = null;
  st.open.clear();
}

/** An ability with its points; minor ones (under 10 points: subs only) are drawn smaller. */
function abilityChip(a, { signed = false } = {}) {
  const val = signed ? `${a.ap > 0 ? "+" : "−"}${Math.abs(a.ap)}` : a.ap;
  const minor = !signed && a.ap < 10;
  return h("span", { class: ["ab-ap", minor ? "minor" : null, signed ? (a.ap > 0 ? "up" : "down") : null], title: `${a.name} · ${val}` },
    h("span", { class: "ability main" }, img(a.img, a.name, initials(a.name))), h("span", { class: "num" }, val));
}
const abilityRow = (list, max = Infinity) =>
  h("span", { class: "ability-row" }, list.slice(0, max).map((a) => abilityChip(a)),
    list.length > max ? h("span", { class: "dim ab-more", title: list.slice(max).map((a) => `${a.name} ${a.ap}`).join(" · ") }, `+${list.length - max}`) : null);
/** A build named by its two main abilities, for labels read aloud. */
const buildName = (b) => b.abilities.slice(0, 2).map((a) => `${a.name} ${a.ap}`).join(" · ");

/** The win % with its 95 % range on a 0–100 bar, and what can be said about it. */
function wrBar(wr, verdict) {
  if (wr.n < MIN_WR) return h("span", { class: "bd-tag warn" }, t("builds.wr.tooFew", { n: MIN_WR }));
  const label = verdict === "few" && wr.n >= SURE_N ? "noRef" : verdict;
  const lo = wr.ci.lo * 100, hi = wr.ci.hi * 100, r = wr.rate * 100;
  return h("div", { class: "bd-wr", title: `${t("common.wins", { w: wr.wins, l: wr.losses })} · ${t("common.ci", { lo: pct(wr.ci.lo), hi: pct(wr.ci.hi) })}` },
    h("span", { class: "bd-wr-top" }, h("strong", { class: "num" }, pct(wr.rate)),
      h("span", { class: ["bd-tag", verdict === "better" ? "good" : verdict === "worse" ? "bad" : null] }, t(`builds.wr.${label}`))),
    h("span", { class: "bd-bar", role: "img", "aria-label": t("common.ci", { lo: pct(wr.ci.lo), hi: pct(wr.ci.hi) }) },
      h("span", { class: "bd-mid" }), h("span", { class: "bd-range", style: { left: `${lo}%`, width: `${hi - lo}%` } }), h("span", { class: "bd-dot", style: { left: `${r}%` } })));
}

/** A stat per minute: the value, and the gap with your other builds only when it is sure. */
function statCell(s, c, n) {
  const few = n < MIN_WR;
  return h("td", { class: "bd-st", "data-label": t(`builds.stat.${s}`) },
    h("span", { class: "bd-stat" },
      h("strong", { class: ["num", few ? "dim" : tone(c.verdict)] }, statVal(s, c.a)),
      !few && sure(c.verdict) ? h("small", { class: tone(c.verdict) }, t("builds.stat.vs", { d: signedPct(c.delta ?? 0) })) : null));
}

function toolbar(act) {
  const views = [["builds", t("builds.viewBuilds")], ["weapons", t("builds.weapons.toggle")]];
  const open = helpOpen();
  return h("div", { class: "bd-toolbar" },
    h("div", { class: "chip-group", role: "group", "aria-label": t("builds.viewLabel") },
      views.map(([id, label]) =>
        h("button", {
          type: "button", class: "btn-small", "aria-pressed": String(st.view === id),
          onClick: () => {
            if (st.view === id) return;
            st.view = id;
            resetPicks();
            act.load();
          },
        }, label))),
    h("button", { type: "button", class: "btn-small bd-help-btn", "aria-expanded": String(open), "aria-controls": "bd-help", onClick: () => { setHelp(!open); act.paint(); } },
      t("builds.howTo")));
}

function helpPanel() {
  if (!helpOpen()) return null;
  const item = (word, text, cls) => h("li", {}, h("b", { class: cls }, word), " ", text);
  return h("ul", { class: "bd-help", id: "bd-help" },
    item(t("builds.help.greenW"), t("builds.help.green"), "pos"),
    item(t("builds.help.orangeW"), t("builds.help.orange"), "neg"),
    item(t("builds.help.barW"), t("builds.help.bar")),
    item(t("builds.help.sureW"), t("builds.help.sure")));
}

/** Your 3 most played weapons with their matches, and a search over the others that have matches under the filters. */
function weaponRow(ctx, d, act) {
  const top = d.weapons.slice(0, 3);
  const cur = d.weapon?.id ?? null;
  const pick = (id) => {
    ctx.setWeapon(id);
    resetPicks();
    st.rule = null;
    act.load();
  };
  const chip = (w) =>
    h("button", { type: "button", class: "btn-small bd-wbtn", "aria-pressed": String(cur === w.id), onClick: () => pick(w.id) },
      weaponIcon(w.img, w.name, 22), h("span", {}, w.name), w.n ? h("span", { class: "bd-wn num" }, w.n) : null);
  let search = null;
  if (d.weapons.length > top.length) {
    const input = h("input", {
      type: "search", class: "search", placeholder: t("builds.otherWeapon"), "aria-label": t("builds.otherWeapon"), autocomplete: "off",
      role: "combobox", "aria-expanded": "false", "aria-controls": "bd-wlist", "aria-autocomplete": "list",
    });
    const list = h("div", { class: "search-results", id: "bd-wlist", role: "listbox", hidden: true });
    const close = () => {
      list.hidden = true;
      input.setAttribute("aria-expanded", "false");
    };
    const show = () => {
      const found = matchWeapons(d.weapons, input.value).slice(0, 12);
      mount(list, found.length
        ? found.map((w) =>
          h("button", { type: "button", class: "search-hit row-hit", role: "option", "aria-selected": String(w.id === cur), onMousedown: (e) => e.preventDefault(), onClick: () => pick(w.id) },
            weaponIcon(w.img, w.name, 28), h("strong", {}, w.name), h("span", { class: "hit-meta num" }, t("common.matches", { n: w.n }))))
        : h("p", { class: "muted search-empty" }, t("weapon.none")));
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
    };
    input.addEventListener("focus", show);
    input.addEventListener("input", show);
    input.addEventListener("blur", () => setTimeout(close, 150));
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") close();
      if (e.key === "Enter") {
        const first = matchWeapons(d.weapons, input.value)[0];
        if (first) pick(first.id);
      }
    });
    search = h("div", { class: "search-box bd-wsearch" }, input, list);
  }
  return h("div", { class: "bd-weapons" },
    h("span", { class: "bd-label" }, t("builds.weapon")),
    h("div", { class: "chip-group", role: "group", "aria-label": t("builds.weapon") },
      top.map(chip), cur && !top.some((w) => w.id === cur) && d.weapon ? chip(d.weapon) : null),
    search);
}

/** The build being tried: what changes, how far it is, its first effects, and one click to compare it. */
function trialCard(d, act) {
  const tr = d.trial;
  const kpi = (label, value, note, cls) =>
    h("div", { class: "bd-kpi" }, h("span", { class: "dim" }, label), h("strong", { class: ["num", cls] }, value), h("small", { class: "dim" }, note));
  const statKpi = (s) => {
    const c = tr.stats[s];
    const early = tr.n < 5 || c.verdict === "few";
    return kpi(t(`builds.stat.${s}`), c.delta == null ? "—" : signedPct(c.delta),
      early ? t("builds.trial.early") : sure(c.verdict) ? t("builds.trial.visible") : t("builds.trial.confirm"), early ? null : tone(c.verdict));
  };
  const compare = () => {
    st.a = tr.usualId;
    st.b = tr.id;
    act.load().then(() => document.getElementById("bd-compare")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  return h("section", { class: "card bd-trial" },
    h("div", { class: "bd-trial-grid" },
      h("div", { class: "bd-trial-main" },
        h("h2", {}, t("builds.trial.title")),
        h("div", { class: "ability-row bd-diff" }, tr.diff.slice(0, 6).map((a) => abilityChip(a, { signed: true }))),
        h("p", { class: "dim bd-trial-vs" }, t("builds.trial.vsUsual")),
        h("div", { class: "bd-prog", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": tr.target, "aria-valuenow": tr.n, "aria-label": t("builds.trial.title") },
          h("i", { style: { width: `${Math.min(100, (tr.n / tr.target) * 100)}%` } })),
        h("p", { class: "dim bd-trial-vs" }, t("builds.trial.progress", { n: tr.n, target: tr.target, date: day(tr.since) })),
        h("button", { type: "button", class: "btn-small bd-trial-btn", onClick: compare }, t("builds.trial.compare"))),
      h("div", { class: "bd-kpis" },
        ...STAT_KEYS.map(statKpi),
        kpi(t("builds.trial.record"), t("common.wins", { w: tr.wins, l: tr.losses }),
          tr.wrVerdict === "few" ? t("builds.trial.early") : t(`builds.wr.${tr.wrVerdict}`), tone(tr.wrVerdict)))));
}

/** The A and B buttons of a row: pressing a letter on the other pick's row swaps them; pressing it again clears it. */
function pickButtons(d, id, label, act) {
  const now = { a: st.a === undefined ? d.picked.a : st.a, b: st.b === undefined ? d.picked.b : st.b };
  const set = (which) => {
    const other = which === "a" ? "b" : "a";
    if (now[which] === id) {
      st[which] = null;
      st[other] = now[other];
    } else {
      st[which] = id;
      st[other] = now[other] === id ? now[which] : now[other];
    }
    act.load();
  };
  return h("td", { class: "bd-pick" },
    h("span", { class: "bd-picks" },
      ["a", "b"].map((x) => {
        const label2 = t(x === "a" ? "builds.setA" : "builds.setB", { build: label });
        return h("button", { type: "button", class: `bd-ab-btn ${x}`, "aria-pressed": String(now[x] === id), "aria-label": label2, title: label2, onClick: () => set(x) },
          x.toUpperCase());
      })));
}

function matchesRow(b) {
  return h("tr", { class: "bd-matches" },
    h("td", { colspan: 7, class: "bd-ab" },
      h("div", { class: "bd-match-list" }, b.recent.map((m) =>
        h("a", { href: `#/match/${encodeURIComponent(m.key)}`, class: "bd-match" },
          h("span", { class: ["bd-res", m.outcome] }, t(`outcome.${m.outcome}`)),
          h("span", {}, t(`rulesShort.${m.rule}`)),
          h("span", { class: "bd-stage" }, m.stageName),
          h("span", { class: "dim" }, day(m.playedAt))))),
      b.n > b.recent.length ? h("small", { class: "dim" }, t("builds.lastOnly", { n: b.recent.length })) : null));
}

function buildsTable(d, act) {
  const rows = [];
  for (const b of d.builds) {
    const open = st.open.has(b.id);
    rows.push(h("tr", { id: `build-${b.id}`, class: b.n < MIN_WR ? "bd-few" : null },
      pickButtons(d, b.id, buildName(b), act),
      h("td", { class: "bd-ab" },
        b.id === d.currentId || b.id === d.usualId
          ? h("div", { class: "bd-tags" },
            b.id === d.currentId ? h("span", { class: "bd-chip now" }, t("builds.tag.current")) : null,
            b.id === d.usualId ? h("span", { class: "bd-chip" }, t("builds.tag.usual")) : null)
          : null,
        abilityRow(b.abilities),
        b.variants > 1 ? h("small", { class: "dim bd-variants" }, t("builds.variants", { n: b.variants })) : null),
      h("td", { class: "bd-n" }, h("span", { class: "num" }, t("common.matches", { n: b.n })),
        h("button", {
          type: "button", class: "link-btn bd-more-btn", "aria-expanded": String(open),
          onClick: () => {
            if (open) st.open.delete(b.id);
            else st.open.add(b.id);
            act.paint();
          },
        }, open ? t("builds.hideMatches") : t("builds.seeMatches"), h("span", { class: "bd-chev", "aria-hidden": "true" }, open ? " ▴" : " ▾"))),
      h("td", { class: "bd-wrc" }, wrBar(b.wr, b.wrVerdict)),
      ...STAT_KEYS.map((s) => statCell(s, b.stats[s], b.n))));
    if (open) rows.push(matchesRow(b));
  }
  return h("section", { class: "card" },
    h("h2", {}, t("builds.titleWeapon", { weapon: d.weapon?.name ?? "" })),
    h("p", { class: "muted set-help" }, t("builds.lead")),
    d.builds.length
      ? h("div", { class: "table-wrap" },
        h("table", { class: "data bd-table" },
          h("thead", {}, h("tr", {}, [t("builds.colCompare"), t("builds.col.build"), t("builds.col.matches"), t("builds.col.wr"), ...STAT_KEYS.map((s) => t(`builds.stat.${s}`))].map((c) => h("th", {}, c)))),
          h("tbody", {}, rows)))
      : h("p", { class: "muted" }, t("analysis.empty")),
    d.builds.length ? h("p", { class: "muted small-note" }, t("builds.mergedNote")) : null);
}

/** One side of the comparison: its letter, the build (or weapon) and its matches. */
function sideHead(which, item, kind) {
  return h("div", { class: `bd-side ${which}` },
    h("span", { class: `bd-letter ${which}` }, which.toUpperCase()),
    kind === "weapons" ? h("span", { class: "icon-row" }, weaponIcon(item.img, item.name, 26), h("strong", {}, item.name)) : abilityRow(item.abilities, 4),
    h("span", { class: "dim num bd-side-n" }, t("common.matches", { n: item.n })));
}

/** A against B (builds or weapons): what changes, each stat, the win %, by rule, and one sentence. */
function compareCard(d, kind, act) {
  const list = kind === "weapons" ? d.rows : d.builds;
  const A = list.find((x) => x.id === d.picked.a), B = list.find((x) => x.id === d.picked.b);
  const c = d.compare;
  const head = h("h2", {}, t("builds.cmp.title"));
  if (!c || !A || !B) {
    const msg = list.length < 2
      ? t(kind === "weapons" ? "builds.weapons.onlyOne" : "builds.cmp.onlyOne")
      : t(kind === "weapons" ? "builds.weapons.pickTwo" : "builds.pickTwo");
    return h("section", { class: "card", id: "bd-compare" }, head, h("p", { class: "muted" }, msg));
  }
  const swap = () => {
    st.a = d.picked.b;
    st.b = d.picked.a;
    act.load();
  };
  const sureStats = STAT_KEYS.filter((s) => sure(c.stats[s].verdict));
  const sentence = [
    sureStats.length
      ? [t("builds.cmp.withB"), " ", sureStats.map((s, i) => [i ? ", " : "", h("strong", { class: tone(c.stats[s].verdict) }, `${t(`builds.statShort.${s}`)} ${signedPct(c.stats[s].delta ?? 0)}`)]), "."]
      : t("builds.cmp.noStat"),
    " ",
    t(`builds.cmp.wr.${c.wr.verdict}`),
  ];
  const rules = c.byRule.filter((r) => r.a || r.b);
  const verdictCell = (v, delta) =>
    sure(v)
      ? h("span", { class: ["bd-verdict", tone(v)] }, t("builds.cmp.sureDelta", { d: signedPct(delta ?? 0) }))
      : h("span", { class: "bd-verdict dim" }, t(`builds.cmp.${v}`));
  const wrDelta = c.wr.a.rate != null && c.wr.b.rate != null && c.wr.a.rate ? (c.wr.b.rate - c.wr.a.rate) / c.wr.a.rate : 0;
  return h("section", { class: "card", id: "bd-compare" },
    h("div", { class: "between" }, head, h("button", { type: "button", class: "btn-small", onClick: swap }, "⇄ ", t("builds.cmp.swap"))),
    h("div", { class: "bd-sides" }, sideHead("a", A, kind), sideHead("b", B, kind)),
    c.diff.length
      ? h("div", { class: "bd-diffline" }, h("span", { class: "dim" }, t("builds.cmp.diff")),
        h("span", { class: "ability-row bd-diff" }, c.diff.slice(0, 8).map((a) => abilityChip(a, { signed: true }))))
      : null,
    h("div", { class: "bd-cmp-grid" },
      h("div", { class: "table-wrap" },
        h("table", { class: "data bd-cmp" },
          h("thead", {}, h("tr", {}, h("th", {}, t("builds.cmp.effect")), h("th", {}, h("span", { class: "bd-letter a sm" }, "A")), h("th", {}, h("span", { class: "bd-letter b sm" }, "B")), h("th", {}, t("builds.cmp.verdict")))),
          h("tbody", {},
            STAT_KEYS.map((s) =>
              h("tr", {}, h("td", {}, t(`builds.stat.${s}`)), h("td", { class: "num" }, statVal(s, c.stats[s].b)), h("td", { class: "num" }, statVal(s, c.stats[s].a)),
                h("td", {}, verdictCell(c.stats[s].verdict, c.stats[s].delta)))),
            h("tr", {}, h("td", {}, t("builds.col.wr")), h("td", { class: "num" }, c.wr.a.n ? pct(c.wr.a.rate) : "—"), h("td", { class: "num" }, c.wr.b.n ? pct(c.wr.b.rate) : "—"),
              h("td", {}, verdictCell(c.wr.verdict, wrDelta)))))),
      h("div", {},
        h("p", { class: "bd-sentence" }, sentence),
        rules.length
          ? h("div", { class: "bd-rules" }, rules.map((r) =>
            h("div", {}, h("span", { class: "dim" }, t(`rules.${r.rule}`)),
              h("strong", { class: "num" }, `A ${r.a ? pct(r.a.rate) : "—"} · B ${r.b ? pct(r.b.rate) : "—"}`),
              sure(r.verdict) ? h("small", { class: tone(r.verdict) }, t(`builds.cmp.rule.${r.verdict}`)) : null)))
          : null,
        h("p", { class: "muted small-note" }, t("builds.cmp.rulesNote", { n: MIN_WR })))));
}

/** The other players of your weapon in your lobbies: you first, then their most worn builds. */
function othersCard(d) {
  const o = d.others;
  const head = h("h2", {}, t("builds.others.title", { weapon: d.weapon?.name ?? "" }));
  if (!o.groups.length) return h("section", { class: "card" }, head, h("p", { class: "muted" }, t("builds.others.none")));
  const vs = o.vs ? STAT_KEYS.filter((s) => sure(o.vs[s].verdict)) : [];
  const wrOf = (wr) => wr.n >= MIN_WR ? pct(wr.rate) : h("span", { class: "dim", title: t("builds.wr.tooFew", { n: MIN_WR }) }, "—");
  return h("section", { class: "card" }, head,
    h("p", { class: "muted set-help" }, t("builds.others.lead", { n: o.n })),
    h("div", { class: "table-wrap" },
      h("table", { class: "data bd-others" },
        h("thead", {}, h("tr", {}, [t("builds.col.build"), t("builds.others.share"), t("builds.stat.specials"), t("builds.stat.deaths"), t("builds.col.wr")].map((x) => h("th", {}, x)))),
        h("tbody", {},
          h("tr", { class: "bd-me" }, h("td", { class: "bd-o-build" }, h("strong", {}, t("builds.others.youRow"))), h("td", { class: "dim", "data-label": t("builds.others.share") }, "—"),
            h("td", { class: "num", "data-label": t("builds.stat.specials") }, statVal("specials", o.you.specials)),
            h("td", { class: "num", "data-label": t("builds.stat.deaths") }, statVal("deaths", o.you.deaths)),
            h("td", { class: "num", "data-label": t("builds.col.wr") }, wrOf(o.you.wr))),
          o.groups.map((g) =>
            h("tr", { class: g.id === o.mineId ? "bd-you" : null },
              h("td", { class: "bd-o-build" }, abilityRow(g.abilities), g.id === o.mineId ? h("span", { class: "bd-chip now" }, t("builds.others.mine")) : null),
              h("td", { class: "num", title: t("builds.others.players", { n: g.n }), "data-label": t("builds.others.share") }, pct(g.share)),
              h("td", { class: "num", "data-label": t("builds.stat.specials") }, statVal("specials", g.specials)),
              h("td", { class: "num", "data-label": t("builds.stat.deaths") }, statVal("deaths", g.deaths)),
              h("td", { class: "num", "data-label": t("builds.col.wr") }, wrOf(g.wr))))))),
    h("p", { class: "bd-sentence" }, vs.length
      ? [t("builds.others.vs"), " ", vs.map((s, i) => [i ? ", " : "", h("strong", { class: tone(o.vs[s].verdict) }, `${signedPct(o.vs[s].delta ?? 0)} ${t(`builds.statShort.${s}`)}`)]), "."]
      : t("builds.others.same")),
    h("p", { class: "muted small-note" }, t("builds.others.note")));
}

/** What 10 points of each ability change for you; the abilities you never varied in one line. */
function effectsCard(d) {
  const fmt = (e) => `${e.perTen > 0 ? "+" : "−"}${e.stat === "paint" ? num(Math.abs(e.perTen)) : num(Math.abs(e.perTen), 2)} ${t(`builds.effects.unit.${e.stat}`)}`;
  const measured = d.effects.filter((e) => e.verdict !== "flat");
  const flat = d.effects.filter((e) => e.verdict === "flat");
  const icon = (e) => h("span", { class: "ability main", title: e.name }, img(e.img, e.name, initials(e.name)));
  return h("section", { class: "card" },
    h("h2", {}, t("builds.effects.title")),
    h("p", { class: "muted set-help" }, t("builds.effects.lead", { n: d.n })),
    measured.length
      ? h("ul", { class: "bd-effects" }, measured.map((e) =>
        h("li", {},
          h("span", { class: "icon-row" }, icon(e), t("builds.effects.per", { name: e.name })),
          e.verdict === "effect" ? h("strong", { class: e.better ? "pos" : "neg" }, fmt(e)) : h("span", { class: "dim" }, t("builds.effects.none")))))
      : h("p", { class: "muted" }, t("builds.effects.noneYet")),
    flat.length ? h("div", { class: "bd-flat" }, h("span", { class: "dim" }, t("builds.effects.flatLine")), h("span", { class: "ability-row" }, flat.map(icon))) : null,
    h("p", { class: "muted small-note" }, t("builds.effects.note")));
}

/** Scrolls to a build's row and makes it blink once. */
function flashRow(id) {
  const row = document.getElementById(`build-${id}`);
  if (!row) return;
  row.scrollIntoView({ behavior: "smooth", block: "center" });
  row.classList.remove("bd-flash");
  void row.getBoundingClientRect(); // restarts the animation
  row.classList.add("bd-flash");
}

/** The curve of the page's mode with the band of builds under it; hover a run for its build, click a build to isolate it. */
function curveCard(d, act) {
  const box = h("section", { class: "card bd-curve" });
  const c = d.curve;
  const head = h("div", {},
    h("div", { class: "bd-curve-title" }, h("h2", {}, t("builds.curve.title")), c.metric ? h("span", { class: "bd-metric" }, t(`builds.curve.metric.${c.metric}`)) : null),
    h("p", { class: "muted set-help" }, t("builds.curve.lead")));
  if (!c.metric) return mount(box, head, h("p", { class: "muted" }, t("builds.curve.noMode"))), box;
  const controls = h("div", { class: "bd-curve-controls" },
    c.rules.length > 1
      ? h("div", { class: "bd-ctrl" }, h("span", { class: "bd-label" }, t("common.rule")),
        chips(c.rules.map((r) => ({ id: r, label: t(`rulesShort.${r}`) })), c.rule, (r) => { st.rule = r; act.load(); }, t("common.rule")))
      : null,
    h("div", { class: "bd-ctrl" }, h("span", { class: "bd-label" }, t("builds.curve.periodLabel")),
      chips(["season", "month", "last"].map((p) => ({ id: p, label: t(`builds.curve.period.${p}`) })), st.period, (p) => {
        st.period = p;
        st.focus = null;
        act.paint();
      }, t("builds.curve.periodLabel"))));
  const points = bandPeriod(c.points, st.period);
  if (points.length < 2) return mount(box, head, controls, h("p", { class: "muted" }, t("builds.curve.none"))), box;
  const runs = bandSegments(points);
  // Colours and legend follow the band as drawn: a try melted into a run is not listed.
  const shown = runs.flatMap((r) => Array.from({ length: r.to - r.from }, () => ({ build: r.build })));
  const colors = bandColors(shown);
  const legendOf = new Map(d.legend.map((b) => [b.id, b]));
  const colorOf = (id) => colors.has(id) ? BAND_COLORS[colors.get(id)] : BAND_GREY;
  const narrow = matchMedia("(max-width: 720px)").matches;
  const W = narrow ? 400 : 1200, H = narrow ? 200 : 240, pad = 14, padL = narrow ? 40 : 56, bandY = H + 10;
  const vals = points.map((p) => p.xp);
  const net = c.metric === "net";
  const margin = net ? 1 : 5;
  const lo = Math.min(...vals, ...(net ? [0] : [])) - margin, hi = Math.max(...vals, ...(net ? [0] : [])) + margin;
  const X = (i) => padL + (i / Math.max(1, points.length - 1)) * (W - padL - pad);
  const Y = (v) => 8 + ((hi - v) / (hi - lo)) * (H - 16);
  const path = (from, to) => points.slice(from, to).map((p, k) => `${k ? "L" : "M"}${X(from + k).toFixed(1)},${Y(p.xp).toFixed(1)}`).join(" ");
  const fmtV = (v) => net ? `${v > 0 ? "+" : ""}${num(v)}` : num(v, 1);
  const focus = st.focus && colors.has(st.focus) ? st.focus : null;

  // The card stays while the mouse goes from the band to it (its button can be clicked); a click or Enter pins it.
  const tip = h("div", { class: "bd-tip", hidden: true });
  let hideTimer = null, pinned = null;
  const hideSoon = () => {
    clearTimeout(hideTimer);
    if (!pinned) hideTimer = setTimeout(() => (tip.hidden = true), 400);
  };
  const keep = () => clearTimeout(hideTimer);
  tip.addEventListener("mouseenter", keep);
  tip.addEventListener("mouseleave", hideSoon);
  tip.addEventListener("focusin", keep);
  tip.addEventListener("focusout", hideSoon);
  const showTip = (run, x) => {
    keep();
    const b = legendOf.get(run.build);
    const delta = runXp(points, run);
    mount(tip,
      h("div", { class: "dim" }, t("builds.curve.tipHead", { from: day(points[run.from].at), to: day(points[run.to - 1].at), n: run.to - run.from })),
      b ? abilityRow(b.abilities, 4) : h("span", { class: "dim" }, "—"),
      h("div", { class: "between" }, h("span", {}, t(`builds.curve.delta.${c.metric}`)),
        h("strong", { class: ["num", delta > 0 ? "pos" : delta < 0 ? "neg" : null] }, `${delta > 0 ? "+" : ""}${net ? num(delta) : num(delta, 1)}`)),
      b && d.builds.some((x) => x.id === b.id)
        ? h("button", {
          type: "button", class: "link-btn",
          onClick: () => {
            pinned = null;
            tip.hidden = true;
            flashRow(b.id);
          },
        }, t("builds.curve.see"))
        : null);
    tip.hidden = false;
    tip.style.left = `${Math.min(68, Math.max(0, (x / W) * 100 - 14))}%`;
  };
  // Values in a left gutter, so they never sit on the line.
  const gridLines = [hi - margin, lo + margin].map((v) => [
    el("line", { x1: padL, x2: W - pad, y1: Y(v), y2: Y(v), stroke: "var(--border)" }),
    el("text", { x: padL - 8, y: Y(v) + 4, fill: "var(--muted)", "font-size": 13, "font-weight": 700, "text-anchor": "end" }, fmtV(net ? Math.round(v) : v)),
  ]);
  const zero = net && hi - margin > 0 && lo + margin < 0
    ? [el("line", { x1: padL, x2: W - pad, y1: Y(0), y2: Y(0), stroke: "var(--dim-2)", "stroke-dasharray": "5 5" }),
      el("text", { x: padL - 8, y: Y(0) + 4, fill: "var(--muted)", "font-size": 13, "text-anchor": "end" }, "0")]
    : null;
  const bands = runs.map((r) => {
    const half = (X(1) - X(0)) / 2;
    const x0 = X(r.from) - (r.from ? half : 0), x1 = X(r.to - 1) + (r.to < points.length ? half : 0);
    const mid = (x0 + x1) / 2;
    const b = legendOf.get(r.build);
    const rect = el("rect", {
      x: x0 + 1, y: bandY, width: Math.max(2, x1 - x0 - 2), height: 14, rx: 4, fill: colorOf(r.build), opacity: !focus || r.build === focus ? 1 : 0.18,
      tabindex: 0, class: "bd-run", role: "button",
      "aria-label": `${b ? buildName(b) : "—"} · ${t("builds.curve.tipHead", { from: day(points[r.from].at), to: day(points[r.to - 1].at), n: r.to - r.from })}`,
    });
    const toggle = () => {
      pinned = pinned === r ? null : r;
      showTip(r, mid);
      if (!pinned) hideSoon();
    };
    rect.addEventListener("mouseenter", () => {
      if (!pinned || pinned === r) showTip(r, mid);
    });
    rect.addEventListener("focus", () => showTip(r, mid));
    rect.addEventListener("click", toggle);
    rect.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggle();
      }
      if (e.key === "Escape") {
        pinned = null;
        tip.hidden = true;
      }
    });
    rect.addEventListener("mouseleave", hideSoon);
    rect.addEventListener("blur", hideSoon);
    return rect;
  });
  const svg = el("svg", { viewBox: `0 0 ${W} ${bandY + 36}`, width: "100%", role: "img", "aria-label": `${t("builds.curve.title")} · ${t(`builds.curve.metric.${c.metric}`)}` },
    gridLines, zero,
    el("path", { d: path(0, points.length), fill: "none", stroke: "var(--text)", "stroke-opacity": focus ? 0.3 : 1, "stroke-width": 2.5, "stroke-linejoin": "round" }),
    focus ? runs.filter((r) => r.build === focus).map((r) => el("path", { d: path(Math.max(0, r.from - 1), r.to), fill: "none", stroke: colorOf(focus), "stroke-width": 4.5, "stroke-linejoin": "round", "stroke-linecap": "round" })) : null,
    bands,
    el("text", { x: padL, y: bandY + 32, fill: "var(--dim)", "font-size": 12 }, day(points[0].at)),
    el("text", { x: W - pad, y: bandY + 32, fill: "var(--dim)", "font-size": 12, "text-anchor": "end" }, day(points[points.length - 1].at)));
  const greyIds = [...new Set(runs.map((r) => r.build))].filter((id) => id && !colors.has(id));
  const legend = h("div", { class: "bd-legend", role: "group", "aria-label": t("builds.curve.legend") },
    [...colors.keys()].map((id) => {
      const b = legendOf.get(id);
      return h("button", {
        type: "button", class: ["bd-lg", focus === id ? "on" : null, focus && focus !== id ? "off" : null], "aria-pressed": String(focus === id),
        style: { "--lg": colorOf(id) },
        onClick: () => {
          st.focus = st.focus === id ? null : id;
          act.paint();
        },
      }, h("i", {}), b ? abilityRow(b.abilities, 2) : "—");
    }),
    greyIds.length ? h("span", { class: "bd-lg static" }, h("i", { style: { background: BAND_GREY } }), t("builds.curve.others", { n: greyIds.length })) : null);
  mount(box, head, controls, h("div", { class: "bd-curve-wrap" }, svg, tip), legend, h("p", { class: "muted small-note" }, t("builds.curve.note")));
  return box;
}

function weaponsTable(d, act) {
  return h("section", { class: "card" },
    h("h2", {}, t("builds.weapons.title")),
    h("p", { class: "muted set-help" }, t("builds.weapons.lead")),
    h("div", { class: "table-wrap" },
      h("table", { class: "data bd-table" },
        h("thead", {}, h("tr", {}, [t("builds.colCompare"), t("builds.weapons.col"), t("builds.col.matches"), t("builds.col.wr"), ...STAT_KEYS.map((s) => t(`builds.stat.${s}`))].map((c) => h("th", {}, c)))),
        h("tbody", {}, d.rows.map((w) =>
          h("tr", { class: w.n < MIN_WR ? "bd-few" : null },
            pickButtons(d, w.id, w.name, act),
            h("td", { class: "bd-ab" }, h("span", { class: "icon-row" }, weaponIcon(w.img, w.name, 28), h("strong", {}, w.name))),
            h("td", { class: "bd-n num" }, t("common.matches", { n: w.n })),
            h("td", { class: "bd-wrc" }, wrBar(w.wr, w.wrVerdict)),
            ...STAT_KEYS.map((s) => statCell(s, w.stats[s], w.n))))))));
}

function tagsCard(tags, helpers) {
  return h("section", { class: "card bd-tags-card" },
    h("h2", {}, t("analysis.tags")),
    h("p", { class: "muted set-help" }, t("analysis.tagsHelp")),
    tags.length
      ? h("div", { class: "table-wrap" },
        h("table", { class: "data" },
          h("thead", {}, h("tr", {}, ["", t("analysis.withTag"), t("analysis.withoutTag"), ""].map((c) => h("th", {}, c)))),
          h("tbody", {}, tags.map((x) =>
            h("tr", {}, h("td", {}, h("strong", {}, x.tag)), h("td", {}, helpers.wrCell(x.with)), h("td", {}, helpers.wrCell(x.without)), h("td", { class: "muted" }, helpers.verdictText(x.verdict)))))))
      : h("p", { class: "muted" }, t("analysis.noTags")));
}

function view(ctx, d, helpers, act) {
  if (d.weapon && !d.weapon.name) d.weapon.name = t("builds.thisWeapon");
  // Nothing to compare: one word about it, not five empty cards.
  if (!d.missing && (d.view === "weapons" ? !d.weapons?.length : !d.weapon)) return [toolbar(act), h("section", { class: "card" }, noMatch(helpers.widen))];
  const top = [toolbar(act), helpPanel()];
  if (d.view === "weapons") return [...top, weaponsTable(d, act), compareCard(d, "weapons", act), tagsCard(d.tags, helpers)];
  if (d.missing) {
    return [...top, weaponRow(ctx, d, act),
      h("section", { class: "card" }, h("h2", {}, t("builds.titleWeapon", { weapon: d.weapon?.name ?? "" })),
        h("p", { class: "muted" }, t("builds.missing", { weapon: d.weapon?.name ?? "" })),
        helpers.widen ? h("button", { type: "button", class: "btn-small bd-widen", onClick: helpers.widen }, t("builds.widen")) : null)];
  }
  return [
    ...top,
    weaponRow(ctx, d, act),
    d.trial ? trialCard(d, act) : null,
    buildsTable(d, act),
    compareCard(d, "builds", act),
    curveCard(d, act),
    h("div", { class: "bd-grid" }, othersCard(d), effectsCard(d)),
    tagsCard(d.tags, helpers),
  ];
}

/**
 * The Builds tab: a box that loads its data and redraws itself. q: the page's filters (mode, season, patch);
 * helpers: wrCell and verdictText for the tags card, widen() to open the filters to every mode and season.
 */
export async function buildsTab(ctx, q, helpers) {
  const box = h("div", { class: "stack bd-page", "aria-busy": "false" });
  let d = null;
  const paint = () => mount(box, view(ctx, d, helpers, act));
  const load = async () => {
    const params = new URLSearchParams(q);
    params.delete("weaponId");
    if (ctx.weaponId) params.set("weaponId", ctx.weaponId);
    if (st.view === "weapons") params.set("view", "weapons");
    if (st.a !== undefined) params.set("a", st.a ?? "");
    if (st.b !== undefined) params.set("b", st.b ?? "");
    if (st.rule) params.set("rule", st.rule);
    box.classList.add("is-loading");
    box.setAttribute("aria-busy", "true");
    try {
      d = await ctx.api.get(`/api/builds?${params}`);
      // A pick or a rule left over from another weapon or filter is dropped.
      if (d.picked) {
        if (st.a && st.a !== d.picked.a) st.a = undefined;
        if (st.b && st.b !== d.picked.b) st.b = undefined;
      }
      if (d.curve && st.rule && st.rule !== d.curve.rule) st.rule = null;
      paint();
    } catch (e) {
      mount(box, h("p", { class: "error" }, t("common.error", { msg: e.message })), h("button", { type: "button", class: "btn-small", onClick: load }, t("common.retry")));
    } finally {
      box.classList.remove("is-loading");
      box.setAttribute("aria-busy", "false");
    }
  };
  const act = { load, paint };
  await load();
  return box;
}

/** Opens the Builds tab on one weapon (links from a match, a weapon sheet, the home page, a session). */
export function openBuilds(ctx, weaponId) {
  st.view = "builds";
  resetPicks();
  st.rule = null;
  if (weaponId) ctx.setWeapon(weaponId);
  for (const m of document.querySelectorAll(".modal-back")) m.remove(); // from a weapon sheet or a player card
  document.body.classList.remove("modal-open");
  if (location.hash === "#/analysis/builds") window.dispatchEvent(new HashChangeEvent("hashchange"));
  else ctx.navigate("#/analysis/builds");
}

/** A link to the Builds tab on one weapon. */
export function buildsLink(ctx, weaponId, label) {
  return h("a", { href: "#/analysis/builds", class: "link-btn bd-link", onClick: (e) => { e.preventDefault(); openBuilds(ctx, weaponId); } }, label);
}

/** The trial in progress, in one line with its link (home session card, session page); null when none. */
export function trialLine(ctx, trial, key = "builds.trialHome") {
  if (!trial) return null;
  return h("p", { class: "bd-trial-line" },
    weaponIcon(trial.weaponImg, trial.weaponName, 22),
    h("span", {}, t(key, { weapon: trial.weaponName, n: trial.n, target: trial.target })),
    buildsLink(ctx, trial.weaponId, t("builds.curve.see")));
}
