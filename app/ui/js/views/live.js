// What is on screen, through OBS (1.9.5), here or on the phone next to the TV. A replay, or a match being watched, is followed as it plays, the way a
// stream is (1.9.7): both teams with their names, what has just happened, the eight players, what is going on. One of the player's own is recognised: its
// numbers come with it, and its film runs along when it was read: what comes next, what to work on. While a match is being played, nothing is said of it.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime, fmtDuration } from "../format.js";
import { L, replayLine } from "./common.js";
import { weaponIcon } from "../img.js";
import { glyph } from "../glyphs.js";
import { placeOf } from "../vision/facts.js";
import { pick } from "../vision/coach.js";
import { arms } from "../film_scan.js";
import { cast, found, moments, timeline, told } from "./film_parts.js";
import { eyesBar } from "./film_views.js";
import { liveSetup } from "./live_setup.js";
import { board, chips, eightNow, feedNow, nextNow, ordersNow } from "./match_now.js";
import { asMatch } from "./stream.js";
import { inks } from "./stream_board.js";
import { videoTabs } from "./video_tabs.js";

/** Between two questions to the engine, on this PC then from a phone; between two drawings; between two strips of time, in milliseconds. */
const ASK = { watch: 180, phone: 400, other: 1200, hidden: 5000 }, DRAW = 100, STRIP = 2500;
/** How many moments to come are listed, and from when one is about to happen, in seconds; how many lines of what is going on. */
const COMING = 4, SOON = 4, LINES = 8;
const PLAIN = ["no_obs", "no_picture", "idle"];

export async function render(root, ctx) {
  const pc = !ctx.status?.readOnly, body = h("div", { class: "lw sm" });
  let s = null, got = 0, gone = false, asking = 0, drawing = 0, now = null;
  mount(root, h("div", { class: "page-head" }, h("h1", {}, t("watch.title")), videoTabs("live")), body);

  const say = (path, over = {}) => ctx.api.post(`/api/live${path}`, over).then(take, () => {});
  /** The time of the match on the picture, between two answers as well. */
  const time = () => (s.still || s.away ? s.t : s.t + (performance.now() - got) / 1000);
  function take(next) {
    if (gone || !next?.mode) return;
    const before = s;
    // The film so far comes only when it has changed.
    if (next.mode === "watch" && !next.scene && next.n !== null && next.n === before?.scene?.n) next.scene = before.scene;
    s = next;
    got = performance.now();
    if (!before || before.mode !== s.mode || before.obs !== s.obs || before.kept !== s.kept || before.on !== s.on || before.match?.key !== s.match?.key || (before.guesses?.length ?? 0) !== (s.guesses?.length ?? 0) || !before.next !== !s.next) draw();
    else now?.state();
  }
  async function ask() {
    const from = performance.now(), next = await ctx.api.get(`/api/live?n=${s?.scene?.n ?? -1}`).catch(() => null);
    if (gone) return;
    if (next) {
      take(next);
      got = (from + performance.now()) / 2;
    }
    asking = setTimeout(ask, document.hidden ? ASK.hidden : s?.mode === "watch" ? (pc ? ASK.watch : ASK.phone) : ASK.other);
  }

  function draw() {
    now?.stop?.();
    now = null;
    if (s.mode === "watch") return (now = match(ctx, body, () => s, time, pc, (key) => say("/choose", { key })));
    // Who plays the match that comes (1.9.8).
    const coming = s.next ? nextNow() : null, side = (i) => t(i ? "now.right" : "now.left");
    if (coming) {
      coming.set(s.next, side);
      now = { tick() {}, state: () => s.next && coming.set(s.next, side) };
    }
    const plain = (name, icon, ...more) => h("section", { class: ["card lw-plain", s.mode] }, h("span", { class: "lw-sign", "aria-hidden": "true" }, glyph(icon, 40)), h("div", { role: "status" }, h("h2", {}, t(`live.${name}`)), h("p", { class: "muted" }, t(`live.${name}Help`))), more);
    const kept = s.kept && pc && s.mode !== "play" ? h("section", { class: "card lw-kept" }, h("p", {}, h("strong", {}, t("live.kept"))), h("button", { type: "button", class: "btn-small primary", onClick: async (e) => {
      e.target.disabled = true;
      const r = await ctx.api.post("/api/live/keep", {}).catch(() => null);
      if (r?.key) ctx.navigate(`#/watch/${r.key}`);
    } }, t("live.keep"))) : null;
    // A match being played takes one line, never the page: nothing of it is shown.
    const state = coming ? h("section", { class: "card" }, coming.el) : s.mode === "play" ? h("p", { class: "lw-line muted", role: "status" }, t("live.playLine"), pc ? h("button", { type: "button", class: "btn-small", onClick: () => say("/say") }, t("live.replay")) : null)
      : PLAIN.includes(s.mode) ? {
        no_obs: () => plain(s.obs === "bad_password" ? "badPassword" : "noObs", "studio", pc ? h("a", { class: "btn-small", href: "#/studio/obs" }, t("live.link")) : null),
        no_picture: () => plain("noPicture", "mute"), idle: () => plain("idle", "play"),
      }[s.mode]() : h("section", { class: "card lw-plain" }, h("span", { class: "lw-sign", "aria-hidden": "true" }, glyph("studio", 40)), h("div", {}, h("h2", {}, t("live.off")), h("p", { class: "muted" }, t("live.offHelp")), pc ? null : h("p", {}, h("strong", {}, t("live.onPc")))));
    mount(body, kept, state, pc ? h("section", { class: "card" }, liveSetup(ctx, s, take)) : null);
  }

  drawing = setInterval(() => !document.hidden && now?.tick(), DRAW);
  await ask();
  return () => {
    gone = true;
    now?.stop?.();
    clearTimeout(asking);
    clearInterval(drawing);
  };
}

const named = (m) => [t(`rulesShort.${m.rule}`), m.stage, fmtDateTime(m.playedAt, L())].join(" · ");

/** The match on the picture. Drawn once: only what changes in it is written again. */
function match(ctx, body, get, time, pc, choose) {
  const s0 = get(), m = s0.match, b = board(), todo = ordersNow(), just = chips(), table = eightNow(), feed = feedNow(LINES), clock = h("span", { class: "lw-clock" }), rule = h("span", { class: "muted" }), strip = h("div", { class: "sm-time" }), ask = h("div", { class: "lw-ask" }), gone = h("p", { class: "muted lw-away", role: "status", hidden: true }, t("now.away"));
  const extra = m ? h("div", { class: "lw-extra" }) : null, wait = h("p", { class: "muted" }, t("now.wait")), main = h("div", { class: "lw-main", hidden: true }, b.el, todo.el, just.el, gone);
  const more = h("div", { class: "lw-more", hidden: true }, h("section", { class: "card" }, h("h2", {}, t("film.eight")), table.el), h("section", { class: "card" }, h("h2", {}, t("stream.feed")), feed.el));
  mount(body, h("section", { class: "card lw-watch" },
    h("div", { class: "between" }, m ? h("div", {}, h("span", { class: "tag-pill win" }, t("live.yours")), h("h2", {}, h("a", { href: `#/match/${encodeURIComponent(m.key)}` }, named(m))), replayLine(m)) : h("div", {}, h("h2", {}, t("live.unknown")), rule), clock),
    wait, main, ask, extra, strip), more);
  if (!m && pc && s0.guesses.length) mount(ask, h("strong", {}, t("live.which")), s0.guesses.map((g) => h("button", { type: "button", class: "btn-small", onClick: () => choose(g.key) }, named(g))));

  let guns = new Map(), drawn = 0, clocked = "", along = null, off = false;
  arms().then((x) => {
    guns = new Map(x.weapons.map((w) => [w.weaponId, w]));
    drawn = 0;
    if (!off) state();
  }).catch(() => {});
  if (m) ctx.api.get(`/api/film/${encodeURIComponent(m.key)}`).then((d) => {
    const who = d.players.find((p) => p.isSelf)?.ord ?? 0;
    // The whole film takes the place of the strip that was being drawn: never the two of them.
    if (!off && d.film && placeOf(d.film, who) !== null) along = runs(d, who, extra), mount(strip);
  }).catch(() => {});

  const name = (c) => (k) => c.names?.[k] || (guns.get(c.weapons[k])?.weaponName ?? t("stream.someone"));
  /** Whose team is on which side, when one of the eight is the player. */
  const team = (c) => (i) => (c.me === null || c.me === undefined ? t(i ? "now.right" : "now.left") : (c.me < 4) === !i ? t("match.myTeam") : t("match.enemy"));
  function state() {
    const s = get(), c = s.scene;
    if (s.mode !== "watch" || !c) return;
    if (main.hidden) main.hidden = more.hidden = false, wait.hidden = true;
    for (const [k, v] of Object.entries(inks(c.film))) body.style.setProperty(k, v);
    if (!m) rule.textContent = [c.rule ? t(`rules.${c.rule}`) : null, s.stage].filter(Boolean).join(" · ") || t("live.unknownHelp");
    b.guns(c, guns);
    b.set(c, s, s.t);
    gone.hidden = !s.away;
    main.classList.toggle("away", s.away);
    // What each team should do now (1.9.8): of a match that is watched, never of one being played.
    todo.set(c, c.film, s.t, { team: team(c), name: name(c) });
    just.set(c, s.moments, { n: guns.size, name: name(c), special: (k) => guns.get(c.weapons[k])?.special?.name ?? null, team: team(c), rule: c.rule, icon: (k) => weaponIcon(guns.get(c.weapons[k])?.weaponImg ?? null, name(c)(k), 26) });
    table.set(c, guns, s.t + 0.5);
    feed.set(c, { all: false, team: team(c), name: name(c), guns });
    if (performance.now() - drawn > STRIP && !along) {
      drawn = performance.now();
      mount(strip, timeline(asMatch(c.film, c.weapons, guns, c.names, "draw", c.tags), -1));
    }
  }
  function tick() {
    const s = get(), at = Math.max(0, time()), word = s.away ? "" : s.still ? t("live.paused") : s.again ? t("stream.seen") : "", text = `${fmtDuration(at)}|${word}`;
    along?.tick(at);
    if (text === clocked) return;
    clocked = text;
    mount(clock, h("span", { class: "num" }, fmtDuration(at)), word ? h("em", {}, word) : null);
  }
  state();
  tick();
  return { tick, state, stop: () => (off = true) };
}

/** Its film was read before: it runs along with the picture, what comes next and what to work on, seen by any of the eight. */
function runs(d, who, el) {
  const eyes = h("div", {}), here = h("div", {}), line = h("div", {}), nextBox = h("div", { class: "lw-next" }), len = d.duration;
  let tl = null, list = [], work = [], shown = "";
  mount(el, eyes, here, nextBox, line);
  function side() {
    const c = cast(d), onWho = (ord) => {
      who = ord;
      side();
    };
    tl = timeline(d, who, { notes: d.notes ?? [], onWho });
    const notes = (d.notes ?? []).map((n) => ({ t: n.t, kind: "note", text: n.text || t("film.drawing"), tags: [] }));
    list = [...moments(d, who), ...notes].sort((x, y) => x.t - y.t);
    work = pick(found(d, who)).work.flatMap((x) => x.parts.map((p) => ({ ...p, ...told(x, d.key, c.name) })));
    mount(eyes, eyesBar(d, who, { wall: null, onWho }));
    mount(line, tl);
    shown = "";
  }
  side();
  return { tick(at) {
    const s = Math.min(at, len), spot = work.find((w) => s >= w.from && s <= w.to), coming = list.filter((x) => x.t > s - 0.5).slice(0, COMING), key = JSON.stringify([spot?.fact, coming.map((x) => [x.t, Math.max(0, Math.ceil(x.t - s))])]);
    tl.cursor(s);
    if (key === shown) return;
    shown = key;
    mount(here, spot ? h("div", { class: "lw-here" }, h("span", {}, t("live.here")), h("strong", {}, spot.fact), spot.advice ? h("p", { class: "muted" }, spot.advice) : null) : null);
    mount(nextBox, h("h3", {}, t("live.next")), coming.length ? h("ol", {}, coming.map((x) => {
      const n = Math.max(0, Math.ceil(x.t - s));
      return h("li", { class: [x.kind, x.bad ? "bad" : null, n <= SOON ? "soon" : null] }, h("b", { class: "num" }, n ? t("live.in", { time: fmtDuration(n) }) : t("live.now")), h("span", {}, h("strong", {}, x.text), x.tags.length ? h("small", {}, x.tags.map((y) => y[1]).join(" · ")) : null));
    })) : h("p", { class: "muted" }, t("live.nothing")));
  } };
}
