// Where everybody is, beside a match being watched (1.9.8): the plan of the stage with the eight on it, as the opened map showed them and where they fell, and who is around the player whose
// screen it is.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { weaponIcon } from "../img.js";
import { credit, planView } from "../plan_view.js";
import { planOf, rangeOn, shapesOf } from "../plans.js";
import { alive } from "../vision/facts.js";
import { Spots } from "../vision/spots.js";

/** How many of those around are listed; between two lists, in milliseconds: words that change ten times a second cannot be read. */
const MOST = 4, WORDS = 700;
const inside = (list, s) => (list ?? []).some(([a, b]) => s >= a && s < b);

/** @returns {{ el: HTMLElement, set: (c: any, film: any, o: { guns: Map<string, any>, name: (k: number) => string }) => void, tick: (sec: number) => void, stop: () => void }} */
export function livePlan() {
  const v = planView({ label: t("where.title") }), near = h("div", { class: "lp-near" }), note = h("p", { class: "muted small-note", role: "status" }), el = h("section", { class: "card lp fp-in" }, h("h2", {}, t("where.title")), v.el, near, note, credit());
  let key = "", info = null, mode = "", cur = null, film = null, words = null, spots = null, ways = null, told = "", said = 0, last = 0;
  v.el.hidden = true;

  /** The plan of the stage, once it is known, in its mode; the two teams may have been swapped on the page. */
  async function load(no, rule, ours) {
    const mine = key = `${no}|${rule}|${ours}`, i = await planOf(no).catch(() => null);
    if (mine !== key || !i?.rules[rule]) return;
    const shapes = await shapesOf(no, rule, i.rules[rule].states[0]).catch(() => null);
    if (mine !== key || !shapes) return;
    info = i;
    mode = rule;
    v.el.hidden = false;
    v.load({ info, shapes, rule, turn: 0, ours });
    known();
    draw(last);
  }
  const known = () => info && cur && (ways = cur.trails, spots = new Spots({ film: cur.film, trails: cur.trails, line: info.line, base: info.rules[mode].base, reach }));
  const reach = (k) => rangeOn(info, words?.guns.get(cur.weapons[k])?.range) ?? 40;
  function draw(sec) {
    last = sec;
    if (!cur || !info || v.el.hidden) return void say();
    // The way of whoever is followed goes on between two films.
    if (cur.trails !== ways) known();
    // At its very end, whoever is down is not back.
    const flip = cur.flip ? 1 : 0, s = Math.min(sec, film.len - 0.05);
    v.marks([0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => {
      const p = spots?.live(k, sec, cur.place ?? null), g = words.guns.get(cur.weapons[k]), side = (k < 4 ? 0 : 1) ^ flip;
      return p ? [{ k, x: p.x, y: p.y, look: p.down ? null : p.look, reach: reach(k), zone: p.wide ?? null, team: side, img: g?.weaponImg ?? null, name: words.name(k), cls: [p.down ? "down" : p.wide ? "about" : !p.sure ? "old" : null, !p.down && (p.sure || p.wide) && inside(cur.film.ready[k], s) ? "ready" : null, k === cur.place ? "on" : null].filter(Boolean).join(" ") }] : [];
    }));
    v.strangers((spots?.strangers(s) ?? []).map((p) => ({ ...p, side: p.side ^ flip })));
    const hold = [0, 1].find((x) => inside(film.hold[x], s)) ?? null, line = cur.rule === "tower" ? film.line?.findLast(([a]) => a <= s)?.[1] ?? null : null;
    v.now({ hold, down: [4 - alive(film, 0, s), 4 - alive(film, 1, s)], tower: line === null ? undefined : { side: line >= 0 ? 0 : 1, left: 100 - Math.min(100, Math.abs(line)) } });
    if (performance.now() - said > WORDS) say(s);
  }
  /** Who is around, in words; or why there is nothing on the plan yet. */
  function say(s = 0) {
    said = performance.now();
    const list = info && spots && cur?.place !== null && cur?.place !== undefined ? spots.around(cur.place, s) : null, why = !cur?.stage || !cur.rule ? "where.wait" : !spots?.puts.length && !spots?.some.length && !spots?.ways.some(Boolean) ? "where.none" : "where.help";
    const now = JSON.stringify([list?.slice(0, MOST).map((x) => [x.k, x.way, x.far, Math.round(x.ago)]), why]);
    if (now === told) return;
    told = now;
    note.textContent = t(why);
    mount(near, list?.length ? [h("h3", {}, t("where.around", { name: words.name(cur.place) })), h("ul", {}, list.slice(0, MOST).map((x) => h("li", { class: x.far }, x.k === null ? h("i", { class: "lp-who", "aria-hidden": "true" }) : weaponIcon(words.guns.get(cur.weapons[x.k])?.weaponImg ?? null, words.name(x.k), 30),
      h("strong", {}, x.k === null ? t("where.someone") : words.name(x.k)), h("span", {}, [x.way ? t(`where.${x.way}`) : null, t(`where.${x.far}`), x.ago >= 1.5 ? t("where.ago", { n: Math.round(x.ago) }) : null].filter(Boolean).join(" · ")))))] : null);
  }
  return {
    el,
    set(c, f, o) {
      cur = c, film = f, words = o;
      if (c.stage && c.rule && key !== `${c.stage}|${c.rule}|${c.flip ? 1 : 0}`) info = null, load(c.stage, c.rule, c.flip ? 1 : 0);
      if (!known()) say();
    },
    tick: draw,
    stop: () => v.stop(),
  };
}
