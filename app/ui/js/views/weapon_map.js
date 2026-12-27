// Your weapons on each map (1.9.5), in Maps & modes: one line per map, one column per weapon, your win % in each. Touching a square
// chooses that weapon for that map: the page Rotations says it again when the map is there.
import { h, mount } from "../dom.js";
import { t } from "../i18n.js";
import { heatColor } from "../charts.js";
import { pct } from "./common.js";
import { img, weaponIcon } from "../img.js";
import { remembered } from "./filterbar.js";

const RULES = ["zones", "tower", "rainmaker", "clams", "turf"], chosen = remembered("weaponMapRule", RULES, "zones");
/** The modes a group of matches has. */
const rulesFor = (group) => (group === "turf" ? ["turf"] : group === "x" || group === "anarchy" ? RULES.slice(0, 4) : RULES);

/** @param {string} group the matches the bar shows @param {string} q its filters, without the mode and the weapon */
export async function weaponMapCard(ctx, group, q) {
  const box = h("section", { class: "card wm" }), body = h("div", {}), rules = rulesFor(group);
  let rule = rules.includes(chosen.get()) ? chosen.get() : rules[0], d = null, opened = false;
  const load = async () => {
    d = await ctx.api.get(`/api/weapon-map?rule=${rule}&${q}`);
    draw();
  };
  const post = async (what, over = {}) => {
    const r = await ctx.api.post(`/api/map-book/${what}`, { rule, ...over }).catch(() => null);
    if (r) await load();
    return r;
  };
  const tabs = h("div", { class: "fm-kinds", role: "group", "aria-label": t("common.rule") });
  function draw() {
    mount(tabs, rules.map((r) => h("button", { type: "button", class: "btn-small", "aria-pressed": String(r === rule), onClick: () => {
      rule = r;
      chosen.set(r);
      load();
    } }, t(`rulesShort.${r}`))));
    const picks = d.rows.filter((r) => r.pick).length, pc = !ctx.status?.readOnly;
    if (!d.weapons.length) return mount(body, h("p", { class: "muted" }, t("wmap.none", { rule: t(`rules.${rule}`) })));
    // A weapon chosen before and not in the columns any more is said on the map's own line.
    const has = new Set(d.weapons.map((w) => w.weaponId)), never = d.rows.filter((r) => !r.n && !r.pick);
    mount(body, h("div", { class: "between wm-top" }, h("p", { class: "muted" }, t("wmap.help")),
      pc ? h("div", { class: "wm-do" }, h("button", { type: "button", class: "btn-small", onClick: () => post("fill") }, t("wmap.fill")), picks ? h("button", { type: "button", class: "btn-small", onClick: () => post("clear") }, t("wmap.clear")) : null) : null),
      grid(d.rows.filter((r) => r.n || r.pick), true, has),
      never.length ? h("details", { class: "wm-rest", open: opened, onToggle: (e) => (opened = e.target.open) }, h("summary", {}, t("wmap.never", { n: never.length })), grid(never, false, has)) : null,
      h("p", { class: "ink-legend" }, h("span", { class: "leg" }, h("i", { class: "wm-leg on" }), t("wmap.chosen")), h("span", { class: "leg" }, h("i", { class: "wm-leg best" }), t("wmap.best"))));
  }
  const grid = (rows, head, has) => h("div", { class: "table-wrap" }, h("div", { class: "wm-grid", style: { "--n": d.weapons.length } },
        head ? [h("div", {}), d.weapons.map((w, i) => h("div", { class: ["wm-hd", i > 4 ? "wm-more" : null], title: `${w.weaponName} · ${pct(w.wr.rate)} · ${t("common.matches", { n: w.wr.n })}` }, weaponIcon(w.weaponImg, w.weaponName, 38), h("span", { class: "wm-name" }, w.weaponName)))] : null,
        rows.map((row) => [h("div", { class: "wm-map" }, img(row.stageImg, "", "", "stage-thumb"), h("span", {}, row.stageName, row.pick && !has.has(row.pick.weaponId) ? h("small", {}, row.pick.weaponName) : null)),
          row.cells.map((c, i) => {
            const w = d.weapons[i], on = row.pick?.weaponId === w.weaponId, col = c.wr.n && !c.low ? heatColor(c.wr.rate) : null;
            const tip = [`${row.stageName} · ${w.weaponName}`, c.wr.n ? `${pct(c.wr.rate)} · ${t("common.wins", { w: c.wr.wins, l: c.wr.losses })}` : t("home.notPlayed"), row.best === w.weaponId ? t("wmap.best") : null].filter(Boolean).join(" · ");
            return h("button", { type: "button", class: ["wm-cell num", i > 4 ? "wm-more" : null, c.wr.n ? (c.low ? "low" : null) : "empty", row.best === w.weaponId ? "best" : null], "aria-pressed": String(on), title: tip, "aria-label": tip, style: col ? { background: col.bg, color: col.fg } : null, onClick: () => post("pick", { stageId: row.stageId, weaponId: on ? null : w.weaponId }) },
              h("b", {}, c.wr.n ? pct(c.wr.rate) : "—"), c.wr.n ? h("small", {}, c.wr.n) : null);
          })])));
  await load();
  mount(box, tabs, body);
  return box;
}
