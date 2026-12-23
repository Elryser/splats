// The tabs that joined the achievements (1.9.1): the week's three challenges, the season's 30 achievements, mastery of
// weapons and maps, and the game's own badges. views/achievements.js draws the tab bar and calls one of them.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { badge } from "../ach_badge.js";
import { badgeGrid, badgePic } from "../badge_grid.js";
import { img, weaponIcon } from "../img.js";
import { L, num, pct } from "./common.js";

const dayOf = (id) => new Date(`${id}T12:00:00`);
const wd = (d, form) => d.toLocaleDateString(L(), { weekday: form });
const n1 = (v) => num(v, v % 1 ? 1 : 0);
/** French writes the first of the month "1er". */
const fullDay = (d) => d.toLocaleDateString(L(), { day: "numeric", month: "long", timeZone: "UTC" }).replace(/^1 (?=\p{L})/u, L().startsWith("fr") ? "1er " : "1 ");
const tierName = (x) => t(`ach.tier.${x}`);

// ---------------------------------------------------------------- the week
export async function drawWeek(box, ctx) {
  const show = (d) => {
    const monday = dayOf(d.week), done = d.items.filter((x) => x.done).length, all = d.items.length && done === d.items.length, msg = h("span", { class: "dim small-note", role: "status" });
    const swap = async (i) => {
      const next = await ctx.api.post("/api/challenges/swap", { index: i }).catch(() => null);
      if (!next) return msg.textContent = t("hub.swapNone");
      show(next);
      box.querySelectorAll(".hb-defi")[i]?.focus();
    };
    mount(box,
      h("div", { class: "hb-top" },
        h("div", {}, h("h1", {}, all ? t("hub.weekDone") : d.left <= 1 ? t("hub.lastDay") : t("hub.daysLeft", { n: d.left })), h("p", {}, t(d.empty ? "hub.weekEmpty" : "hub.weekHelp"))),
        h("div", { class: "hb-days", role: "img", "aria-label": `${wd(new Date(monday.getTime() + d.today * 86_400_000), "long")}, ${d.left <= 1 ? t("hub.lastDay") : t("hub.daysLeft", { n: d.left })}` },
          Array.from({ length: 7 }, (_, i) => h("span", { class: i < d.today ? "past" : i === d.today ? "now" : null }, wd(new Date(monday.getTime() + i * 86_400_000), "short"), h("i", {}))))),
      h("div", { class: "hb-defis" }, d.items.map((x, i) =>
        h("article", { class: ["hb-defi", x.done ? "done" : null], tabindex: "-1" }, badge({ ...x, tier: "w" }, 176),
          h("div", {}, h("h2", {}, x.name), x.why ? h("p", {}, x.why.replace(/(\d) %/g, "$1\u00a0%")) : null),
          h("div", { class: "hb-foot" }, h("strong", { class: "num" }, x.done ? t("hub.doneOn", { day: x.at ? wd(new Date(x.at), "long") : "" }).trim() : t("ach.of", { a: n1(x.value), b: n1(x.max) })),
            !x.done && d.canSwap && !ctx.status?.readOnly ? h("button", { type: "button", title: t("hub.swapHelp"), "aria-label": `${t("hub.swap")} : ${x.name}`, onClick: () => swap(i) }, t("hub.swap")) : null)))),
      msg,
      h("section", { class: "card hb-weeks" },
        h("div", { class: "between" }, h("h2", {}, t("hub.weeks")), h("p", { class: "muted" }, t("hub.weeksFull", { a: d.weeks.filter((w) => w.done >= 3).length }))),
        h("ol", {}, d.weeks.map((w) => h("li", { class: [w.now ? "now" : null, w.before ? "before" : null], "aria-label": t("hub.weekAlt", { n: w.n, a: w.done }) },
          [3, 2, 1].map((k) => h("i", { class: w.done >= k ? "on" : null })), h("span", { class: "num", "aria-hidden": "true" }, w.n)))),
        h("a", { class: "btn-small", href: "#/week/week-0" }, t("hub.review"))));
  };
  show(await ctx.api.get("/api/challenges"));
}

// ---------------------------------------------------------------- the season
/** A ring of 30 pieces that light up; `n` in the middle. */
export function seasonRing(n, size, { tier = null, label = null, out = null, of = 30 } = {}) {
  const pt = (r, a) => `${(200 + r * Math.cos(a)).toFixed(1)} ${(200 + r * Math.sin(a)).toFixed(1)}`, step = 2 * Math.PI / of, gap = 0.028;
  const piece = (i) => {
    const a = -Math.PI / 2 + i * step + gap, b = a + step - 2 * gap;
    return `M${pt(192, a)}A192 192 0 0 1 ${pt(192, b)}L${pt(130, b)}A130 130 0 0 0 ${pt(130, a)}Z`;
  };
  return h("svg", { class: ["hb-ring", tier ? `t-${tier}` : null], viewBox: "0 0 400 400", width: size, height: size, role: label ? "img" : null, "aria-label": label, "aria-hidden": label ? null : "true" },
    Array.from({ length: of }, (_, i) => h("path", { class: i < n ? "on" : null, d: piece(i) })),
    h("text", { x: 200, y: out ? 232 : 250, "text-anchor": "middle", "font-size": out ? 128 : 150 }, n), out ? h("text", { class: "out", x: 200, y: 274, "text-anchor": "middle", "font-size": 26 }, out) : null);
}

export async function drawSeason(box, ctx) {
  const d = await ctx.api.get("/api/season"), end = new Date(d.end);
  mount(box,
    h("div", { class: "hb-season" },
      seasonRing(d.done, null, { label: t("ach.countOf", { a: d.done, b: d.total }), out: t("hub.out", { n: d.total }), of: d.total }),
      h("div", {},
        h("div", {}, h("h1", {}, d.name), h("p", {}, t("hub.day", { a: d.day, b: d.days, date: fullDay(end) }))),
        h("ul", { class: "hb-steps" }, d.tiers.map((x) => h("li", { class: `t-${x.tier}` }, h("strong", {}, tierName(x.tier)), h("i", { "aria-hidden": "true" }, h("b", { style: { width: `${Math.min(100, d.done / x.at * 100)}%` } })), h("span", { class: "num" }, d.done >= x.at ? t("hub.won") : t("hub.more", { n: x.at - d.done })))) ))),
    h("div", { class: "hb-groups" }, d.groups.map((g) => h("section", {}, h("h2", {}, t(`hub.g.${g.id}`)),
      h("ul", {}, g.items.map((x) => h("li", { class: x.done ? "done" : null }, badge({ ...x, tier: "w" }, 46), h("span", {}, x.name), h("b", { class: "num" }, x.done ? t("hub.fact") : x.max === 1 ? "" : `${n1(x.value)} / ${n1(x.max)}`))))))),
    d.past.length ? h("section", { class: "card hb-past" }, h("h2", {}, t("hub.past")), h("ul", {}, d.past.map(pastSeason)), h("p", { class: "dim small-note" }, t("hub.pastHelp"))) : null);
}
const pastSeason = (x) => h("li", {}, seasonRing(x.n, 76, { tier: x.tier }), h("div", {}, h("strong", {}, x.name), h("span", { class: "muted" }, x.tier ? tierName(x.tier) : t("hub.noTier"))));

/** For the profile: this season's badge and the ones before it. */
export async function seasonBadges(ctx) {
  const d = await ctx.api.get("/api/season").catch(() => null);
  if (!d || !d.done && !d.past.length) return null;
  return h("section", {}, h("h3", {}, t("hub.seasonBadges")), h("ul", { class: "hb-pf" }, [{ ...d, n: d.done }, ...d.past.slice(0, 3)].map(pastSeason)));
}

// ---------------------------------------------------------------- mastery
let part = "maps", everyWeapon = false; // kept while the page is left and opened again
const RULES = ["zones", "tower", "rainmaker", "clams"], FIRST = 12;

export async function drawMastery(box, ctx) {
  const d = await ctx.api.get("/api/mastery"), hex = (tier) => badge({ fam: "places", tier, mark: "", done: true }, 26);
  const rate = (s) => t("hub.ruleRate", { p: Math.round(s.rate * 100), n: s.n });
  const cell = (m, c) => {
    const next = !c.next ? t("hub.top") : t("hub.nextRate", { tier: tierName(c.next.tier), what: c.next.wins ? t("hub.ruleWins", { n: c.next.wins }) : rate(c.next) });
    const label = `${t("hub.cell", { map: m.name, rule: t(`rules.${c.rule}`), w: c.wins, n: c.n })}. ${next}`;
    return h("td", { title: label }, badge({ fam: "places", tier: c.tier ?? "w", mark: c.rate == null ? "–" : String(Math.round(c.rate * 100)), done: !!c.tier }, 72, label), h("small", { "aria-hidden": "true" }, t(`rulesShort.${c.rule}`)));
  };
  const maps = () => d.maps.length
    ? h("section", { class: "card hb-maps" }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", { scope: "col" }, t("hub.mapsCount", { a: d.maps.length })), RULES.map((r) => h("th", { scope: "col" }, t(`rules.${r}`))))),
      h("tbody", {}, d.maps.map((m) => h("tr", {}, h("th", { scope: "row" }, m.name), m.cells.map((c) => cell(m, c)))))))
    : h("p", { class: "muted" }, t("hub.mapsEmpty"));
  const weapon = (w) => h("article", {},
    badge({ fam: "places", tier: w.next?.tier ?? "d", mark: num(w.wins), done: false, pct: w.pct }, 104), h("div", {}, h("h2", {}, w.name), h("span", { class: "muted" }, w.next ? t("hub.nextTier", { tier: tierName(w.next.tier), n: num(w.next.at - w.wins) }) : t("hub.top"))), weaponIcon(w.img, w.name, 52));
  const weapons = () => {
    const l = everyWeapon ? d.weapons : d.weapons.slice(0, FIRST);
    return [h("div", { class: "hb-guns" }, l.map((w) => {
      const el = weapon(w);
      if (w.tier) el.querySelector(".ach-badge").classList.add("has", `f-${w.tier}`); // filled with the tier it has, outlined with the next
      return el;
    })), d.weapons.length > FIRST && !everyWeapon ? h("button", { type: "button", class: "btn-small", onClick: () => { everyWeapon = true; draw(); } }, t("hub.moreWeapons", { n: d.weapons.length })) : null];
  };
  const draw = () => {
    const m = part === "maps", back = document.activeElement?.dataset?.part;
    mount(box,
      h("div", { class: "hb-top" }, h("div", {}, h("h1", {}, t("hub.mastery")), h("p", {}, t(m ? "hub.mapsHelp" : "hub.weaponsHelp"))),
        h("div", { class: "ach-seg", role: "group", "aria-label": t("hub.mastery") }, ["maps", "weapons"].map((x) => h("button", { type: "button", "data-part": x, "aria-pressed": String(part === x), onClick: () => { part = x; draw(); } }, t(`hub.${x}`))))),
      h("ul", { class: "hb-rules" }, (m ? [["b", t("hub.ruleWins", { n: d.rules.maps.bronze })], ...d.rules.maps.steps.map((s) => [s.tier, rate(s)])] : d.rules.weapons.map((x) => [x.tier, t("hub.ruleWins", { n: num(x.at) })]))
        .map(([tier, what]) => h("li", {}, hex(tier), t("hub.nextRate", { tier: tierName(tier), what })))),
      m ? maps() : weapons());
    if (back) box.querySelector(`[data-part="${back}"]`)?.focus({ preventScroll: true });
  };
  draw();
}

// ---------------------------------------------------------------- the game's badges
const K = (n) => (n >= 10000 ? `${n / 1000}K` : String(n));
/** A near badge as a card: what the badge shows, its name, how far. */
function near(b) {
  if (b.kind === "star") return { fam: "places", mark: `${b.star}★`, name: t("hub.nStar", { name: b.name, n: b.star }), text: t("hub.nStarLeft", { n: num(b.left) }), pct: b.pct };
  if (b.kind === "stars4") return { fam: "more", mark: String(b.n), name: t("hub.nStars4", { n: b.n }), text: t("hub.nNow", { n: b.have }), pct: b.pct };
  if (b.kind === "level") return { fam: "sessions", mark: String(b.n), name: t("hub.nLevel", { n: b.n }), text: t("hub.nNow", { n: b.have }), pct: b.pct };
  if (b.kind === "top") return { fam: "x", mark: K(b.n), name: t("hub.nTop", { n: num(b.n) }), text: t("hub.nTopNow", { n: num(b.rank), rule: t(`rules.${b.rule}`) }), pct: b.pct };
  return { fam: "x", mark: "2000", name: t("hub.nPower", { n: num(b.n) }), text: t("hub.nNow", { n: num(b.have, 1) }), pct: b.pct };
}
/** How far a badge you lack is, when the engine knows. */
const soFar = (m) => (!m ? null : m.rule ? t("hub.nTopNow", { n: num(m.n), rule: t(`rules.${m.rule}`) }) : t("hub.nNow", { n: num(m.n) }));
const CHEVRON = () => h("svg", { width: 14, height: 14, viewBox: "0 0 14 14", "aria-hidden": "true" }, h("path", { d: "M3 5l4 4 4-4", fill: "none", stroke: "currentColor", "stroke-width": 2.4, "stroke-linecap": "round", "stroke-linejoin": "round" }));
/** The badges you have, then the ones you lack, each under its title. */
const both = (have, missing) => [
  have.length ? h("section", {}, h("h3", {}, t("hub.have", { n: num(have.length) })), badgeGrid(have.map((x) => ({ ...x, have: true })))) : null,
  missing.length ? h("section", {}, h("h3", {}, t("hub.missing", { n: num(missing.length) })), badgeGrid(missing)) : null,
];

export async function drawGameBadges(box, ctx) {
  const [d, ach] = await Promise.all([ctx.api.get("/api/badges"), ctx.api.get("/api/achievements").catch(() => null)]);
  const lines = ach ? ["badges", "stars5", "stars10"].map((l) => ach.items.filter((a) => a.line === l)).filter((l) => l.length) : [];
  const detail = h("div", { class: "hb-detail", "aria-live": "polite" }), rows = new Map();
  let open = null;
  /** A line that opens what it counts under itself. */
  const line = (name, x, aria, onClick) => h("button", { type: "button", "aria-expanded": "false", "aria-label": `${aria} (${num(x.have)} / ${num(x.all)})`, onClick },
    h("span", {}, name), h("i", { "aria-hidden": "true" }, h("b", { style: { width: `${x.all ? x.have / x.all * 100 : 0}%` } })), h("strong", { class: "num" }, `${num(x.have)} / ${num(x.all)}`), CHEVRON());
  /** The weapons, one star at a time: a hundred and more badges each. */
  const star = (s) => {
    const under = h("div", { class: "hb-under" }), name = t("hub.starRow", { n: s.star });
    const b = line(name, s, t("hub.famOpen", { name }), async () => {
      const on = b.getAttribute("aria-expanded") !== "true";
      b.setAttribute("aria-expanded", String(on));
      if (!on) return mount(under);
      const f = await ctx.api.get(`/api/badges/stars?n=${s.star}`).catch(() => null);
      if (!f || b.getAttribute("aria-expanded") !== "true") return;
      const words = (x) => ({ ...x, fam: "places", mark: `${s.star}★`, text: t("hub.nStar", { name: x.name, n: s.star }), more: x.left ? t("hub.nStarLeft", { n: num(x.left) }) : x.level == null ? null : t("hub.starNow", { n: x.level }) });
      mount(under, both(f.have.map(words), f.missing.map(words)));
    });
    return h("li", {}, b, under);
  };
  const toggle = async (id) => {
    open = open === id ? null : id;
    for (const [k, b] of rows) b.setAttribute("aria-expanded", String(k === open));
    if (!open) return mount(detail);
    const f = await ctx.api.get(`/api/badges/family?id=${id}`).catch(() => null);
    if (!f || open !== id) return;
    const words = (x) => ({ ...x, more: soFar(x.now), or: x.or ? { ...x.or, more: soFar(x.or.now) } : undefined });
    mount(detail, h("section", { class: "card" }, h("h2", {}, t(`hub.fam.${id}`)), f.stars ? h("ul", { class: "hb-fams hb-stars" }, f.stars.map(star)) : null, both(f.have, f.missing.map(words))));
    detail.scrollIntoView({ block: "nearest" });
  };
  const row = (f) => {
    const name = t(`hub.fam.${f.id}`), b = line(name, f, t("hub.famOpen", { name }), () => toggle(f.id));
    rows.set(f.id, b);
    return h("li", {}, b);
  };
  mount(box,
    h("div", { class: "hb-top" }, h("div", {}, h("h1", {}, t("hub.badgesN", { n: num(d.have) })), h("p", {}, d.mine ? t("hub.noTable") : t("hub.badgesOf", { n: num(d.all), w: num(d.weapons) })))),
    d.near.length ? h("section", { class: "ach-fam" }, h("h2", {}, t("ach.near")), h("div", { class: "hb-near" }, d.near.map((b) => {
      const x = near(b);
      return h("article", {}, badgePic({ ...x, img: b.img }, 92), h("div", {}, h("h3", {}, x.name), h("span", { class: "muted" }, x.text),
        x.pct == null ? null : h("i", { class: "hb-way", "aria-hidden": "true" }, h("b", { style: { width: `${x.pct}%` } }))));
    }))) : null,
    d.mine ? badgeGrid(d.mine.map((x) => ({ ...x, have: true }))) : h("div", { class: "hb-two" },
      h("section", {}, h("h2", {}, t("hub.families")), h("ul", { class: "hb-fams" }, d.families.map(row))),
      lines.length ? h("section", { class: "hb-lines" }, h("h2", {}, t("hub.badgeAch")), lines.map((l) => h("div", {}, h("h3", {}, l.find((a) => !a.done)?.desc ?? l[3].desc), badgeGrid(l.map((a) => ({ text: a.desc, have: a.done, more: `${num(a.value)} / ${num(a.max)}`, draw: () => badge(a, 84) })), 84)))) : null),
    detail);
}
