// The players and the teams watched (1.9.5): everybody with a name in a video or a stream. A player's page puts their habits next to those of whoever
// is chosen (you, a teammate, another player watched), with the widest gaps in words and what to look at; a team's page does the same with its
// opponents, another team, or your own.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { num, pct } from "./common.js";
import { emptyState } from "./states.js";
import { weaponIcon } from "../img.js";
import { glyph } from "../glyphs.js";
import { MEASURES, SHARES } from "../vision/player.js";
import { phaseRows, mains } from "./film_parts.js";
import { faceToFace, matchRows, playedList, proLink, teamCard } from "./stream.js";
import { videoTabs } from "./video_tabs.js";

const SHOWN = 3;
const wl = (w, l) => t("player.record", { w, l });

/** The page of two sides next to each other. A name never holds a line break. */
const link = (who, next) => `#/pro/${encodeURIComponent(next ? `${who}\n${next}` : who)}`;
const refOf = (p) => p.ref ?? `p:${p.name}`;

/** A side of a comparison, to choose. `groups`: a name for each, and its list. */
function pick(groups, value, label, go) {
  const all = groups.flatMap(([, l]) => l), opt = (x) => h("option", { value: refOf(x), selected: refOf(x) === value }, x.name);
  return h("select", { class: "input pr-pick", "aria-label": label, onChange: (e) => go?.(e.target.value) },
    // Somebody opened from elsewhere, who is in none of the lists.
    all.some((x) => refOf(x) === value) || !value ? null : opt({ ref: value, name: pick.name ?? "?" }), groups.map(([name, l]) => (!l.length ? null : name ? h("optgroup", { label: name }, l.map(opt)) : l.map(opt))));
}
/** Everybody who can be put next to somebody: the players watched, your teams, those you often play with. */
function people({ players, mates }) {
  const by = new Map();
  for (const m of mates) by.set(m.team, [...(by.get(m.team) ?? []), m]);
  return [[t("pro.players"), players], ...[...by].filter(([team]) => team), [t("pro.often"), by.get(null) ?? []]];
}
const you = () => ["", [{ ref: "me", name: t("pro.you") }]];
const heads = (left, right) => h("div", { class: "pr-versus" }, left, h("span", { class: "muted" }, t("stream.vs")), right);

/** Two players to choose, without going through a page first. */
function twoOf(ctx, all) {
  const l = people(all), first = l.flatMap(([, x]) => x)[0];
  if (!first) return null;
  const left = pick(l, refOf(first), t("pro.left")), right = pick([you(), ...l], "me", t("pro.right"));
  return h("section", { class: "card pr-two" }, h("div", {}, h("h2", {}, t("pro.compareTwo")), h("p", { class: "muted" }, t("pro.compareHelp"))), heads(left, right),
    h("button", { type: "button", class: "btn-small primary", onClick: () => ctx.navigate(link(left.value, right.value)) }, t("pro.compare")));
}

export async function render(root, ctx, arg) {
  const [who, next = ""] = (arg ?? "").split("\n");
  if (/^[pm]:/.test(who)) return await player(root, ctx, who, next);
  if (who.startsWith("t:")) return await team(root, ctx, who.slice(2), next);
  const all = await ctx.api.get("/api/pros"), { players, teams } = all, pc = !ctx.status?.readOnly;
  const go = pc ? h("a", { class: "btn-small primary", href: "#/stream" }, glyph("play", 16), t("pro.go")) : null;
  mount(root, h("div", { class: "page-head" }, h("h1", {}, t("watch.title")), videoTabs("pro")),
    !players.length && !teams.length ? [h("section", { class: "card" }, emptyState({ title: t("pro.none"), text: t("pro.noneHelp"), action: go })), twoOf(ctx, all)] : [
      h("div", { class: "between" }, h("p", { class: "muted pm-lead" }, t("pro.lead")), go), twoOf(ctx, all),
      players.length ? h("section", { class: "card" }, h("h2", {}, t("pro.players")), h("ul", { class: "pr-list" }, players.map((p) => h("li", {}, h("a", { href: proLink("p", p.name) }, h("span", { class: "pr-guns" }, p.weapons.map((w) => weaponIcon(w.img, w.name, 34))), h("strong", {}, p.name), h("span", { class: "muted num" }, [t("common.matches", { n: p.matches }), wl(p.wins, p.matches - p.wins)].join(" · "))))))) : null,
      teams.length ? h("section", { class: "card" }, h("h2", {}, t("pro.teams")), h("ul", { class: "pr-list" }, teams.map((x) => h("li", {}, h("a", { href: proLink("t", x.name) }, h("strong", {}, x.name), h("span", { class: "muted num" }, t("common.matches", { n: x.matches }))))))) : null,
    ]);
}

const gone = (root) => mount(root, h("section", { class: "card" }, emptyState({ title: t("pro.gone"), action: h("a", { class: "btn-small primary", href: "#/pro" }, t("pro.back")) })));
/** The name as a title that can be corrected, in every match at once. */
function nameField(ctx, kind, name) {
  // A teammate's name comes from the game.
  const field = kind === "met" ? h("h1", { class: "pr-name" }, name) : h("input", { class: "input pr-name", value: name, maxlength: kind === "team" ? "40" : "24", "aria-label": t("pro.name"), disabled: !!ctx.status?.readOnly, onChange: async () => {
    const to = field.value.trim();
    if (!to) return void (field.value = name);
    await ctx.api.post("/api/pros/rename", { kind, from: name, to }).catch(() => null);
    ctx.swap(proLink(kind === "team" ? "t" : "p", to));
  } });
  return h("div", { class: "sm-back" }, h("a", { href: "#/pro", class: "rv-back", "aria-label": t("pro.back") }, "←"), field);
}

/** A measure as it is read: a share, seconds, or a number for five minutes. */
const told = (id, v) => (v === null || v === undefined ? "–" : SHARES.has(id) ? pct(v) : id === "life" || id === "held" ? t("film.sec", { n: num(v, id === "held" ? 1 : 0) }) : num(v, 1));

async function player(root, ctx, ref, next) {
  const [d, all] = await Promise.all([ctx.api.get(`/api/pros/player?who=${encodeURIComponent(ref)}&with=${encodeURIComponent(next)}`).catch(() => null), ctx.api.get("/api/pros")]);
  if (!d) return gone(root);
  const o = d.other, right = o?.ref ?? "me", met = ref.startsWith("m:"), list = people(all), go = (a, b) => ctx.swap(link(a, b));
  const wide = d.gaps.slice(0, SHOWN), strong = d.found.filter((x) => x.good).slice(0, 5), weak = d.found.filter((x) => !x.good).slice(0, 5), most = Math.max(1, ...d.found.map((x) => x.n)), who = { name: d.name };
  // Whom to look at: the one who does it better; nothing to look at when it is you.
  const look = (g) => (g.best === 1 && right === "me" ? null : h("p", { class: "muted" }, t(`pro.w.${g.id}`, { name: g.best === 1 ? o.name : d.name })));
  const line = (x) => h("div", { class: ["fr-line", x.good ? "good" : null] }, h("span", {}, t(`film.n.${x.id}`)), h("i", { style: { width: `${(x.n / most) * 100}%` } }), h("b", { class: "num" }, t("film.of", { n: x.n, of: d.films })));
  const plays = h("section", { class: "card" }, h("h2", {}, t("pro.plays")), h("ul", { class: "pr-plays" }, d.weapons.map((w) => h("li", {}, weaponIcon(w.img, w.name, 34), h("strong", {}, w.name || "?"), h("span", { class: "muted num" }, wl(w.wins, w.n - w.wins)))), d.rules.map((r) => h("li", {}, h("span", { class: "pr-dot" }), h("strong", {}, t(`rulesShort.${r.id}`)), h("span", { class: "muted num" }, wl(r.wins, r.n - r.wins))))));
  const killers = d.killers.list.length ? h("section", { class: "card" }, h("h2", {}, t("pro.killers")), h("p", { class: "muted small-note" }, t("pro.killersHelp", { n: d.killers.of })), h("ul", { class: "pr-plays two" }, [...d.killers.list].sort((x, y) => y.n - x.n).slice(0, 6).map((w) => h("li", {}, weaponIcon(w.img, w.name, 34), h("strong", {}, w.name || "?"), h("b", { class: "num" }, w.n))))) : null;
  mount(root, h("div", { class: "page-head" }, nameField(ctx, met ? "met" : "player", d.name), h("div", { class: "pr-head" }, d.weapons.slice(0, 3).map((w) => weaponIcon(w.img, w.name, 44)), h("strong", { class: "num" }, wl(d.wins, d.losses)), h("span", { class: "muted" }, [t("common.matches", { n: d.matches }), d.role ? t(`role.${d.role}`) : null].filter(Boolean).join(" · ")), met ? h("a", { class: "btn-small", href: `#/player/${encodeURIComponent(ref.slice(2))}` }, t("pro.page")) : null)),
    h("div", { class: "pr-grid" },
      h("div", {}, h("section", { class: "card pr-face" }, h("h2", {}, t("pro.compare")),
        // Taking on the left the one who is on the right exchanges them, unless it is you: your side is the right one.
        heads(pick(list, d.ref, t("pro.left"), (v) => go(v, v === right ? d.ref : right)), pick([you(), ...list.map(([n, l]) => [n, l.filter((x) => refOf(x) !== d.ref)])], right, t("pro.right"), (v) => go(d.ref, v))),
        measures(d), h("p", { class: "muted small-note" }, o ? [[t(`pro.on.${o.kind}`, { who: o.name || t("pro.you"), n: o.matches, weapon: o.gun?.name ?? "" }), o.kind !== "watched" && o.films ? t("pro.onFilms", { n: o.films }) : null].filter(Boolean).join(", "), ". "] : null, t("pro.per"), o && o.kind !== "watched" && !o.films ? ` ${t("pro.noFilms")}` : null)), killers),
      h("div", {}, h("section", { class: "card pr-gaps" }, h("h2", {}, t("pro.gaps")), wide.length ? h("ol", {}, wide.map((g) => h("li", {}, h("strong", {}, t(`pro.g.${g.id}.${g.up ? "up" : "down"}`, { ...who, a: told(g.id, g.a), b: told(g.id, g.b) })), look(g)))) : h("p", { class: "muted" }, t(d.films > 1 && (o?.films ?? 0) > 1 ? "pro.gapsNone" : "pro.gapsFew"))), plays)),
    strong.length || weak.length ? h("section", { class: "card fr" }, h("h2", {}, t("pro.habits", who)), h("div", { class: "fm-coach" },
      h("div", {}, strong.length ? h("section", { class: "fm-work" }, h("h3", {}, t("pro.strong")), h("div", { class: "fr-lines" }, strong.map(line))) : null),
      h("div", {}, weak.length ? h("section", { class: "fm-work" }, h("h3", {}, t("pro.weak")), h("div", { class: "fr-lines" }, weak.map(line))) : null)), phaseRows(d.phases, true)) : null,
    d.gear?.length ? h("section", { class: "card" }, h("h2", {}, t("pro.gear")), h("p", { class: "muted small-note" }, t("pro.gearHelp")), h("ul", { class: "pr-plays pr-gear" }, d.gear.map((g) => h("li", {}, weaponIcon(g.weapon?.img, g.weapon?.name ?? "?", 34), h("div", {}, h("strong", {}, g.weapon?.name || "?", " ", h("span", { class: "muted num" }, t("common.matches", { n: g.n }))), h("span", { class: "muted" }, g.mains.map((m) => m?.name ?? "?").join(" · "))), mains(g.mains, 30))))) : null,
    d.list.length ? h("section", { class: "card" }, h("h2", {}, t("pro.list")), playedList(d.list)) : null);
}

/** The same figures for both, one line each; the wide gaps stand out. */
function measures(d) {
  const strong = new Set(d.gaps.map((g) => g.id)), of = d.other?.rates ?? {};
  const guns = (l, side) => h("div", { class: ["pr-guns", side] }, (l ?? []).slice(0, 3).map((w) => weaponIcon(w.img, w.name, 34)));
  return h("div", { class: "sm-face" }, h("div", { class: "sm-row" }, guns(d.weapons, "a"), h("span", {}, t("pro.weapons")), guns(d.other?.weapons, "b")), MEASURES.filter((id) => d.rates[id] !== null || (of[id] ?? null) !== null).map((id) => {
    const x = d.rates[id], y = of[id] ?? null, max = Math.max(x ?? 0, y ?? 0) || 1;
    const half = (v, side) => h("div", { class: ["sm-half", side, strong.has(id) ? "best" : null] }, h("b", { class: "num" }, told(id, v)), h("i", { style: { width: `${((v ?? 0) / max) * 100}%` } }));
    return h("div", { class: "sm-row" }, half(x, "a"), h("span", {}, t(`pro.c.${id}`)), half(y, "b"));
  }));
}

async function team(root, ctx, name, next) {
  const [d, all] = await Promise.all([ctx.api.get(`/api/pros/team?name=${encodeURIComponent(name)}&with=${encodeURIComponent(next)}`).catch(() => null), ctx.api.get("/api/pros")]);
  if (!d) return gone(root);
  const [a, b] = d.teams, right = d.against?.ref ?? "", other = d.against?.name ?? t("pro.opponents"), teams = all.teams.map((x) => ({ ref: x.name, name: x.name })), go = (l, r) => ctx.swap(link(`t:${l}`, r));
  mount(root, h("div", { class: "page-head" }, nameField(ctx, "team", d.name), h("div", { class: "pr-head" }, h("strong", { class: "num" }, wl(d.score[0], d.score[1])), h("span", { class: "muted" }, [t("pro.sets", { n: d.sets }), t("common.matches", { n: d.matches.length })].join(" · ")))),
    a.films ? [h("section", { class: "card pr-teams" }, h("h2", {}, t("pro.compare")), heads(pick([["", teams]], d.name, t("pro.left"), (v) => go(v, v === right ? d.name : right)), pick([["", [{ ref: "", name: t("pro.opponents") }]], [t("pro.teams"), teams.filter((x) => x.ref !== d.name)], [t("pro.myTeams"), all.own]], right, t("pro.right"), (v) => go(d.name, v))), faceToFace(a, b)),
      h("div", { class: "sm-both" }, teamCard(a, d.name), teamCard(b, other))] : h("section", { class: "card" }, h("p", { class: "muted" }, t("stream.noFilm"))),
    h("section", { class: "card" }, h("h2", {}, t("stream.matches")), matchRows({ a: d.name, b: "", matches: d.matches })));
}
