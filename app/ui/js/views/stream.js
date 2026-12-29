// Reading a stream (1.9.5): a tournament's cast, a league, a streamer. The player shows the window it plays in; the match is followed for both
// teams, in their own inks: who stands, who has what, where the objective is, what is happening and what it is worth. Each match is kept in
// its set, and the set ends with what each team does well and what gives way.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime, fmtDuration } from "../format.js";
import { L, num, replayLine } from "./common.js";
import { emptyState } from "./states.js";
import { weaponIcon } from "../img.js";
import { glyph } from "../glyphs.js";
import { armoury, arms } from "../film_scan.js";
import { canWatch } from "../stream_reader.js";
import { followStream, followWhom, freshSet, nameTeams, startStream, stopStream, streamNow, swapSides, thisOne } from "../stream_session.js";
import { flip } from "../vision/coach.js";
import { canMini } from "../mini.js";
import { openStreamMini } from "../stream_mini.js";
import { timeline } from "./film_parts.js";
import { stagesWithPlan } from "./film_plan.js";
import { nameTag } from "../name_tag.js";
import { stageNo } from "../plans.js";
import { weakList } from "./prep.js";
import { board, chips, eightNow, feedNow, nextNow, nowOf, ordersNow } from "./match_now.js";
import { afterMatch } from "./after_match.js";
import { livePlan } from "./live_plan.js";
import { inks, modeOf } from "./stream_board.js";
import { videoTabs } from "./video_tabs.js";

/** Between two drawings of the board, and of the strip of time, in milliseconds. */
const DRAW = 100, STRIP = 2500;
/** How many lines of what is happening are shown at once. */
const LINES = 9;
/** How many of your own matches, recognised on the way, are listed. */
const OWNS = 6;
export async function render(root, ctx, id) {
  if (id) return await one(root, ctx, id);
  const box = h("div", { class: "sm" }), past = h("div", {}), pc = !ctx.status?.readOnly;
  mount(root, h("div", { class: "page-head" }, h("h1", {}, t("watch.title")), videoTabs("stream")), box, past);
  const list = async () => {
    const { sets } = await ctx.api.get("/api/watched").catch(() => ({ sets: [] })), here = streamNow().reader ? streamNow().set?.id : null;
    setList(past, sets.filter((s) => s.id !== here));
  };
  await list();
  if (!pc || !canWatch()) {
    mount(box, h("section", { class: "card lw-plain" }, h("span", { class: "lw-sign", "aria-hidden": "true" }, glyph("studio", 40)), h("div", {}, h("h2", {}, t("stream.onPc")), h("p", { class: "muted" }, t("stream.onPcHelp")))));
    return;
  }
  return watching(ctx, box, list);
}

/** What the page shows while a stream is read, and before. */
function watching(ctx, box, again) {
  let kind = "", now = null, all = false, guns = new Map(), report = null, asking = false;
  arms().then((x) => (guns = new Map(x.weapons.map((w) => [w.weaponId, w])))).catch(() => {});
  // Their pictures are read meanwhile: the eight are known as soon as a match shows them.
  armoury().catch(() => {});
  const maps = new Map();
  stagesWithPlan(ctx).then((l) => l.forEach((s) => maps.set(stageNo(s.id), s.name))).catch(() => {});
  const preview = h("canvas", { width: 640, height: 360, class: "sm-preview", "aria-label": t("stream.preview") });

  async function begin() {
    if (asking) return;
    asking = true;
    const ok = await startStream();
    asking = false;
    if (ok) again();
  }
  function draw() {
    const s = streamNow(), next = modeOf(s), key = `${next}|${s.set?.id ?? ""}|${s.follow.kind}|${s.which.length}|${next === "read" ? "" : s.after?.key ?? ""}`;
    if (s.reader && s.reader.preview !== preview) s.reader.preview = preview;
    if (key !== kind || s.report !== report) {
      kind = key;
      report = s.report;
      now?.stop?.();
      now = next === "off" ? start() : page(s, next);
    }
    now?.state?.(s);
  }

  /** The name of the player followed, those already known proposed. */
  function whom() {
    const known = h("datalist", { id: "pros" }), field = h("input", { class: "input sm-name", value: streamNow().follow.name, maxlength: "24", list: "pros", placeholder: t("stream.player"), "aria-label": t("stream.player"), autocomplete: "off", onChange: () => followWhom("player", field.value.trim()) });
    ctx.api.get("/api/pros").then((r) => known.append(...r.players.map((p) => h("option", { value: p.name })))).catch(() => {});
    return [field, known];
  }
  function start() {
    const f = streamNow().follow, two = f.kind === "set";
    const choice = (kind, name, help) => h("button", { type: "button", "aria-pressed": String(f.kind === kind), onClick: () => followWhom(kind) }, h("strong", {}, t(name)), h("span", {}, t(help)));
    mount(box, h("section", { class: "card sm-start" }, h("div", {}, h("h2", {}, t("stream.title")), h("p", { class: "muted" }, t("stream.help")),
      h("div", { class: "sm-mode", role: "group", "aria-label": t("film.followed") }, choice("set", "stream.two", "stream.twoHelp"), choice("player", "stream.solo", "stream.soloHelp")), two ? null : h("div", { class: "sm-solo" }, whom()),
      h("ol", { class: "sm-steps" }, [1, 2, 3].map((n) => h("li", {}, h("b", { class: "num" }, n), h("span", {}, t(`stream.s${n}`))))),
      h("button", { type: "button", class: "btn-glow sm-go", onClick: begin }, t("stream.start")), h("p", { class: "muted small-note" }, t("stream.privacy"))), picture()));
    return null;
  }

  function page(s, m) {
    const b = m === "read" ? board() : null, coming = m === "next" ? nextNow() : null, just = chips(), table = eightNow(), feed = feedNow(LINES), map = m === "read" ? livePlan() : null, todo = m === "read" ? ordersNow() : null, time = h("div", { class: "sm-time" }), rule = h("span", { class: "tag-pill" }), clock = h("span", { class: "sm-clock num" }), tip = h("p", { class: "sm-tip", role: "status", hidden: true });
    const name = (i) => h("input", { class: "input sm-name", value: s.set[i ? "b" : "a"], maxlength: "40", placeholder: t(i ? "stream.teamB" : "stream.teamA"), "aria-label": t(i ? "stream.teamB" : "stream.teamA"), onChange: () => nameTeams(names[0].value.trim(), names[1].value.trim()) }), names = [name(0), name(1)];
    const solo = s.follow.kind === "player", score = s.report?.score ?? [0, 0], box1 = h("section", { class: "card sm-live" });
    const ask = s.which[0], title = !solo ? h("div", { class: "sm-teams" }, names[0], h("strong", { class: "sm-score num", "aria-label": t("stream.score") }, `${score[0]} – ${score[1]}`), names[1])
      : [h("div", { class: "sm-solo" }, whom(), s.report ? [h("strong", { class: "sm-score num" }, t("player.record", { w: s.report.wins, l: s.report.losses })), h("a", { class: "btn-small", href: proLink("p", s.report.name) }, t("pro.page"))] : null),
        ask ? h("div", { class: "sm-which" }, h("strong", {}, t("pro.which", { name: s.follow.name || t("stream.someone") })), h("div", {}, ask.weapons.map((id, k) => h("button", { type: "button", "aria-label": guns.get(id)?.weaponName ?? String(k + 1), onClick: () => thisOne(ask.key, k) }, weaponIcon(guns.get(id)?.weaponImg ?? null, guns.get(id)?.weaponName ?? "?", 40))))) : null];
    const plain = { search: ["zoom", "search"], wait: ["play", "wait"], still: ["pause", "still"] }[m];
    mount(box1, title,
      b ? [b.el, todo.el, just.el, h("div", { class: "sm-under" }, rule, clock, solo ? null : h("button", { type: "button", class: "btn-small", onClick: swapSides }, t("stream.swap")))] : coming ? coming.el : h("div", { class: "sm-plain", role: "status" }, h("span", { class: "lw-sign", "aria-hidden": "true" }, glyph(plain[0], 34)), h("div", {}, h("h2", {}, t(`stream.${plain[1]}`)), h("p", { class: "muted" }, t(`stream.${plain[1]}Help`)))),
      time);
    const show = h("label", { class: "sm-all" }, h("input", { type: "checkbox", checked: all, onChange: (e) => {
      all = e.target.checked;
      now.state(streamNow());
    } }), t("stream.all"));
    const side = h("aside", { class: "sm-side" }, h("section", { class: "card" }, preview, tip, h("div", { class: "sm-do" },
      canMini() ? h("button", { type: "button", class: "btn-small primary sm-out", title: t("stream.miniHelp"), onClick: () => openStreamMini() }, glyph("small", 16), t("mini.title")) : null,
      h("button", { type: "button", class: "btn-small", onClick: begin }, t("stream.change")), h("button", { type: "button", class: "btn-small", onClick: () => streamNow().reader?.retry() }, t("stream.again")),
      solo ? null : h("button", { type: "button", class: "btn-small", onClick: () => freshSet().then(again) }, t("stream.fresh")), h("button", { type: "button", class: "btn-small", onClick: () => {
        stopStream();
        again();
      } }, t("stream.stop")))));
    const said = h("div", { class: "sm-owns", role: "status" });
    mount(box, h("div", { class: "sm-grid" }, h("div", { class: "sm-main" }, box1, m !== "read" && s.after ? afterMatch(s.after, solo ? [s.follow.name ? t("pro.teamOf", { name: s.follow.name }) : t("stream.teamA"), t("film.theirTeam")] : [s.set.a || t("stream.teamA"), s.set.b || t("stream.teamB")]) : null, map?.el, m === "read" ? h("section", { class: "card" }, h("div", { class: "between" }, h("h2", {}, t("stream.feed")), show), feed.el) : null, m === "read" ? h("section", { class: "card" }, h("h2", {}, t("film.eight")), table.el) : null,
      solo ? (s.report ? h("section", { class: "card" }, h("h2", {}, t("stream.playerMatches")), playedList(s.report.list.slice(0, 8))) : null)
        : s.report?.matches?.length ? h("section", { class: "card" }, h("div", { class: "between" }, h("h2", {}, t("stream.matches")), h("a", { class: "btn-small", href: `#/stream/${s.set.id}` }, t("stream.report"))), matchRows(s.report)) : null, said), side));
    let drawn = 0, clocked = "";
    /** What the two teams and the eight are called. */
    const words = (x, c) => ({ team: (i) => (solo ? (i ? t("film.theirTeam") : x.follow.name ? t("pro.teamOf", { name: x.follow.name }) : t("stream.teamA")) : x.set[i ? "b" : "a"] || t(i ? "stream.teamB" : "stream.teamA")), name: (k) => c.names?.[k] || (guns.get(c.weapons[k])?.weaponName ?? t("stream.someone")) });
    return {
      stop: () => map?.stop(),
      state(x) {
        const r = x.reader, c = x.cur, why = !r || m === "still" ? "" : r.stopped ? "still" : r.rect && !r.fine && r.state === "read" ? "small" : "";
        if (tip.dataset.why !== why) {
          tip.dataset.why = why;
          tip.hidden = !why;
          mount(tip, why === "still" ? [h("strong", {}, t("stream.still")), t("stream.stillHelp")] : why ? t("stream.small") : null);
        }
        // Your own matches met on the way: their film went to them. Drawn once, or a code just copied would not say so.
        const met = `${x.own.length}|${x.short}`;
        if (said.dataset.met !== met) {
          said.dataset.met = met;
          mount(said, x.own.slice(-OWNS).reverse().map((m) => h("div", { class: "sm-own" }, h("span", { class: "tag-pill win" }, t("live.yours")), h("a", { href: `#/match/${encodeURIComponent(m.key)}`, title: t("stream.own") }, [t(`rulesShort.${m.rule}`), m.stage, fmtDateTime(m.playedAt, L())].join(" · ")), replayLine(m))), x.short ? h("p", { class: "muted small-note" }, t("stream.short")) : null);
        }
        if (coming && x.next) coming.set({ ...x.next, stage: maps.get(x.next.stage) ?? null }, words(x, { weapons: [] }).team);
        if (!b || !c) return;
        const f = c.flip && !solo ? flip(c.film) : c.film;
        for (const [k, v] of Object.entries(inks(f))) box.style.setProperty(k, v);
        rule.textContent = [c.rule ? t(`rulesShort.${c.rule}`) : null, maps.get(c.stage)].filter(Boolean).join(" · ") || "…";
        b.guns(c, guns);
        const { team, name } = words(x, c);
        feed.set(c, { all, team, name, guns });
        table.set(c, guns, f.len);
        map?.set(solo ? { ...c, flip: false } : c, f, { guns, name });
        if (performance.now() - drawn > STRIP) {
          drawn = performance.now();
          mount(time, timeline(asMatch(f, c.weapons, guns, c.names, "draw", c.tags), -1));
        }
      },
      tick() {
        const x = streamNow(), c = x.cur, r = x.reader;
        if (!b || !c || !r) return;
        const at = r.time(), sec = at === null ? 0 : Math.max(0, at + c.L), w = nowOf(r.watcher, r.fine, c.L), word = r.still() ? t("live.paused") : r.watcher.again ? t("stream.seen") : "", text = `${fmtDuration(sec)}|${word}`;
        if (text !== clocked) {
          clocked = text;
          mount(clock, fmtDuration(sec), word ? h("em", {}, word) : null);
        }
        b.set(c, w, sec);
        map?.tick(sec);
        const { team, name } = words(x, c);
        todo.set(c, c.flip && !solo ? flip(c.film) : c.film, sec, { team, name, only: solo ? (c.place !== null && c.place > 3 ? 1 : 0) : null });
        just.set(c, w?.moments ?? [], { n: guns.size, name, team, rule: c.rule, special: (k) => guns.get(c.weapons[k])?.special?.name ?? null, icon: (k) => weaponIcon(guns.get(c.weapons[k])?.weaponImg ?? null, name(k), 26) });
      },
    };
  }

  const stop = followStream(draw), timer = setInterval(() => !document.hidden && now?.tick?.(), DRAW);
  draw();
  return () => {
    stop();
    now?.stop?.();
    clearInterval(timer);
    const r = streamNow().reader;
    if (r?.preview === preview) r.preview = null;
  };
}

/** A film as the pages of the films want it: eight places without names, each with its weapon. */
export function asMatch(film, weapons, guns, names = null, outcome = "draw", tags = null) {
  return { film, outcome, own: false, views: [], duration: film.len, players: Array.from({ length: 8 }, (_, ord) => {
    const w = guns.get(weapons[ord]);
    return { ord, team: film.who.indexOf(ord) < 4 ? "us" : "them", isSelf: false, name: names?.[ord] || "", ...(!names?.[ord] && tags?.[ord] ? { tag: tags[ord] } : {}), weaponId: weapons[ord] ?? "", weaponName: w?.weaponName ?? "?", weaponImg: w?.weaponImg ?? null, role: w?.role ?? null, special: w?.special ?? null };
  }) };
}

/** The page of a player or of a team. @param {"p" | "t"} kind */
export const proLink = (kind, name) => `#/pro/${encodeURIComponent(`${kind}:${name}`)}`;
/** The matches of a player watched, each with what they did in it. */
export const playedList = (list) => h("ol", { class: "pr-matches" }, list.map((m) => h("li", { class: m.outcome }, h("a", { href: `#/watch/${m.key}` }, weaponIcon(m.weapon?.img ?? null, m.weapon?.name ?? "?", 34),
  h("strong", {}, [t(`rulesShort.${m.rule}`), m.stage].filter(Boolean).join(" · ")), h("span", { class: "num" }, m.deaths === null ? "" : t(m.kills === null ? "pro.ds" : "pro.kds", { k: m.kills ?? 0, d: m.deaths, s: m.specials })), h("span", { class: "muted num" }, [fmtDuration(m.duration), fmtDateTime(m.at, L())].join(" · "))))));
/** The matches of a set, the first team on the left; `against`: the other one, when it changes from one match to the next. */
export function matchRows(s) {
  const four = (l) => h("span", {}, l.map((w) => weaponIcon(w?.img, w?.name ?? "?", 28)));
  return h("ol", { class: "sm-matches" }, s.matches.map((m, i) => h("li", {}, h("a", { href: `#/watch/${m.key}` }, h("b", { class: "num" }, i + 1), h("span", { class: "sm-rule" }, t(`rulesShort.${m.rule}`), m.stage ? h("small", {}, m.stage) : null),
    h("div", { class: ["wt-weapons", "sm-duel"] }, four(m.weapons.slice(0, 4)), h("strong", { class: "num" }, m.left[0] === null && m.left[1] === null ? "–" : `${m.left[0] ?? "–"} | ${m.left[1] ?? "–"}`), four(m.weapons.slice(4))),
    h("span", { class: "sm-won" }, m.won === null ? "–" : t("stream.wonBy", { name: (m.won ? m.against || s.b : s.a) || t(m.won ? "stream.teamB" : "stream.teamA") })), h("span", { class: "muted num" }, fmtDuration(m.duration))))));
}
/** The sets already read. */
function setList(el, sets) {
  if (!sets.length) return mount(el);
  mount(el, h("section", { class: "card" }, h("h2", {}, t("stream.past")), h("ul", { class: "wt-kept" }, sets.map((s) => h("li", {}, h("a", { href: `#/stream/${s.id}` },
    h("strong", { class: "sm-title" }, h("span", {}, s.a || t("stream.teamA")), h("b", { class: "num" }, `${s.score[0]} – ${s.score[1]}`), h("span", {}, s.b || t("stream.teamB"))),
    h("span", { class: "muted" }, [t("common.matches", { n: s.matches.length }), fmtDateTime(s.at, L())].join(" · "))))))));
}

/** One set: its matches, then both teams next to each other. */
async function one(root, ctx, id) {
  const s = await ctx.api.get(`/api/watched/sets/${encodeURIComponent(id)}`).catch(() => null), pc = !ctx.status?.readOnly;
  if (!s) return mount(root, h("section", { class: "card" }, emptyState({ title: t("watch.gone"), action: h("a", { class: "btn-small primary", href: "#/stream" }, t("stream.back")) })));
  const name = (i) => (i ? s.b : s.a) || t(i ? "stream.teamB" : "stream.teamA");
  const field = (i) => h("input", { class: "input sm-name", value: i ? s.b : s.a, maxlength: "40", placeholder: t(i ? "stream.teamB" : "stream.teamA"), "aria-label": t(i ? "stream.teamB" : "stream.teamA"), disabled: !pc, onChange: async () => {
    await ctx.api.post(`/api/watched/sets/${encodeURIComponent(id)}`, { a: fields[0].value.trim(), b: fields[1].value.trim() }).catch(() => null);
    await one(root, ctx, id);
  } }), fields = [field(0), field(1)];
  const [a, b] = s.teams;
  mount(root, h("div", { class: "page-head" }, h("div", { class: "sm-back" }, h("a", { href: "#/stream", class: "rv-back", "aria-label": t("stream.back") }, "←"), h("h1", {}, `${name(0)} – ${name(1)}`)), h("span", { class: "muted" }, fmtDateTime(s.at, L()))),
    h("section", { class: "card" }, h("div", { class: "sm-teams" }, fields[0], h("strong", { class: "sm-score num" }, `${s.score[0]} – ${s.score[1]}`), fields[1]), matchRows(s)),
    a.films ? [h("section", { class: "card" }, h("h2", {}, t("stream.sideBySide")), faceToFace(a, b)), h("div", { class: "sm-both" }, [a, b].map((x, i) => teamCard(x, name(i))))] : h("section", { class: "card" }, h("p", { class: "muted" }, t("stream.noFilm"))));
}

const share = ([n, of]) => (of ? n / of : null);
/** Both teams on the same figures, one line each: the better one stands out. */
export function faceToFace(a, b) {
  const of = (p) => (p[1] ? t("stream.of", { n: p[0], of: p[1] }) : "–"), sec = (v) => (v === null ? "–" : t("film.sec", { n: v })), fights = (x) => [x.fights[0], x.fights[0] + x.fights[1] + x.fights[2]];
  // Each line: how to read it for a team, and whether more is better.
  const rows = [
    ["fights", (x) => share(fights(x)), (x) => of(fights(x)), 1], ["opened", (x) => share([x.opened[0][0], x.opened[0][0] + x.opened[1][0]]), (x) => of([x.opened[0][0], x.opened[0][0] + x.opened[1][0]]), 1],
    ["more", (x) => (x.films ? x.more / x.films : null), (x) => (x.films ? fmtDuration(x.more / x.films) : "–"), 1], ["takes", (x) => (x.takes[0] ? x.takes[1] / x.takes[0] : null), (x) => (x.takes[0] ? num(x.takes[1] / x.takes[0], 0) : "–"), 1],
    ["adv", (x) => share([x.adv[1], x.adv[0]]), (x) => of([x.adv[1], x.adv[0]]), 1], ["regroup", (x) => x.regroup, (x) => sec(x.regroup), -1],
    ["duo", (x) => share([x.duo[0], x.duo[0] + x.solo[0]]), (x) => of([x.duo[0], x.duo[0] + x.solo[0]]), 1], ["lost", (x) => share(x.lost), (x) => of(x.lost), -1],
  ];
  return h("div", { class: "sm-face" }, rows.map(([id, v, text, good]) => {
    const x = v(a), y = v(b), max = Math.max(x ?? 0, y ?? 0) || 1, win = x === null || y === null || x === y ? null : (x - y) * good > 0 ? 0 : 1;
    const half = (w, i, el) => h("div", { class: ["sm-half", i ? "b" : "a", win === i ? "best" : null] }, h("b", { class: "num" }, text(el)), h("i", { style: { width: `${((w ?? 0) / max) * 100}%` } }));
    return h("div", { class: "sm-row" }, half(x, 0, a), h("span", {}, t(`stream.c.${id}`)), half(y, 1, b));
  }));
}

/** One of the two teams: its weapons with who falls first, what works, what gives way and what to do about it. */
export function teamCard(x, name) {
  return h("section", { class: "card sm-team" }, h("h2", {}, name), h("ul", { class: "sm-guns" }, x.weapons.map((w) => h("li", {}, weaponIcon(w.img, w.name || "?", 40), h("div", {}, h("strong", {}, w.name || "?"), h("span", { class: "muted" }, [w.role ? t(`role.${w.role}`) : null, t("common.matches", { n: w.n }), t("stream.perMatch", { d: num(w.deaths / w.n, w.n > 1 ? 1 : 0), s: num(w.specials / w.n, w.n > 1 ? 1 : 0) })].filter(Boolean).join(" · ")),
    w.group >= 3 && w.first / w.group >= 0.4 ? h("span", { class: "sm-first" }, t("stream.first", { n: w.first, of: w.group })) : null)))),
  // Who they are, when the map was opened or the names are known: the same player whatever they take.
  x.players?.length ? h("div", { class: "fm-work" }, h("h3", {}, t("stream.players")), h("ul", { class: "sm-guns sm-who4" }, x.players.map((p) => h("li", {}, h("span", { class: "sm-took" }, p.weapons.slice(0, 3).map((w) => weaponIcon(w?.img, w?.name ?? "?", 30))),
    h("div", {}, p.name ? h("strong", {}, p.name) : nameTag(p.tag, t("stream.someone")), h("span", { class: "muted" }, [t("common.matches", { n: p.n }), t("stream.perMatch", { d: num(p.deaths / p.n, p.n > 1 ? 1 : 0), s: num(p.specials / p.n, p.n > 1 ? 1 : 0) })].join(" · ")),
      p.group >= 3 && p.first / p.group >= 0.4 ? h("span", { class: "sm-first" }, t("stream.first", { n: p.first, of: p.group })) : null)))), x.players.some((p) => !p.name) ? h("p", { class: "muted small-note" }, t("stream.playersHelp")) : null) : null,
  x.pairs?.length ? h("div", { class: "fm-work" }, h("h3", {}, t("stream.pairs")), h("div", { class: "fr-pairs" }, x.pairs.map((p) => h("div", { class: "fr-pair" }, h("span", { class: "fr-sp" }, weaponIcon(p.a.img, p.a.name, 32), weaponIcon(p.b.img, p.b.name, 32)),
    h("div", {}, h("strong", {}, `${p.a.name} + ${p.b.name}`), h("span", { class: "muted" }, t("film.wonOf", { n: p.won, of: p.won + p.lost }))))))) : null,
  x.good.length ? h("div", { class: "fm-work" }, h("h3", {}, t("film.well")), h("ul", { class: "pp-weak" }, x.good.map((f) => h("li", {}, h("strong", {}, t(`film.n.${f.id}`)), x.films > 1 ? h("span", { class: "muted num" }, t("report.of", { n: f.n, of: x.films })) : null)))) : null,
  x.weak.length ? h("div", { class: "fm-work" }, h("h3", {}, t("report.theirs")), weakList(x.weak, x.films)) : null);
}

/** A window with a match in it, and what SPLATS makes of it: a drawing of our own. */
function picture() {
  const dot = (x, c, o = 1) => h("circle", { cx: x, cy: 44, r: 11, fill: c, opacity: o }), bar = (y, a, w, c) => h("rect", { x: a, y, width: w, height: 9, rx: 4.5, fill: c });
  return h("svg", { viewBox: "0 0 420 300", class: "sm-picture", "aria-hidden": "true" },
    h("rect", { x: 10, y: 10, width: 400, height: 180, rx: 18, fill: "var(--surface-2)" }), h("rect", { x: 172, y: 28, width: 76, height: 32, rx: 9, fill: "var(--bg)" }), h("text", { x: 210, y: 50, "text-anchor": "middle", fill: "var(--text)", "font-size": 18, "font-weight": 900 }, "2:41"),
    [40, 72, 104, 136].map((x, i) => dot(x, "#ffd23d", i === 1 ? 0.25 : 1)), [284, 316, 348, 380].map((x) => dot(x, "#7a5cff")),
    h("path", { d: "M26 172C90 120 130 168 190 132S320 96 394 150V172Z", fill: "#ffd23d", opacity: 0.5 }), h("path", { d: "M200 172C250 130 300 170 394 122V172Z", fill: "#7a5cff", opacity: 0.6 }),
    h("path", { d: "M210 196v22m-9-9 9 9 9-9", stroke: "var(--win)", "stroke-width": 5, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" }),
    [[240, 20, 160, "#ffd23d"], [240, 210, 60, "#ffd23d"], [240, 300, 100, "#ffd23d"], [258, 20, 90, "#7a5cff"], [258, 140, 130, "#7a5cff"], [258, 296, 104, "#7a5cff"], [276, 20, 230, "#ffd23d"], [276, 280, 120, "#ffd23d"]].map(([y, a, w, c]) => bar(y, a, w, c)));
}
