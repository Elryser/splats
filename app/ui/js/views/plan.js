// The plans of the maps (1.9.5): the twenty-five stages from above, for each mode, and a board on each: the eight are put where one wants, step after
// step, with arrows and words, and the play runs. The range of a weapon is drawn to scale. A board is kept, and shared as a picture.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { modal } from "./common.js";
import { weaponIcon } from "../img.js";
import { glyph } from "../glyphs.js";
import { fold } from "../fold.js";
import { INKS } from "../film_draw.js";
import { foot, imageBox, paper } from "../recapimg.js";
import { planIndex, rangeOn, shapesOf, stageNo } from "../plans.js";
import { AUTHOR, credit, legend, LICENCE, paintPlan, planView } from "../plan_view.js";

const RULES = ["zones", "tower", "rainmaker", "clams", "turf"], TOOLS = ["pen", "arrow", "ring"], EIGHT = "splats.planEight", STEPS = 24, NARROW = 620;
const recall = () => {
  try {
    const v = JSON.parse(localStorage.getItem(EIGHT) ?? "null");
    return Array.isArray(v) && v.length === 8 ? v : Array(8).fill(null);
  } catch {
    return Array(8).fill(null);
  }
};
const remember = (v) => {
  try {
    localStorage.setItem(EIGHT, JSON.stringify(v));
  } catch { /* private window */ }
};
const step = (over = {}) => ({ sec: 3, pos: Array(8).fill(null), draw: [], text: "", ...over });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export async function render(root, ctx, arg) {
  const [index, book] = await Promise.all([planIndex(), ctx.api.get("/api/boards")]), names = new Map(book.stages.map((s) => [stageNo(s.id), s])), stage = (no) => names.get(no) ?? { name: `#${no}`, img: null };
  if (arg?.startsWith("b-")) {
    const b = await ctx.api.get(`/api/boards/${arg}`).catch(() => null);
    if (b) return await board(root, ctx, index, stage, book, b);
  }
  const [no, rule] = (arg ?? "").split("-"), here = index[Number(no)];
  if (here) return await board(root, ctx, index, stage, book, { id: null, stage: Number(no), rule: RULES.includes(rule) ? rule : "zones", state: "", turn: 0, ours: 0, name: "", weapons: recall(), steps: [step({ sec: 0 })], puts: [] });
  return gallery(root, ctx, index, stage, book);
}

/** Every map in small; the boards kept come first. */
function gallery(root, ctx, index, stage, book) {
  const list = Object.keys(index).map(Number).sort((a, b) => stage(a).name.localeCompare(stage(b).name)), eye = new IntersectionObserver((l) => {
    for (const x of l) if (x.isIntersecting) {
      eye.unobserve(x.target);
      small(x.target, index, Number(x.target.dataset.no));
    }
  }, { rootMargin: "300px" });
  const card = (no) => {
    const pic = h("a", { class: "pm-mini", href: `#/plan/${no}-zones`, "data-no": no, "aria-label": stage(no).name });
    eye.observe(pic);
    return h("article", { class: "card pm-card" }, pic, h("h3", {}, stage(no).name), h("div", { class: "pm-rules" }, RULES.map((r) => h("a", { class: "btn-small", href: `#/plan/${no}-${r}` }, t(`rulesShort.${r}`)))));
  };
  mount(root, h("div", { class: "page-head" }, h("h1", {}, t("plan.title")), h("a", { class: "btn-small", href: "#/maps" }, t("nav.maps"))), h("p", { class: "muted pm-lead" }, t("plan.lead")),
    book.boards.length ? h("section", { class: "card" }, h("h2", {}, t("plan.boards")), boardList(book.boards, stage)) : null,
    h("div", { class: "pm-grid" }, list.map(card)), credit());
  return () => eye.disconnect();
}
const boardList = (boards, stage) => h("ul", { class: "pm-boards" }, boards.map((b) => h("li", {}, h("a", { href: `#/plan/${b.id}` }, h("strong", {}, b.name || t("plan.noName")), h("span", { class: "muted" }, [stage(b.stage).name, t(`rulesShort.${b.rule}`), t("plan.steps", { n: b.steps })].join(" · "))))));
async function small(el, index, no) {
  const v = planView({});
  const state = index[no].rules.zones.states[0];
  v.load({ info: index[no], shapes: await shapesOf(no, "zones", state), rule: "zones" });
  mount(el, v.el);
}

async function board(root, ctx, index, stage, book, start) {
  const pc = !ctx.status?.readOnly, { weapons } = await ctx.api.get("/api/films/weapons"), guns = new Map(weapons.map((w) => [w.weaponId, w]));
  let b = structuredClone(start), saved = b.id ? structuredClone(b) : null, at = 0, chosen = null, tool = null, ink = "yellow", wide = new Set(), playing = 0, info = index[b.stage];
  const v = planView({ label: t("plan.alt", { map: stage(b.stage).name }), onDrop: drop, onTap: tap, onDraw: (list) => {
    now().draw = list;
    changed();
  } });
  const now = () => b.steps[at], gun = (k) => guns.get(b.weapons[k]);
  const head = h("div", { class: "page-head pm-head" }), bar = h("div", { class: "pm-bar" }), side = h("aside", { class: "pm-side" }), under = h("div", { class: "pm-under" }), share = h("div", {});
  mount(root, head, h("div", { class: "pm-page" }, h("div", { class: "pm-main" }, h("section", { class: "card pm-stage" }, bar, v.el, under, credit()), share), side));

  const turnOf = () => (b.turn + (innerWidth < NARROW ? 1 : 0)) % 4;
  async function load() {
    const r = info.rules[b.rule];
    if (!r.states.includes(b.state)) b.state = r.states[0];
    const shapes = await shapesOf(b.stage, b.rule, b.state);
    v.load({ info, shapes, rule: b.rule, turn: turnOf(), ours: b.ours });
    draw();
  }
  function marks(pos) {
    v.marks(pos.flatMap((q, k) => (q ? [{ k, x: q[0], y: q[1], team: k < 4 ? 0 : 1, img: gun(k)?.weaponImg ?? null, name: gun(k)?.weaponName ?? t(k < 4 ? "plan.ours" : "plan.theirs", { n: (k % 4) + 1 }), cls: k === chosen ? "on" : null, range: wide.has(k) ? rangeOn(info, gun(k)?.range) : null }] : [])));
  }
  function draw() {
    marks(now().pos);
    v.strokes(now().draw);
    // The way from the step before.
    const was = b.steps[at - 1];
    v.trails(!was ? [] : now().pos.flatMap((q, k) => (q && was.pos[k] && !same(q, was.pos[k]) ? [{ team: k < 4 ? 0 : 1, d: [was.pos[k], q] }] : [])));
    top();
    people();
    line();
  }
  const changed = () => draw();
  function drop(k, x, y) {
    stop();
    now().pos[k] = [x, y];
    chosen = k;
    changed();
  }
  function tap(k, x, y) {
    if (k === null) {
      if (chosen !== null && !now().pos[chosen]) return drop(chosen, Math.round(x * 10) / 10, Math.round(y * 10) / 10);
      chosen = null;
    } else chosen = chosen === k ? null : k;
    draw();
  }

  function top() {
    const r = info.rules[b.rule], s = stage(b.stage);
    mount(head, h("div", { class: "sm-back" }, h("a", { href: "#/plan", class: "rv-back", "aria-label": t("plan.all") }, "←"), h("h1", {}, s.name)),
      h("nav", { class: "mx-tabs pm-modes", "aria-label": t("common.rule") }, RULES.map((x) => h("button", { type: "button", class: "mx-tab", "aria-pressed": String(x === b.rule), onClick: () => {
        b.rule = x;
        load();
      } }, t(`rulesShort.${x}`)))));
    mount(bar, r.states.length > 1 ? h("div", { class: "fm-kinds", role: "group", "aria-label": t("plan.state") }, r.states.map((x, i) => h("button", { type: "button", class: "btn-small", "aria-pressed": String(x === b.state), onClick: () => {
      b.state = x;
      load();
    } }, x ? t(`plan.s.${x}`) : t("plan.s.all", { n: i + 1 })))) : null,
    h("div", { class: "pm-tools", role: "toolbar", "aria-label": t("film.k.draw") }, TOOLS.map((k) => h("button", { type: "button", class: "vp-b", "aria-pressed": String(tool === k), "aria-label": t(`film.t.${k}`), title: t(`film.t.${k}`), onClick: () => {
      tool = tool === k ? null : k;
      v.pen(tool && { k: tool, c: ink });
      top();
    } }, glyph(k, 20))),
    h("span", { class: "vp-inks" }, Object.keys(INKS).map((c) => h("button", { type: "button", class: "vp-dot", "aria-pressed": String(ink === c), "aria-label": t(`film.c.${c}`), title: t(`film.c.${c}`), style: { "--dot": INKS[c].startsWith("--") ? `var(${INKS[c]})` : INKS[c] }, onClick: () => {
      ink = c;
      if (tool) v.pen({ k: tool, c });
      top();
    } }))),
    h("button", { type: "button", class: "vp-b", "aria-label": t("film.t.undo"), title: t("film.t.undo"), disabled: !now().draw.length, onClick: () => {
      now().draw = now().draw.slice(0, -1);
      changed();
    } }, glyph("undo", 20))),
    h("div", { class: "pm-more" }, h("button", { type: "button", class: "btn-small", onClick: () => {
      b.turn = (b.turn + 2) % 4;
      v.turn(turnOf());
      draw();
    } }, t("plan.turn")), h("button", { type: "button", class: "btn-small", onClick: () => {
      b.ours = b.ours ? 0 : 1;
      v.turn(turnOf(), b.ours);
      draw();
    } }, t("plan.swap"))));
  }

  /** The eight: a touch chooses one, a finger takes it to the map. */
  function people() {
    const chip = (k) => {
      const w = gun(k), el = h("button", { type: "button", class: ["pm-chip", k < 4 ? "us" : "them", now().pos[k] ? "here" : null], "aria-pressed": String(k === chosen), "aria-label": w?.weaponName ?? t(k < 4 ? "plan.ours" : "plan.theirs", { n: k % 4 + 1 }) }, w ? weaponIcon(w.weaponImg, w.weaponName, 40) : h("b", { class: "num" }, k % 4 + 1));
      el.addEventListener("pointerdown", (e) => v.grab(k, e, el));
      el.addEventListener("keydown", (e) => e.key === "Enter" && tap(k));
      return el;
    };
    const k = chosen, w = k === null ? null : gun(k);
    mount(side, h("section", { class: "card pm-bench" }, h("h2", {}, t("plan.eight")), h("p", { class: "muted small-note" }, t("plan.eightHelp")), [0, 4].map((s) => h("div", { class: "pm-four" }, [0, 1, 2, 3].map((i) => chip(s + i)))),
      k === null ? null : h("div", { class: "pm-one-box" }, gunField(k), h("div", { class: "pm-do" },
        w?.range ? h("button", { type: "button", class: "btn-small", "aria-pressed": String(wide.has(k)), onClick: () => {
          wide.has(k) ? wide.delete(k) : wide.add(k);
          draw();
        } }, t("plan.range")) : null, now().pos[k] ? h("button", { type: "button", class: "btn-small", onClick: () => {
          now().pos[k] = null;
          changed();
        } }, t("plan.off")) : null))),
    h("section", { class: "card" }, pc ? h("input", { class: "input", value: b.name, maxlength: "60", placeholder: t("plan.name"), "aria-label": t("plan.name"), onInput: (e) => {
      b.name = e.target.value;
      keepButton.disabled = same(b, saved);
    } }) : null, h("div", { class: "pm-do" }, pc ? keepButton : null, h("button", { type: "button", class: "btn-small pm-pic", onClick: picture }, glyph("photo", 16), t("plan.image")), pc && b.id ? h("button", { type: "button", class: "btn-small", onClick: async () => {
      await ctx.api.del(`/api/boards/${b.id}`).catch(() => {});
      ctx.navigate("#/plan");
    } }, t("watch.drop")) : null)),
    others());
    keepButton.disabled = !!saved && same(b, saved);
  }
  const keepButton = h("button", { type: "button", class: "btn-small primary", onClick: async () => {
    const r = await ctx.api.post(`/api/boards/${b.id ?? "new"}`, b).catch(() => null);
    if (!r) return;
    const first = !b.id;
    b = { ...b, ...r };
    saved = structuredClone(b);
    if (first) history.replaceState(history.state, "", `#/plan/${b.id}`);
    keepButton.textContent = t("plan.kept");
    setTimeout(() => (keepButton.textContent = t("plan.keep")), 1500);
    people();
  } }, t("plan.keep"));
  const others = () => {
    const l = book.boards.filter((x) => x.stage === b.stage && x.id !== b.id);
    return l.length ? h("section", { class: "card" }, h("h2", {}, t("plan.boardsHere")), boardList(l, stage)) : null;
  };
  function gunField(k) {
    const list = h("div", { class: "search-results", role: "listbox", hidden: true }), input = h("input", { type: "search", class: "input", value: gun(k)?.weaponName ?? "", placeholder: t("plan.gun"), "aria-label": t("plan.gun"), autocomplete: "off" });
    const pick = (id) => {
      b.weapons[k] = id;
      remember(b.weapons);
      changed();
    };
    const show = () => {
      const q = fold(input.value.trim()), found = weapons.filter((w) => !q || fold(w.weaponName).includes(q)).slice(0, 10);
      mount(list, found.map((w) => h("button", { type: "button", class: "search-hit row-hit", role: "option", onMousedown: (e) => e.preventDefault(), onClick: () => pick(w.weaponId) }, weaponIcon(w.weaponImg, w.weaponName, 28), h("strong", {}, w.weaponName))));
      list.hidden = false;
    };
    input.addEventListener("focus", () => {
      input.select();
      show();
    });
    input.addEventListener("input", () => (input.value ? show() : pick(null)));
    input.addEventListener("blur", () => setTimeout(() => (list.hidden = true), 150));
    return h("div", { class: "search-box" }, input, list);
  }

  /** The steps of the play. */
  function line() {
    const s = now();
    mount(under, h("div", { class: "pm-steps", role: "group", "aria-label": t("plan.stepsT") },
      b.steps.length > 1 ? h("button", { type: "button", class: "vp-b vp-play", "aria-label": t(playing ? "film.k.pause" : "film.k.play"), onClick: () => (playing ? stop() : play()) }, glyph(playing ? "pause" : "play", 20)) : null,
      b.steps.map((_, i) => h("button", { type: "button", class: "pm-step num", "aria-pressed": String(i === at), onClick: () => {
        stop();
        at = i;
        draw();
      } }, i + 1)),
      b.steps.length < STEPS ? h("button", { type: "button", class: "btn-small", onClick: () => {
        stop();
        b.steps.splice(at + 1, 0, step({ pos: structuredClone(s.pos) }));
        at++;
        draw();
      } }, t("plan.addStep")) : null,
      at ? h("label", { class: "pm-sec" }, h("input", { class: "input num", type: "number", min: "0.5", max: "60", step: "0.5", value: String(s.sec), "aria-label": t("plan.sec"), onChange: (e) => {
        s.sec = Math.min(60, Math.max(0.5, Number(e.target.value) || 3));
        changed();
      } }), t("plan.sec")) : null,
      b.steps.length > 1 ? h("button", { type: "button", class: "btn-small", onClick: () => {
        stop();
        b.steps.splice(at, 1);
        at = Math.max(0, at - 1);
        draw();
      } }, t("plan.dropStep")) : null),
    h("input", { class: "input pm-text", value: s.text, maxlength: "240", placeholder: t("plan.text"), "aria-label": t("plan.text"), onChange: (e) => {
      s.text = e.target.value.trim();
      changed();
    } }), legend());
  }
  /** The marks go from one step to the next, each in its own time; the words and the arrows of a step come when it is reached. */
  function play() {
    if (at === b.steps.length - 1) at = 0;
    let from = performance.now();
    draw();
    const tick = (time) => {
      const next = b.steps[at + 1];
      if (!next) return stop();
      const k = Math.min(1, (time - from) / (next.sec * 1000));
      marks(next.pos.map((q, i) => {
        const a = now().pos[i];
        return q && a ? [a[0] + (q[0] - a[0]) * k, a[1] + (q[1] - a[1]) * k] : k < 1 ? a : q;
      }));
      if (k >= 1) {
        at++;
        from = time;
        draw();
      }
      playing = requestAnimationFrame(tick);
    };
    playing = requestAnimationFrame(tick);
    line();
  }
  function stop() {
    if (!playing) return;
    cancelAnimationFrame(playing);
    playing = 0;
    draw();
  }

  async function picture() {
    stop();
    const title = [stage(b.stage).name, t(`rulesShort.${b.rule}`)].join(" · "), box = imageBox((hide) => planImage(v, { title: b.name || title, sub: [b.name ? title : null, now().text].filter(Boolean).join(" · "), name: ctx.status?.account?.name ?? "", hide }), `SPLATS-plan-${b.stage}-${b.rule}.png`, null);
    modal(() => box.el, { label: t("plan.image") });
    await box.ready;
  }

  const resize = () => v.turn(turnOf());
  addEventListener("resize", resize);
  await load();
  return () => {
    stop();
    removeEventListener("resize", resize);
    v.stop();
  };
}

/** The plan as a picture to send: the map, what is on it, and who drew the plan. */
export async function planImage(v, { title, sub, name, hide }) {
  const W = 1600, H = 1000, { c, g, font } = await paper(name, hide, W, H);
  g.fillStyle = "#fff";
  g.font = `900 40px ${font}`;
  g.fillText(title, 60, 158);
  if (sub) {
    g.font = `600 22px ${font}`;
    g.fillStyle = "rgba(255,255,255,.75)";
    g.fillText(sub.length > 120 ? `${sub.slice(0, 118)}…` : sub, 60, 192);
  }
  await paintPlan(g, v.snapshot(), { x: 60, y: 215, w: W - 120, h: H - 300 }, v.el);
  g.font = `600 16px ${font}`;
  g.fillStyle = "rgba(255,255,255,.6)";
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.fillText(t("plan.by", { name: AUTHOR, licence: LICENCE }), 60, H - 40);
  foot(g, font, W, H);
  return c;
}

