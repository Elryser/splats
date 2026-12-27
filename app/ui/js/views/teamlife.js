// A team's life (1.9.4): what its scrims suggest (a new start, an arrival, a team SPLATS found), the pages it went through, a player on
// trial, and who goes with whom. The engine proposes (app/team/era_api.ts, together.ts); the captain decides.
import { h } from "../dom.js";
import { t } from "../i18n.js";
import { L, modal, num, pct } from "./common.js";

const day = (iso) => new Date(iso).toLocaleDateString(L(), { day: "numeric", month: "long" });
const month = (iso) => new Date(iso).toLocaleDateString(L(), { month: "short", year: "numeric" });
const span = (a, b) => (month(a) === month(b) ? month(a) : `${month(a)} – ${month(b)}`);
const names = (l) => l.map((x) => x.name).join(", ");
const btn = (label, onClick, cls = "") => h("button", { type: "button", class: `btn-small ${cls}`, onClick }, label);

/** What changed, in plain lines: the tag, who came, who is no longer there, the break. */
const reasons = (w) => [
  w.tag ? (w.tag[0] && w.tag[1] ? t("life.tag", { a: w.tag[0], b: w.tag[1] }) : w.tag[1] ? t("life.tagNew", { b: w.tag[1] }) : t("life.tagGone", { a: w.tag[0] })) : null,
  w.came.length ? t("life.came", { names: names(w.came) }) : null, w.gone.length ? t("life.gone", { names: names(w.gone) }) : null, w.gapDays >= 21 ? t("life.gap", { n: w.gapDays }) : null,
].filter(Boolean);

/** `go(id)`: shows the page of this team. */
export function newsCard(d, ctx, draw, go) {
  const list = d.news ?? [], own = list.find((n) => n.kind !== "found"), found = list.filter((n) => n.kind === "found").slice(0, 4);
  const answer = async (n, yes, as = {}) => {
    const r = await ctx.api.post("/api/team/news", { id: n.id, yes, ...as }).catch(() => null);
    if (yes && r?.id != null) go(r.id);
    else draw();
  };
  if (own) {
    const roster = own.kind === "roster", ask = h("div", { class: "lf-acts" });
    const form = () => {
      const name = h("input", { class: "input", value: own.name, maxlength: 40, "aria-label": t("team.name") }), event = h("input", { class: "input", placeholder: t("team.eventPh"), maxlength: 60, "aria-label": t("team.event") });
      ask.replaceChildren(name, event, btn(t("team.save"), () => name.value.trim() && answer(own, true, { name: name.value, event: event.value }), "primary"));
      name.select();
    };
    ask.append(btn(t(roster ? "life.update" : "life.open"), () => (roster ? answer(own, true) : form()), "primary"), btn(t(roster ? "life.leave" : "life.same"), () => answer(own, false)));
    return h("section", { class: "card lf-news" }, h("h2", {}, t(roster ? "life.roster" : "life.start")),
      h("ul", {}, [roster ? null : t("life.since", { d: day(own.from) }), ...(own.why ? reasons(own.why) : [])].filter(Boolean).map((x) => h("li", {}, x))),
      ask, h("p", { class: "lf-small" }, t(roster ? "life.rosterX" : "life.startX")));
  }
  if (!found.length || d.team) return null;
  return h("section", { class: "card lf-found" }, h("h2", {}, t("life.found")), h("p", { class: "muted set-help" }, t("life.foundX")),
    h("ul", {}, found.map((n) => h("li", {},
      h("div", {}, h("strong", {}, n.name), h("span", { class: "lf-small" }, `${span(n.from, n.to)} · ${names(n.players)}`)),
      h("span", { class: "lf-score num" }, `${n.wins} – ${n.losses}`, h("small", {}, t("team.sets"))),
      h("div", { class: "lf-acts" }, btn(t("life.keep"), () => answer(n, true), "primary"), btn(t("life.no"), () => answer(n, false)))))));
}

/** The pages of the team, oldest first: a name, its months, its sets. */
export function chainStrip(d, go) {
  if (!d.chain?.length) return null;
  return h("nav", { class: "lf-chain", "aria-label": t("life.chain") }, d.chain.map((c) => {
    const here = c.id === d.team?.id;
    return h("button", { type: "button", "aria-current": here ? "page" : null, onClick: () => here || go(c.id) },
      h("strong", {}, c.name), c.event ? h("span", {}, c.event) : null,
      h("span", {}, !c.from ? "" : c.to ? span(c.from, c.to) : t("life.sinceDay", { d: day(c.from) })),
      h("span", { class: "num" }, `${t("team.sets")} ${c.wins} – ${c.losses}`));
  }));
}

const STAT = { maps: "trial.maps", deaths: "trial.deaths", specials: "trial.specials" };
/** The team with a player and without them, side by side. */
function compare(p) {
  const cell = (text, best) => h("strong", { class: best ? "best" : null }, text), of = (s) => (s.n ? `${s.wins} / ${s.n}` : "—");
  const rate = (s) => (s.n ? s.wins / s.n : 0), a = p.with?.sets, b = p.without?.sets;
  if (!p.with) return h("p", { class: "muted" }, t("trial.none", { name: p.name }));
  const show = (id, v) => (v == null ? "—" : id === "maps" ? pct(v) : num(v, 1));
  const lean = p.lean === null ? t("trial.never", { name: p.name }) : t(`trial.lean.${p.lean}`, { name: p.name }), sure = p.lean !== "even" && p.stats[0].sure;
  return h("div", { class: "lf-cmp" },
    h("div", { class: "lf-cols", role: "table" }, h("span", {}, t("trial.with", { name: p.name })), h("span", {}), h("span", {}, t("trial.without", { name: p.name })),
      cell(of(a), a.n && b.n && rate(a) > rate(b)), h("span", {}, t("trial.sets")), cell(of(b), a.n && b.n && rate(b) > rate(a)),
      p.stats.map((s) => [cell(show(s.id, s.a), s.better === "with"), h("span", {}, t(STAT[s.id])), cell(show(s.id, s.b), s.better === "without")])),
    h("p", { class: "lf-lean" }, lean), p.lean === null ? null : h("p", { class: "lf-small" }, p.needed ? t("trial.early", { n: p.needed }) : t(sure ? "trial.sure" : "trial.unsure")));
}

export function trialCards(d, ctx, draw) {
  if (!d.tried?.length) return null;
  const off = (p) => ctx.api.post("/api/team/player", { team: d.team.id, id: p.id, on: false }).then(draw);
  return h("div", { class: "lf-tried" }, d.tried.map((p) => h("section", { class: "card" },
    h("div", { class: "between" }, h("h2", {}, p.name), h("span", { class: "lf-chip" }, t("trial.on"))), compare(p),
    h("div", { class: "lf-acts" }, btn(t("trial.stop"), () => off(p))), h("p", { class: "lf-small" }, t("trial.private")))));
}

/** Any player of the team, from the roster: the same comparison, and the switch. */
export async function openPlayer(d, id, ctx, draw) {
  const p = await ctx.api.get(`/api/team/player?team=${d.team.id}&id=${encodeURIComponent(id)}`);
  modal((close) => [h("h2", { style: { paddingRight: "44px" } }, p.name), compare(p),
    h("div", { class: "lf-acts" }, btn(t(p.on ? "trial.stop" : "trial.start"), async () => {
      await ctx.api.post("/api/team/player", { team: d.team.id, id, on: !p.on });
      close();
      draw();
    }, p.on ? "" : "primary")), h("p", { class: "lf-small" }, t("trial.private"))], { class: "modal-why", label: p.name });
}

const MIN = 8;
const tone = (r) => (r >= 0.6 ? "p5" : r >= 0.53 ? "p4" : r >= 0.47 ? "p3" : r >= 0.42 ? "p2" : "p1");
/** Each pair of the team, and what it wins together. */
export function pairsCard(d) {
  const p = d.pairs;
  if (!p || p.players.length < 3) return null;
  const by = new Map(p.cells.flatMap((c) => [[`${c.a}|${c.b}`, c], [`${c.b}|${c.a}`, c]])), nameOf = (id) => p.players.find((x) => x.id === id)?.name ?? "?";
  const n = p.players.length, cell = (a, b) => {
    const c = by.get(`${a.id}|${b.id}`), few = !c || c.n < MIN;
    return h("td", { class: few ? "few" : tone(c.rate), title: t("pairs.cell", { a: a.name, b: b.name, w: c?.wins ?? 0, n: c?.n ?? 0 }) }, few ? (c?.n ? h("small", {}, `${c.wins}/${c.n}`) : "·") : Math.round(c.rate * 100));
  };
  const line = (c, k) => c ? h("div", { class: `lf-pair ${k}` }, h("strong", {}, t("pairs.two", { a: nameOf(c.a), b: nameOf(c.b), r: pct(c.rate), n: c.n })), h("span", { class: "lf-small" }, t(k === "worst" && c.bothLong ? "pairs.long" : `pairs.${k}`))) : null;
  return h("section", { class: "card" }, h("div", { class: "between" }, h("h2", {}, t("pairs.title")), h("span", { class: "dim small-note" }, t("pairs.unit"))),
    h("div", { class: "lf-wide" }, h("table", { class: "lf-pairs num", style: { "--n": n - 1 } },
      h("tbody", {}, p.players.slice(1).map((a, i) => h("tr", {}, h("th", { scope: "row" }, a.name), p.players.slice(0, i + 1).map((b) => cell(a, b)), Array.from({ length: n - 2 - i }, () => h("td", { class: "gone", "aria-hidden": "true" }))))),
      h("tfoot", {}, h("tr", {}, h("td", {}), p.players.slice(0, -1).map((b) => h("th", { scope: "col" }, b.name)))))),
    p.best || p.worst ? h("div", { class: "lf-two" }, line(p.best, "best"), line(p.worst, "worst")) : h("p", { class: "muted small-note" }, t("pairs.none")));
}
