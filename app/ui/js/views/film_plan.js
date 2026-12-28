// The map from above beside the film (1.9.5): while the recording plays, who is down, who has their special, whose the objective is and where the
// tower stands move on the plan. The places of the eight are put by hand, at a few moments: SPLATS draws the way from one to the next, and brings
// everybody back to their start when they return. Without a recording, the plan has a clock of its own.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { fmtDuration } from "../format.js";
import { modal } from "./common.js";
import { weaponIcon } from "../img.js";
import { glyph } from "../glyphs.js";
import { imageBox } from "../recapimg.js";
import { alive, left } from "../vision/facts.js";
import { credit, planView } from "../plan_view.js";
import { planIndex, planOf, putAt, shapesOf, stageNo, whereAt } from "../plans.js";
import { cast } from "./film_parts.js";
import { planImage } from "./plan.js";

/** Four players at the same start do not stand on each other. */
const ROOM = [[-9, -9], [9, -9], [-9, 9], [9, 9]], TRAIL = 6, RATES = [1, 2, 4];
const inside = (list, s) => (list ?? []).some(([a, b]) => s >= a && s < b);

/** Whether this match can be shown on a plan. @param {string | null} stageId */
export const hasPlan = async (stageId) => !!(await planOf(stageNo(stageId)).catch(() => null));
/** Every stage that has a plan, with its name, for a match whose map nobody knows. */
export async function stagesWithPlan(ctx) {
  const [index, { stages }] = await Promise.all([planIndex(), ctx.api.get("/api/boards")]);
  return stages.filter((s) => index[stageNo(s.id)]);
}

/** Nobody knows the map of this match yet: whoever watches says it. */
function askMap(ctx, onStage, onClose) {
  const pick = h("select", { class: "input", "aria-label": t("plan.which"), onChange: () => pick.value && onStage(pick.value) }, h("option", { value: "" }, t("plan.which")));
  const ready = stagesWithPlan(ctx).then((l) => pick.append(...l.map((s) => h("option", { value: s.id }, s.name))));
  return { el: h("section", { class: "fp", "aria-label": t("plan.onPlan") }, h("div", { class: "fp-score" }, pick, h("button", { type: "button", class: "vp-b fp-now", "aria-label": t("common.close"), title: t("common.close"), onClick: onClose }, "×"))), ready, time() {}, stop() {} };
}

/**
 * @param {any} d what /api/film/<match> gives, with its film
 * @param {{ stageName: string, onStage?: ((id: string) => void) | null, now?: (() => number) | null, pause?: () => void, go?: (sec: number) => void, onClose: () => void }} o `onStage`: the map was chosen, for a match whose map nobody knew; `now`, `pause`, `go`: the recording's; without them the
 * plan runs by itself
 */
export function filmPlan(ctx, d, { stageName, now = null, pause = null, go = null, onStage = null, onClose }) {
  if (!stageNo(d.stageId)) return askMap(ctx, onStage, onClose);
  const id = `m-${d.key}`, pc = !ctx.status?.readOnly, no = stageNo(d.stageId), film = d.film, c = cast(d), gun = (k) => c.player(film.who[k]);
  const v = planView({ label: t("plan.alt", { map: stageName }), onDrop: pc ? put : null, onTap: pc ? tap : null, onGrab: pc ? () => stopHere() : null });
  const score = h("div", { class: "fp-score" }), bench = h("div", { class: "fp-bench" }), bar = h("div", { class: "fp-bar" }), help = h("p", { class: "muted small-note fp-help" }), clockRow = h("div", { class: "fp-clock" }), el = h("section", { class: "fp", "aria-label": t("plan.onPlan") }, score, v.el, clockRow, bench, bar, help, credit());
  let board = null, info = null, at = 0, chosen = null, last = [], saving = 0, seen = "", drawn = 0, late = 0, own = { on: 0, rate: 2, from: 0 }, chips = [];

  const start = (k) => {
    const [x, y] = info.rules[d.rule].base[k < 4 ? board.ours : 1 - board.ours], [dx, dy] = ROOM[k % 4];
    return [x + dx, y + dy];
  };
  const place = (k, s) => (film.who[k] === null ? null : whereAt(film, board.puts, k, s, start(k)));

  /** The plan as it is at one second. @param {number} s @param {boolean} [all] even what a glance would not see change */
  function show(s, all = false) {
    at = Math.min(film.len, Math.max(0, s));
    if (!board) return;
    const list = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => {
      const p = place(k, at), g = gun(k);
      return p ? [{ k, x: p.x, y: p.y, team: k < 4 ? 0 : 1, img: g?.weaponImg ?? null, name: c.name(film.who[k]), cls: [p.down ? "down" : !p.sure ? "old" : inside(film.ready[k], at) ? "ready" : null, k === chosen ? "on" : null, (film.carry ?? []).some(([a, b, x]) => x === k && at >= a && at < b) ? "carries" : null].filter(Boolean).join(" ") }] : [];
    });
    v.marks(list);
    const hold = [0, 1].find((x) => inside(film.hold[x], at)) ?? null, line = d.rule === "tower" ? film.line?.findLast(([a]) => a <= at)?.[1] ?? null : null;
    v.now({ hold, tower: line === null ? undefined : { side: line >= 0 ? 0 : 1, left: 100 - Math.min(100, Math.abs(line)) } });
    const time = performance.now();
    clearTimeout(late);
    // The words and the ways a few times a second; the last call of all is never lost.
    if (!all && time - drawn < 180) return void (late = setTimeout(() => show(at, true), 200));
    drawn = time;
    v.trails(list.filter((m) => !/down|old/.test(m.cls)).flatMap((m) => {
      const way = [];
      for (let s = Math.max(0, at - TRAIL); s < at; s += 0.5) {
        const p = place(m.k, s);
        if (p && !p.down && p.sure) way.push([p.x, p.y]);
        else way.length = 0;
      }
      return way.length > 1 && Math.hypot(way[0][0] - m.x, way[0][1] - m.y) > 4 ? [{ team: m.team, d: [...way, [m.x, m.y]] }] : [];
    }));
    const n = [alive(film, 0, at), alive(film, 1, at)], pts = [left(film, 0, at), left(film, 1, at)], key = JSON.stringify([n, pts, Math.floor(at), list.length, chosen, own.on > 0, chips.length]);
    if (key === seen && !all) return;
    seen = key;
    mount(score, h("b", { class: "us num", hidden: pts[0] === null }, pts[0]), h("strong", { class: "num" }, h("i", { class: "us" }, n[0]), h("span", { class: "muted" }, t("stream.vs")), h("i", { class: "them" }, n[1])), h("b", { class: "them num", hidden: pts[1] === null }, pts[1]), h("span", { class: "fp-now num" }, fmtDuration(at)),
      h("button", { type: "button", class: "vp-b", "aria-label": t("common.close"), title: t("common.close"), onClick: onClose }, "×"));
    const here = new Set(list.map((m) => m.k));
    chips.forEach((b, k) => {
      if (!b) return;
      b.className = ["pm-chip", k < 4 ? "us" : "them", inside(film.down[k], at) ? "down" : inside(film.ready[k], at) ? "ready" : null, here.has(k) ? "here" : null].filter(Boolean).join(" ");
      b.setAttribute("aria-pressed", String(k === chosen));
    });
    if (!now) ownClock();
  }

  // ---- placing
  const stopHere = () => {
    pause?.();
    if (!now) run(false);
    if (now) at = Math.min(film.len, Math.max(0, now()));
  };
  function put(k, x, y) {
    if (inside(film.down[k], at)) {
      help.textContent = t("plan.isDown", { who: c.name(film.who[k]) });
      return show(at, true);
    }
    const one = [Math.round(at * 10) / 10, k, x, y];
    last.push(board.puts);
    board.puts = putAt(board.puts, one);
    chosen = null;
    changed();
  }
  function tap(k, x, y) {
    if (k === null && chosen !== null) return stopHere(), put(chosen, Math.round(x * 10) / 10, Math.round(y * 10) / 10);
    chosen = k === null || chosen === k ? null : k;
    controls();
    show(at, true);
  }
  function changed() {
    controls();
    show(at, true);
    clearTimeout(saving);
    saving = setTimeout(save, 600);
  }
  const save = () => {
    clearTimeout(saving);
    saving = 0;
    return ctx.api.post(`/api/boards/${id}`, board).catch(() => (help.textContent = t("common.error", { msg: "" })));
  };

  function people() {
    chips = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
      const g = gun(k), b = g ? h("button", { type: "button", class: "pm-chip", title: c.name(film.who[k]), "aria-label": c.name(film.who[k]), disabled: !pc }, weaponIcon(g.weaponImg, g.weaponName, 40)) : null;
      b?.addEventListener("pointerdown", (e) => pc && v.grab(k, e, b));
      b?.addEventListener("keydown", (e) => e.key === "Enter" && tap(k));
      return b;
    });
    mount(bench, h("div", { class: "pm-four" }, chips.slice(0, 4)), h("div", { class: "pm-four" }, chips.slice(4)));
  }
  /** The moments where somebody was placed, from one to the next; the last one can be taken back. */
  function controls() {
    const times = [...new Set(board.puts.map((p) => p[0]))], states = info.rules[d.rule].states, jump = (s) => (go ? go(s) : (run(false), show(s, true)));
    const step = (dir) => {
      const s = dir < 0 ? times.findLast((x) => x < at - 0.3) : times.find((x) => x > at + 0.3);
      if (s !== undefined) jump(s);
    };
    help.textContent = !pc || times.length ? "" : t("plan.filmHelp");
    help.hidden = !help.textContent;
    mount(bar, times.length ? h("div", { class: "vp-pair" }, h("button", { type: "button", class: "vp-b", "aria-label": t("plan.before"), title: t("plan.before"), onClick: () => step(-1) }, glyph("before", 20)), h("span", {}, t("plan.places", { n: times.length })), h("button", { type: "button", class: "vp-b", "aria-label": t("plan.after"), title: t("plan.after"), onClick: () => step(1) }, glyph("after", 20))) : null,
      pc && last.length ? h("button", { type: "button", class: "vp-b", "aria-label": t("film.t.undo"), title: t("film.t.undo"), onClick: () => {
        board.puts = last.pop();
        changed();
      } }, glyph("undo", 20)) : null,
      pc && chosen !== null && board.puts.some((p) => p[1] === chosen && Math.abs(p[0] - at) <= 0.6) ? h("button", { type: "button", class: "btn-small", onClick: () => {
        last.push(board.puts);
        board.puts = board.puts.filter((p) => p[1] !== chosen || Math.abs(p[0] - at) > 0.6);
        changed();
      } }, t("plan.offHere")) : null,
      states.length > 1 ? h("div", { class: "fm-kinds", role: "group", "aria-label": t("plan.state") }, states.map((x, i) => h("button", { type: "button", class: "btn-small", "aria-pressed": String(x === board.state), onClick: () => {
        board.state = x;
        load().then(changed);
      } }, x ? t(`plan.s.${x}`) : t("plan.s.all", { n: i + 1 })))) : null,
      h("div", { class: "pm-more" }, h("button", { type: "button", class: "btn-small", onClick: () => {
        board.ours = board.ours ? 0 : 1;
        v.turn(board.turn, board.ours);
        changed();
      } }, t("plan.swap")), h("button", { type: "button", class: "btn-small pm-pic", onClick: picture }, glyph("photo", 16), t("plan.image")),
      pc ? h("button", { type: "button", class: "btn-small", title: t("plan.replayHelp"), onClick: replay }, t("plan.replay")) : null));
  }

  // ---- a match with a film and no recording
  function run(on) {
    cancelAnimationFrame(own.on);
    own.on = 0;
    if (on) {
      if (at >= film.len) at = 0;
      own.from = performance.now();
      const tick = (time) => {
        const s = at + ((time - own.from) / 1000) * own.rate;
        own.from = time;
        own.on = s < film.len ? requestAnimationFrame(tick) : 0;
        show(s);
      };
      own.on = requestAnimationFrame(tick);
    }
    ownClock();
  }
  let range = null, play = null;
  function ownClock() {
    if (!range) {
      range = h("input", { type: "range", class: "fp-range", min: "0", max: String(Math.round(film.len)), step: "0.5", "aria-label": t("film.k.where"), onInput: () => {
        run(false);
        show(Number(range.value), true);
      } });
      play = h("button", { type: "button", class: "vp-b vp-play", onClick: () => run(!own.on) });
      const rate = h("button", { type: "button", class: "vp-b num", title: t("film.k.speed"), "aria-label": t("film.k.speed"), onClick: () => {
        own.rate = RATES[(RATES.indexOf(own.rate) + 1) % RATES.length];
        rate.textContent = `×${own.rate}`;
      } }, `×${own.rate}`);
      mount(clockRow, play, range, rate);
    }
    if (play.dataset.on !== String(!!own.on)) {
      play.dataset.on = String(!!own.on);
      play.setAttribute("aria-label", t(own.on ? "film.k.pause" : "film.k.play"));
      mount(play, glyph(own.on ? "pause" : "play", 20));
    }
    if (document.activeElement !== range || !range.matches(":active")) range.value = String(at);
  }

  const title = () => [stageName, t(`rulesShort.${d.rule}`), fmtDuration(at)].join(" · ");
  async function picture() {
    stopHere();
    show(at, true);
    const pts = [left(film, 0, at), left(film, 1, at)], sub = [pts[0] === null ? null : pts.join(" – "), t("film.vs", { us: alive(film, 0, at), them: alive(film, 1, at) })].filter(Boolean).join(" · ");
    const box = imageBox((hide) => planImage(v, { title: title(), sub, name: d.own === false ? "" : ctx.status?.account?.name ?? "", hide }), `SPLATS-plan-${Math.round(at)}s.png`, null);
    modal(() => box.el, { label: t("plan.image") });
    await box.ready;
  }
  /** This moment as the first step of a board: what should have been done from there. */
  async function replay() {
    stopHere();
    const pos = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
      const p = place(k, at);
      return p && !p.down ? [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10] : null;
    });
    const r = await ctx.api.post("/api/boards/new", { stage: no, rule: d.rule, state: board.state, turn: board.turn, ours: board.ours, name: title(), weapons: film.who.map((_, k) => gun(k)?.weaponId ?? null), steps: [{ sec: 0, pos, draw: [], text: "" }], puts: [] }).catch(() => null);
    if (r) ctx.navigate(`#/plan/${r.id}`);
  }

  async function load() {
    const r = info.rules[d.rule];
    if (!r.states.includes(board.state)) board.state = r.states[0];
    v.load({ info, shapes: await shapesOf(no, d.rule, board.state), rule: d.rule, turn: board.turn, ours: board.ours });
  }
  const ready = (async () => {
    const [i, b] = await Promise.all([planOf(no), ctx.api.get(`/api/boards/${id}`).catch(() => null)]);
    if (!i) return onClose();
    info = i;
    board = { stage: no, rule: d.rule, state: "", turn: 0, ours: 0, name: "", weapons: film.who.map((_, k) => gun(k)?.weaponId ?? null), steps: [], puts: [], ...(b?.stage === no && b.rule === d.rule ? b : {}) };
    await load();
    people();
    controls();
    show(now ? now() : at, true);
    if (!now) ownClock();
  })();
  return {
    el, ready,
    /** The recording is at this second. @param {number | null} s */
    time: (s) => s !== null && board && show(s),
    stop() {
      clearTimeout(late);
      cancelAnimationFrame(own.on);
      v.stop();
      if (saving) save();
    },
  };
}

