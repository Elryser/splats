// What is on screen, through OBS (1.9.5), here or on the phone next to the TV. A replay, or a match being watched, is followed as it
// plays; one of the player's own is recognised, and its film runs along: what has just happened, what comes next, what to work on. While
// a match is being played, nothing at all is said of it.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDateTime, fmtDuration } from "../format.js";
import { L, replayLine } from "./common.js";
import { weaponIcon } from "../img.js";
import { glyph } from "../glyphs.js";
import { left, placeOf } from "../vision/facts.js";
import { pick } from "../vision/coach.js";
import { cast, found, moments, timeline, told } from "./film_parts.js";
import { eyesBar } from "./film_views.js";
import { liveSetup } from "./live_setup.js";
import { videoTabs } from "./video_tabs.js";

/** Between two questions to the engine, then between two drawings, in milliseconds. */
const ASK = { watch: 500, other: 1500, hidden: 5000 }, DRAW = 200;
/** How many moments to come are listed, and from when one is about to happen, in seconds. */
const COMING = 4, SOON = 4;
const PLAIN = ["no_obs", "no_picture", "idle", "play"];

export async function render(root, ctx) {
  const pc = !ctx.status?.readOnly, body = h("div", { class: "lw" });
  let s = null, got = 0, gone = false, asking = 0, drawing = 0, now = null;
  mount(root, h("div", { class: "page-head" }, h("h1", {}, t("watch.title")), videoTabs("live")), body);

  const say = (path, over = {}) => ctx.api.post(`/api/live${path}`, over).then(take, () => {});
  /** The time of the match on the picture, between two answers as well. */
  const time = () => (s.still ? s.t : s.t + (performance.now() - got) / 1000);
  function take(next) {
    if (gone || !next?.mode) return;
    const before = s;
    s = next;
    got = performance.now();
    if (!before || before.mode !== s.mode || before.obs !== s.obs || before.kept !== s.kept || before.on !== s.on || before.match?.key !== s.match?.key || (before.guesses?.length ?? 0) !== (s.guesses?.length ?? 0)) draw();
    else now?.state();
  }
  async function ask() {
    const from = performance.now(), next = await ctx.api.get("/api/live").catch(() => null);
    if (gone) return;
    if (next) {
      take(next);
      got = (from + performance.now()) / 2;
    }
    asking = setTimeout(ask, document.hidden ? ASK.hidden : s?.mode === "watch" ? ASK.watch : ASK.other);
  }

  function draw() {
    now = null;
    if (s.mode === "watch") return (now = s.match ? known(ctx, body, s, time, pc) : unknown(body, () => s, time, pc, (key) => say("/choose", { key })));
    const plain = (name, icon, ...more) => h("section", { class: ["card lw-plain", s.mode] }, h("span", { class: "lw-sign", "aria-hidden": "true" }, glyph(icon, 40)), h("div", { role: "status" }, h("h2", {}, t(`live.${name}`)), h("p", { class: "muted" }, t(`live.${name}Help`))), more);
    const kept = s.kept && pc && s.mode !== "play" ? h("section", { class: "card lw-kept" }, h("p", {}, h("strong", {}, t("live.kept"))), h("button", { type: "button", class: "btn-small primary", onClick: async (e) => {
      e.target.disabled = true;
      const r = await ctx.api.post("/api/live/keep", {}).catch(() => null);
      if (r?.key) ctx.navigate(`#/watch/${r.key}`);
    } }, t("live.keep"))) : null;
    const state = PLAIN.includes(s.mode) ? {
      no_obs: () => plain(s.obs === "bad_password" ? "badPassword" : "noObs", "studio", pc ? h("a", { class: "btn-small", href: "#/studio/obs" }, t("live.link")) : null),
      no_picture: () => plain("noPicture", "mute"), idle: () => plain("idle", "play"),
      play: () => plain("play", "pause", pc ? h("button", { type: "button", class: "btn-small", onClick: () => say("/say") }, t("live.replay")) : null),
    }[s.mode]() : h("section", { class: "card lw-plain" }, h("span", { class: "lw-sign", "aria-hidden": "true" }, glyph("studio", 40)), h("div", {}, h("h2", {}, t("live.off")), h("p", { class: "muted" }, t("live.offHelp")), pc ? null : h("p", {}, h("strong", {}, t("live.onPc")))));
    // The settings stay out of the way of a match.
    mount(body, kept, state, pc && s.mode !== "play" ? h("section", { class: "card" }, liveSetup(ctx, s, take)) : null);
  }

  drawing = setInterval(() => !document.hidden && now?.tick(), DRAW);
  await ask();
  return () => {
    gone = true;
    clearTimeout(asking);
    clearInterval(drawing);
  };
}

/** The eight with who is down and who has their special, the balance, the counters. Built once, then only its classes change. */
function board(weapons) {
  const ones = weapons.map((w) => h("span", { class: "lw-one" }, weaponIcon(w?.img, w?.name ?? "?", 44))), score = [0, 1].map((x) => h("b", { class: ["num", x ? "them" : "us"] })), vs = h("strong", {});
  const side = (x) => h("div", { class: ["lw-four", x ? "them" : "us"] }, ones.slice(x * 4, x * 4 + 4));
  const el = h("div", { class: "lw-board" }, side(0), h("div", { class: "lw-mid" }, vs, h("div", { class: "lw-score" }, score)), side(1));
  return { el, set(places, counts) {
    places.forEach((p, k) => (ones[k].className = `lw-one${p.down ? " down" : p.ready ? " ready" : ""}`));
    const up = [0, 4].map((a) => places.slice(a, a + 4).filter((p) => !p.down).length);
    vs.textContent = t("film.vs", { us: up[0], them: up[1] });
    vs.className = up[0] > up[1] ? "good" : up[0] < up[1] ? "bad" : "";
    counts.forEach((n, x) => (score[x].textContent = n ?? ""));
  } };
}
const clockOf = (s, still) => [h("span", { class: "num" }, fmtDuration(Math.max(0, s))), still ? h("em", {}, t("live.paused")) : null];

/** One of the player's matches: its film runs with the picture. */
function known(ctx, body, first, time, pc) {
  const m = first.match, path = `/api/film/${encodeURIComponent(m.key)}`, box = h("section", { class: "card lw-watch" });
  const clock = h("span", { class: "lw-clock" }), head = h("div", { class: "between" }, h("div", {}, h("span", { class: "tag-pill win" }, t("live.yours")), h("h2", {}, h("a", { href: `#/match/${encodeURIComponent(m.key)}` }, [t(`rulesShort.${m.rule}`), m.stage, fmtDateTime(m.playedAt, L())].join(" · "))), replayLine(m)), clock);
  const eyes = h("div", {}), here = h("div", {}), line = h("div", {}), nextBox = h("div", { class: "lw-next" });
  mount(body, box);
  mount(box, head);
  let d = null, who = null, b = null, tl = null, list = [], work = [], shown = "";
  function side() {
    const c = cast(d);
    b = board(d.film.who.map((ord) => ({ img: c.player(ord)?.weaponImg, name: c.player(ord)?.weaponName })));
    tl = timeline(d, who, { notes: d.notes ?? [], onWho: (ord) => {
      who = ord;
      side();
    } });
    const notes = (d.notes ?? []).map((n) => ({ t: n.t, kind: "note", text: n.text || t("film.drawing"), tags: [] }));
    list = [...moments(d, who), ...notes].sort((x, y) => x.t - y.t);
    work = pick(found(d, who)).work.flatMap((x) => x.parts.map((p) => ({ ...p, ...told(x, d.key, c.name) })));
    mount(eyes, eyesBar(d, who, { wall: null, onWho: (ord) => {
      who = ord;
      side();
    } }));
    mount(line, tl);
    shown = "";
    mount(box, head, eyes, b.el, here, nextBox, line);
    tick();
  }
  function tick() {
    const s = Math.min(Math.max(0, time()), m.duration), film = d?.film;
    mount(clock, clockOf(s, false));
    if (!film) return;
    b.set(film.down.map((l, k) => ({ down: l.some(([x, y]) => s >= x && s < y), ready: film.ready[k].some(([x, y]) => s >= x && s < y) })), [left(film, 0, s), left(film, 1, s)]);
    tl.cursor(s);
    const spot = work.find((w) => s >= w.from && s <= w.to), coming = list.filter((x) => x.t > s - 0.5).slice(0, COMING), key = JSON.stringify([spot?.fact, coming.map((x) => [x.t, Math.max(0, Math.ceil(x.t - s))])]);
    if (key === shown) return;
    shown = key;
    mount(here, spot ? h("div", { class: "lw-here" }, h("span", {}, t("live.here")), h("strong", {}, spot.fact), spot.advice ? h("p", { class: "muted" }, spot.advice) : null) : null);
    mount(nextBox, h("h3", {}, t("live.next")), coming.length ? h("ol", {}, coming.map((x) => {
      const n = Math.max(0, Math.ceil(x.t - s));
      return h("li", { class: [x.kind, x.bad ? "bad" : null, n <= SOON ? "soon" : null] }, h("b", { class: "num" }, n ? t("live.in", { time: fmtDuration(n) }) : t("live.now")), h("span", {}, h("strong", {}, x.text), x.tags.length ? h("small", {}, x.tags.map((y) => y[1]).join(" · ")) : null));
    })) : h("p", { class: "muted" }, t("live.nothing")));
  }
  ctx.api.get(path).then((x) => {
    d = x;
    who = d.players.find((p) => p.isSelf)?.ord ?? 0;
    if (d.film && placeOf(d.film, who) !== null) return side();
    // Nobody read it yet: what is on the picture, while the film is being written.
    const live = unknown(h("div", {}), () => first, time, false, null);
    d.film = null;
    mount(box, head, h("p", { class: "muted" }, t("live.reading")), live.el);
    state = live.state;
    more = live.tick;
  }).catch(() => {});
  let more = () => {}, state = () => {};
  return { tick: () => (tick(), more()), state: () => state() };
}

/** Somebody else's match, or one not recognised yet: the state of the eight as it is read. */
function unknown(body, get, time, pc, choose) {
  const s0 = get(), b = board(s0.weapons), clock = h("span", { class: "lw-clock" }), ask = h("div", { class: "lw-ask" });
  // On its own card, or as a part of the match it was recognised as.
  const el = choose ? h("section", { class: "card lw-watch" }, h("div", { class: "between" }, h("div", {}, h("h2", {}, t("live.unknown")), h("p", { class: "muted" }, t("live.unknownHelp"))), clock), b.el, ask) : b.el;
  if (choose) mount(body, el);
  if (choose && pc && s0.guesses.length) mount(ask, h("strong", {}, t("live.which")), s0.guesses.map((g) => h("button", { type: "button", class: "btn-small", onClick: () => choose(g.key) }, [t(`rulesShort.${g.rule}`), g.stage, fmtDateTime(g.playedAt, L())].join(" · "))));
  const state = () => {
    const s = get();
    if (s.mode === "watch") b.set(s.places, s.counts);
  };
  const tick = () => mount(clock, clockOf(time(), get().still));
  state();
  tick();
  return { el, state, tick };
}
